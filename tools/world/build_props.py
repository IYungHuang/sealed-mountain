"""橋上能燒、能推倒的東西：木架與油桶。

blender -b -P tools/world/build_props.py -- rack assets/models/rack.glb [預覽.png]
blender -b -P tools/world/build_props.py -- barrel assets/models/barrel.glb [預覽.png]
腳在原點，正面朝 -Y（Three.js 的 +Z）。
"""
import math
import os
import random
import sys

from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from timber import IRON, PITCH, RUNG, WOOD, Timber  # noqa: E402

kind, *args = sys.argv[sys.argv.index('--') + 1:]


def rack():
    """釘死的擋木架：三根削尖的圓木、斜撐、長短不一的橫板，交會處用麻繩綁緊"""
    random.seed(11)
    t = Timber('rack')
    posts = [(-0.62, 1.78, 0.04), (0.03, 1.96, -0.03), (0.6, 1.64, 0.05)]

    def post_at(i, h):
        x, _, lean = posts[i]
        return Vector((x + lean * h, 0.05 * math.sin(h * 2.3 + i), h))

    for i, (_, tall, _) in enumerate(posts):
        n = 34
        # 頂端削尖
        t.tube([post_at(i, tall * k / n) for k in range(n + 1)],
               lambda k: (0.088 - 0.012 * k) * (1 if k < 0.88 else max(0.12, (1 - k) / 0.12)), WOOD, seg=16)
    for i in (0, 2):  # 往後撐住的斜木
        top = post_at(i, 1.25) + Vector((0, 0.05, 0))
        foot = Vector((posts[i][0] * 1.08, 0.62, 0.02))
        t.tube([top.lerp(foot, k / 16) for k in range(17)], 0.058, WOOD, seg=12)
        t.lash(post_at(i, 1.22), 0.108, 4)
    for j, (h, tilt) in enumerate([(0.24, 0.02), (0.52, -0.05), (0.80, 0.035), (1.10, -0.02), (1.40, 0.07)]):
        left, right = -0.80 - random.uniform(0, 0.12), 0.78 + random.uniform(0, 0.12)
        if j == 4:
            right = 0.34
        a = Vector((left, -0.105, h - tilt * 0.8))
        b = Vector((right, -0.105, h + tilt * 0.8))
        shade = random.uniform(0.85, 1.25)
        t.plank(a, b, Vector((0, 0, 1)), random.uniform(0.2, 0.25), 0.05,
                [c * shade for c in RUNG], seed=j * 7.3)
        for i in range(3):  # 鐵釘
            p = post_at(i, h)
            if p.x > right - 0.05:
                continue
            for dz in (-0.05, 0.05):
                at = Vector((p.x + 0.02 * dz * 20, -0.128, h + dz + tilt * p.x))
                t.tube([at, at + Vector((0, -0.016, 0))], 0.017, IRON, seg=8, rough=0.05)
    t.lash(post_at(1, 1.62), 0.1, 4)
    t.save(args, (2.1, -3.3, 1.7), (0, 0.1, 0.95))


def barrel():
    """一片片桶板箍起來的油桶：鐵箍生鏽、桶身滲著油漬，桶蓋下陷"""
    random.seed(5)
    t = Timber('barrel')
    tall, staves = 1.04, 15

    def girth(k):
        return 0.335 + 0.085 * math.sin(math.pi * k)

    for s in range(staves):
        mid = (s + 0.5) / staves * math.tau
        half = math.pi / staves * 0.965
        bump = random.uniform(-0.008, 0.008)
        shade = random.uniform(0.75, 1.25)
        rim = random.uniform(-0.012, 0.012)
        rows = []
        for i in range(23):
            k = i / 22
            row = []
            # 兩側各多一圈往內折，桶板之間才有縫
            for j in range(9):
                u = (j - 4) / 3.2
                deep = max(0, abs(u) - 1) * 0.12
                a = mid + half * max(-1, min(1, u))
                r = girth(k) + bump - deep - 0.012 * max(0, abs(u) - 0.7)
                row.append(Vector((math.cos(a) * r, math.sin(a) * r, k * tall + (rim if i in (0, 22) else 0))))
            rows.append(row)

        def tone(r, c, p, shade=shade, seed=s * 3.7):
            g = noise.noise(Vector((c * 1.1 + seed, p.z * 2.2, seed)))
            h = noise.noise(Vector((p.x * 3, p.y * 3, p.z * 1.4 - 3)))
            # 從上緣往下淌的油漬
            wet = max(0, min(1, (h * 1.8 + p.z / tall - 0.55) * 2.2))
            seam = 0.35 if c in (0, 8) else 1
            wood = [x * shade * seam * (0.75 + 0.45 * g) for x in RUNG]
            return [x * (1 - wet) + y * wet for x, y in zip(wood, PITCH)]
        t.patch(rows, tone)
    for k, w in ((0.09, 0.055), (0.29, 0.045), (0.71, 0.045), (0.91, 0.055)):  # 鐵箍
        rows = []
        for i, (dz, dr) in enumerate([(-1, 0), (-0.8, 0.017), (0, 0.02), (0.8, 0.017), (1, 0)]):
            z = k * tall + dz * w / 2
            rows.append([Vector((math.cos(a) * (girth(z / tall) + dr), math.sin(a) * (girth(z / tall) + dr), z))
                         for a in [n / 60 * math.tau for n in range(60)]])

        def rust(r, c, p):
            g = noise.noise(p * 9) * 0.5 + 0.5
            return [x * (0.8 + 0.7 * g) + y * max(0, g - 0.55) for x, y in zip(IRON, (0.5, 0.2, 0.06))]
        t.patch(rows, rust, close=True)
        for n in range(2):
            a = 0.4 + k * 5 + n * 0.12
            at = Vector((math.cos(a), math.sin(a), 0)) * (girth(k) + 0.016) + Vector((0, 0, k * tall))
            t.tube([at, at + Vector((math.cos(a), math.sin(a), 0)) * 0.014], 0.012, IRON, seg=8, rough=0.05)
    for z, up in ((tall - 0.045, 1), (0.04, -1)):  # 桶蓋：幾片平板
        rows = [[Vector((math.cos(a) * r, math.sin(a) * r, z)) for a in [n / 48 * math.tau for n in range(48)]]
                for r in ((0.33, 0.24, 0.12, 0.001) if up > 0 else (0.001, 0.12, 0.24, 0.33))]
        t.patch(rows, lambda r, c, p: [x * (0.25 if abs((p.x * 7.5) % 1 - 0.5) > 0.44 else 0.8 + 0.3 * noise.noise(
            Vector((p.x * 20, p.y * 3, 1)))) for x in RUNG], close=True)
    a = Vector((0.13, -0.1, tall - 0.05))  # 桶塞與溢出的油
    t.tube([a, a + Vector((0, 0, 0.055))], 0.04, PITCH, seg=12, rough=0.05)
    t.save(args, (1.1, -2.2, 1.55), (0, 0, 0.5))


{'rack': rack, 'barrel': barrel}[kind]()
