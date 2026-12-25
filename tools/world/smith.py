"""鐵匠與車匠的零件，座標用遊戲的 (x, 高, z)：木板、鐵條、輪子、煤塊、火盆、軌道。礦車與卸貨場共用。"""
import math

from mathutils import Vector, noise

from drift import Shoring

IRON = (0.085, 0.082, 0.085)
WORN = (0.2, 0.19, 0.18)
COAL = (0.03, 0.028, 0.03)


class Smithy(Shoring):
    def __init__(self, name, level=lambda x, z: 0, seed=1, reset=True):
        if reset:
            super().__init__(name, level, seed)
        else:  # 一個檔裡做好幾件：場景留著
            import random
            self.name, self.level, self.dice = name, level, random.Random(seed)
            self.verts, self.faces, self.cols = [], [], []

    def bar(self, a, b, wide, thick, up=(0, 1, 0), col=IRON, n=6):
        """一條鐵：面比木頭平，邊磨亮"""
        a, b = self.p(*a), self.p(*b)
        u = Vector((up[0], -up[2], up[1])).normalized()
        along = (b - a).normalized()
        out = along.cross(u).normalized()
        rows = []
        for i in range(n + 1):
            c = a.lerp(b, i / n)
            rows.append([c + u * (x * wide / 2) + out * (y * thick / 2) for x, y in ((-1, -0.7), (-0.9, -1), (0.9, -1), (1, -0.7), (1, 0.7), (0.9, 1), (-0.9, 1), (-1, 0.7))])

        def tone(r, c, p):
            k = 0.75 + 0.5 * noise.noise(p * 9) + 0.25 * noise.noise(p * 31)
            edge = 1.5 if c in (0, 3, 4, 7) else 1
            return [v * k * edge for v in col]

        base = len(self.verts)
        self.patch(rows, tone, close=True)
        self.faces.append(tuple(reversed(range(base, base + 8))))
        self.faces.append(tuple(range(base + n * 8, base + n * 8 + 8)))

    def bolt(self, x, y, z, way, r=0.022):
        """鉚釘頭：半顆扁球"""
        c, w = self.p(x, y, z), Vector((way[0], -way[2], way[1])).normalized()
        u = w.orthogonal().normalized()
        v = w.cross(u)
        rows = [[c + (u * math.cos(a) + v * math.sin(a)) * r * math.cos(t) + w * r * 0.8 * math.sin(t) for a in [k / 8 * math.tau for k in range(8)]] for t in (0, 0.7, 1.35)]
        self.patch(rows, lambda *_: WORN, close=True)
        base = len(self.verts) - 8
        self.faces.append(tuple(range(base, base + 8)))

    def ring(self, c, axis, r, wide, thick, col=IRON, n=28):
        """一圈鐵箍：axis 是輪軸的方向（遊戲座標）"""
        c, w = self.p(*c), Vector((axis[0], -axis[2], axis[1])).normalized()
        u = w.orthogonal().normalized()
        v = w.cross(u)
        rows = []
        for i in range(n):
            d = u * math.cos(i / n * math.tau) + v * math.sin(i / n * math.tau)
            wob = 1 + 0.012 * noise.noise(d * 3 + c)
            rows.append([c + d * (r + dr) * wob + w * dw for dr, dw in ((0, -wide / 2), (thick, -wide / 2), (thick * 1.15, 0), (thick, wide / 2), (0, wide / 2))])
        rows.append(rows[0])
        self.patch(rows, lambda r_, c_, p: [x * (0.75 + 0.5 * noise.noise(p * 14)) * (1.25 if c_ in (1, 2, 3) else 1) for x in col], close=True)

    def disc(self, c, axis, r, wide, col, n=28):
        """實心木輪：三片木板拼的，中間鼓起來"""
        c, w = self.p(*c), Vector((axis[0], -axis[2], axis[1])).normalized()
        u = w.orthogonal().normalized()
        v = w.cross(u)
        for s in (-1, 1):
            rows = []
            for j, q in enumerate((0.12, 0.35, 0.7, 1)):
                puff = wide / 2 * (1.12 - 0.12 * q)
                rows.append([c + (u * math.cos(a) + v * math.sin(a)) * r * q + w * s * puff for a in [k / n * math.tau * s for k in range(n)]])

            def tone(r_, c_, p):
                h = (p - c).dot(u)
                seam = 0.45 if min(abs(h - r * 0.36), abs(h + r * 0.36)) < r * 0.07 else 1
                g = noise.noise(Vector((h * 40, (p - c).dot(v) * 4, s)))
                return [x * seam * (0.8 + 0.4 * g) for x in col]

            self.patch(rows, tone, close=True)

    def lump(self, x, y, z, r, col=COAL):
        """一塊煤：有稜角、面會反光"""
        d, c = self.dice, self.p(x, y, z)
        off = Vector([d.uniform(0, 40) for _ in range(3)])
        squash = Vector((d.uniform(0.75, 1.2), d.uniform(0.75, 1.2), d.uniform(0.6, 0.95)))
        rows = []
        for i in range(7):
            t = math.pi * i / 6
            row = []
            for k in range(9):
                a = k / 9 * math.tau
                q = Vector((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)))
                # 斷成平面：把方向吸到幾個大面上
                f = 1 + 0.28 * noise.cell(q * 1.7 + off) + 0.18 * noise.noise(q * 2.4 + off)
                row.append(c + Vector((q.x * squash.x, q.y * squash.y, q.z * squash.z)) * r * f)
            rows.append(row)
        self.patch(rows, lambda r_, c_, p: [v * (0.7 + 0.9 * max(0, noise.noise(p * 17))) for v in col], close=True)

    def basket(self, x, y, z, r=0.34, high=0.95):
        """鐵火盆：三腳架上一個鐵條籃子，裡面是煤"""
        for i in range(3):
            a = i / 3 * math.tau + 0.4
            foot = (x + math.cos(a) * r * 1.15, y - 0.02, z + math.sin(a) * r * 1.15)
            self.bar(foot, (x + math.cos(a) * r * 0.62, y + high * 0.72, z + math.sin(a) * r * 0.62), 0.045, 0.03, (-math.sin(a), 0, math.cos(a)))
        for h, k in ((0.62, 0.62), (0.8, 0.88), (1.0, 1.04)):
            self.ring((x, y + high * h, z), (0, 1, 0), r * k, 0.05, 0.018)
        for i in range(10):
            a = i / 10 * math.tau
            c, s = math.cos(a), math.sin(a)
            self.bar((x + c * r * 0.6, y + high * 0.6, z + s * r * 0.6), (x + c * r * 1.05, y + high * 1.05, z + s * r * 1.05), 0.03, 0.016, (-s, 0, c), n=3)
        for i in range(16):
            a, q = i * 2.4, r * 0.78 * math.sqrt((i + 0.5) / 16)
            self.lump(x + math.cos(a) * q, y + high * 0.86, z + math.sin(a) * q, 0.085)

    def track(self, x, z0, z1, gauge=0.42, step=0.95):
        """一段軌道：枕木半埋在地裡，木軌上面釘鐵皮"""
        d = self.dice
        n = max(2, round((z1 - z0) / step))
        for i in range(n):
            z = z0 + (z1 - z0) * (i + 0.5) / n + d.uniform(-0.08, 0.08)
            if d.random() < 0.06:
                continue
            w = d.uniform(0.66, 0.78)
            self.board((x - w, 0.005, z + d.uniform(-0.05, 0.05)), (x + w, 0.005, z + d.uniform(-0.05, 0.05)), 0.2, 0.09, (0, 0, 1), 0.8)
        pieces = max(1, round((z1 - z0) / 2.4))
        for s in (-1, 1):
            for i in range(pieces):
                a, b = (z0 + (z1 - z0) * t / pieces for t in (i, i + 1))
                u = x + s * gauge + d.uniform(-0.008, 0.008)
                self.board((u, 0.075, a + 0.012), (u, 0.075, b - 0.012), 0.1, 0.09, (1, 0, 0), 0.9)
                self.bar((u, 0.128, a + 0.02), (u, 0.128, b - 0.02), 0.075, 0.014, (1, 0, 0), WORN, 10)
                for t in (0.06, 0.5, 0.94):
                    self.bolt(u, 0.134, a + (b - a) * t, (0, 1, 0), 0.014)
