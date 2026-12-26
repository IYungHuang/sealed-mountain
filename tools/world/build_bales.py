"""趕集日堆在街上的糧袋：四袋打底、兩袋壓上、一袋橫在頂，草繩捆成一堆。

blender -b --python-exit-code 1 -P tools/world/build_bales.py -- assets/models/market_bales.glb
"""
import os
import random
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tackle import PALE, ROPE, SACK, Part, v  # noqa: E402

#: 每一袋：(x, 高, z), (半寬, 半高, 半深), 顏色深淺
BAGS = [
    ((-0.4, 0.23, 0.26), (0.42, 0.235, 0.29), 1.0),
    ((0.42, 0.22, 0.24), (0.41, 0.225, 0.3), 0.86),
    ((-0.38, 0.23, -0.32), (0.42, 0.24, 0.28), 0.9),
    ((0.42, 0.23, -0.31), (0.43, 0.235, 0.29), 1.06),
    ((-0.02, 0.63, 0.24), (0.47, 0.21, 0.27), 0.94),
    ((0.03, 0.64, -0.26), (0.46, 0.22, 0.27), 1.08),
    ((0.0, 1.01, 0.0), (0.44, 0.2, 0.28), 0.98),
]


def main():
    out = sys.argv[sys.argv.index("--") + 1]
    random.seed(12)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = Part()
    for i, (at, size, shade) in enumerate(BAGS):
        k.lump(at, size, [c * shade for c in SACK], 0.13, 5.7 * i + 1, 26, 34, 2.7)
        # 袋口紮成一束，兩角像耳朵翹起來
        side = 1 if at[0] >= 0 else -1
        x = at[0] + side * size[0] * 0.98
        k.coil((x, at[1], at[2]), (1, 0, 0), 0.075, 3, 0.03)
        k.lump((x + side * 0.07, at[1] + 0.01, at[2]), (0.06, 0.1, 0.12), [c * shade * 0.9 for c in SACK], 0.3, i, 10, 14)
        # 縫線
        for j in range(9):
            t = -0.7 + j * 0.17
            y = at[1] + size[1] * 0.3
            z = at[2] + (1 if at[2] >= 0 else -1) * size[2] * 0.97
            k.tube([v(at[0] + t * size[0], y, z), v(at[0] + (t + 0.07) * size[0], y + 0.03, z)], 0.008, ROPE, 5, 0)
    # 捆住整堆的繩
    for x in (-0.17, 0.19):
        loop = [(x, 0.02, 0.58), (x, 0.5, 0.55), (x, 0.8, 0.44), (x, 1.03, 0.29), (x, 1.21, 0.1), (x, 1.21, -0.1), (x, 1.03, -0.29), (x, 0.8, -0.46), (x, 0.5, -0.57), (x, 0.02, -0.6)]
        k.tube([v(*p) for p in loop], 0.024, ROPE, 8, 0.15)
    # 墊在底下防潮的木條
    for z in (-0.38, 0.0, 0.38):
        k.log((-0.86, 0.02, z), (0.86, 0.025, z), 0.04, PALE, 10, 8)
    k.tuft((0.84, 0.1, 0.4), (1, 0.2, 0.4), 14, 0.16)
    ob = k.mesh()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_texcoords=False)
    print("DONE", len(ob.data.polygons) if ob else 0)


main()
