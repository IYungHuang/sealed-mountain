"""靠在高台邊的木梯：手劈的圓木、麻繩綁死的橫檔，略為歪斜。頂點色帶出舊木與繩的深淺。

blender -b -P tools/world/build_ladder.py -- assets/models/ladder.glb [預覽.png]
高 1.5 公尺的台子配 2.0 公尺長的梯；梯面朝 +Y（Three.js 的 -Z），腳在原點。
"""
import math
import os
import random
import sys

from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from timber import ROPE, RUNG, WOOD, Timber  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
random.seed(7)
timber = Timber('ladder')
tube = timber.tube

LEN = 2.15
tilt = 0.1


def at(x, h, out=0.0):
    """梯面座標 → 空間：往台子（+Y）傾斜"""
    return Vector((x, h * tilt - out, h))


def rail_x(s, h):
    return s * (0.27 - 0.012 * h) + 0.012 * math.sin(h * 3.1 + s) + 0.008 * math.sin(h * 7 + s * 2)


for s in (-1, 1):
    tube([at(rail_x(s, h), h, 0.012 * math.sin(h * 4 + s)) for h in [LEN * i / 40 for i in range(41)]],
         lambda k: 0.046 - 0.008 * k, WOOD)
for j in range(7):
    h = 0.25 + j * 0.27 + random.uniform(-0.012, 0.012)
    sk = random.uniform(-0.018, 0.018)
    ends = [rail_x(-1, h) - 0.075 - random.uniform(0, 0.03), rail_x(1, h) + 0.075 + random.uniform(0, 0.03)]
    n = 16
    tube([at(ends[0] + (ends[1] - ends[0]) * i / n, h + sk * (i / n - 0.5) - 0.012 * math.sin(math.pi * i / n), 0.055)
          for i in range(n + 1)], lambda k: 0.027 + 0.004 * math.sin(k * 9), RUNG, seg=12)
    for s in (-1, 1):  # 交叉綁繩
        c = at(rail_x(s, h), h, 0.028)
        for diag in (-1, 1):
            m = Matrix.Rotation(diag * 0.75, 3, 'Y')
            pts = []
            for i in range(49):
                a = i / 48 * math.tau * 3
                p = Vector((0.0, math.cos(a) * 0.078, math.sin(a) * 0.05))
                p.x = (i / 48 - 0.5) * 0.036
                p = m @ Vector((p.x, p.y, p.z))
                pts.append(c + p)
            tube(pts, 0.0085, ROPE, seg=6, rough=0.2)

timber.save(args)
