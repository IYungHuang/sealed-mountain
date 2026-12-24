"""赫蘭腳下的缺口：橋的最後一排石板被他壓穿，邊緣的石板翹起來，縫裡塞滿碎石；旁邊留一座矮石墩放他的王冠。

blender -b -P tools/world/build_breach.py -- assets/models/breach.glb
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stonework import TOP, clip, inset, paving, rock, tidy, write

OUT = sys.argv[sys.argv.index('--') + 1]
random.seed(25)
bpy.ops.wm.read_factory_settings(use_empty=True)

# 他站的地方：袍子在橋面高度大約 4 公尺寬
MID, WIDE, DEEP = Vector((0, -5.85)), 2.5, 1.9
Z0, Z1, HALF = -5.3, -5.3 + 14.2 / 6, 3.6


def rim(a, k=1.0):
    """缺口邊上的一點；a = 0 朝玩家"""
    return MID + Vector((math.sin(a) * WIDE, math.cos(a) * DEEP)) * k


def cut(poly):
    """把石板伸進缺口的部分切掉"""
    mid = sum(poly, Vector((0, 0))) / len(poly) - MID
    a = math.atan2(mid.x / WIDE, mid.y / DEEP) + random.uniform(-0.12, 0.12)
    out = Vector((math.sin(a) / WIDE, math.cos(a) / DEEP)).normalized()
    return tidy(clip(poly, rim(a, random.uniform(0.97, 1.08)), -out))


stones = [(cut(p), top, low) for p, top, low in paving(-HALF, HALF, Z0, Z1, 15, 0.022)]
rock('breach', [s for s in stones if s[0]], (0, 0, 0), 0.05, 11000)


def loose(name, at, size, height, lean, yaw, sides=5, tris=500):
    """一塊鬆動的石頭：先平躺著雕，再轉到位。lean：靠缺口那一側翹多高（弧度）"""
    ring = [random.uniform(0.75, 1.1) for _ in range(sides)]
    poly = [Vector((math.sin(i / sides * math.tau) * size[0] * r, math.cos(i / sides * math.tau) * size[1] * r)) for i, r in enumerate(ring)]
    ob = rock(name, [(poly, height / 2, -height / 2)], (0, 0, 0), max(0.03, min(size) / 9), tris, 0.45)
    turn = Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(lean, 4, 'X') @ Matrix.Rotation(random.uniform(-0.12, 0.12), 4, 'Y')
    ob.matrix_world = Matrix.Translation((at.x, -at.y, at.z if len(at) > 2 else TOP)) @ turn


count = 13
for i in range(count):
    a = (i / (count - 1) - 0.5) * 3.5 + random.uniform(-0.05, 0.05)
    p, big = rim(a, 1.06), random.choice((0.7, 0.9, 1.15, 1.5))
    way = p - MID
    if p.y < Z0 - 0.25:
        continue
    # 翹起的石板：靠他那側抬起來
    loose('lift%d' % i, Vector((p.x, p.y, TOP + 0.02 + 0.2 * big * random.random())), (0.5 * big, 0.62 * big), random.uniform(0.24, 0.4), -random.uniform(0.35, 1.05), math.atan2(way.x, way.y), random.choice((4, 5, 6)))
for i in range(60):
    a = random.uniform(-1.8, 1.8)
    p, big = rim(a, random.uniform(0.84, 1.3)), random.uniform(0.07, 0.3)
    if p.y < Z0 or abs(p.x) > HALF:
        continue
    loose('bit%d' % i, Vector((p.x, p.y, TOP + big * 0.35)), (big, big * 0.8), big * 1.1, random.uniform(-0.5, 0.5), random.uniform(0, 6.28), 5, 120)
# 放王冠的石墩：斷掉的護欄
rock('stand', [([Vector(q) for q in ((2.2, -4.15), (3.4, -4.2), (3.45, -2.98), (2.3, -2.9))], TOP + 0.62, TOP - 0.5)], (0, 0, 0), 0.045, 1600, 0.5)

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.join()
bpy.context.object.name = 'breach'
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
write(OUT)
