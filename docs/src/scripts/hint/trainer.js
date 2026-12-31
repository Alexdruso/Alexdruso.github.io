// A small WebGPU trainer for animatable Gaussian splats.
//
// A step is: skin + project -> bin into 8x8 tiles -> sort each tile -> render,
// compare and back-propagate per tile -> correct the pose -> Adam. Everything stays on the GPU;
// several steps are encoded into one submission.
import * as S from './shaders.js';

const UNIFORM_STRIDE = 256;
const MAX_BATCH = 32;

/** Asks for a device with everything the trainer can use. Throws with a readable reason. */
export async function createDevice() {
  if (!globalThis.navigator?.gpu) throw new Error('This browser does not offer WebGPU.');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('WebGPU is present, but no GPU adapter was returned.');
  const want = ['timestamp-query', 'shader-f16'].filter((f) => adapter.features.has(f));
  const L = adapter.limits;
  const device = await adapter.requestDevice({
    requiredFeatures: want,
    requiredLimits: {
      maxStorageBufferBindingSize: L.maxStorageBufferBindingSize,
      maxBufferSize: L.maxBufferSize,
    },
  });
  return { adapter, device };
}

export class SplatTrainer {
  /**
   * @param {GPUDevice} device
   * @param {{count:number, bones:number, frames:number, maxWidth:number, maxHeight:number,
   *   targetPixels?:number, entriesPerSplat?:number, parents?:ArrayLike<number>}} o
   *   `parents` (index of each bone's parent, parents first) turns on pose correction.
   */
  constructor(device, o) {
    if (o.count > 65536) throw new Error('At most 65,536 splats: list entries use 16-bit indices.');
    this.device = device;
    this.o = { targetPixels: 0, entriesPerSplat: 32, ...o };
    this.step = 0;
    this.u = {
      bg: 0, zNear: 1, zFar: 6, frame: 0, targetOffset: 0,
      lrPos: 0, lrScale: 0, lrRot: 0, lrColor: 0, lrOpacity: 0,
      lrTurn: 0, lrMove: 0, symmetry: 0, leash: 0,
      minScale: Math.log(0.0015), maxScale: Math.log(0.05),
      width: o.maxWidth, height: o.maxHeight, fx: 1, fy: 1, cx: 0, cy: 0,
    };
    const { STORAGE, COPY_DST, COPY_SRC, UNIFORM, INDIRECT } = GPUBufferUsage;
    const buf = (size, usage = STORAGE | COPY_DST | COPY_SRC) =>
      device.createBuffer({ size: Math.max(16, Math.ceil(size / 4) * 4), usage });
    const tiles = Math.ceil(o.maxWidth / 8) * Math.ceil(o.maxHeight / 8);
    this.capacity = o.count * this.o.entriesPerSplat;
    this.b = {
      uniforms: buf(UNIFORM_STRIDE * MAX_BATCH, UNIFORM | COPY_DST),
      params: buf(o.count * 64),
      moments: buf(o.count * 128),
      skin: buf(o.count * 8),
      bones: buf(o.frames * o.bones * 48),
      splats: buf(o.count * 48),
      counts: buf(tiles * 4),
      tileInfo: buf((tiles * 2 + 1) * 4),
      indirect: buf(32, STORAGE | INDIRECT | COPY_SRC),
      entries: buf(this.capacity * 4),
      image: buf(o.maxWidth * o.maxHeight * 4),
      targets: buf(this.o.targetPixels * 4),
      grads: buf((o.count * S.GRADS_PER_SPLAT + 1) * 4),
      anchors: buf(o.count * 16),
      normals: buf(o.count * 16),
      lights: buf(o.frames * S.LIGHTS * 16),
      ...(o.parents && {
        parents: buf(o.bones * 4),
        pivots: buf(o.frames * o.bones * 16),
        pulls: buf(o.bones * 24),
        drift: buf(o.frames * (o.bones + 1) * 48),
      }),
    };
    if (o.parents) device.queue.writeBuffer(this.b.parents, 0, Uint32Array.from(o.parents, (p) => (p === 255 ? 0 : p)));
  }

  /** Compiles the pipelines; separate from the constructor because it is slow on phones. */
  async init() {
    const b = this.b;
    const make = async (name, code, buffers) => {
      const module = this.device.createShaderModule({ label: name, code });
      const layout = this.device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 112 } },
          ...buffers.map(([, mode], i) => ({
            binding: i + 1, visibility: GPUShaderStage.COMPUTE,
            buffer: { type: mode === 'r' ? 'read-only-storage' : 'storage' },
          })),
        ],
      });
      const pipeline = await this.device.createComputePipelineAsync({
        label: name,
        layout: this.device.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: { module, entryPoint: 'main' },
      });
      const group = this.device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: b.uniforms, size: 112 } },
          ...buffers.map(([buffer], i) => ({ binding: i + 1, resource: { buffer } })),
        ],
      });
      return { name, pipeline, group };
    };
    const shared = [[b.splats, 'r'], [b.tileInfo, 'r'], [b.entries, 'r'], [b.image, 'w']];
    const train = this.o.targetPixels > 0;
    const joints = train && this.o.parents;
    [this.project, this.prefix, this.fill, this.sort, this.render, this.train, this.update, this.twist, this.articulate] = await Promise.all([
      make('project', S.project, [[b.params, 'r'], [b.skin, 'r'], [b.bones, 'r'], [b.splats, 'w'], [b.counts, 'w'], [b.normals, 'r'], [b.lights, 'r']]),
      make('prefix', S.prefix, [[b.counts, 'w'], [b.tileInfo, 'w'], [b.indirect, 'w']]),
      make('fill', S.fill, [[b.splats, 'r'], [b.counts, 'w'], [b.tileInfo, 'r'], [b.entries, 'w']]),
      make('sort', S.sort, [[b.tileInfo, 'r'], [b.entries, 'w']]),
      make('render', S.raster({ train: false }), shared),
      train && make('train', S.raster({ train: true }), [...shared, [b.targets, 'r'], [b.grads, 'w']]),
      train && make('update', S.update, [[b.params, 'w'], [b.skin, 'r'], [b.bones, 'r'], [b.grads, 'r'], [b.moments, 'w'], [b.anchors, 'w'], [b.normals, 'r'], [b.lights, 'r']]),
      joints && make('twist', S.twist, [[b.params, 'r'], [b.skin, 'r'], [b.bones, 'r'], [b.grads, 'r'], [b.pivots, 'r'], [b.pulls, 'w']]),
      joints && make('articulate', S.articulate, [[b.bones, 'w'], [b.pivots, 'w'], [b.pulls, 'w'], [b.drift, 'w'], [b.parents, 'r']]),
    ]);
    this.passes = ['project', 'prefix', 'fill', 'sort', 'train', ...(joints ? ['twist', 'update', 'articulate'] : ['update'])];
    return this;
  }

  setSplats({ params, skin, normals }) {
    this.device.queue.writeBuffer(this.b.params, 0, params);
    this.device.queue.writeBuffer(this.b.skin, 0, skin);
    const anchors = new Float32Array(this.o.count * 4);
    for (let i = 0; i < this.o.count; i++) anchors.set(params.subarray(i * 16, i * 16 + 3), i * 4);
    this.device.queue.writeBuffer(this.b.anchors, 0, anchors);
    if (normals) {
      const padded = new Float32Array(this.o.count * 4);
      for (let i = 0; i < this.o.count; i++) padded.set(normals.subarray(i * 3, i * 3 + 3), i * 4);
      this.device.queue.writeBuffer(this.b.normals, 0, padded);
    }
    const e = this.device.createCommandEncoder();
    e.clearBuffer(this.b.moments);
    this.device.queue.submit([e.finish()]);
    this.step = 0;
  }

  setBones(data, frame = 0) {
    this.device.queue.writeBuffer(this.b.bones, frame * this.o.bones * 48, data);
  }

  /** The light of all frames, from `lights` in avatar.js. A frame without light shows the plain colours. */
  setLights(data) {
    this.device.queue.writeBuffer(this.b.lights, 0, data);
  }

  /** Joint positions (x, y, z, 1 if it may turn) that go with the bones of one frame. */
  setPivots(data, frame) {
    this.device.queue.writeBuffer(this.b.pivots, frame * this.o.bones * 16, data);
  }

  setTarget(pixels, offset) {
    this.device.queue.writeBuffer(this.b.targets, offset * 4, pixels);
  }

  #uniforms(slot, v) {
    const data = new ArrayBuffer(112);
    const f = new Float32Array(data);
    const i = new Uint32Array(data);
    f.set([v.fx, v.fy, v.cx, v.cy]);
    i.set([v.width, v.height, Math.ceil(v.width / 8), Math.ceil(v.height / 8),
      this.o.count, v.frame, this.o.bones, v.targetOffset], 4);
    f.set([v.zNear, v.zFar, v.bg, this.step, v.lrPos, v.lrScale, v.lrRot, v.lrColor, v.lrOpacity], 12);
    i[21] = this.capacity;
    f.set([v.minScale, v.maxScale, v.lrTurn, v.lrMove, v.symmetry, v.leash], 22);
    this.device.queue.writeBuffer(this.b.uniforms, slot * UNIFORM_STRIDE, data);
  }

  /** Encodes the passes; with a profiler, each one becomes its own timed pass. */
  #encode(encoder, slot, names, profiler) {
    const groups = Math.ceil(this.o.count / 64);
    let pass = null;
    for (const name of names) {
      if (!pass || profiler) {
        pass?.end();
        pass = encoder.beginComputePass(profiler ? { timestampWrites: profiler.next(name) } : undefined);
      }
      const k = this[name];
      pass.setPipeline(k.pipeline);
      pass.setBindGroup(0, k.group, [slot * UNIFORM_STRIDE]);
      if (name === 'prefix' || name === 'articulate') pass.dispatchWorkgroups(1);
      else if (name === 'sort' || name === 'render' || name === 'train') pass.dispatchWorkgroupsIndirect(this.b.indirect, 0);
      else pass.dispatchWorkgroups(groups);
    }
    pass.end();
  }

  /**
   * Submits up to 32 training steps, one per view, without waiting for them.
   * @param {object[]} views overrides of `this.u` for each step
   */
  trainSteps(views, profiler) {
    const e = this.device.createCommandEncoder();
    views.forEach((view, slot) => {
      this.step++;
      this.#uniforms(slot, { ...this.u, ...view });
      e.clearBuffer(this.b.counts);
      e.clearBuffer(this.b.grads);
      this.#encode(e, slot, this.passes, profiler);
    });
    profiler?.resolve(e);
    this.device.queue.submit([e.finish()]);
  }

  /** Renders one view into the image buffer; `after` can add work to the same submission. */
  draw(view = {}, after) {
    const v = { ...this.u, ...view };
    this.#uniforms(0, v);
    const e = this.device.createCommandEncoder();
    e.clearBuffer(this.b.counts);
    e.clearBuffer(this.b.image);
    this.#encode(e, 0, ['project', 'prefix', 'fill', 'sort', 'render']);
    after?.(e);
    this.device.queue.submit([e.finish()]);
    return v;
  }

  /** Renders one view and reads it back as packed RGBA (premultiplied). */
  async pixels(view) {
    const v = this.draw(view);
    return new Uint32Array(await this.read(this.b.image, v.width * v.height * 4));
  }

  /** Connects a canvas; returns a function that shows the image buffer on it. */
  async attach(canvas) {
    const context = canvas.getContext('webgpu');
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device: this.device, format, alphaMode: 'premultiplied' });
    const module = this.device.createShaderModule({ code: S.blit });
    const layout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform', minBindingSize: 112 } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      ],
    });
    const pipeline = await this.device.createRenderPipelineAsync({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    });
    const group = this.device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: this.b.uniforms, size: 112 } },
        { binding: 1, resource: { buffer: this.b.image } },
      ],
    });
    return (view) => this.draw({ ...view, width: canvas.width, height: canvas.height }, (e) => {
      const pass = e.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(3);
      pass.end();
    });
  }

  async read(buffer, size = buffer.size) {
    const copy = this.device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = this.device.createCommandEncoder();
    e.copyBufferToBuffer(buffer, 0, copy, 0, size);
    this.device.queue.submit([e.finish()]);
    await copy.mapAsync(GPUMapMode.READ);
    const data = copy.getMappedRange().slice(0);
    copy.destroy();
    return data;
  }

  /** Loss of the last step, and how full the tile lists were. */
  async stats() {
    const [grads, indirect] = await Promise.all([this.read(this.b.grads), this.read(this.b.indirect)]);
    const i = new Uint32Array(indirect);
    return {
      loss: new Int32Array(grads)[this.o.count * S.GRADS_PER_SPLAT] / 1024,
      activeTiles: i[0], entries: i[3], fullestTile: i[4],
      overflow: i[3] > this.capacity || i[4] > S.MAX_PER_TILE,
    };
  }

  destroy() {
    for (const b of Object.values(this.b)) b.destroy();
  }
}

/** GPU time per pass, from timestamp queries. */
export class Profiler {
  constructor(device, passes) {
    this.device = device;
    this.set = device.createQuerySet({ type: 'timestamp', count: passes * 2 });
    this.out = device.createBuffer({ size: passes * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this.names = [];
  }

  next(name) {
    const i = this.names.push(name) - 1;
    return { querySet: this.set, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 };
  }

  resolve(encoder) {
    encoder.resolveQuerySet(this.set, 0, this.names.length * 2, this.out, 0);
  }

  /** Average milliseconds per pass name. */
  async result(trainer) {
    const t = new BigUint64Array(await trainer.read(this.out, this.names.length * 16));
    const sum = {};
    this.names.forEach((n, i) => {
      const s = (sum[n] ??= { ms: 0, runs: 0 });
      s.ms += Number(t[i * 2 + 1] - t[i * 2]) / 1e6;
      s.runs++;
    });
    this.set.destroy();
    this.out.destroy();
    return Object.fromEntries(Object.entries(sum).map(([n, s]) => [n, s.ms / s.runs]));
  }
}
