"""用繩、鐵箍、麻袋與圓木湊出來的東西：木人、吊具、貨堆。跟 Timber 一樣畫頂點色，座標改用遊戲的 (x, 高度, z)。"""
import math
import random

from mathutils import Vector, noise

from timber import Timber

ROPE = (0.33, 0.28, 0.2)
OAK, PALE = (0.185, 0.14, 0.105), (0.28, 0.225, 0.165)
STEEL, STONE = (0.105, 0.11, 0.125), (0.155, 0.15, 0.15)
SACK, STRAW, LIME = (0.27, 0.235, 0.185), (0.42, 0.34, 0.19), (0.62, 0.60, 0.54)


def v(x, y, z):
    """遊戲座標 → Blender"""
    return Vector((x, -z, y))


class Part(Timber):
    """一堆木頭、繩子與鐵。有骨架的模型裡，整堆跟著 bone 這根骨頭走"""

    def __init__(self, bone=None):
        self.name, self.bone = bone or "tackle", bone
        self.verts, self.faces, self.cols = [], [], []

    def log(self, a, b, r, col=OAK, seg=16, n=14, rough=0.14):
        a, b = v(*a), v(*b)
        c = [x * random.uniform(0.88, 1.12) for x in col]
        self.tube([a.lerp(b, i / n) for i in range(n + 1)], r, c, seg, rough)

    def hoop(self, at, axis, r, wide=0.07, col=STEEL, thick=0.022):
        """箍在圓木上的鐵圈"""
        at, axis = v(*at), v(*axis).normalized()
        u = axis.orthogonal().normalized()
        w = axis.cross(u)
        for off in (-wide / 2, 0, wide / 2):
            self.tube([at + axis * off + (u * math.cos(t) + w * math.sin(t)) * r for t in (i / 20 * math.tau for i in range(21))], thick, col, 6, 0.1)

    def coil(self, at, axis, r, turns=4, pitch=0.045, col=ROPE):
        at, axis = v(*at), v(*axis).normalized()
        u = axis.orthogonal().normalized()
        w = axis.cross(u)
        n = 16 * turns
        self.tube([at + axis * ((i / n - 0.5) * turns * pitch) + (u * math.cos(i / 16 * math.tau) + w * math.sin(i / 16 * math.tau)) * (r + 0.006 * math.sin(i * 2.1)) for i in range(n + 1)], 0.022, col, 7, 0.2)

    def chain(self, a, b, size=0.075):
        a, b = v(*a), v(*b)
        way = (b - a).normalized()
        u = way.orthogonal().normalized()
        w = way.cross(u)
        n = max(2, round((b - a).length / (size * 1.5)))
        for i in range(n):
            c, s = a.lerp(b, (i + 0.5) / n), (u if i % 2 else w)
            self.tube([c + way * math.cos(t) * size + s * math.sin(t) * size * 0.55 for t in (j / 12 * math.tau for j in range(13))], 0.017, STEEL, 6, 0.08)

    def lump(self, at, size, col, rough=0.1, seed=0.0, rows=18, ring=26, box=2.0, paint=None):
        """不規則的一團：石頭、沙袋、塞滿稻草的麻布。box 越大越方"""
        at = v(*at)
        grid = []
        for i in range(rows + 1):
            f = math.pi * i / rows
            row = []
            for k in range(ring):
                q = k / ring * math.tau
                d = Vector((math.sin(f) * math.cos(q), math.sin(f) * math.sin(q), math.cos(f)))
                e = sum(abs(c) ** box for c in d) ** (-1 / box)
                g = noise.noise(d * 1.7 + Vector((seed, seed * 2, 3))) + 0.4 * noise.noise(d * 5 + Vector((seed, 1, seed)))
                p = d * e * (1 + rough * g)
                row.append(at + Vector((p.x * size[0], p.y * size[2], p.z * size[1])))
            grid.append(row)

        def tint(r, c, p):
            n = noise.noise(p * 9 + Vector((seed, 0, 0))) * 0.22 + noise.noise(p * 2.3) * 0.3
            base = paint(p) if paint else None
            return [x * (0.86 + n) for x in (base or col)]

        self.patch(grid, tint, close=True)

    def tuft(self, at, way, n=16, long=0.2):
        at, way = v(*at), v(*way).normalized()
        for _ in range(n):
            d = (way + Vector([random.uniform(-0.7, 0.7) for _ in range(3)])).normalized()
            s = at + Vector([random.uniform(-0.05, 0.05) for _ in range(3)])
            e = s + d * long * random.uniform(0.5, 1.1)
            self.tube([s, s.lerp(e, 0.5) + Vector((0, 0, 0.01)), e - Vector((0, 0, long * 0.18))], 0.007, [c * random.uniform(0.7, 1.2) for c in STRAW], 4, 0)
