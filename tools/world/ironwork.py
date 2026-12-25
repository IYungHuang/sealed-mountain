"""弦庫的鐵工，座標用遊戲的 (x, 高, z)：鉚接鐵板、工字鋼、鋼弦、黃銅套管與導管，以及貼在牆上的襯板。
豎井（build_well.py）與煙道（build_flue.py）共用。
"""
import math

from mathutils import Vector, noise

from smith import IRON, Smithy
from stonework import TOP

STEEL, RUST = (0.135, 0.145, 0.16), (0.105, 0.07, 0.05)
BRASS = (0.33, 0.205, 0.066)
WIRE = (0.2, 0.2, 0.21)
HEMP = (0.3, 0.25, 0.17)


class Ironwork(Smithy):
    def plate(self, x0, x1, z0, z1, y, seed):
        """一塊鉚接鐵板：中間踩得發亮，邊上生鏽，四邊有鉚釘"""
        g = 0.012
        x0, x1, z0, z1 = x0 + g, x1 - g, z0 + g, z1 - g
        nx, nz = max(4, round((x1 - x0) / 0.14)), max(4, round((z1 - z0) / 0.14))
        tilt = [self.dice.uniform(-0.007, 0.007) for _ in range(3)]
        dents = [(self.dice.uniform(x0, x1), self.dice.uniform(z0, z1), self.dice.uniform(0.15, 0.4)) for _ in range(2)]
        light = self.dice.uniform(0.8, 1.12)

        def h(x, z):
            u, v = (x - x0) / (x1 - x0) - 0.5, (z - z0) / (z1 - z0) - 0.5
            dip = sum(0.012 * math.exp(-(((x - a) ** 2 + (z - b) ** 2) / r**2)) for a, b, r in dents)
            return y + tilt[0] + tilt[1] * u * 2 + tilt[2] * v * 2 - dip

        rows = []
        for i in range(nz + 1):
            z = z0 + (z1 - z0) * i / nz
            rows.append([self.p(x0 + (x1 - x0) * k / nx, h(x0 + (x1 - x0) * k / nx, z), z) for k in range(nx + 1)])

        def tone(r, c, p):
            rim = min(r, nz - r, c, nx - c)
            n = noise.noise(Vector((p.x * 1.3, p.y * 1.3, seed)))
            fine = noise.noise(Vector((p.x * 9, p.y * 9, seed)))
            rust = max(0, min(1, 0.12 + n * 1.15 + fine * 0.3 + (0.42 if rim == 0 else 0.16 if rim == 1 else -0.08)))
            k = light * (0.92 + 0.3 * fine)
            return [(s * (1 - rust) * 1.15 + q * rust) * k for s, q in zip(STEEL, RUST)]

        self.patch(rows[::-1], tone)
        # 側邊：看得出板子有厚度
        ring = [rows[0], [r[-1] for r in rows], rows[-1][::-1], [r[0] for r in rows][::-1]]
        for edge in ring:
            self.patch([edge, [q - Vector((0, 0, 0.05)) for q in edge]], lambda *_: [c * 0.55 for c in RUST])
        for x in (x0 + 0.07, x1 - 0.07):
            for k in range(max(2, round((z1 - z0) / 0.42))):
                z = z0 + 0.1 + (z1 - z0 - 0.2) * k / max(1, round((z1 - z0) / 0.42) - 1)
                self.bolt(x, h(x, z), z, (0, 1, 0), 0.024)

    def plating(self, rect, y=TOP):
        x0, x1, z0, z1 = rect
        nz = max(1, round((z1 - z0) / 1.25))
        for j in range(nz):
            a, b = z0 + (z1 - z0) * j / nz, z0 + (z1 - z0) * (j + 1) / nz
            n = max(1, round((x1 - x0) / 1.7))
            cuts = [x0] + [x0 + (x1 - x0) * (i + (0.35 if j % 2 else 0) + self.dice.uniform(-0.1, 0.1)) / n for i in range(1, n)] + [x1]
            for i, (u, v) in enumerate(zip(cuts, cuts[1:])):
                self.plate(u, v, a, b, y, self.dice.random() * 90)

    def girder(self, a, b, tall=0.26, col=IRON):
        """工字鋼：上下兩片翼板夾一片腹板。a、b 是頂面的兩端"""
        across = (0, 0, 1) if abs(b[0] - a[0]) > abs(b[2] - a[2]) else (1, 0, 0)
        low = lambda q, d: (q[0], q[1] - d, q[2])
        self.bar(low(a, 0.02), low(b, 0.02), 0.17, 0.035, across, col, 14)
        self.bar(low(a, tall), low(b, tall), 0.17, 0.035, across, col, 14)
        self.bar(low(a, tall / 2), low(b, tall / 2), tall, 0.03, (0, 1, 0), [c * 0.8 for c in col], 14)

    def rope(self, points, r, col=WIRE, lay=0.09, seg=10, strands=3):
        """絞起來的鋼弦：顏色沿著絞紋轉"""
        base = len(self.verts)
        pts = [self.p(*q) for q in points]
        gone = 0
        for i, q in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            gone += (q - pts[i - 1]).length if i else 0
            u = Vector((1, 0, 0)) if abs(d.x) < 0.8 else Vector((0, 1, 0))
            u = (u - d * u.dot(d)).normalized()
            w = d.cross(u)
            for k in range(seg):
                a = k / seg * math.tau
                f = math.cos(strands * (a - gone / lay))
                self.verts.append(q + (u * math.cos(a) + w * math.sin(a)) * r * (1 + 0.27 / strands * f))
                self.cols.append([c * (0.75 + 0.42 * f) for c in col])
        for i in range(len(pts) - 1):
            for k in range(seg):
                a, b = base + i * seg + k, base + i * seg + (k + 1) % seg
                self.faces.append((a, b, b + seg, a + seg))

    def sleeve(self, x, y, z, r, tall, col=BRASS):
        """套在直立東西上的黃銅套管，上下各一道箍"""
        rows = []
        for q, k in ((-0.5, 1.0), (-0.42, 1.14), (-0.3, 1.14), (-0.26, 1.0), (0.26, 1.0), (0.3, 1.14), (0.42, 1.14), (0.5, 1.0)):
            rows.append([self.p(x + math.cos(a) * r * k, y + q * tall, z + math.sin(a) * r * k) for a in [-i / 16 * math.tau for i in range(16)]])
        self.patch(rows, lambda a, b, p: [c * (0.7 + 0.5 * noise.noise(p * 6) + (0.18 if a in (1, 2, 5, 6) else 0)) for c in col], close=True)

    def pipe(self, points, r, col=BRASS):
        """沿著牆走的黃銅導管"""
        pts = [self.p(*q) for q in points]
        self.tube([a.lerp(b, i / 8) for a, b in zip(pts, pts[1:]) for i in range(8)] + [pts[-1]], r, col, 12, 0.03)


class Cladding(Ironwork):
    """襯在牆上的鐵板：照平放的做，再整片立起來。on(牆面上的一點, 朝哪) 換一面牆"""

    def on(self, origin, face):
        fx, fz = face
        # along × normal ＝ 向上，立起來之後面才朝外
        self.origin, self.normal, self.along = origin, (fx, 0, fz), (-fz, 0, fx)
        return self

    def p(self, x, y, z):
        o, n, a = self.origin, self.normal, self.along
        # 越往上越往裡靠，跟著岩壁的弧度
        y += 0.1 * z
        return super().p(o[0] + a[0] * x + n[0] * y, o[1] + z, o[2] + a[2] * x + n[2] * y)

    def bolt(self, x, y, z, way, r=0.022):
        super().bolt(x, y, z, self.normal, r)
