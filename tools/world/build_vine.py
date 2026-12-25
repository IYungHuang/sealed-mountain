"""藤蔓掩體：灌了水的根鬚從石縫竄起來，互相纏成一叢。

用法：blender -b -P tools/world/build_vine.py -- <輸出.glb> [預覽.png]
全部是帶頂點色的網格，高約 2 公尺；粗莖撐出形狀，細藤繞在外面，葉子集中在上半部。
"""
import math
import random
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector, noise  # noqa: E402
from timber import Timber  # noqa: E402

BARK, YOUNG = (0.21, 0.15, 0.09), (0.3, 0.29, 0.14)
LEAF, PALE = (0.2, 0.27, 0.11), (0.42, 0.45, 0.22)
TALL, WIDE = 1.95, 0.58
random.seed(18)


def stem(t, turn, lean, reach):
    """一根莖在高度 t（0～1）的位置：底下張開抓地，中段靠攏扭轉，頂端散開"""
    a = turn + lean * t * 2.4
    r = WIDE * (0.95 * (1 - t) ** 2.2 + 0.42 + 0.5 * max(0, t - 0.6) ** 1.2)
    n = noise.noise(Vector((turn * 3, t * 2.6, 1.3))) * 0.16
    # 根頭鑽進地裡，不露出切口
    return Vector(((r + n) * math.cos(a) * 1.15, (r * 0.7 + n) * math.sin(a), reach * t ** 1.15 * TALL - 0.16 * (1 - t) ** 6))


def cane(way, radius, col, seg, rough, base):
    """順著路徑長一根，截面方向一路帶著走才不會在彎處擰扁"""
    ring = None
    grid, n = [], len(way)
    for i, p in enumerate(way):
        d = (way[min(i + 1, n - 1)] - way[max(i - 1, 0)]).normalized()
        ring = (ring - d * ring.dot(d)).normalized() if ring else d.orthogonal().normalized()
        side = d.cross(ring)
        row = []
        for k in range(seg):
            a = k / seg * math.tau
            g = noise.noise(Vector((math.cos(a) * 1.6, math.sin(a) * 1.6, i * 0.28 + base)))
            row.append(p + (ring * math.cos(a) + side * math.sin(a)) * radius(i / (n - 1)) * (1 + rough * g))
        grid.append(row)

    def tone(row, c, p):
        g = noise.noise(Vector((c * 1.7, row * 0.22, base * 5)))
        return [x * (0.72 + 0.5 * g + 0.25 * row / n) for x in col]

    w.patch(grid, tone, close=True)


def leaf(w, at, out, size, tone):
    """一片葉：中肋凹下去，兩側往上翹，尖端垂下"""
    side = out.cross(Vector((0, 0, 1))).normalized()
    up = side.cross(out).normalized()
    grid = []
    for r in range(5):
        k = r / 4
        wide = math.sin(min(1, k * 1.12) ** 0.8 * math.pi) * 0.42 + 0.015
        mid = at + out * size * k - Vector((0, 0, 1)) * size * 0.42 * k * k
        grid.append([mid + side * size * wide * s + up * size * 0.16 * abs(s) * wide * 2 for s in (-1, 0, 1)])
    w.patch(grid, lambda r, c, p: [x * (0.72 if c == 1 else 1) * (0.85 + 0.3 * r / 4) for x in tone])


w = Timber("vine")
ways = []
for i in range(11):
    turn, lean = i / 11 * math.tau + random.uniform(-0.2, 0.2), random.choice((-1, 1)) * random.uniform(0.7, 1.35)
    reach, fat = random.uniform(0.72, 1.0), random.uniform(0.045, 0.085)
    pts = [stem(k / 27, turn, lean, reach) for k in range(28)]
    ways.append(pts)
    cane(pts, lambda k, f=fat: f * (1.05 - 0.92 * k) + 0.004, BARK, 9, 0.4, i)
for i in range(20):
    # 細藤繞著整叢往上爬
    a0, spin = random.uniform(0, math.tau), random.choice((-1, 1)) * random.uniform(3.2, 5)
    pts = []
    for k in range(26):
        t = k / 25
        r = WIDE * (0.8 if i < 11 else 0.42) * (1 - 0.22 * t) + 0.05 * math.sin(t * 21 + i)
        a = a0 + spin * t
        pts.append(Vector((r * math.cos(a) * 1.1, r * 0.72 * math.sin(a), 0.04 + t * TALL * random.uniform(0.985, 1.0) * (0.7 + 0.03 * (i % 11)) - 0.06 * (1 - t))))
    ways.append(pts)
    cane(pts, lambda k: 0.027 * (1.1 - 0.95 * k), YOUNG, 6, 0.2, i + 40)
for pts in ways:
    for k in range(2, len(pts)):
        t = pts[k].z / TALL
        if random.random() > 0.24 + 0.5 * t:
            continue
        for _ in range(2 if t > 0.55 else 1):
            out = Vector((pts[k].x, pts[k].y, 0)).normalized() + Vector((random.uniform(-0.8, 0.8), random.uniform(-0.8, 0.8), random.uniform(-0.1, 0.7)))
            tone = [a + (b - a) * random.random() ** 1.6 for a, b in zip(LEAF, PALE)]
            leaf(w, pts[k], out.normalized(), random.uniform(0.14, 0.27), tone)
args = sys.argv[sys.argv.index("--") + 1 :]
w.save(args)
