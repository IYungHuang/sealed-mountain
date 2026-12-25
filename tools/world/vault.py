"""砌出來的拱：尖拱的洞、拱廊牆、拱頂、肋。有拱的場地共用；座標是場上的 (x, 高度, z)，頂點色見 stonework.py。"""
import math
import random

import bpy
from mathutils import Matrix, Vector

from masonry import at, quad
from stonework import rock


class Arch:
    """左右對稱的尖拱：half 是半邊多寬，rise 是起拱到拱尖多高"""

    def __init__(self, half, rise):
        self.half, self.rise = half, rise
        steps = 60
        self.line = [self.point(i / steps) for i in range(steps + 1)]
        self.run = [0.0]
        for a, b in zip(self.line, self.line[1:]):
            self.run.append(self.run[-1] + math.dist(a, b))
        #: 從起拱點沿著拱走到拱尖多長
        self.long = self.run[-1]

    def point(self, t):
        """t：0 是起拱點，1 是拱尖。夠高的用兩圓心的尖拱，矮的壓扁"""
        w, h = self.half, self.rise
        if h >= w:
            r = (w * w + h * h) / (2 * w)
            a = t * math.asin(min(1, h / r))
            return (w - r + r * math.cos(a), r * math.sin(a))
        a = t * math.pi / 2
        return (w * math.cos(a) ** 1.12, h * math.sin(a) * (0.9 + 0.1 * t))

    def along(self, s):
        """沿拱走 s 公尺的位置，與朝拱裡的方向"""
        s = max(0.0, min(self.long, s))
        i = next((i for i in range(1, len(self.run)) if self.run[i] >= s), len(self.run) - 1)
        a, b = self.line[i - 1], self.line[i]
        k = (s - self.run[i - 1]) / max(1e-6, self.run[i] - self.run[i - 1])
        d = math.dist(a, b)
        way = ((b[0] - a[0]) / d, (b[1] - a[1]) / d)
        return (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k), (-way[1], way[0])

    def wide(self, high):
        """這個高度的洞半邊多寬；拱尖以上是 0"""
        if high >= self.rise:
            return 0.0
        for a, b in zip(self.line, self.line[1:]):
            if a[1] <= high <= b[1]:
                k = (high - a[1]) / max(1e-6, b[1] - a[1])
                return a[0] + (b[0] - a[0]) * k
        return self.half

    def ring(self, thick, size=0.42):
        """一圈拱石，尖端朝洞裡；座標以起拱線的中點為原點"""
        n = max(4, round(self.long / size))
        out = []
        for i in range(n):
            a, b = (self.along(self.long * k / n) for k in (i + 0.03, i + 0.97))
            far = thick * random.uniform(0.9, 1.12)
            (p, m), (q, o) = a, b
            # 拱尖兩側的石頭在中線碰頭
            stone = [p, q, (max(0.0, q[0] - o[0] * far), q[1] - o[1] * far), (max(0.0, p[0] - m[0] * far), p[1] - m[1] * far)]
            out += [stone, [(-x, y) for x, y in stone[::-1]]]
        return [[Vector(p) for p in poly] for poly in out]


def pale(ob, k=0.12):
    """兩面都看得到的石頭：背面不是「離表面很深」，不該發黑"""
    for c in ob.data.color_attributes["Color"].data:
        r, g, b, a = c.color
        c.color = (r, g, b * k, a)
    return ob


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.object
    ob.name = ob.data.name = name
    ob.select_set(False)
    return ob


def arcade(name, x, side, z0, z1, low, top, bays, tris, thick=0.8, keep=None):
    """沿著 z 走的拱廊牆：bays 是 [(中心 z, Arch)]，洞從 low 起拱；keep(z, 高) 說哪些石頭還在。
    side：正面朝哪一側（-1 是立在西邊、面向東）"""
    way = -side
    u = lambda z: z * -way  # noqa: E731
    lo, hi = sorted((u(z0), u(z1)))
    bays = [(u(z), arch) for z, arch in bays]
    stones, y = [], low
    while y < top - 0.1:
        tall = min(random.uniform(0.42, 0.6), top - y)
        if top - y - tall < 0.3:
            tall = top - y
        a = lo - random.uniform(0, 0.7)
        while a < hi:
            b = a + random.uniform(0.7, 1.4)
            spans = [(max(a, lo), min(b, hi))]
            for mid, arch in bays:
                # 拱石那一圈蓋住切口
                w = arch.wide(max(0, y + tall * 0.5 - low - 0.2)) + (0.22 if y - low < arch.rise + 0.2 else 0)
                if y + tall * 0.5 - low > arch.rise + 0.25:
                    continue
                cut = []
                for p, q in spans:
                    cut += [(p, min(q, mid - w)), (max(p, mid + w), q)]
                spans = cut
            for p, q in spans:
                if q - p > 0.12:
                    out = random.choice((0, 0, 0.03, 0.05, -0.04))
                    stones.append((quad(p + 0.015, q - 0.015, y + 0.015, y + tall - 0.015), out, -thick))
            a = b
        y += tall
    ring = [([p + Vector((mid, low)) for p in poly], 0.07, -thick - 0.07) for mid, arch in bays for poly in arch.ring(0.36)]
    if keep:
        ok = lambda s: keep(sum(p.x for p in s[0]) / len(s[0]) * -way, sum(p.y for p in s[0]) / len(s[0]))  # noqa: E731
        stones, ring = [s for s in stones if ok(s)], [s for s in ring if ok(s)]
    share = len(ring) / max(1, len(ring) + len(stones))
    parts = [rock(name + k, s, (0, 0, 0), 0.07, int(tris * n), 0.3) for k, s, n in (("w", stones, 1 - share), ("r", ring, share)) if s]
    up = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    for ob in parts:
        ob.data.transform(at(x, 0, 0, side * -math.pi / 2) @ up)
        ob.data.flip_normals()
        pale(ob)
    return join(name, parts)


def curl(ob, arch, spring, side):
    """攤平雕好的石面捲到拱上：x 是沿拱多遠，z 是離表面多深"""
    for v in ob.data.vertices:
        (px, py), (nx, ny) = arch.along(v.co.x)
        # 拱石的側邊超出起拱點的一小段照著往下長
        under, over = min(0.0, v.co.x), max(0.0, v.co.x - arch.long)
        v.co = Vector((side * (px + nx * v.co.z + ny * over), v.co.y, spring + py + under + ny * v.co.z - nx * over))
    if side < 0:
        ob.data.flip_normals()
    ob.data.update()
    return pale(ob, 0.3)


def vault(name, arch, spring, side, z0, z1, ribs, tris, keep=None, thick=0.45):
    """半邊拱頂：一排排順著拱背砌的石頭，每隔一段一條凸出來的肋。keep(沿拱多遠, z) 說哪些還在"""
    ok = keep or (lambda s, z: True)
    # 拱尖多砌一截，跟另一半咬在一起，中線才不漏光；底下也往牆後多伸一截
    stones, s, end = [], -0.5, arch.long + 0.14
    while s < end - 0.05:
        tall = min(random.uniform(0.42, 0.62), end - s)
        if end - s - tall < 0.3:
            tall = end - s
        z = z0 - random.uniform(0, 0.8)
        while z < z1:
            wide = random.uniform(0.8, 1.6)
            a, b = max(z, z0), min(z + wide, z1)
            if b - a > 0.15 and ok(s + tall / 2, (a + b) / 2):
                stones.append((quad(s + 0.015, s + tall - 0.015, a + 0.015, b - 0.015), random.choice((0, 0, 0.03, -0.03)), -thick))
            z += wide
        s += tall
    bones = []
    for z in ribs:
        n = max(5, round(arch.long / 0.55))
        for i in range(n):
            a, b = arch.long * (i + 0.02) / n, arch.long * (i + 0.98) / n
            if ok((a + b) / 2, z):
                bones.append((quad(a, b, z - 0.26, z + 0.26), 0.3 + random.uniform(-0.015, 0.015), -0.2))
    parts = [rock(name + "s", stones, (0, 0, 0), 0.1, int(tris * 0.7), 0.5)]
    if bones:
        parts.append(rock(name + "b", bones, (0, 0, 0), 0.06, int(tris * 0.3), 0.25))
    for ob in parts:
        curl(ob, arch, spring, side)
    return join(name, parts)
