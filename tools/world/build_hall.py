"""第 5 層山門大廳的石造零件：地面、哨台、側牆、背牆、方柱、塌下來的柱廊。

blender -b -P tools/world/build_hall.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_hall.py -- assets/models merge <暫存資料夾>
blender -b -P tools/world/build_hall.py -- assets/models column|block
輸出 hall.glb（每個零件一個節點，座標就是場上的位置）、hall_column.glb（一根柱子，底在 0）與 hall_block.glb（落石）。
尺寸要與 src/rules/arenas/hall.ts 一致；頂點色見 stonework.py。
"""
import math
import os
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import at, debris, floor, heap, quad, reset, run, wall
from stonework import TOP, rock, write

OUT = sys.argv[sys.argv.index("--") + 1]


SIDE = 7.2 + 12.5
MID = (12.5 - 7.2) / 2


def gap(y):
    """門洞在這個高度半邊多寬：下半直、上半圓，比石拱的外緣小一圈"""
    return math.sqrt(max(0, 3.1**2 - max(0, y - 6.4) ** 2))


def beams(name, side):
    """柱頭上的石樑：一條沿著柱列，三條搭到側牆"""
    low, stones = TOP + 3.88, []
    for a, b in ((-3.7, -1.4), (-1.36, 1.5), (1.54, 4.5)):
        stones.append((quad(4.6 - 0.42, 4.6 + 0.42, a, b), low + 0.5, low))
    for z in (-3, 0.4, 3.8):
        stones.append((quad(5.06, 8.75, z - 0.36, z + 0.36), low + 0.46, low + 0.02))
    if side < 0:
        stones = [([Vector((-p.x, p.y)) for p in poly[::-1]], t, b) for poly, t, b in stones]
    ob = rock(name, stones, (0, 0, 0), 0.05, 5000, 0.35)
    for c in ob.data.color_attributes["Color"].data:
        r, g, b, a = c.color
        c.color = (r, g, b * 0.12, a)
    return ob


#: 零件名 → 怎麼做。各自一個程序跑，最後用 merge 併成一個檔
PARTS = {
    "nave": lambda: floor("nave", -4.6, 4.6, -7.2, 12.5, 24000),
    "west": lambda: floor("west", -8.7, -4.6, -7.2, 5, 8000),
    "east": lambda: floor("east", 4.6, 8.7, -7.2, 5, 8000),
    "postL": lambda: floor("postL", -8.7, -4.6, 5, 8.6, 5000, TOP + 0.7, 1.2),
    "postR": lambda: floor("postR", 4.6, 8.7, 5, 8.6, 5000, TOP + 0.7, 1.2),
    "endL": lambda: floor("endL", -8.7, -4.6, 8.6, 12.5, 3000),
    "endR": lambda: floor("endR", 4.6, 8.7, 8.6, 12.5, 3000),
    # 側牆：正面朝中廳
    "wallL": lambda: wall("wallL", -SIDE / 2, SIDE / 2, 6.6, 14000, at(-8.7, TOP - 0.1, MID, math.pi / 2)),
    "wallR": lambda: wall("wallR", -SIDE / 2, SIDE / 2, 6.6, 14000, at(8.7, TOP - 0.1, MID, -math.pi / 2)),
    "back": lambda: wall("back", -9.2, 9.2, 10.4, 18000, at(0, TOP - 0.1, -7.2), gap),
    "beamL": lambda: beams("beamL", -1),
    "beamR": lambda: beams("beamR", 1),
    "fallen": lambda: heap("fallen", debris(4.9, 8.6, -6.6, 3.0, 90, 2.6), 20000),
}


def column():
    """方柱：底座、六層石塊、柱頭；一角崩掉，看得出年紀"""
    reset(77)
    parts, y = [], 0
    layers = [(0.62, 0.3), (0.55, 0.22)] + [(0.45, random.uniform(0.52, 0.64)) for _ in range(5)] + [(0.52, 0.2), (0.6, 0.26)]
    for i, (half, tall) in enumerate(layers):
        turn = random.uniform(-0.02, 0.02)
        poly = [Vector((x * math.cos(turn) - z * math.sin(turn), x * math.sin(turn) + z * math.cos(turn))) for x, z in ((-half, -half), (half, -half), (half, half), (-half, half))]
        ob = rock(f"c{i}", [(poly, tall - 0.012, 0.0)], (0, 0, 0), 0.03, 900, 0.35)
        ob.location.z = y
        parts.append(ob)
        y += tall
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    ob = bpy.context.object
    ob.name = "column"
    lo = min(v.co.z for v in ob.data.vertices)
    for v in ob.data.vertices:
        v.co.z -= lo
    # 每塊自己的下半截不該當成「離地面很深」而發黑
    for c in ob.data.color_attributes["Color"].data:
        r, g, b, a = c.color
        c.color = (r, g, b * 0.12, a)
    print("COLUMN", y)
    write(os.path.join(OUT, "hall_column.glb"))


def block():
    """滾到中廳的落石：一大塊，旁邊幾塊碎的。底在 0"""
    reset(31)
    near = [(0, 0.55, 0, 1.45), (0.05, 1.0, -0.1, 0.8)]
    for i in range(6):
        a = i * 1.05 + random.uniform(-0.3, 0.3)
        near.append((math.cos(a) * 0.72, 0.2, math.sin(a) * 0.72, random.uniform(0.35, 0.65)))
    ob = heap("block", near, 1600)
    lo = min(v.co.z for v in ob.data.vertices)
    for v in ob.data.vertices:
        v.co.z -= lo
    print("BLOCK", max(v.co.z for v in ob.data.vertices), max(v.co.x for v in ob.data.vertices))
    write(os.path.join(OUT, "hall_block.glb"))


run(PARTS, sys.argv[sys.argv.index("--") + 1 :], "hall.glb", {"column": column, "block": block})
