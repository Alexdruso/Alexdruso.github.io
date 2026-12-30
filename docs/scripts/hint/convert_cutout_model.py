"""Prepares MODNet (person cut-out) for src/scripts/hint/see.js.

    pip install onnx onnxruntime
    python convert_cutout_model.py model_fp16.onnx <output folder>

`model_fp16.onnx` is onnx/model_fp16.onnx of https://huggingface.co/Xenova/modnet
(Apache-2.0). onnxruntime-web 1.31.1 gave wrong results on WebGPU for its
convolutions over features joined with the 3 colour channels (99 inputs, not a
multiple of 4; seen with a software GPU). A convolution over joined inputs equals
the sum of one per input, so they are rewritten that way: same numbers, no odd sizes.
"""
import sys
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from onnx import helper, numpy_helper


def main(source: str, out: str) -> None:
    model = onnx.load(source)
    graph = model.graph
    weights = {i.name: i for i in graph.initializer}
    made_by = {o: n for n in graph.node for o in n.output}

    # Sizes are open in the file, so run it once and read the channels off the results.
    probe = onnx.ModelProto()
    probe.CopyFrom(model)
    joins = sorted({i for n in graph.node if n.op_type == "Concat" for i in n.input if i in made_by and made_by[i].op_type != "Unsqueeze"})
    probe.graph.output.extend(onnx.ValueInfoProto(name=i) for i in joins)
    session = ort.InferenceSession(probe.SerializeToString())
    seen = session.run(joins, {session.get_inputs()[0].name: np.zeros((1, 3, 64, 64), np.float32)})
    channels = {session.get_inputs()[0].name: 3} | {name: v.shape[1] for name, v in zip(joins, seen) if v.ndim == 4}
    nodes, split = [], 0
    for node in graph.node:
        joined = made_by.get(node.input[0]) if node.op_type == "Conv" else None
        w = numpy_helper.to_array(weights[node.input[1]]) if joined is not None and node.input[1] in weights else None
        if w is None or w.shape[1] % 4 == 0 or joined.op_type != "Concat" or any(a.name == "group" and a.i != 1 for a in node.attribute):
            nodes.append(node)
            continue
        sizes = [channels[i] for i in joined.input]
        assert sum(sizes) == w.shape[1], (sizes, w.shape)
        even = [k for k, s in enumerate(sizes) if s % 4 == 0]
        odd = [k for k, s in enumerate(sizes) if s % 4]
        starts = np.cumsum([0, *sizes])
        parts = []
        for tag, group in (("even", even), ("odd", odd)):
            name = f"{node.output[0]}_{tag}"
            kernel = np.concatenate([w[:, starts[k]:starts[k + 1]] for k in group], 1)
            graph.initializer.append(numpy_helper.from_array(kernel, name + "_w"))
            source_name = joined.input[group[0]]
            if len(group) > 1:
                source_name = name + "_in"
                nodes.append(helper.make_node("Concat", [joined.input[k] for k in group], [source_name], axis=1))
            conv = helper.make_node("Conv", [source_name, name + "_w", *(node.input[2:] if tag == "even" else [])], [name], name=name)
            conv.attribute.extend(node.attribute)
            nodes.append(conv)
            parts.append(name)
        nodes.append(helper.make_node("Add", parts, [node.output[0]], name=node.output[0] + "_sum"))
        split += 1
    used = {i for n in nodes for i in n.input} | {o.name for o in graph.output}
    nodes = [n for n in nodes if any(o in used for o in n.output)]
    del graph.node[:]
    graph.node.extend(nodes)
    for i in [i for i in graph.initializer if i.name not in used]:
        graph.initializer.remove(i)
    del graph.value_info[:]
    onnx.checker.check_model(model)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    data = model.SerializeToString()
    (out / "cutout.bin").write_bytes(data)
    print(f"split {split} convolutions, {len(data) / 1e6:.1f} MB")


if __name__ == "__main__":
    main(*sys.argv[1:])
