"""第 23～25 層：封牆後面的斜坑、卸貨場、吊料道、火門前的岩台。

blender -b -P tools/world/build_haulway.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_haulway.py -- assets/models merge <暫存資料夾>
輸出 haulway.glb。尺寸要與 src/rules/walk/areas/haulway.ts 一致（test/passage.spec.ts 會對）。
卸貨場也是遭遇戰的場地：牆、頂板、卸貨台、軌道各自一件，戰鬥時只拿需要的。
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Matrix, Vector

from drift import WX, WZ, Drifts, Shoring, chalk, ease, ray
from hewn import apron, bedrock, join, stand
from masonry import at, courses, heap, quad, run
from smith import IRON, WORN, Smithy
from stonework import TOP, rock

#: (x0, x1, z0, z1)
ROOMS = {
    "ramp": (-5.3, -1.1, -12, 3),
    "hall": (-7, 7, -24.8, -12),
    "road": (-5.3, -1.1, -42, -24.8),
    "nook": (-1.1, 4.2, -35.6, -30.4),
    "brink": (-8.2, 1.8, -53, -42),
    # 走不到，只看得到：直橋的前半
    "beyond": (-5.7, -0.7, -65, -53),
}
#: 牆高
HIGH = {"ramp": 3.2, "hall": 4.3, "road": 3.3, "nook": 3.9, "brink": 5.4, "beyond": 5.2}
#: 每一段的地面高度，與規則的 Slope 一致
LEVEL = {
    "ramp": lambda x, z: 2 * ease(-1, -12, z),
    "hall": lambda x, z: 2,
    "road": lambda x, z: 2 + 0.8 * ease(-24.8, -30.4, z) + 0.8 * ease(-35.6, -42, z),
    "nook": lambda x, z: 2.8,
    "brink": lambda x, z: 3.6,
    "beyond": lambda x, z: 3.6,
}
H = HIGH
#: 卸貨場在世界的哪裡
HERE = (0, 2, -18.4)
#: 軌道的 x 與長度，和 arenas/freight.ts 一致
WEST, EAST = -3.2, 1.8
DOCK = (4.5, 7, -19.8, -15.4)
SIDES = {
    "hallN": [WZ(-24.8, -7.4, -5.3, 1, H["hall"]), WZ(-24.8, -1.1, 7.4, 1, H["hall"]), WZ(-24.8, -5.7, -0.7, 1, 1.5, 2.95)],
    "hallS": [WZ(-12, -7.4, -5.3, -1, H["hall"]), WZ(-12, -1.1, 7.4, -1, H["hall"]), WZ(-12, -5.7, -0.7, -1, 1.5, 2.95)],
    "hallE": [WX(7, -24.8, -12, -1, H["hall"])],
    "hallW": [WX(-7, -24.8, -12, 1, H["hall"])],
}
WALLS = {
    "ramp": [
        WX(-5.3, -12, 3.4, 1, H["ramp"]),
        WX(-1.1, -12, 3.4, -1, H["ramp"]),
        WZ(3.3, -5.7, -4.4, -1, H["ramp"]),
        WZ(3.3, -2, -0.7, -1, H["ramp"]),
        WZ(3.3, -4.6, -1.8, -1, 1.2, 2.3),
    ],
    **SIDES,
    "road": [
        WX(-5.3, -42, -24.8, 1, H["road"]),
        WX(-1.1, -30.4, -24.8, -1, H["road"]),
        WX(-1.1, -42, -35.6, -1, H["road"]),
        WX(-1.1, -36, -30, -1, 1.2, 2.75),
    ],
    "nook": [WZ(-35.6, -1.1, 4.2, 1, H["nook"]), WZ(-30.4, -1.1, 4.2, -1, H["nook"]), WX(4.2, -35.6, -30.4, -1, H["nook"])],
    "brink": [
        WX(-8.2, -53, -42, 1, H["brink"]),
        WX(1.8, -53, -42, -1, H["brink"]),
        WZ(-42, -8.6, -5.3, -1, H["brink"]),
        WZ(-42, -1.1, 2.2, -1, H["brink"]),
        WZ(-42, -5.7, -0.7, -1, 2.6, 2.95),
        WZ(-53, -8.6, -5.7, 1, H["brink"]),
        WZ(-53, -0.7, 2.2, 1, H["brink"]),
        WZ(-53, -6, -0.4, 1, 1.4, 4.2),
    ],
    "beyond": [WX(-5.7, -65, -53, 1, H["beyond"]), WX(-0.7, -65, -53, -1, H["beyond"])],
}
WAY = Drifts(ROOMS, HIGH, LEVEL, WALLS)


def side(name):
    """卸貨場的一面牆"""
    return WAY.settle(join("rock_" + name, WAY.faces(name)), "hall")


def lid(room):
    ob = WAY.lid(room)
    ob.name = ob.data.name = "roof_" + room
    return WAY.settle(ob, room)


def rocks(room):
    return WAY.rock(room, [*WAY.faces(room), WAY.lid(room)])


def cap():
    """沒挖過的岩體：只有戰鬥時從高處看下去才需要"""
    ob = bedrock("cap", ((-7.9, 7.9, -7.6, 30),), H["hall"], -8)
    ob.data.transform(Matrix.Translation((0, 18.4, 0)))
    return WAY.settle(ob, "hall")


def skirt():
    ob = apron("apron", ((-7, 7, -6.4, 6.4),), (-15, 15, -9, 17), 210)
    ob.data.transform(Matrix.Translation((0, 18.4, 0)))
    return WAY.settle(ob, "hall")


def dock():
    """卸貨台：方石砌的檯面與檯身，邊上一根磨圓的護木（在 wood_hall）"""
    x0, x1, z0, z1 = DOCK
    high = 1.2
    parts = [stand("front", courses(-(z1 - z0) / 2, (z1 - z0) / 2, high), at(x0 + 0.03, TOP - 0.02, (z0 + z1) / 2, -math.pi / 2), 1900, 0.06, 0.6)]
    for z, yaw in ((z1 - 0.03, 0), (z0 + 0.03, math.pi)):
        parts.append(stand("end", courses(-(x1 - x0) / 2, (x1 - x0) / 2, high), at((x0 + x1) / 2, TOP - 0.02, z, yaw), 1200, 0.06, 0.6))
    slabs, z = [], z0
    while z < z1 - 0.1:
        deep = min(random.uniform(0.7, 1.0), z1 - z)
        if z1 - z - deep < 0.45:
            deep = z1 - z
        x = x0
        while x < x1 - 0.1:
            wide = min(random.uniform(0.7, 1.3), x1 - x)
            if x1 - x - wide < 0.5:
                wide = x1 - x
            y = TOP + high + random.uniform(-0.012, 0.002)
            slabs.append((quad(x + 0.015, x + wide - 0.015, z + 0.015, z + deep - 0.015), y, y - 0.3))
            x += wide
        z += deep
    parts.append(rock("deck", slabs, (0, 0, 0), 0.06, 3000, 0.6))
    return WAY.settle(join("dock", parts), "hall")


def breach():
    """來的地方：砌死的牆被拆出一個洞，方石堆在洞邊"""
    dice, spots = random.Random(5), []
    for _ in range(46):
        s = dice.uniform(0.16, 0.42)
        x = dice.choice((dice.uniform(-5.2, -4.4), dice.uniform(-5.2, -4.4), dice.uniform(-1.9, -1.3)))
        spots.append((x, s * 0.25 + max(0, 0.9 - abs(x + 5) * 1.1) * dice.random(), dice.uniform(1.3, 3.1), s))
    return heap("seal", spots, 5200)


def wood(name, room, seed):
    return Smithy(name, LEVEL[room], seed)


def wood_ramp():
    k = wood("wood_ramp", "ramp", 3)
    for i, z in enumerate((-1.6, -5.0, -8.6, -11.7)):
        k.frame(-3.2, z, 1.88, 2.62, brace=(1, 0, -1, 0)[i])
    k.lagging(-5, -1.4, -5.0, -1.6, 2.94, 6)
    k.lagging(-5, -1.4, -11.7, -8.6, 2.94, 5)
    return k.done()


def wood_hall():
    """卸貨台的護木、擋木、角落的坑木：戰鬥時也在"""
    k = wood("wood_hall", "hall", 7)
    x0, _, z0, z1 = DOCK
    k.log((x0 - 0.02, 1.16, z0 - 0.05), (x0 - 0.02, 1.16, z1 + 0.05), 0.11, 1.2)
    for z in (z0 + 0.35, (z0 + z1) / 2 + 0.9, z1 - 0.35):
        k.log((x0 - 0.1, -0.05, z), (x0 - 0.1, 1.2, z), 0.1)
    # 軌道盡頭的擋木
    for x in (WEST, EAST):
        for z, s in ((-24.5, 1), (-12.35, -1)):
            if x == WEST:
                continue
            for d in (-0.5, 0.5):
                k.log((x + d, -0.1, z), (x + d, 0.72, z), 0.11)
                k.log((x + d, 0.6, z), (x + d, -0.02, z + 0), 0.05)
            k.log((x - 0.72, 0.58, z + 0.1 * s), (x + 0.72, 0.58, z + 0.1 * s), 0.13, 1.1)
    # 角落豎著的一捆坑木：運上來就沒有再用掉
    for i in range(7):
        k.log((6.3 - (i % 4) * 0.23, 0.02, -23.0 + (i // 4) * 0.25), (6.72 - (i % 4) * 0.13, 2.7 + 0.12 * (i % 3), -24.3 + (i // 4) * 0.2), 0.085, 1.1)
    return k.done()


def wood_beams():
    """柱子與橫樑：戰鬥從高處看，側牆會讓開，柱子不能自己留在那裡"""
    k = wood("wood_beams", "hall", 9)
    for z in (-14.6, -18.4, -22.2):
        k.log((-6.8, -0.1, z), (-6.75, 3.7, z), 0.17)
    for z in (-13.4, -22.2):
        k.log((6.8, -0.1, z), (6.75, 3.7, z), 0.17)
    for z in (-14.6, -18.4, -22.2):
        k.log((-6.9, 3.84, z), (6.9, 3.78, z), 0.2)
        for x, s in ((-6.7, 1), (6.7, -1)):
            k.log((x, 2.6, z), (x + s * 1.2, 3.72, z), 0.1, 0.9)
    return k.done()


def wood_road():
    k = wood("wood_road", "road", 12)
    for i, z in enumerate((-25.3, -29.6, -36.2, -39.4, -41.7)):
        k.frame(-3.2, z, 1.88, 2.66, brace=(0, 1, -1, 1, 0)[i])
    k.lagging(-5, -1.4, -29.6, -25.3, 2.98, 6)
    # 鉛牌掛在釘在牆上的長木條，一排一排
    for y in (0.75, 1.15, 1.55, 1.95):
        for z0, z1 in ((-29.2, -25.8), (-35.6, -30), (-39.1, -36.5), (-41.4, -39.7)):
            k.board((-5.1, y, z0), (-5.1, y + k.dice.uniform(-0.03, 0.03), z1), 0.11, 0.04, (0, 1, 0), 0.9)
    return k.done()


def wood_nook():
    """吊料架：把東西吊下去的，現在只剩空鉤"""
    k = wood("wood_nook", "nook", 15)
    for z in (-33.9, -32.1):
        k.log((3.75, -0.1, z), (3.3, 3.1, z), 0.13)
        k.log((2.4, -0.1, z), (3.2, 2.5, z), 0.1, 0.9)
    k.log((3.32, 3.1, -34.2), (3.32, 3.1, -31.8), 0.14)
    k.log((2.95, 1.0, -34.05), (2.95, 1.0, -31.95), 0.16, 1.2)
    for z in (-34.1, -31.9):
        for i in range(4):
            a = i / 4 * math.tau + 0.4
            k.board((2.95, 1.0, z), (2.95 + math.cos(a) * 0.52, 1.0 + math.sin(a) * 0.52, z), 0.07, 0.05, (0, 0, 1), 1.3)
    k.tube([k.p(3.2, 3.05 - 0.13 * i, -33 + 0.012 * math.sin(i)) for i in range(13)], 0.024, (0.4, 0.33, 0.22), 7, 0.2)
    for i in range(22):
        a = i * 0.9
        k.tube([k.p(2.95 + math.cos(a + j * 0.5) * 0.18, 1.0 + math.sin(a + j * 0.5) * 0.18, -33.5 + i * 0.045 + j * 0.0035) for j in range(14)], 0.022, (0.4, 0.33, 0.22), 6, 0.2)
    # 窗台高的石階邊，坐得下一個人
    k.board((-0.5, 0.42, -33.35), (0.85, 0.42, -33.35), 0.36, 0.09, (0, 0, 1), 1.25)
    for x in (-0.35, 0.7):
        k.log((x, -0.05, -33.35), (x, 0.4, -33.35), 0.1)
    return k.done()


def wood_brink():
    k = wood("wood_brink", "brink", 18)
    k.frame(-3.2, -42.5, 1.95, 2.8, brace=1)
    for z in (-46.2, -50.4):
        k.log((-8.0, -0.1, z), (-7.9, 4.6, z), 0.16)
        k.log((1.6, -0.1, z), (1.5, 4.6, z), 0.16)
    # 護欄：有人把它拆去頂門了，只剩幾根
    for x in (-7.4, -6.3, 0.6):
        k.log((x, -0.1, -52.6), (x + 0.03, 0.95, -52.6), 0.07)
    k.log((-7.6, 0.86, -52.58), (-6.1, 0.84, -52.62), 0.055)
    return k.done()


def track(name, room, x, z0, z1, seed):
    """坡上的軌道要一節一節貼著地"""
    k = wood(name, room, seed)
    k.track(x, z0, z1)
    return k.done()


def tracks_hall():
    k = wood("track_hall", "hall", 31)
    k.track(WEST, -24.8, -12)
    k.track(EAST, -24.2, -12.6)
    return k.done()


def iron():
    """兩座火盆：位置照 arenas/freight.ts 的 flames"""
    k = wood("iron_hall", "hall", 41)
    k.basket(-6, 0, -13.8)
    k.basket(4, 0, -24)
    return k.done()


def tags():
    """鉛牌：來過這裡的人一人一面，掛在釘子上。越靠近火門越密，到最後擠得疊在一起"""
    k, d = Smithy("tags_road", LEVEL["road"], 23), random.Random(23)
    for y in (0.75, 1.15, 1.55, 1.95):
        z = -25.9
        while z > -41.3:
            thick = ease(-25, -39, z)
            z -= d.uniform(0.11, 0.42) * (1 - 0.72 * thick) + 0.045
            if any(a < z < b for a, b in ((-30, -29.2), (-36.5, -35.6), (-39.7, -39.1))) or d.random() < 0.12:
                continue
            x = -5.045 + d.uniform(0, 0.02)
            drop, lean = d.uniform(0.07, 0.17), d.uniform(-0.3, 0.3)
            k.bolt(x - 0.02, y + 0.02, z, (1, 0, 0), 0.011)
            cz, cy = z + math.sin(lean) * drop, y - math.cos(lean) * drop
            for s in (-1, 1):
                k.tube([k.p(x + 0.012, y + 0.02, z), k.p(x + 0.014, (y + cy) / 2 + 0.02, (z + cz) / 2 + s * 0.012), k.p(x + 0.012, cy + 0.03, cz + s * 0.006)], 0.0032, (0.3, 0.25, 0.17), 5, 0.1, False)
            # 牌子：橢圓，邊緣磨薄；有的還亮，多數已經發黑
            r, tone = d.uniform(0.034, 0.048), d.uniform(0.35, 1) ** 1.6
            c = k.p(x + 0.012, cy - r * 0.8, cz)
            up, sidew = Vector((0, math.sin(lean) * -1, math.cos(lean))), Vector((0, math.cos(lean), math.sin(lean)))
            out = Vector((1, 0, 0))
            rows = [[c + (up * math.sin(a) * 1.25 + sidew * math.cos(a)) * r * q + out * h for a in [i / 14 * math.tau for i in range(14)]] for q, h in ((1, -0.004), (1.02, 0.003), (0.86, 0.007), (0.2, 0.0065))]
            col = [v * (0.45 + tone) for v in (0.2, 0.205, 0.225)]
            k.patch(rows, lambda r_, c_, p: [v * (1.5 if r_ == 1 else 0.85 + 0.3 * d.random()) for v in col], close=True)
            k.faces.append(tuple(range(len(k.verts) - 14, len(k.verts))))
    return k.done()


#: 石灰記號：進場的路標、吊料道孩子們的身高線、岩台上最後一條
MARKS = [
    ("ramp", -3.2, 1.4, -6.8, (1, 0), 1, "sign", 1.0),
    ("nook", 1.4, 0.0, -33.4, (0, 1), 1, "tall", 1.0),
    ("brink", -5, 1.4, -45.0, (-1, 0), 1, "sign", 0.9),
]


def draw(stroke, kind, k):
    if kind == "sign":
        stroke((0, 0.36 * k), (0, -0.36 * k), 0.022)
        stroke((-0.34 * k, -0.34 * k), (-0.02, 0.16 * k), 0.021)
        stroke((0.1 * k, 0.02), (0.36 * k, 0.02), 0.018, 9)
        stroke((0.27 * k, 0.1 * k), (0.37 * k, 0.02), 0.015, 7)
    else:
        # 一家一直條，孩子每次長高就多一橫；都停在差不多的高度
        for i, marks in enumerate(((0.82, 0.88, 0.93, 0.97), (0.62, 0.7, 0.76), (1.05, 1.1, 1.13), (0.5, 0.58))):
            x = -0.9 + i * 0.6
            stroke((x, 0.4), (x + 0.01, marks[-1] + 0.12), 0.008, 14)
            for m in marks:
                stroke((x - 0.1, m), (x + 0.12, m + 0.012), 0.013, 7)


def crumbs():
    dice, spots = random.Random(8), []
    rows = [("ramp", -5.0, -1, -5.0, -11.6, 16), ("ramp", -1.4, -1, -1.4, -11.6, 15), ("hall", -6.7, -24, -6.7, -15, 12), ("hall", -0.6, -24.5, 3.2, -24.5, 8), ("hall", 6.7, -23, 6.7, -20.4, 6), ("road", -1.4, -25.2, -1.4, -30, 10), ("road", -1.4, -36, -1.4, -41.6, 10), ("nook", -0.8, -35.3, 0, -35.3, 4), ("nook", 0.2, -30.7, 3.8, -30.7, 8), ("brink", -7.9, -52, -7.9, -42.5, 16), ("brink", 1.5, -52, 1.5, -47, 10), ("brink", -7.8, -42.4, -5.8, -42.4, 7)]
    for room, x0, z0, x1, z1, n in rows:
        for _ in range(n):
            t, s = dice.random(), dice.uniform(0.08, 0.3)
            x, z = x0 + (x1 - x0) * t + dice.uniform(-0.12, 0.12), z0 + (z1 - z0) * t + dice.uniform(-0.12, 0.12)
            spots.append((x, LEVEL[room](x, z) + s * 0.2, z, s))
    # 岩台右側塌下來的一堆
    for _ in range(22):
        s = dice.uniform(0.25, 0.7)
        x = dice.uniform(0.8, 1.8)
        spots.append((x, 3.6 + s * 0.25 + (x - 0.8) * 0.7 * dice.random(), dice.uniform(-45.9, -43.7), s))
    ob = heap("crumbs", spots, 9000)
    for c in ob.data.color_attributes["Color"].data:
        r, g, b, a = c.color
        c.color = (r, g, min(b, 0.12), a)
    return ob


def felled():
    """石衛倒下之後：一堆灰漿還黏著的石塊。戰鬥打贏了才看得到"""
    dice, spots = random.Random(12), []
    for cx, cz in ((-1.1, -21.6), (2.9, -19.0)):
        for i in range(17):
            a, r = i * 2.4, 0.62 * math.sqrt((i + 0.5) / 17)
            s = dice.uniform(0.18, 0.46)
            spots.append((cx + math.cos(a) * r, 2 + s * 0.3 + (0.62 - r) * 0.5 * dice.random(), cz + math.sin(a) * r, s))
    return heap("felled", spots, 3600)


args = sys.argv[sys.argv.index("--") + 1 :]
OPEN = [r for r in ROOMS if r != "hall"]
PARTS = {
    **{"rock_" + r: lambda r=r: rocks(r) for r in OPEN},
    **{"rock_" + s: lambda s=s: side(s) for s in SIDES},
    "roof_hall": lambda: lid("hall"),
    **{"floor_" + r: lambda r=r: WAY.floor(r) for r in ROOMS},
    **{n: globals()[n] for n in ("wood_ramp", "wood_hall", "wood_beams", "wood_road", "wood_nook", "wood_brink")},
    "track_hall": tracks_hall,
    "track_ramp": lambda: track("track_ramp", "ramp", WEST, -12, 1.0, 32),
    "track_road": lambda: track("track_road", "road", WEST, -42, -24.8, 33),
    "track_brink": lambda: track("track_brink", "brink", WEST, -53, -42, 34),
    "track_beyond": lambda: track("track_beyond", "beyond", WEST, -65, -53, 35),
    "iron_hall": iron,
    "tags_road": tags,
    "dock": dock,
    "cap": cap,
    "apron": skirt,
    "seal": breach,
    "felled": felled,
    "crumbs": crumbs,
    "lime": lambda: chalk(args[0], LEVEL, MARKS, draw, 12),
}

if __name__ == "__main__":
    run(PARTS, args, "haulway.glb")
