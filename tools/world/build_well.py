"""第 26～30 層門後的豎井：鐵板平台、掛在弦上的板橋與吊籃、西側的岩棚、四面井壁、貫穿整座塔的主弦。

blender -b -P tools/world/build_well.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_well.py -- assets/models merge <暫存資料夾>
輸出 well.glb，座標就是戰場的座標。地塊尺寸要與 src/rules/arenas/well.ts 一致；弦的兩端與畫面共用 client/set/wellStrings.json。
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector, noise

from drift import WX, Drifts
from hewn import hewn, join, stand
from masonry import at, courses, run
from smith import IRON, WORN, Smithy
from stonework import TOP, rock  # noqa: F401
from timber import WOOD

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../client/set/wellStrings.json")) as f:
    STRINGS = json.load(f)

#: (x0, x1, z0, z1)
SOUTH, STEP, NORTH = (-7, 4.4, 3, 6.8), (4.4, 7, 3, 4.2), (-7, 7, -6.8, -3.6)
LEDGE, MIDDLE, EAST = (-7, -4.8, -3.6, 3), (-1.5, 1.5, -3.6, 3), (4.4, 7, -3.6, 3)
PERCH, PERCH_Y = (4.4, 7, 4.2, 6.8), 1.3
#: 井壁：西邊貼著岩棚，北邊退開，讓主弦從平台後面通過
WEST_AT, EAST_AT, NORTH_AT, SOUTH_AT = -7.35, 8.5, -9.6, 10.9
DEEP, HIGH = -10, 18
#: 光從東牆這道長縫掃進來：中心 z、半寬、從多高到多高
SLIT = (-2.2, 0.62, 3.4, 9.6)
STEEL, RUST = (0.135, 0.145, 0.16), (0.105, 0.07, 0.05)
BRASS = (0.33, 0.205, 0.066)
WIRE = (0.2, 0.2, 0.21)


def high_at(name, z=None, x=None):
    """弦在這裡離地多高"""
    a, b = STRINGS[name]["from"], STRINGS[name]["to"]
    t = (z - a[2]) / (b[2] - a[2]) if z is not None else (x - a[0]) / (b[0] - a[0])
    return a[1] + (b[1] - a[1]) * t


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


def flat(x, z):
    return 0


def kit(name, seed):
    return Ironwork(name, flat, seed)


def deck(name, rect, seed, walls=()):
    """鐵板平台：底下的樑插進井壁，斜撐頂住。walls：(哪一側的牆, 牆在哪)"""
    t = kit(name, seed)
    x0, x1, z0, z1 = rect
    t.plating(rect)
    y = TOP - 0.06
    for z in (z0 + 0.14, z1 - 0.14):
        t.girder((x0 + 0.02, y, z), (x1 - 0.02, y, z))
    n = max(2, round((x1 - x0) / 2.4))
    for i in range(n + 1):
        x = x0 + 0.12 + (x1 - x0 - 0.24) * i / n
        t.girder((x, y - 0.02, z0), (x, y - 0.02, z1), 0.2)
    for side, far in walls:
        for i in range(n + 1):
            if side in "NS":
                x, z = x0 + 0.12 + (x1 - x0 - 0.24) * i / n, z0 if side == "N" else z1
                t.girder((x, y, z), (x, y, far))
                t.bar((x, y - 0.25, z + (0.5 if side == "N" else -0.5)), (x, y - 1.9, far), 0.12, 0.09, (1, 0, 0), IRON, 10)
        if side in "EW":
            for z in (z0 + 0.14, z1 - 0.14):
                x = x0 if side == "W" else x1
                t.girder((x, y, z), (far, y, z))
                t.bar((x + (0.9 if side == "W" else -0.9), y - 0.25, z), (far, y - 1.9, z), 0.12, 0.09, (0, 0, 1), IRON, 10)
    return t


def floor_south():
    return deck("floor_south", SOUTH, 3, (("S", SOUTH_AT), ("W", WEST_AT))).done()


def floor_north():
    return deck("floor_north", NORTH, 5, (("N", NORTH_AT), ("W", WEST_AT), ("E", EAST_AT))).done()


def floor_step():
    return deck("floor_step", STEP, 8, (("E", EAST_AT),)).done()


def rails():
    """平台靠牆那一側的欄杆：鐵柱與兩道垂著的鋼索"""
    t = kit("rails", 11)
    for z, x0, x1, n in ((NORTH[2] + 0.1, -6.8, 6.8, 7), (SOUTH[3] - 0.1, -6.8, 4.2, 6)):
        posts = [x0 + (x1 - x0) * i / n for i in range(n + 1)]
        for x in posts:
            t.bar((x, TOP - 0.05, z), (x + t.dice.uniform(-0.03, 0.03), TOP + 1.02, z + t.dice.uniform(-0.03, 0.03)), 0.06, 0.06, (1, 0, 0), IRON, 6)
            t.sleeve(x, TOP + 1.0, z, 0.05, 0.1)
        for a, b in zip(posts, posts[1:]):
            for h, sag in ((0.98, 0.09), (0.55, 0.13)):
                t.rope([(a + (b - a) * k / 10, TOP + h - sag * (1 - (k / 5 - 1) ** 2), z) for k in range(11)], 0.014, seg=5)
    return t.done()


def hangers(t, name, spots, half, along):
    """吊桿：從弦上的黃銅吊鞋分兩邊下來，扣在地塊的外緣"""
    x0, _, z0 = STRINGS[name]["from"]
    for s in spots:
        top = high_at(name, z=s) if along == "z" else high_at(name, x=s)
        hook = (x0, top, s) if along == "z" else (s, top, z0)
        way = (0, 0, 1) if along == "z" else (1, 0, 0)
        a = tuple(c - 0.17 * w for c, w in zip(hook, way))
        b = tuple(c + 0.17 * w for c, w in zip(hook, way))
        t.bar(a, b, 0.13, 0.13, (0, 1, 0), BRASS, 5)
        t.bar((hook[0], hook[1] - 0.16, hook[2]), (hook[0], hook[1] - 0.02, hook[2]), 0.09, 0.05, way, IRON, 3)
        for low in half(s):
            t.bar((hook[0], hook[1] - 0.14, hook[2]), low, 0.045, 0.022, way, WORN, 12)
            t.bolt(low[0], low[1], low[2], (0, 1, 0), 0.04)


def bridge(name, string, rect, seed):
    """掛在弦上的板橋：兩條槽鐵夾著木踏板"""
    t = kit(name, seed)
    x0, x1, z0, z1 = rect
    d = t.dice
    n = round((z1 - z0) / 0.31)
    for i in range(n):
        z = z0 + (z1 - z0) * (i + 0.5) / n
        lift = d.uniform(-0.012, 0.006)
        t.board((x0 + 0.05, TOP + lift - 0.03, z), (x1 - 0.05, TOP + lift - 0.03, z + d.uniform(-0.015, 0.015)), 0.285, 0.07, (0, 0, 1), d.uniform(1.25, 1.7))
    for x in (x0 + 0.05, x1 - 0.05):
        t.girder((x, TOP + 0.07, z0 + 0.03), (x, TOP + 0.07, z1 - 0.03), 0.24)
    for i in range(4):
        z = z0 + 0.4 + (z1 - z0 - 0.8) * i / 3
        t.girder((x0, TOP - 0.1, z), (x1, TOP - 0.1, z), 0.16)
    x = STRINGS[string]["from"][0]
    spots = [z0 + 0.35 + (z1 - z0 - 0.7) * i / 3 for i in range(4)]
    hangers(t, string, spots, lambda s: [(x0 + 0.05, TOP + 0.07, s), (x1 - 0.05, TOP + 0.07, s)], "z")
    return t.done()


def basket():
    """吊籃：木底、鐵框、三面矮欄，掛在橫的那條弦上"""
    t = kit("hung_perch", 21)
    x0, x1, z0, z1 = PERCH
    y, d = TOP + PERCH_Y, t.dice
    n = round((x1 - x0) / 0.3)
    for i in range(n):
        x = x0 + (x1 - x0) * (i + 0.5) / n
        lift = d.uniform(-0.012, 0.006)
        t.board((x, y + lift - 0.03, z0 + 0.05), (x + d.uniform(-0.01, 0.01), y + lift - 0.03, z1 - 0.05), 0.27, 0.07, (1, 0, 0), d.uniform(1.25, 1.7))
    for a, b in (((x0, z0), (x1, z0)), ((x0, z1), (x1, z1)), ((x0, z0), (x0, z1)), ((x1, z0), (x1, z1))):
        t.girder((a[0], y + 0.04, a[1]), (b[0], y + 0.04, b[1]), 0.24)
    for x in (x0 + 0.8, x1 - 0.8):
        t.girder((x, y - 0.1, z0), (x, y - 0.1, z1), 0.16)
    # 東、北、南三面的矮欄；西面是梯子
    for a, b in (((x1, z0), (x1, z1)), ((x0, z0), (x1, z0)), ((x0 + 1.3, z1), (x1, z1))):
        k = 4
        for i in range(k + 1):
            x, z = (p + (q - p) * i / k for p, q in zip(a, b))
            t.bar((x, y, z), (x, y + 0.5, z), 0.045, 0.045, (1, 0, 0), IRON, 4)
        t.bar((a[0], y + 0.5, a[1]), (b[0], y + 0.5, b[1]), 0.06, 0.04, (0, 1, 0), WORN, 8)
    hangers(t, "cross", (4.7, 6.7), lambda s: [(s, y + 0.05, z0), (s, y + 0.05, z1)], "x")
    return t.done()


def cutter(name):
    """繃弦的鐵樁：樁腳鎖在地上，頂端的黃銅夾子咬住弦。插銷一拔，弦就飛了"""
    x, z = STRINGS[name]["cut"]
    along = "x" if name == "cross" else "z"
    top = high_at(name, x=x) if along == "x" else high_at(name, z=z)
    # 站在弦的旁邊一點，樁子才不擋住中線
    ox, oz = (0, 0.62) if along == "x" else (0.62, 0)
    t = kit("post_" + name, 30 + len(name))
    px, pz = x + ox, z + oz
    t.bar((px - 0.22, TOP + 0.02, pz), (px + 0.22, TOP + 0.02, pz), 0.44, 0.05, (0, 0, 1), IRON, 5)
    for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        t.bolt(px + a * 0.16, TOP + 0.045, pz + b * 0.16, (0, 1, 0), 0.03)
        t.bar((px + a * 0.17, TOP + 0.03, pz + b * 0.17), (px, TOP + 0.62, pz), 0.05, 0.03, (a, 0, -b), IRON, 5)
    t.bar((px, TOP, pz), (px, top - 0.1, pz), 0.11, 0.11, (1, 0, 0), IRON, 16)
    for h in (0.72, 1.7):
        t.sleeve(px, TOP + h, pz, 0.085, 0.16)
    # 夾子：從樁頂伸到弦上
    t.bar((px, top - 0.1, pz), (x, top - 0.1, z), 0.1, 0.09, (0, 1, 0), BRASS, 4)
    way = (1, 0, 0) if along == "x" else (0, 0, 1)
    for up in (-0.075, 0.075):
        t.bar(tuple(c - 0.15 * w for c, w in zip((x, top + up, z), way)), tuple(c + 0.15 * w for c, w in zip((x, top + up, z), way)), 0.13, 0.06, tuple(1 - w if i != 1 else 0 for i, w in enumerate(way)), BRASS, 4)
    return t.done()


def pin(name):
    """插銷與拉桿：割弦時飛出去的就是這一件"""
    x, z = STRINGS[name]["cut"]
    ox, oz = (0, 0.62) if name == "cross" else (0.62, 0)
    t = kit("pin_" + name, 41)
    px, pz = x + ox, z + oz
    sx, sz = (1, 0) if name == "cross" else (0, 1)
    t.bar((px - sx * 0.2, TOP + 1.12, pz - sz * 0.2), (px + sx * 0.16, TOP + 1.12, pz + sz * 0.16), 0.055, 0.055, (0, 1, 0), WORN, 5)
    t.bar((px + sx * 0.14, TOP + 1.12, pz + sz * 0.14), (px + sx * 0.5, TOP + 1.42, pz + sz * 0.5), 0.05, 0.04, (0, 1, 0), BRASS, 8)
    t.ring((px + sx * 0.55, TOP + 1.46, pz + sz * 0.55), (sz, 0, sx), 0.055, 0.03, 0.022, BRASS, 14)
    return t.done()


def anchors():
    """弦的兩端：鎖在井壁上的鐵座與黃銅繫頭；東弦的南端是一根獨立的鐵柱"""
    t = kit("anchors", 52)
    for name, s in STRINGS.items():
        for q, toward in ((s["from"], 1), (s["to"], -1)):
            way = (1, 0, 0) if name == "cross" else (0, 0, 1)
            if name == "east" and toward < 0:
                x, y, z = q
                t.bar((x, TOP, z + 0.12), (x, y + 0.12, z + 0.12), 0.16, 0.14, (1, 0, 0), IRON, 14)
                t.bar((x, TOP + 0.02, z - 0.1), (x, TOP + 0.02, z + 0.1), 0.5, 0.05, (1, 0, 0), IRON, 3)
                t.bar((x, y - 0.1, z + 0.12), (EAST_AT, y - 1.3, z + 0.12), 0.1, 0.07, (0, 0, 1), IRON, 10)
                t.sleeve(x, y + 0.02, z + 0.12, 0.13, 0.26)
                continue
            back = tuple(c - toward * 0.36 * w for c, w in zip(q, way))
            up = (0, 1, 0)
            t.bar(back, tuple(c - toward * 0.2 * w for c, w in zip(q, way)), 0.72, 0.62, up, IRON, 4)
            t.bar(tuple(c - toward * 0.2 * w for c, w in zip(q, way)), tuple(c + toward * 0.1 * w for c, w in zip(q, way)), 0.26, 0.26, up, BRASS, 5)
            t.ring(q, way, 0.13, 0.12, 0.05, BRASS, 18)
            sx, sz = (0, 1) if name == "cross" else (1, 0)
            for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
                f = tuple(c - toward * 0.19 * w for c, w in zip(q, way))
                t.bolt(f[0] + sx * a * 0.23, f[1] + b * 0.27, f[2] + sz * a * 0.23, tuple(toward * w for w in way), 0.045)
    return t.done()


def pan():
    """平台角落的小火盆，位置同 well.ts 的 flames"""
    t = kit("pan", 91)
    t.basket(-4.2, TOP, 6.2, 0.22, 0.46)
    return t.done()


#: 主弦：(x, z, 半徑)
MAINS = [(-3.5, -8.35, 0.3), (-2.72, -8.5, 0.16), (2.9, -8.3, 0.36), (3.75, -8.5, 0.2), (2.2, -8.55, 0.13)]


def mains():
    """貫穿整座塔的主弦：三百年前斷了兩道，剩下的還繃著。從井底直通上去"""
    t = kit("mains", 61)
    for x, z, r in MAINS:
        n = 260
        t.rope([(x, DEEP + (HIGH + 1 - DEEP) * i / n, z) for i in range(n + 1)], r, (0.15, 0.14, 0.13), r * 2.6, 28, 7)
        for y in (-6.2, -2.4, 1.6, 5.6, 9.6, 13.6):
            t.sleeve(x, y + r, z, r * 1.22, 0.42 + r * 0.5)
    # 扶正主弦的鐵架：從北牆伸出來，每隔幾公尺一道
    for y in (-2.4, 1.6, 5.6, 9.6, 13.6):
        for x0, x1 in ((-4.5, -2.1), (1.5, 4.6)):
            for dz in (0.42, -0.42):
                t.girder((x0, y, -8.4 + dz), (x1, y, -8.4 + dz), 0.18)
            for x in (x0, x1):
                t.girder((x, y, NORTH_AT), (x, y, -7.9), 0.18)
    return t.done()


def pipes():
    """東牆與北牆上的黃銅導管，用鐵箍扣在牆上；人的痕跡是纏在接縫上的布"""
    t = kit("pipes", 71)
    e, n = EAST_AT - 0.24, NORTH_AT + 0.24
    runs = [
        ([(e, DEEP, 1.2), (e, HIGH, 1.2)], 0.13),
        ([(e, DEEP, 1.62), (e, HIGH, 1.62)], 0.085),
        ([(e, DEEP, 2.0), (e, 2.6, 2.0), (e, 2.85, 2.25), (e, 2.85, 6.2), (e, 3.1, 6.45), (e, HIGH, 6.45)], 0.1),
        ([(e, DEEP, -6.4), (e, HIGH, -6.4)], 0.16),
        ([(e, DEEP, -5.9), (e, HIGH, -5.9)], 0.08),
        ([(6.9, DEEP, n), (6.9, HIGH, n)], 0.15),
        ([(7.35, DEEP, n), (7.35, HIGH, n)], 0.09),
        ([(-1.2, DEEP, n), (-1.2, 6.4, n), (-0.95, 6.7, n), (1.0, 6.7, n), (1.25, 7.0, n), (1.25, HIGH, n)], 0.12),
        ([(-0.8, DEEP, n), (-0.8, 5.9, n), (-0.55, 6.2, n), (1.4, 6.2, n), (1.65, 6.5, n), (1.65, HIGH, n)], 0.075),
    ]
    for points, r in runs:
        t.pipe(points, r)
        for a, b in zip(points, points[1:]):
            tall = b[1] - a[1]
            if tall < 1.5:
                continue
            for i in range(int(tall / 1.9)):
                y = a[1] + 0.8 + i * 1.9 + t.dice.uniform(-0.15, 0.15)
                x, z = a[0], a[2]
                t.sleeve(x, y, z, r * 1.02, 0.24, [c * 0.8 for c in BRASS])
                if i % 2:
                    out = (0.2, 0) if x == e else (0, -0.2)
                    t.bar((x, y + 0.5, z), (x + out[0] * 1.6, y + 0.5, z + out[1] * 1.6), 0.09, r * 2.3, (0, 1, 0), IRON, 3)
    return t.done()


def ribs():
    """箍著井壁的一圈鐵樑：人後來加的，不讓石頭往裡擠"""
    t = kit("ribs", 81)
    w, e, n = WEST_AT + 0.25, EAST_AT - 0.12, NORTH_AT + 0.12
    for y in (4.9, 10.2):
        t.girder((w, y, n), (e, y, n), 0.42, [c * 1.2 for c in IRON])
        t.girder((e, y, n), (e, y, SOUTH_AT), 0.42, [c * 1.2 for c in IRON])
        for i in range(9):
            x = w + (e - w) * (i + 0.5) / 9
            t.bolt(x, y - 0.2, n + 0.08, (0, 0, 1), 0.06)
    # 頂住左右兩面牆的粗木：在平台底下，斜而粗
    for z, y in ((-5.2, -2.2), (0.2, -3.3), (5.0, -2.4)):
        t.log((WEST_AT, y, z), (EAST_AT, y - 0.35, z + 0.3), 0.21, 1.5)
        t.log((WEST_AT, y - 2.2, z + 0.1), (-3.4, y - 0.15, z + 0.12), 0.15, 1.3)
        t.log((EAST_AT, y - 2.5, z + 0.2), (4.2, y - 0.4, z + 0.26), 0.15, 1.3)
    return t.done()


WAY = Drifts({"ledge": (LEDGE[0], LEDGE[1], LEDGE[2], LEDGE[3])}, {"ledge": 6}, {"ledge": lambda x, z: TOP}, {}, {"ledge": (13, 2600)})


def rock_west():
    """西側是沒砌過的岩盤，岩棚從它身上長出來，底下一路往井裡退"""
    tall = HIGH - TOP
    parts = [
        stand("up", hewn(20.8, tall), at(WEST_AT, TOP - 0.12, 0.7, math.pi / 2), 8500, 0.19),
        stand("down", hewn(20.8, TOP - DEEP), at(WEST_AT - 0.25, DEEP, 0.7, math.pi / 2), 4200, 0.19),
        stand("lip", hewn(6.8, 3.4), at(LEDGE[1] - 0.12, TOP - 3.5, -0.3, math.pi / 2), 2600, 0.12),
        stand("lipN", hewn(2.5, 3.4), at(-6.1, TOP - 3.5, LEDGE[2] + 0.1, math.pi), 900, 0.12),
        stand("lipS", hewn(2.5, 3.4), at(-6.1, TOP - 3.5, LEDGE[3] - 0.1, 0), 900, 0.12),
    ]
    return join("wall_W", parts)


def masonry_wall(name, x0, x1, place, tris, hole=None):
    """砌起來的井壁，做法與風井相同；hole：高度 → 開口的半寬"""
    return stand(name, courses(x0, x1, HIGH - DEEP, hole), place, tris, 0.19, 0.85)


def slit(y):
    y += DEEP
    z, half, low, top = SLIT
    if not low < y < top:
        return 0
    return half * min(1, (top - y) / 0.9 + 0.35)


PARTS = {
    "floor_south": floor_south,
    "floor_north": floor_north,
    "floor_step": floor_step,
    "floor_ledge": lambda: WAY.floor("ledge"),
    "hung_middle": lambda: bridge("hung_middle", "mid", MIDDLE, 13),
    "hung_east": lambda: bridge("hung_east", "east", EAST, 17),
    "hung_perch": basket,
    "rails": rails,
    **{"post_" + n: lambda n=n: cutter(n) for n in STRINGS},
    **{"pin_" + n: lambda n=n: pin(n) for n in STRINGS},
    "anchors": anchors,
    "pan": pan,
    "mains": mains,
    "pipes": pipes,
    "ribs": ribs,
    "wall_W": rock_west,
    "wall_N": lambda: masonry_wall("wall_N", -8.2, 8.9, at(0, DEEP, NORTH_AT), 8000),
    "wall_S": lambda: masonry_wall("wall_S", -8.9, 8.2, at(0, DEEP, SOUTH_AT, math.pi), 5200),
    "wall_E": lambda: masonry_wall("wall_E", -7.8, 13.4, at(EAST_AT, DEEP, SLIT[0], -math.pi / 2), 8500, slit),
}

if __name__ == "__main__":
    run(PARTS, sys.argv[sys.argv.index("--") + 1 :], "well.glb")
