"""礦車：木箱、鐵箍、四個包鐵的實心木輪，裡面裝煤。車身沿著 z，底在 0；輪子各自一個節點，原點在輪軸，才轉得動。

blender -b -P tools/world/build_cart.py -- assets/models/cart.glb"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy

from smith import IRON, WORN, Smithy

OUT = sys.argv[sys.argv.index("--") + 1]
WHEEL, GAUGE, AXLE = 0.2, 0.42, 0.44
#: 箱子：底與口的半寬、半長、高度
LOW, TOP = (0.36, 0.58, 0.36), (0.55, 0.78, 1.04)


def at(t, s):
    """箱壁在高度 t（0～1）的半寬或半長"""
    return LOW[s] + (TOP[s] - LOW[s]) * t


k = Smithy("tub", seed=4)
d = k.dice
rows = 4
for i in range(rows):
    t = (i + 0.5) / rows
    y = LOW[2] + (TOP[2] - LOW[2]) * t
    tall = (TOP[2] - LOW[2]) / rows * 0.97
    w, l = at(t, 0), at(t, 1)
    for s in (-1, 1):
        k.board((s * w, y, -l), (s * w, y, l), tall, 0.055, (s * 0.27, 1, 0), 1.7 * d.uniform(0.85, 1.1))
        k.board((-w, y, s * l), (w, y, s * l), tall, 0.055, (0, 1, s * 0.29), 1.7 * d.uniform(0.85, 1.1))
# 底板與底樑，兩頭伸出去是擋木
for i in range(3):
    k.board(((i - 1) * 0.24, LOW[2] + 0.02, -LOW[1]), ((i - 1) * 0.24, LOW[2] + 0.02, LOW[1]), 0.24, 0.05, (1, 0, 0), 1.2)
for s in (-1, 1):
    k.board((s * 0.25, 0.27, -0.86), (s * 0.25, 0.27, 0.86), 0.14, 0.1, (0, 1, 0), 1.35)
    k.board((-0.42, 0.3, s * 0.86), (0.42, 0.3, s * 0.86), 0.17, 0.11, (0, 1, 0), 1.45)
    k.bar((-0.4, 0.3, s * 0.922), (0.4, 0.3, s * 0.922), 0.09, 0.012, (0, 1, 0))
    k.bar((-0.52, WHEEL, s * AXLE), (0.52, WHEEL, s * AXLE), 0.055, 0.055)
    # 推車的橫木
    y = 0.84
    k.log((-0.38, y, s * 0.97), (0.38, y, s * 0.97), 0.033, 1.5)
    for x in (-0.3, 0.3):
        k.bar((x, y, s * 0.73), (x, y, s * 0.99), 0.05, 0.02)
# 鐵箍兩道、四角包鐵、口沿壓條
for t, wide in ((0.2, 0.06), (0.72, 0.06), (1.0, 0.05)):
    y = LOW[2] + (TOP[2] - LOW[2]) * t
    w, l = at(t, 0) + 0.036, at(t, 1) + 0.036
    for s in (-1, 1):
        k.bar((s * w, y, -l), (s * w, y, l), wide, 0.014, (s * 0.27, 1, 0), n=12)
        k.bar((-w, y, s * l), (w, y, s * l), wide, 0.014, (0, 1, s * 0.29), n=10)
        for q in (-0.75, -0.25, 0.25, 0.75):
            k.bolt(s * (w + 0.007), y, q * l, (s, 0, 0))
            k.bolt(q * w, y, s * (l + 0.007), (0, 0, s))
for sx in (-1, 1):
    for sz in (-1, 1):
        a, b = 0.036, 0.036
        k.bar((sx * (LOW[0] + a), LOW[2], sz * (LOW[1] - 0.05)), (sx * (TOP[0] + a), TOP[2], sz * (TOP[1] - 0.05)), 0.12, 0.014, (0, 0, 1))
        k.bar((sx * (LOW[0] - 0.05), LOW[2], sz * (LOW[1] + b)), (sx * (TOP[0] - 0.05), TOP[2], sz * (TOP[1] + b)), 0.12, 0.014, (1, 0, 0))
# 煤：中間堆得高
k.board((-0.44, 0.84, 0), (0.44, 0.84, 0), 1.36, 0.05, (0, 0, 1), 0.12)
for i in range(74):
    x, z = d.uniform(-0.38, 0.38), d.uniform(-0.6, 0.6)
    up = (1 - (x / 0.5) ** 2) * (1 - (z / 0.74) ** 2)
    k.lump(x, 0.9 + 0.2 * up + d.uniform(-0.03, 0.03), z, d.uniform(0.07, 0.115))
k.done()

for i, (sx, sz) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
    w = Smithy(f"wheel{i}", seed=9 + i, reset=False)
    w.disc((0, 0, 0), (1, 0, 0), WHEEL - 0.02, 0.085, (0.17, 0.12, 0.085))
    w.ring((0, 0, 0), (1, 0, 0), WHEEL - 0.024, 0.1, 0.022, WORN)
    # 內側的輪緣：卡住軌道不會滑出去
    w.ring((-sx * 0.055, 0, 0), (1, 0, 0), WHEEL - 0.024, 0.02, 0.05, IRON)
    w.bolt(sx * 0.05, 0, 0, (sx, 0, 0), 0.05)
    ob = w.done()
    ob.location = (sx * GAUGE, -sz * AXLE, WHEEL)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_vertex_color="ACTIVE")
print("OK", sum(len(p.vertices) - 2 for o in bpy.data.objects for p in o.data.polygons), "tris")
