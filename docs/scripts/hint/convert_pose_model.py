"""Prepares the InstantHMR body-pose network for onnxruntime-web on WebGPU.

    pip install onnx onnxruntime pillow
    python convert_pose_model.py instanthmr-medium.onnx check-person.png <output folder>

Download the network from https://huggingface.co/momolesang/InstantHMR. Its
weights are under the SAM License, and the `medium` model is for non-commercial
use only, so neither the original nor the output belongs in this repository.

Changes: batch size fixed to 1 and constants folded, weights to fp16, and two
graph details onnxruntime-web's WebGPU backend does not handle (MaxPool with
ceil_mode, Slice with unsorted axes). The output is cut into parts under 30 MB,
with the original network's answer on a test picture to compare against.
"""
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from onnx import TensorProto, helper, numpy_helper, shape_inference
from PIL import Image

PART = 30_000_000
# Where the person is in the test picture: centred, box size / focal length (240 / 410 px).
BOX = [0.0, 0.0, 240 / 410]
# Everything up to the last of these layers is the network proper and goes to
# fp16. The kinematic head after it (angles, norms) stays in fp32, where its
# rounding would be visible.
NETWORK = {"Conv", "LayerNormalization", "Gemm", "Softmax"}


def simplify(source: str, folder: str) -> onnx.ModelProto:
    options = ort.SessionOptions()
    options.add_free_dimension_override_by_name("batch", 1)
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
    options.optimized_model_filepath = f"{folder}/simple.onnx"
    ort.InferenceSession(source, options, providers=["CPUExecutionProvider"], disabled_optimizers=["ConstantSharing"])
    return onnx.load(options.optimized_model_filepath)


def fix_for_webgpu(model: onnx.ModelProto) -> None:
    constants = {i.name: numpy_helper.to_array(i) for i in model.graph.initializer}
    for node in model.graph.node:
        if node.op_type == "MaxPool":
            # 2x2 kernel, stride 1, no padding: rounding up or down is the same.
            for a in node.attribute:
                if a.name == "ceil_mode":
                    a.i = 0
        if node.op_type == "Slice" and len(node.input) > 3 and node.input[3] in constants:
            axes = constants[node.input[3]]
            order = np.argsort(axes)
            if (order != np.arange(len(axes))).any():
                for k in range(1, len(node.input)):
                    name = f"{node.name}_sorted_{k}"
                    model.graph.initializer.append(numpy_helper.from_array(constants[node.input[k]][order], name))
                    node.input[k] = name


def to_half(model: onnx.ModelProto) -> onnx.ModelProto:
    """Converts one contiguous region to fp16, with casts only where tensors cross its edge."""
    model = shape_inference.infer_shapes(model)
    graph = model.graph
    single = {v.name for v in [*graph.value_info, *graph.input, *graph.output]
              if v.type.tensor_type.elem_type == TensorProto.FLOAT}
    weights = {i.name: i for i in graph.initializer if i.data_type == TensorProto.FLOAT}

    outputs = {o.name for o in graph.output}
    needed, region = set(), set()
    for k in reversed(range(len(graph.node))):  # nodes are in topological order
        node = graph.node[k]
        if (node.op_type in NETWORK and not outputs & set(node.output)) or needed & set(node.output):
            region.add(k)
            needed.update(node.input)
    made = {o for k in region for o in graph.node[k].output if o in single}

    nodes, cast, half = [], {}, {}
    def crossing(name, to, suffix):
        if (name, suffix) not in cast:
            cast[name, suffix] = f"{name}_{suffix}"
            nodes.append(helper.make_node("Cast", [name], [cast[name, suffix]], to=to))
        return cast[name, suffix]

    for k, node in enumerate(graph.node):
        for i, name in enumerate(node.input):
            if k in region and name in weights:
                if name not in half:
                    values = numpy_helper.to_array(weights[name]).astype(np.float16)
                    half[name] = numpy_helper.from_array(values, f"{name}_half")
                node.input[i] = half[name].name
            elif k in region and name in single and name not in made:
                node.input[i] = crossing(name, TensorProto.FLOAT16, "half")
            elif k not in region and name in made:
                node.input[i] = crossing(name, TensorProto.FLOAT, "single")
        if k in region:
            for a in node.attribute:
                if node.op_type == "Cast" and a.name == "to" and a.i == TensorProto.FLOAT:
                    a.i = TensorProto.FLOAT16
                if a.type == onnx.AttributeProto.TENSOR and a.t.data_type == TensorProto.FLOAT:
                    a.t.CopyFrom(numpy_helper.from_array(numpy_helper.to_array(a.t).astype(np.float16)))
        nodes.append(node)
    assert not made & outputs, "a graph output is inside the fp16 region"
    print(f"{len(region)} of {len(graph.node)} operations in fp16, {len(cast)} casts")

    nodes = [onnx.NodeProto.FromString(n.SerializeToString()) for n in nodes]
    del graph.node[:], graph.value_info[:]
    graph.node.extend(nodes)
    graph.initializer.extend(half.values())
    used = {i for n in graph.node for i in n.input}
    kept = [i for i in graph.initializer if i.name in used]
    del graph.initializer[:]
    graph.initializer.extend(kept)
    return model


def main(source: str, picture: str, out: str) -> None:
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        model = simplify(source, folder)
    fix_for_webgpu(model)
    model = to_half(model)
    onnx.checker.check_model(model)
    data = model.SerializeToString()

    image = np.asarray(Image.open(picture).convert("RGB").resize((288, 288)), np.float32) / 255
    image = ((image - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]).astype(np.float32).transpose(2, 0, 1)[None]
    feeds = {"image": image, "cliff_cond": np.array([BOX], np.float32)}
    run = lambda m: ort.InferenceSession(m, providers=["CPUExecutionProvider"]).run(["joints_2d", "mhr_params"], feeds)
    want, got = run(source), run(data)
    print("largest 2D joint error, pixels of the crop:", float(np.abs(want[0] - got[0]).max() * 144))
    print("largest pose parameter error:", float(np.abs(want[1] - got[1]).max()))

    parts = [data[i:i + PART] for i in range(0, len(data), PART)]
    for i, part in enumerate(parts):
        (out / f"pose-{i}.bin").write_bytes(part)
    Image.open(picture).convert("RGB").resize((288, 288)).save(out / "check.png")
    (out / "pose.json").write_text(json.dumps({
        "parts": [f"pose-{i}.bin" for i in range(len(parts))], "bytes": len(data), "size": 288, "box": BOX,
        "joints2d": [round(float(v), 5) for v in want[0].ravel()],
    }))
    print(f"{len(data) / 1e6:.1f} MB in {len(parts)} parts")


if __name__ == "__main__":
    main(*sys.argv[1:])
