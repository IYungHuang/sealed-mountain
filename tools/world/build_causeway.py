"""石橋：不規則石板切成 3 路 × 6 段（可逐段坍塌），加上護石與通往洞口的引道。

blender -b -P tools/world/build_causeway.py -- assets/models/causeway.glb

座標沿用遊戲的橋面：x 橫向、z 縱深（Blender 裡是 -y）、橋面頂 y = 0.35。
頂點色：r 石塊深淺、g 到石縫的距離、b 離橋面的深度。
"""
import os
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stonework import TOP, paving, rock, write

OUT = sys.argv[sys.argv.index('--') + 1]
LANE_W, DECK_L, DECK_Z, SEGS = 2.4, 14.2, 1.8, 6
LANE_X = (-2.4, 0.0, 2.4)
SEG_L = DECK_L / SEGS
HOME_Y = -0.2
random.seed(41)
bpy.ops.wm.read_factory_settings(use_empty=True)


for lane, x in enumerate(LANE_X):
    for s in range(SEGS):
        z0 = DECK_Z - DECK_L / 2 + SEG_L * s
        mid = (x, HOME_Y, z0 + SEG_L / 2)
        stones = paving(x - LANE_W / 2, x + LANE_W / 2, z0, z0 + SEG_L, random.choice((3, 4, 4, 5)), 0.022)
        rock('slab_%d_%d' % (lane, s), stones, mid, 0.05, 3000)
        if lane != 1:
            cx, blocks, z = (-3.75 if lane == 0 else 3.75), [], z0
            while z < z0 + SEG_L - 0.3:
                ln = min(random.uniform(0.6, 1.3), z0 + SEG_L - z)
                if random.random() > 0.16:
                    w, h = random.uniform(0.20, 0.27), random.choice((0.28, 0.42, 0.5, 0.62, 0.95))
                    quad = [Vector(q) for q in ((cx - w, z + 0.045), (cx + w, z + 0.045), (cx + w, z + ln - 0.045), (cx - w, z + ln - 0.045))]
                    blocks.append((quad, TOP + h, TOP - random.uniform(0.6, 1.0)))
                z += ln
            if blocks:
                rock('curb_%d_%d' % (lane, s), blocks, (cx, 0.42, mid[2]), 0.045, 1400)

# 引道：從洞口延伸到橋頭，越遠石塊越大
far = DECK_Z + DECK_L / 2
stones = paving(-3.62, 3.62, far, far + 20, 64, 0.03)
for sx in (-1, 1):
    z = far
    while z < far + 19:
        ln = random.uniform(0.8, 1.8)
        if random.random() > 0.2:
            c, w = 3.78 * sx, random.uniform(0.22, 0.32)
            stones.append(([Vector(q) for q in ((c - w, z), (c + w, z), (c + w, z + ln - 0.16), (c - w, z + ln - 0.16))], TOP + random.choice((0.3, 0.5, 0.9, 1.5)), TOP - 0.8))
        z += ln
rock('approach', stones, (0, HOME_Y, far + 10), 0.07, 30000)

write(OUT)
