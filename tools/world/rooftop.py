"""屋頂上的生活：樑頭、殘牆、天窗、晾繩、吊桿……每一種是一個 Fitting，一間屋子頂上有什麼寫成一份清單。

新增一種擺設＝多一個子類別；新增一間屋子＝多一份清單。座標都是場上的 (x, 高度, z)，高度從屋頂面算起。
站得到的範圍裡只能有貼平的東西；立體的放在牆邊上或牆外側。
"""
import math
import random
from abc import ABC, abstractmethod

from mathutils import Matrix, Vector

from masonry import at, quad
from stonework import TOP, rock
from timber import IRON, ROPE, RUNG, WOOD, Timber

LINEN, WOOL, SACK = (0.42, 0.40, 0.33), (0.20, 0.22, 0.20), (0.34, 0.28, 0.18)
KINDS = ("stone", "wood", "cloth")


class Roof:
    """一間屋子的頂：佔地與高度，收下每種材料的東西"""

    def __init__(self, box, high, kind):
        self.x0, self.x1, self.z0, self.z1 = box
        self.y = TOP + high
        self.kind = kind
        self.kit = Timber("fit")
        self.stones = []

    def p(self, x, y, z):
        return Vector((x, -z, self.y + y))

    def rod(self, a, b, r, col=WOOD, n=9, seg=9, sag=0.0):
        """a 到 b 的一根圓木或繩；sag：中間垂多少"""
        a, b = self.p(*a), self.p(*b)
        pts = [a.lerp(b, i / n) - Vector((0, 0, sag * math.sin(math.pi * i / n))) for i in range(n + 1)]
        self.kit.tube(pts, r, [c * random.uniform(0.8, 1.1) for c in col], seg)

    def board(self, a, b, up, wide, thick=0.05, col=WOOD):
        self.kit.plank(self.p(*a), self.p(*b), Vector(up).normalized(), wide, thick, [c * random.uniform(0.75, 1.1) for c in col], random.uniform(0, 40), 6)

    def drape(self, grid, col, stripe=None):
        """一塊布：場上座標的點陣"""
        rows = [[self.p(*q) for q in row] for row in grid]
        tone = lambda r, c, p: [x * (0.8 + 0.25 * math.sin(c * 1.7 + r)) for x in (stripe if stripe and r in (1, 2) else col)]
        self.kit.patch(rows, tone)

    def block(self, x, y, z, w, h, d, turn=0.0):
        self.stones.append((x, y, z, w, h, d, turn))

    def mesh(self):
        if self.kind != "stone":
            return self.kit.mesh()
        parts = []
        for i, (x, y, z, w, h, d, turn) in enumerate(self.stones):
            ob = rock(f"s{i}", [(quad(-w / 2, w / 2, -d / 2, d / 2), h, 0.0)], (0, 0, 0), max(0.035, min(w, h, d) / 6), 260, 0.4)
            ob.data.transform(at(x, self.y + y, z, turn))
            parts.append(ob)
        return parts


class Fitting(ABC):
    """屋頂上的一樣東西。stone／wood／cloth 各自把自己那種材料的部分放進去，沒有就不寫"""

    @abstractmethod
    def why(self) -> str:
        """住的人為什麼需要它。說不出來的就不該在這裡"""

    def stone(self, roof):
        pass

    def wood(self, roof):
        pass

    def cloth(self, roof):
        pass


class Beams(Fitting):
    """撐著石板的圓木，頭從牆裡伸出來。skip：[(x, 半寬)] 梯子的位置讓開"""

    def __init__(self, skip=(), gap=0.56):
        self.skip, self.gap = skip, gap

    def why(self):
        return "屋頂是石板壓在樑上"

    def wood(self, roof):
        x = roof.x0 + 0.3
        while x < roof.x1 - 0.15:
            y, r = -0.36 + random.uniform(-0.03, 0.03), random.uniform(0.075, 0.1)
            for z, way in ((roof.z1, 1), (roof.z0, -1)):
                if way > 0 and any(abs(x - c) < h for c, h in self.skip):
                    continue
                roof.rod((x, y, z - way * 0.2), (x + random.uniform(-0.03, 0.03), y - 0.02, z + way * random.uniform(0.2, 0.34)), r, n=4)
            x += self.gap + random.uniform(-0.08, 0.08)


class Parapet(Fitting):
    """牆砌得比屋頂高一截，擋落石；有幾段已經垮了。side：哪一面；high(k)：沿著牆 0～1 剩多高"""

    def __init__(self, side, high):
        self.side, self.high = side, high

    def why(self):
        return "東西不會從屋頂滾下去"

    def stone(self, roof):
        across = self.side in ("north", "south")
        a, b = (roof.x0, roof.x1) if across else (roof.z0, roof.z1)
        edge = {"north": roof.z0, "south": roof.z1, "west": roof.x0, "east": roof.x1}[self.side]
        s = a
        while s < b - 0.12:
            wide = min(random.uniform(0.34, 0.62), b - s)
            y, top = -0.05, self.high((s + wide / 2 - a) / (b - a))
            while y < top - 0.08:
                tall = random.uniform(0.17, 0.27)
                mid, off, turn = s + wide / 2, edge + random.uniform(-0.03, 0.03), random.uniform(-0.05, 0.05)
                roof.block(mid if across else off, y, off if across else mid, wide - 0.02, tall, 0.26, turn if across else turn + math.pi / 2)
                y += tall - 0.01
            s += wide


class Flue(Fitting):
    """爐子的煙囪"""

    def __init__(self, x, z, high=1.0):
        self.x, self.z, self.high = x, z, high

    def why(self):
        return "屋裡要燒火"

    def stone(self, roof):
        y, k = -0.1, 0
        while y < self.high:
            tall, w = random.uniform(0.2, 0.28), random.uniform(0.5, 0.58)
            roof.block(self.x, y, self.z, w, tall, w, random.uniform(-0.08, 0.08))
            y += tall - 0.01
        roof.block(self.x, y, self.z, 0.7, 0.12, 0.66, 0.05)


class Hatch(Fitting):
    """天窗：門從外面釘死以後，進出都走這裡。跟屋頂貼平，走得過去"""

    def __init__(self, x, z, w=0.95, d=0.85):
        self.x, self.z, self.w, self.d = x, z, w, d

    def why(self):
        return "門封了，人改從屋頂進出"

    def wood(self, roof):
        x, z, w, d = self.x, self.z, self.w / 2, self.d / 2
        for i in range(5):
            u = x - w + (i + 0.5) * self.w / 5
            roof.board((u, 0.035, z - d), (u, 0.035, z + d), (1, 0, 0), self.w / 5 - 0.02, 0.035, RUNG)
        for s in (-1, 1):
            roof.board((x - w - 0.08, 0.03, z + s * d), (x + w + 0.08, 0.03, z + s * d), (0, 1, 0), 0.13, 0.05)
            roof.board((x + s * w, 0.028, z - d), (x + s * w, 0.028, z + d), (1, 0, 0), 0.13, 0.05)
        roof.board((x - w * 0.8, 0.06, z), (x + w * 0.8, 0.06, z), (0, 1, 0), 0.12, 0.025)
        # 拉繩
        roof.kit.tube([roof.p(x + 0.11 * math.cos(a), 0.085, z + 0.24 + 0.09 * math.sin(a)) for a in [i / 14 * math.tau for i in range(15)]], 0.017, ROPE, 6)


class WashLine(Fitting):
    """兩根桿子拉一條繩，晾著毯子。sheets：[(從哪、多寬、垂多長、顏色)]，沿繩 0～1"""

    def __init__(self, a, b, high, sheets):
        self.a, self.b, self.high, self.sheets = a, b, high, sheets

    def why(self):
        return "下面潮又有毒，被子只能在這裡晾"

    def wood(self, roof):
        for x, z in (self.a, self.b):
            roof.rod((x, -0.9, z), (x + random.uniform(-0.05, 0.05), self.high + 0.14, z), 0.05, n=8)
        roof.rod((self.a[0], self.high, self.a[1]), (self.b[0], self.high, self.b[1]), 0.013, ROPE, 16, 6, 0.16)

    def cloth(self, roof):
        for start, wide, drop, col in self.sheets:
            grid = []
            for r in range(9):
                row = []
                for c in range(15):
                    k = start + wide * c / 14
                    x, z = (self.a[i] + (self.b[i] - self.a[i]) * k for i in (0, 1))
                    fall = r / 8
                    ripple = math.sin(c * 1.15 + start * 9) * 0.045 * (0.3 + fall)
                    y = self.high - 0.16 * math.sin(math.pi * k) + 0.012 - fall * drop - 0.05 * fall * math.sin(c * 0.55 + start * 5)
                    row.append((x, y, z + ripple))
                grid.append(row)
            # 兩面都要看得到
            for side in (grid, [row[::-1] for row in grid]):
                roof.drape(side, col, [v * 0.55 for v in col])


class Bedrolls(Fitting):
    """捲起來靠牆的鋪蓋。spots：[(x, z, 轉角, 顏色)]"""

    def __init__(self, spots):
        self.spots = spots

    def why(self):
        return "毒氣淹上來，一家人睡在屋頂"

    def cloth(self, roof):
        for x, z, turn, col in self.spots:
            r, long = random.uniform(0.13, 0.16), random.uniform(0.62, 0.74)
            dx, dz = math.cos(turn), math.sin(turn)
            # 捲心一圈圈縮進去，兩端看得到螺旋
            grid = []
            for i in range(44):
                a = i / 43 * math.tau * 2.6
                k = r * (1 - 0.3 * i / 43)
                grid.append([(x + dx * long * (u - 0.5) - dz * math.cos(a) * k, r + math.sin(a) * k, z + dz * long * (u - 0.5) + dx * math.cos(a) * k) for u in (0, 0.33, 0.66, 1)])
            roof.drape(grid[::-1], col)

    def wood(self, roof):
        for x, z, turn, _ in self.spots:
            for u in (-0.2, 0.2):
                cx, cz, r = x + math.cos(turn) * u, z + math.sin(turn) * u, 0.165
                roof.kit.tube([roof.p(cx - math.sin(turn) * math.cos(a) * r, 0.15 + math.sin(a) * r, cz + math.cos(turn) * math.cos(a) * r) for a in [i / 14 * math.tau for i in range(15)]], 0.014, ROPE, 5)


class Gangway(Fitting):
    """通到岩壁二樓住家的棧板，中間斷了。a：屋頂邊；b：岩壁邊，高度從屋頂面算起"""

    def __init__(self, a, b, left=0.22, right=0.5):
        self.a, self.b, self.left, self.right = a, b, left, right

    def why(self):
        return "屋頂與岩壁上的住家本來互相通，不必下到街上"

    def wood(self, roof):
        a, b = Vector(self.a), Vector(self.b)
        for s in (-0.3, 0, 0.3):
            side = Vector((0, 0, s))
            p, q = a + side, a + side + (b - a) * (self.left + random.uniform(-0.05, 0.05))
            roof.board(p, q - Vector((0, 0.05, 0)), (0, 1, 0), 0.27, 0.05, RUNG)
            p, q = b + side, b + side + (a - b) * (self.right + random.uniform(-0.12, 0.12))
            roof.board(p, q - Vector((0, 0.1, 0)), (0, 1, 0), 0.27, 0.05, RUNG)
        for s in (-0.24, 0.24):
            side = Vector((0, -0.09, s))
            roof.rod(b + side, b + side + (a - b) * (self.right - 0.12) - Vector((0, 0.06, 0)), 0.045)
        # 斷口垂下來的繩
        end = b + (a - b) * self.right
        roof.kit.tube([roof.p(end.x + 0.05 * math.sin(i * 0.7), end.y - i * 0.11, end.z + 0.3) for i in range(9)], 0.016, ROPE, 6)


class Hoist(Fitting):
    """吊桿：把礦與糧從巷子拉上來。post：柱腳；reach：伸出去的方向與長度"""

    def __init__(self, post, reach, high=2.1, drop=1.0):
        self.post, self.reach, self.high, self.drop = post, reach, high, drop

    def why(self):
        return "貨從巷子拉上來，不沾毒氣"

    def wood(self, roof):
        (x, z), (dx, dz), h = self.post, self.reach, self.high
        roof.rod((x, -1.3, z), (x, h, z), 0.085, n=12, seg=11)
        roof.rod((x - dx * 0.35, h - 0.06, z - dz * 0.35), (x + dx, h + 0.1, z + dz), 0.07, n=10)
        roof.rod((x, h - 0.75, z), (x + dx * 0.55, h, z + dz * 0.55), 0.05, n=6)
        for y in (h - 0.02, h - 0.74):
            roof.kit.lash(roof.p(x, y, z), 0.105, 4, 0.14)
        # 滑輪與吊著的籮筐
        ex, ez, ey = x + dx * 0.92, z + dz * 0.92, h + 0.02
        roof.kit.tube([roof.p(ex, ey - 0.12, ez - 0.035), roof.p(ex, ey - 0.12, ez + 0.035)], 0.09, RUNG, 14)
        low = ey - self.drop
        roof.rod((ex + 0.09, ey - 0.12, ez), (ex + 0.02, low, ez), 0.015, ROPE, 5, 6)
        roof.rod((ex - 0.09, ey - 0.12, ez), (x, h - 1.2, z + 0.08), 0.015, ROPE, 8, 6, 0.05)
        ring = lambda r, y: [roof.p(ex + r * math.cos(a), y, ez + r * math.sin(a)) for a in [i / 18 * math.tau for i in range(19)]]
        for i in range(8):
            roof.kit.tube(ring(0.2 + 0.013 * i, low - 0.75 + i * 0.055), 0.033, SACK, 6)
        roof.kit.tube([roof.p(ex, low - 0.79, ez), roof.p(ex, low - 0.75, ez)], 0.2, SACK, 14)
        for i in range(3):
            a = i / 3 * math.tau
            roof.rod((ex + 0.28 * math.cos(a), low - 0.36, ez + 0.28 * math.sin(a)), (ex, low, ez), 0.012, ROPE, 4, 5)


class Shelf(Fitting):
    """牆外釘的一排貨架，堆著麻袋與木箱。z：架子靠哪一面牆；way：往外的方向"""

    def __init__(self, x0, x1, z, way, deep=0.5):
        self.x0, self.x1, self.z, self.way, self.deep = x0, x1, z, way, deep

    def why(self):
        return "屋裡不能放了，貨疊到屋頂邊"

    def wood(self, roof):
        out = self.z + self.way * self.deep
        for i in range(3):
            z = self.z + self.way * (0.09 + i * 0.17)
            roof.board((self.x0 - random.uniform(0, 0.15), -0.03, z), (self.x1 + random.uniform(0, 0.15), -0.03, z), (0, 1, 0), 0.15)
        x = self.x0 + 0.2
        while x < self.x1:
            roof.rod((x, -0.1, self.z - self.way * 0.1), (x, -0.1, out + self.way * 0.06), 0.05, n=4)
            roof.rod((x, -0.62, self.z), (x, -0.13, out - self.way * 0.05), 0.04, n=4)
            x += 1.05
        # 木箱
        cx, cz, s = self.x1 - 0.33, self.z + self.way * 0.26, 0.21
        for y in (0.08, 0.23, 0.38):
            for k in (-1, 1):
                roof.board((cx - s, y, cz + k * s), (cx + s, y, cz + k * s), (0, 0, 1), 0.13, 0.03)
                roof.board((cx + k * s, y, cz - s), (cx + k * s, y, cz + s), (0, 0, 1), 0.13, 0.03)
        for k in (-0.14, 0, 0.14):
            roof.board((cx - s - 0.02, 0.46, cz + k), (cx + s + 0.02, 0.46, cz + k), (0, 1, 0), 0.13, 0.03)

    def cloth(self, roof):
        x, row = self.x0 + 0.24, 0
        while x < self.x1 - 0.75:
            for y in (0.0, 0.25) if random.random() < 0.55 else (0.0,):
                self.sack(roof, x + random.uniform(-0.05, 0.05) + y * 0.4, y, self.z + self.way * 0.25)
            x += 0.46

    def sack(self, roof, x, y, z):
        w, h, d, seed = random.uniform(0.25, 0.3), random.uniform(0.24, 0.3), 0.2, random.uniform(0, 9)
        grid = []
        for r in range(11):
            v = r / 10
            # 底下鼓，往上收成紮起來的口
            k = (math.sin(math.pi * min(1, v * 1.02 + 0.06)) ** 0.42) * (1 - 0.25 * v) if v < 0.86 else 0.22 + 0.9 * (v - 0.86)
            grid.append([(x + w * k * math.cos(a) * (1 + 0.05 * math.sin(a * 5 + seed)), y + v * h * 1.25, z + d * k * math.sin(a) * (1 + 0.06 * math.sin(a * 4 + seed + v * 3))) for a in [i / 18 * math.tau for i in range(19)]])
        roof.drape(grid, [c * random.uniform(0.8, 1.15) for c in SACK])


#: 住家：天窗進出、晾被、鋪蓋，跟岩壁上的鄰居相通
HOME = lambda x0, x1, z0, z1: [
    Beams([((x0 + x1) / 2 - 0.15, 0.55)]),
    Parapet("north", lambda k: 0.22 + 0.3 * math.sin(k * 5.2 + 0.4) ** 2),
    Parapet("west", lambda k: 0 if 0.32 < k < 0.78 else 0.42),
    Flue(x0 + 0.02, z0 + 0.02),
    Hatch(x1 - 0.95, z0 + 1.0),
    WashLine((x0 + 0.75, z0 - 0.1), (x1 - 0.05, z0 - 0.1), 1.5, [(0.05, 0.3, 1.0, LINEN), (0.39, 0.2, 0.72, WOOL), (0.66, 0.28, 0.92, (0.33, 0.25, 0.19))]),
    Bedrolls([(x0 + 0.52, z0 + 0.32, 0.06, WOOL), (x0 + 1.24, z0 + 0.3, -0.08, (0.30, 0.22, 0.17))]),
    Gangway((x0 + 0.05, 0.02, z0 + 1.55), (-8.1, 1.42, z0 + 1.55)),
]
#: 倉庫：吊桿、貨架，沒有人住
STORE = lambda x0, x1, z0, z1: [
    Beams([((x0 + x1) / 2 + 0.15, 0.55)], 0.72),
    Parapet("east", lambda k: 0.5 if k < 0.3 else 0.24 if k < 0.55 else 0),
    Hoist((x1 + 0.02, z1 - 0.35), (1.15, 0.1)),
    Shelf(x0 + 0.1, x1 - 0.25, z0 - 0.06, -1),
    Hatch(x0 + 1.05, z0 + 1.1, 1.15, 0.95),
]


def fit(fittings, box, high, kind):
    """這間屋頂上某一種材料的東西"""
    roof = Roof(box, high, kind)
    for f in fittings(*box):
        getattr(f, kind)(roof)
    return roof.mesh()
