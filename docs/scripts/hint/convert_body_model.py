"""Packs the MHR body (skeleton, skin, shape space) for src/scripts/hint/body.js.

    pip install onnx scipy
    python convert_body_model.py mhr-body.onnx <output folder>

`mhr-body.onnx` comes from https://huggingface.co/momolesang/InstantHMR. The
Momentum Human Rig itself is Meta's (Apache-2.0). The graph holds the rig as
plain constants, so no network is needed at run time: body.js redoes the
kinematics and skinning.
"""
import base64
import json
import sys
from pathlib import Path

import numpy as np
import onnx
from onnx import numpy_helper
from scipy.spatial import cKDTree


def main(source: str, out: str) -> None:
    graph = onnx.load(source)
    faces = next(p.value for p in graph.metadata_props if p.key == "mesh_faces")
    arrays, order = {}, []
    for node in graph.graph.node:
        if node.op_type == "Constant":
            arrays[node.output[0]] = numpy_helper.to_array(node.attribute[0].t)
            order.append(node.output[0])

    def pick(shape, nth=0):
        """The nth constant of a shape, in graph order: the exporter names nothing."""
        return [arrays[k] for k in order if arrays[k].shape == shape and arrays[k].dtype == np.float32][nth]

    transform = pick((204, 889)).T
    offsets = pick((127, 3), 0)
    # Quaternions were exported one component at a time; these numbers follow the
    # order of the products in the graph and hold for this release of the file.
    quaternion = lambda *xyzw: np.stack([arrays[f"/Constant_{k}_output_0"] for k in xyzw], 1)
    prerotation = quaternion(29, 30, 31, 28)
    bind = np.concatenate([pick((127, 3), 1), quaternion(384, 387, 386, 385), pick((127, 1))], 1)
    assert np.allclose(np.linalg.norm(prerotation, axis=1), 1) and np.allclose(np.linalg.norm(bind[:, 3:7], axis=1), 1)

    levels = [arrays[k] for k in order if k.startswith("onnx::Gather") and arrays[k].shape == (127,)]
    active = [arrays[k][:, 0] for k in order if k.startswith("onnx::Where")]
    assert len(levels) == len(active) > 0
    parents = np.full(127, 255)
    for partner, on in reversed(list(zip(levels, active))):
        parents[on] = partner[on]  # the lowest active level holds the parent

    base = pick((18439, 3))
    shapes = pick((45, 18439 * 3))
    joints = arrays[next(k for k, v in arrays.items() if v.shape == (18439 * 4,))].reshape(-1, 4)
    weights = pick((18439, 4, 1))[..., 0]
    mirrored = base * [-1, 1, 1]
    distance, mirror = cKDTree(base).query(mirrored)
    print("mirror map: worst distance", distance.max(), "cm; 99th percentile", np.percentile(distance, 99))

    # Shoulders to feet, read out of the skeleton and the surface: they place the body in the picture.
    points = np.arange(5, 21)
    landmark_joints, landmark_weights = pick((70, 127))[points], pick((70, 468))[points]
    landmark_vertices = next(arrays[k] for k in order if arrays[k].shape == (468,))

    # Weights as bytes that add up to exactly 255.
    w = np.floor(weights * 255).astype(int)
    w[np.arange(len(w)), weights.argmax(1)] += 255 - w.sum(1)

    row, col = np.nonzero(transform)
    tables = {
        "parents": parents.astype("u1"), "offsets": offsets.astype("<f4"), "prerotation": prerotation.astype("<f4"),
        "bind": bind.astype("<f4"), "mapRow": row.astype("<u2"), "mapCol": col.astype("<u2"),
        "mapValue": transform[row, col].astype("<f4"), "base": base.astype("<f4"), "shapes": shapes.astype("<f2"),
        "joints": joints.astype("u1"), "weights": w.astype("u1"), "mirror": mirror.astype("<u2"),
        "landmarkJoints": landmark_joints.astype("<f4"), "landmarkWeights": landmark_weights.astype("<f4"),
        "landmarkVertices": landmark_vertices.astype("<u2"),
        "faces": np.frombuffer(base64.b64decode(faces), "<i4").astype("<u2"),
    }
    data, index = b"", {}
    for name, a in tables.items():
        data += b"\0" * (-len(data) % 4)
        index[name] = {"type": a.dtype.str[1:], "at": len(data), "length": int(a.size)}
        data += a.tobytes()
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "body.bin").write_bytes(data)
    (out / "body.json").write_text(json.dumps({"bytes": len(data), "tables": index}))
    print(f"{len(data) / 1e6:.1f} MB")


if __name__ == "__main__":
    main(*sys.argv[1:])
