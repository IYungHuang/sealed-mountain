"""第 5 層與第 6 層之間的路：山門背後、坑木通道、岔路、盡頭的小洞、礦工的飯廳、石階。

blender -b -P tools/world/build_passage.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_passage.py -- assets/models merge <暫存資料夾>
輸出 passage.glb。尺寸要與 src/rules/walk/areas/passage.ts 一致（test/passage.spec.ts 會對）。
每一段三件：floor_（踩的地）、rock_（岩壁與頂板）、wood_（坑木）；lime_ 是石灰記號。
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from drift import HALF, WX, WZ, Drifts, Shoring, chalk, ease
from hewn import stand
from masonry import at, heap, quad, run, wall
from stonework import TOP, rock

ROPE = (0.3, 0.25, 0.18)
#: (x0, x1, z0, z1)
ROOMS = {
    "gate": (-4, 4, -7, 3),
    "drift": (-2.2, 2.2, -24.6, -7),
    "fork": (-2.2, 2.2, -28.8, -24.6),
    "spur": (2.2, 8.6, -28.8, -24.6),
    "pocket": (8.6, 12.4, -30.4, -24.6),
    "bend": (-8.6, -2.2, -28.8, -24.6),
    "mess": (-19, -8.6, -33, -21.6),
    "stairs": (-16.8, -12.8, -41, -33),
    "landing": (-17.6, -12, -47, -41),
    # 走不到，只看得到
    "beyond": (-20, -9.6, -56, -47),
}
#: 牆高；門後的石室跟山門一樣高
HIGH = {"gate": 10.8, "drift": 3.15, "fork": 3.4, "spur": 2.95, "pocket": 2.9, "bend": 3.1, "mess": 4.4, "stairs": 3.5, "landing": 4.6, "beyond": 5.2}
STEPS = 17


#: 每一段的地面高度，與規則的 Slope 一致
LEVEL = {
    "gate": lambda x, z: 0,
    "drift": lambda x, z: 1.5 * ease(-7, -24.6, z),
    "fork": lambda x, z: 1.5,
    "spur": lambda x, z: 1.5 - 0.7 * ease(2.2, 8.6, x),
    "pocket": lambda x, z: 0.8,
    "bend": lambda x, z: 1.5 + 0.6 * ease(-2.2, -8.6, x),
    "mess": lambda x, z: 2.1,
    "stairs": lambda x, z: 2.1 + 2.9 * ease(-33, -41, z),
    "landing": lambda x, z: 5,
    "beyond": lambda x, z: 5,
}


H = HIGH
WALLS = {
    "gate": [WX(-4, -7, 3.6, 1, 10.8), WX(4, -7, 3.6, -1, 10.8), WZ(-7, -4, -2.2, 1, 10.8), WZ(-7, 2.2, 4, 1, 10.8), WZ(-7, -2.5, 2.5, 1, 7.7, 3.1)],
    "drift": [WX(-2.2, -24.6, -7, 1, H["drift"]), WX(2.2, -24.6, -7, -1, H["drift"])],
    "fork": [WZ(-28.8, -2.6, 2.6, 1, H["fork"])],
    "spur": [WZ(-28.8, 2.2, 8.6, 1, H["spur"]), WZ(-24.6, 2.2, 8.6, -1, H["spur"])],
    "pocket": [WX(8.6, -30.4, -28.8, 1, H["pocket"]), WX(12.4, -30.4, -24.6, -1, H["pocket"]), WZ(-30.4, 8.6, 12.4, 1, H["pocket"]), WZ(-24.6, 8.4, 12.4, -1, H["pocket"])],
    "bend": [WZ(-28.8, -8.6, -2.2, 1, H["bend"]), WZ(-24.6, -8.6, -2.2, -1, H["bend"])],
    "mess": [
        WX(-8.6, -33, -28.8, -1, H["mess"]),
        WX(-8.6, -24.6, -21.6, -1, H["mess"]),
        WX(-8.6, -29, -24.4, -1, 1.4, 3.0),
        WZ(-33, -19, -16.8, 1, H["mess"]),
        WZ(-33, -12.8, -8.6, 1, H["mess"]),
        WZ(-33, -17, -12.6, 1, 1.1, 3.4),
        WX(-19, -33, -21.6, 1, H["mess"]),
        WZ(-21.6, -19, -8.6, -1, H["mess"]),
    ],
    "stairs": [WX(-16.8, -41, -33, 1, H["stairs"]), WX(-12.8, -41, -33, -1, H["stairs"])],
    "landing": [
        WX(-17.6, -47, -41, 1, H["landing"]),
        WX(-12, -47, -41, -1, H["landing"]),
        WZ(-41, -17.6, -16.8, -1, H["landing"]),
        WZ(-41, -12.8, -12, -1, H["landing"]),
        WZ(-41, -17, -12.6, -1, 1.2, 3.4),
    ],
    "beyond": [WZ(-47, -20, -16.6, -1, 5.2), WZ(-47, -13, -9.6, -1, 5.2), WZ(-56, -20, -9.6, 1, 5.2)],
}
#: 封死的門：飯廳西牆上，寬 1.9、高 2.3
SEAL = (-19, -28.2, 1.0, 2.35)


WAY = Drifts(ROOMS, HIGH, LEVEL, WALLS, {"beyond": (26, 1800)})


def doorway(x, z, u, y):
    """封死的門：門洞那幾塊不砌。牆朝 +x，橫向 u 往 -z 走"""
    return x == SEAL[0] and abs(u - (z - SEAL[1])) < SEAL[2] and y < SEAL[3]


def rocks(room):
    parts = WAY.faces(room, doorway if room == "mess" else None)
    if room == "gate":
        # 門那一面：石牆圍著石拱，門洞裡是會動的門板
        parts.append(wall("south", -4.5, 4.5, 11.2, 9000, at(0, TOP - 0.12, 3.35, math.pi), lambda y: math.sqrt(max(0, 3.05**2 - max(0, y - 6.5) ** 2))))
    else:
        parts.append(WAY.lid(room))
    return WAY.rock(room, parts)


def sealed():
    """後來砌上去封門的石塊：方正、小塊、有灰縫，跟鑿出來的岩面分得出來"""
    x, z, half, high = SEAL
    stones, y = [], 0.0
    while y < high + 0.15:
        tall = random.uniform(0.26, 0.36)
        u = -half - random.uniform(0.2, 0.5)
        while u < half + 0.2:
            w = random.uniform(0.38, 0.7)
            stones.append((quad(u + 0.022, u + w - 0.022, y + 0.022, y + tall - 0.022), random.choice((0, 0.02, 0.05, -0.03)), -0.4))
            u += w
        y += tall
    ob = stand("seal", stones, at(x + 0.02, TOP - 0.1, z, HALF), 5200, 0.045, 0.45)
    return WAY.settle(ob, "mess")


def floors(room):
    x0, x1, z0, z1 = ROOMS[room]
    if room == "stairs":
        stones, deep = [], (z1 - z0) / STEPS
        for i in range(STEPS):
            b = z1 - i * deep
            x = x0 - 0.2
            while x < x1 + 0.2:
                w = min(random.uniform(0.9, 1.9), x1 + 0.2 - x)
                if x1 + 0.2 - x - w < 0.5:
                    w = x1 + 0.2 - x
                y = TOP + 2.1 + 2.9 * (i + 0.5) / STEPS + random.uniform(-0.012, 0.006)
                stones.append((quad(x + 0.012, x + w - 0.012, b - deep - 0.05, b - 0.01), y, y - 0.8))
                x += w
        ob = rock("floor_stairs", stones, (0, 0, 0), 0.07, 9000, 0.6)
        for v in ob.data.vertices:
            v.co.z -= TOP
        return ob
    return WAY.floor(room)


def wood_gate():
    """門旁兩排掛名牌的木架：鉤子由畫面端掛上去，全是空的"""
    k = Shoring("wood_gate", LEVEL["gate"], 2)
    for s in (-1, 1):
        for z in (-4.5, -2.6, -0.7):
            k.log((s * 3.72, -0.1, z), (s * 3.76, 2.35, z), 0.075)
        for y in (0.95, 1.45, 1.95):
            k.board((s * 3.62, y, -4.75), (s * 3.62, y + k.dice.uniform(-0.03, 0.03), -0.45), 0.17, 0.05, (0, 1, 0), 1.1)
    return k.done()


def wood_drift():
    k = Shoring("wood_drift", LEVEL["drift"], 3)
    zs = [-8.4, -11.6, -14.6, -17.8, -20.8, -23.6]
    for i, z in enumerate(zs):
        k.frame(0, z, 1.98, 2.55, brace=(0, 1, 0, -1, 0, 1)[i])
    for a, b in zip(zs, zs[1:]):
        k.lagging(-1.9, 1.9, b, a, 2.86, 6)
    # 牆邊的背板，與一根卸下來沒用上的坑木
    for z, s in ((-9.6, -1), (-13, 1), (-16.2, -1), (-19.4, 1), (-22.2, -1)):
        for y in (0.5, 1.05, 1.62):
            if k.dice.random() < 0.75:
                k.board((s * 2.12, y, z - 1.35), (s * 2.1, y + k.dice.uniform(-0.04, 0.04), z + 1.35), 0.2, 0.04, (0, 1, 0), 0.8)
    k.log((-1.72, 0.12, -20.2), (-1.55, 0.13, -17.6), 0.11, 0.85)
    k.log((-1.42, 0.11, -20.0), (-1.4, 0.1, -17.9), 0.1, 0.95)
    return k.done()


def wood_fork():
    k = Shoring("wood_fork", LEVEL["fork"], 8)
    k.frame(-2.15, -26.7, 1.95, 2.62, "z")
    k.frame(2.15, -26.7, 1.95, 2.55, "z", 1)
    k.lagging(-2.1, 2.1, -28.6, -24.8, 2.95, 7, "x")
    return k.done()


def wood_spur():
    """往小洞的這條沒人修了：一組歪掉、一根橫樑斷在地上"""
    k = Shoring("wood_spur", LEVEL["spur"], 21)
    k.frame(5.0, -26.7, 1.92, 2.3, "z")
    k.log((7.7, -0.1, -28.5), (7.5, 2.2, -28.35), 0.12)
    k.log((7.7, -0.1, -24.9), (7.9, 2.25, -25.05), 0.12)
    k.log((7.4, 2.1, -28.42), (5.5, 0.14, -28.3), 0.13, 0.8)
    k.board((6.2, 0.07, -25.3), (7.6, 0.24, -25.0), 0.22, 0.045, (0, 0, 1), 0.8)
    return k.done()


def wood_pocket():
    k = Shoring("wood_pocket", LEVEL["pocket"], 5)
    for x, z, dx in ((9.0, -30.0, 0.08), (12.05, -29.9, -0.1), (12.0, -25.0, -0.05)):
        k.log((x, -0.1, z), (x + dx, 2.5, z), 0.11)
    k.log((8.8, 2.55, -30.0), (12.2, 2.6, -29.9), 0.12)
    return k.done()


def wood_bend():
    k = Shoring("wood_bend", LEVEL["bend"], 12)
    k.frame(-4.3, -26.7, 1.92, 2.45, "z", 1)
    k.frame(-6.9, -26.7, 1.92, 2.45, "z")
    k.lagging(-6.9, -4.3, -28.5, -24.9, 2.76, 6, "x")
    return k.done()


def wood_mess():
    """飯廳：兩道大樑、四根柱，柱上釘著掛燈的木樁；封死的門留著原來的門框"""
    k = Shoring("wood_mess", LEVEL["mess"], 6)
    for z in (-24.4, -30.6):
        for x in (-18.86, -8.74):
            k.log((x, -0.1, z), (x, 3.7, z), 0.17)
        k.log((-18.9, 3.86, z), (-8.7, 3.82, z), 0.19)
        for x, s in ((-18.86, 1), (-8.74, -1)):
            k.log((x + s * 0.1, 2.55, z), (x + s * 1.25, 3.72, z), 0.1, 0.9)
    for x in (-16.6, -13.8, -11):
        k.log((x, 4.08, -31.2), (x, 4.1, -23.8), 0.12, 0.85)
    x, z, half, high = SEAL
    for s in (-1, 1):
        k.log((x + 0.14, -0.1, z + s * (half + 0.12)), (x + 0.12, high + 0.05, z + s * (half + 0.08)), 0.115)
    k.log((x + 0.14, high + 0.18, z - half - 0.4), (x + 0.14, high + 0.15, z + half + 0.4), 0.13)
    # 後來的人從這一側釘上去的兩片木板，釘歪了
    k.board((x + 0.27, 0.72, z - half - 0.2), (x + 0.27, 1.1, z + half + 0.2), 0.24, 0.05, (0, 1, 0))
    k.board((x + 0.28, 1.75, z - half - 0.18), (x + 0.28, 1.5, z + half + 0.22), 0.22, 0.05, (0, 1, 0), 0.9)
    # 南牆的一排衣帽樁
    k.board((-17, 1.75, -21.92), (-11.4, 1.72, -21.92), 0.2, 0.05, (0, 1, 0))
    for i in range(9):
        px = -16.7 + i * 0.63
        k.log((px, 1.74, -21.95), (px, 1.8, -22.16), 0.022, 1.4)
    return k.done()


def wood_stairs():
    k = Shoring("wood_stairs", LEVEL["stairs"], 9)
    k.frame(-14.8, -33.3, 1.86, 2.85)
    k.frame(-14.8, -37.2, 1.86, 2.8, brace=1)
    k.frame(-14.8, -40.8, 1.86, 2.85)
    # 踩久了鬆掉的扶手繩
    for s in (-1, 1):
        n, pts = 24, []
        for i in range(n + 1):
            t = i / n
            z = -33.4 - 7.4 * t
            pts.append(k.p(-14.8 + s * 1.7, 1.02 - 0.16 * math.sin(math.pi * ((t * 2) % 1)), z))
        k.tube(pts, 0.024, ROPE, 7, 0.2)
    return k.done()


def wood_landing():
    k = Shoring("wood_landing", LEVEL["landing"], 14)
    k.frame(-14.8, -44, 2.45, 3.5)
    k.frame(-14.8, -46.8, 1.75, 2.9, brace=-1)
    return k.done()


#: 石灰記號：直的一道是弦，斜靠著它的是人；短的那一劃指往上走的方向。(哪一段, 射線起點 x, 高, z, 牆在哪個方向, 往哪一側, 畫到哪)
MARKS = [
    ("gate", 3.1, 1.55, -6.2, (0, -1), -1, 1.0),
    ("drift", 0, 1.5, -13.0, (-1, 0), 1, 1.0),
    ("drift", 0, 1.45, -22.0, (-1, 0), 1, 1.0),
    ("fork", -0.7, 1.6, -27.0, (0, -1), -1, 1.0),
    ("spur", 3.9, 1.5, -27.0, (0, -1), 1, 1.0),
    ("spur", 6.6, 1.4, -27.0, (0, -1), 1, 1.0),
    # 盡頭這一個只畫了一道就停了
    ("pocket", 11.0, 1.25, -28.0, (0, -1), 1, 0.3),
    ("mess", -11.9, 1.6, -31.5, (0, -1), -1, 1.0),
    ("landing", -15.5, 1.6, -43.2, (-1, 0), 1, 1.0),
]


def figure(stroke, done):
    """直的一道是弦，斜靠著它的是人；短的那一劃指往上走的方向"""
    stroke((0, 0.36), (0, 0.36 - 0.72 * done), 0.022)
    if done == 1:
        stroke((-0.34, -0.34), (-0.02, 0.16), 0.021)
        stroke((0.1, 0.02), (0.36, 0.02), 0.018, 9)
        stroke((0.27, 0.1), (0.37, 0.02), 0.015, 7)


def crumbs():
    """牆腳的碎石；封死的門前面最多"""
    dice, spots = random.Random(4), []
    rows = [("drift", -1.95, -8, -1.95, -24, 26), ("drift", 1.95, -8, 1.95, -24, 26), ("spur", 2.6, -28.5, 8.4, -28.5, 12), ("spur", 3, -24.9, 8.4, -24.9, 12), ("pocket", 9, -30.1, 12, -30.1, 9), ("pocket", 12.1, -30, 12.1, -25, 8), ("bend", -8.2, -28.5, -2.6, -28.5, 9), ("mess", -18.7, -29.4, -18.7, -27, 14), ("mess", -18.6, -32.6, -17.2, -32.7, 6), ("gate", -3.7, -6.6, -3.7, 2.4, 12), ("gate", 3.7, -6.6, 3.7, 2.4, 12), ("landing", -17.3, -46.5, -17.3, -41.5, 8), ("landing", -12.3, -46.5, -12.3, -41.5, 8)]
    for room, x0, z0, x1, z1, n in rows:
        for _ in range(n):
            t, s = dice.random(), dice.uniform(0.08, 0.32)
            x, z = x0 + (x1 - x0) * t + dice.uniform(-0.14, 0.14), z0 + (z1 - z0) * t + dice.uniform(-0.14, 0.14)
            spots.append((x, LEVEL[room](x, z) + s * 0.2, z, s))
    ob = heap("crumbs", spots, 9000)
    for c in ob.data.color_attributes["Color"].data:
        r, g, b, a = c.color
        c.color = (r, g, min(b, 0.12), a)
    return ob


def stove():
    """爐子：石頭圍成的方爐台"""
    out = []
    for i in range(4):
        for j in range(4):
            if i in (0, 3) or j in (0, 3):
                for y in (0.14, 0.4):
                    out.append((-18.75 + i * 0.44, 2.1 + y, -24.3 + j * 0.46, 0.46))
    ob = heap("stove", out, 3600)
    for c in ob.data.color_attributes["Color"].data:
        r, g, b, a = c.color
        c.color = (r * 0.8, g, min(b, 0.2), a)
    return ob


args = sys.argv[sys.argv.index("--") + 1 :]
PARTS = {
    **{"rock_" + r: lambda r=r: rocks(r) for r in ROOMS},
    **{"floor_" + r: lambda r=r: floors(r) for r in ROOMS},
    "wood_gate": wood_gate,
    "wood_drift": wood_drift,
    "wood_fork": wood_fork,
    "wood_spur": wood_spur,
    "wood_pocket": wood_pocket,
    "wood_bend": wood_bend,
    "wood_mess": wood_mess,
    "wood_stairs": wood_stairs,
    "wood_landing": wood_landing,
    "seal": sealed,
    "crumbs": crumbs,
    "stove": stove,
    "lime": lambda: chalk(args[0], LEVEL, MARKS, figure),
}

if __name__ == "__main__":
    run(PARTS, args, "passage.glb")
