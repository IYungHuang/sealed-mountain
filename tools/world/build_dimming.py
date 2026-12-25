"""第 12～16 層：風井底下的橫坑、排隊的矮廳、沒有燈的長坡、壁龕、孩子們的門口。

blender -b -P tools/world/build_dimming.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_dimming.py -- assets/models merge <暫存資料夾>
輸出 dimming.glb。尺寸要與 src/rules/walk/areas/dimming.ts 一致（test/passage.spec.ts 會對）。
矮廳也是遭遇戰的場地：四面牆、頂板、橫樑各自一件，戰鬥時只拿需要的。
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Matrix

from drift import HALF, WX, WZ, Drifts, Shoring, chalk, ease
from hewn import apron, bedrock, join, stand
from masonry import at, heap, quad, run
from stonework import TOP

#: (x0, x1, z0, z1)
ROOMS = {
    "mouth": (-3, 3, -5, 3),
    "drift": (-2.1, 2.1, -20.6, -5),
    "hall": (-6.4, 6.4, -33.4, -20.6),
    "gap": (-12.6, -6.4, -28.9, -25.1),
    "slope": (-16.6, -12.6, -46, -25.1),
    "niche": (-12.6, -8.6, -39.6, -35.4),
    "door": (-18, -11.2, -53, -46),
    # 走不到，只看得到
    "beyond": (-17.4, -11.8, -64, -53),
}
#: 牆高
HIGH = {"mouth": 4.6, "drift": 3.0, "hall": 3.9, "gap": 2.8, "slope": 2.7, "niche": 2.4, "door": 3.4, "beyond": 3.2}
#: 每一段的地面高度，與規則的 Slope 一致
LEVEL = {
    "mouth": lambda x, z: 0,
    "drift": lambda x, z: 0.9 * ease(-5, -20.6, z),
    "hall": lambda x, z: 0.9,
    "gap": lambda x, z: 0.9,
    "slope": lambda x, z: 0.9 + 1.3 * ease(-28.9, -35.4, z) + 1.0 * ease(-39.6, -46, z),
    "niche": lambda x, z: 2.2,
    "door": lambda x, z: 3.2,
    "beyond": lambda x, z: 3.2,
}
H = HIGH
#: 矮廳的四面牆分開做：hallN、hallS、hallE、hallW
SIDES = {
    "hallN": [WZ(-33.4, -6.8, 6.8, 1, H["hall"])],
    "hallS": [WZ(-20.6, -6.8, -2.1, -1, H["hall"]), WZ(-20.6, 2.1, 6.8, -1, H["hall"]), WZ(-20.6, -2.5, 2.5, -1, 1.3, 2.75)],
    "hallE": [WX(6.4, -33.4, -20.6, -1, H["hall"])],
    "hallW": [WX(-6.4, -33.4, -28.9, 1, H["hall"]), WX(-6.4, -25.1, -20.6, 1, H["hall"]), WX(-6.4, -29.2, -24.8, 1, 1.5, 2.55)],
}
WALLS = {
    "mouth": [
        WX(-3, -5, 3.4, 1, H["mouth"]),
        WX(3, -5, 3.4, -1, H["mouth"]),
        WZ(-5, -3.2, -2.1, 1, H["mouth"]),
        WZ(-5, 2.1, 3.2, 1, H["mouth"]),
        WZ(-5, -2.5, 2.5, 1, 2.0, 2.75),
        WZ(3.3, -3.4, -1.7, -1, H["mouth"]),
        WZ(3.3, 1.7, 3.4, -1, H["mouth"]),
        WZ(3.3, -2, 2, -1, 1.6, 3.1),
    ],
    "drift": [WX(-2.1, -20.6, -5, 1, H["drift"]), WX(2.1, -20.6, -5, -1, H["drift"])],
    **SIDES,
    "gap": [WZ(-28.9, -12.6, -6.4, 1, H["gap"]), WZ(-25.1, -12.6, -6.4, -1, H["gap"])],
    "slope": [
        WZ(-25.1, -16.9, -12.4, -1, H["slope"]),
        WX(-16.6, -46, -25.1, 1, H["slope"]),
        WX(-12.6, -35.4, -28.9, -1, H["slope"]),
        WX(-12.6, -46, -39.6, -1, H["slope"]),
    ],
    "niche": [WZ(-39.6, -12.6, -8.6, 1, H["niche"]), WZ(-35.4, -12.6, -8.6, -1, H["niche"]), WX(-8.6, -39.6, -35.4, -1, H["niche"])],
    "door": [
        WX(-18, -53, -46, 1, H["door"]),
        WX(-11.2, -53, -46, -1, H["door"]),
        WZ(-46, -18.2, -16.6, -1, H["door"]),
        WZ(-46, -12.6, -11, -1, H["door"]),
        WZ(-53, -18.2, -15.9, 1, H["door"]),
        WZ(-53, -13.3, -11, 1, H["door"]),
        WZ(-53, -16.2, -13, 1, 1.3, 2.35),
    ],
    "beyond": [WX(-17.4, -64, -53, 1, 3.2), WX(-11.8, -64, -53, -1, 3.2), WZ(-64, -17.8, -11.4, 1, 3.2)],
}
WAY = Drifts(ROOMS, HIGH, LEVEL, WALLS)
#: 封死的門：矮廳北牆，中心 x、半寬、高
SEAL = (0.3, 1.45, 2.55)


def doorway(x, z, u, y):
    return z == -33.4 and abs(x + u - SEAL[0]) < SEAL[1] and y < SEAL[2]


def side(name):
    """矮廳的一面牆"""
    ob = join("rock_" + name, WAY.faces(name, doorway if name == "hallN" else None))
    return WAY.settle(ob, "hall")


def lid(room):
    ob = WAY.lid(room)
    ob.name = ob.data.name = "roof_" + room
    return WAY.settle(ob, room)


def rocks(room):
    return WAY.rock(room, [*WAY.faces(room), WAY.lid(room)])


def cap():
    """矮廳四周沒挖過的岩體：只有戰鬥時從高處看下去才需要。先在戰場的原點做好，再搬過來"""
    ob = bedrock("cap", ((-7.2, 7.2, -7.5, 30), (-12.8, 0, -2.4, 2.4)), H["hall"], -8)
    ob.data.transform(Matrix.Translation((0, 27, 0)))
    return WAY.settle(ob, "hall")


def skirt():
    """矮廳地板外圍的岩盤，也只有戰鬥時需要"""
    ob = apron("apron", ((-6.4, 6.4, -6.4, 6.4), (-12.6, -6.4, -1.9, 1.9)), (-15, 11, -8, 17), 190)
    ob.data.transform(Matrix.Translation((0, 27, 0)))
    return WAY.settle(ob, "hall")


def sealed():
    """砌死的門：方正小塊、有灰縫，越往上砌得越急，最上面一排是歪的"""
    x, half, high = SEAL
    stones, y = [], 0.0
    while y < high + 0.15:
        tall, rush = random.uniform(0.26, 0.34), y / high
        u = -half - random.uniform(0.2, 0.5)
        while u < half + 0.2:
            w = random.uniform(0.36, 0.66)
            tip = random.uniform(-0.05, 0.05) * rush
            stones.append((quad(u + 0.022, u + w - 0.022, y + 0.022 + tip, y + tall - 0.022 + tip), random.uniform(-0.03, 0.06) * (0.4 + rush), -0.4))
            u += w
        y += tall
    return WAY.settle(stand("seal", stones, at(x, TOP - 0.1, -33.36, 0), 5600, 0.045, 0.45), "hall")


def shoring(name, room, seed):
    return Shoring(name, LEVEL[room], seed)


def wood_mouth():
    k = shoring("wood_mouth", "mouth", 3)
    k.frame(0, 2.7, 1.62, 2.9)
    k.frame(0, -4.6, 1.95, 2.55, brace=1)
    # 井口的絞盤架，繩子已經放到底
    for s in (-1, 1):
        k.log((2.45 + s * 0.42, -0.1, -3), (2.45 + s * 0.42, 0.92, -3), 0.07)
    k.log((1.9, 0.86, -3), (3.0, 0.86, -3), 0.13, 1.2)
    k.log((-2.6, 0.12, -1.5), (-2.5, 0.12, 1.6), 0.12, 0.8)
    return k.done()


def wood_drift():
    """越往裡走坑木越少：沒有人再運木頭進來"""
    k = shoring("wood_drift", "drift", 5)
    zs = [-7.2, -10.0, -13.2, -17.4, -20.3]
    for i, z in enumerate(zs):
        k.frame(0, z, 1.88, 2.45, brace=(0, 1, 0, -1, 0)[i])
    for a, b, n in ((-7.2, -10.0, 6), (-10.0, -13.2, 6), (-13.2, -17.4, 3)):
        k.lagging(-1.8, 1.8, b, a, 2.76, n)
    for z, s in ((-8.6, -1), (-11.6, 1), (-15.2, -1)):
        for y in (0.5, 1.05, 1.62):
            if k.dice.random() < 0.7:
                k.board((s * 2.02, y, z - 1.2), (s * 2.0, y + k.dice.uniform(-0.05, 0.05), z + 1.2), 0.2, 0.04, (0, 1, 0), 0.8)
    return k.done()


def wood_hall():
    """矮廳的立柱與掛燈的樁，戰鬥時也在"""
    k = shoring("wood_hall", "hall", 7)
    for z in (-23.6, -30.6):
        for x in (-6.2, 6.2):
            k.log((x, -0.1, z), (x, 3.3, z), 0.16)
    x, half, high = SEAL
    for s in (-1, 1):
        k.log((x + s * (half + 0.1), -0.1, -33.2), (x + s * (half + 0.06), high + 0.05, -33.22), 0.12)
    k.log((x - half - 0.45, high + 0.18, -33.2), (x + half + 0.45, high + 0.14, -33.2), 0.135)
    # 掛燈的矮樁：位置照 arenas/queue.ts 的燈
    for lx, lz, s in ((4.6, -22.6, 1), (-3.4, -31.8, -1)):
        k.log((lx + 0.42 * s, -0.1, lz), (lx + 0.4 * s, 1.95, lz), 0.075)
        k.log((lx + 0.44 * s, 1.86, lz), (lx - 0.06 * s, 1.98, lz), 0.045)
    return k.done()


def wood_beams():
    """矮廳上空的橫樑，只在走路時看得到"""
    k = shoring("wood_beams", "hall", 9)
    for z in (-23.6, -30.6):
        k.log((-6.3, 3.42, z), (6.3, 3.36, z), 0.18)
        for x, s in ((-6.1, 1), (6.1, -1)):
            k.log((x, 2.3, z), (x + s * 1.1, 3.3, z), 0.095, 0.9)
    return k.done()


def wood_gap():
    k = shoring("wood_gap", "gap", 12)
    k.frame(-7.0, -27, 1.8, 2.3, "z", 1)
    k.frame(-10.6, -27, 1.8, 2.3, "z")
    k.lagging(-10.6, -7.0, -28.6, -25.4, 2.6, 4, "x")
    return k.done()


def wood_slope():
    """一組完好、一組斷了，之後就沒有了"""
    k = shoring("wood_slope", "slope", 15)
    k.frame(-14.6, -29.6, 1.86, 2.3)
    k.log((-16.3, -0.1, -33.6), (-16.2, 2.25, -33.6), 0.12)
    k.log((-16.3, 2.25, -33.7), (-15.9, 0.16, -31.9), 0.13, 0.8)
    k.log((-12.9, -0.1, -33.7), (-13.05, 1.1, -33.65), 0.12)
    k.frame(-14.6, -45.4, 1.7, 2.2)
    return k.done()


def wood_door():
    k = shoring("wood_door", "door", 18)
    k.frame(-14.6, -52.7, 1.3, 2.15)
    # 拆下來堆在旁邊的木板：有人從裡面把門打開過
    for i in range(5):
        k.board((-17.6 + i * 0.09, 0.05 + i * 0.012, -51.9), (-17.75 + i * 0.05, 1.7 - i * 0.12, -50.9 + i * 0.12), 0.22, 0.045, (0, 0, 1), 0.9)
    return k.done()


#: 路標與風井以下那幾層的一樣，只是越畫越低；坡上改成一條線，一直牽到門口。(…, 種類, 參數)
MARKS = [
    ("mouth", 2.55, 1.5, -4.0, (0, -1), -1, "sign", 1.0),
    ("drift", 0, 1.35, -15.4, (-1, 0), 1, "sign", 1.0),
    ("gap", -8.8, 1.15, -27, (0, -1), -1, "sign", 0.8),
    ("slope", -14.6, 1.0, -30.8, (-1, 0), 1, "sign", 0.65),
    *[("slope", -14.6, 0.92 + 0.05 * math.sin(i * 1.9), -34.4 - i * 1.55, (-1, 0), 1, "thread", 0.05 * math.sin((i + 1) * 1.9) - 0.05 * math.sin(i * 1.9)) for i in range(7)],
    ("niche", -10.6, 0.8, -37.6, (1, 0), 1, "days", 1.0),
    ("door", -14.6, 0.95, -48.4, (-1, 0), 1, "thread", 0.02),
    ("door", -14.6, 0.97, -50.2, (-1, 0), 1, "thread", 0.0),
]


def draw(stroke, kind, k):
    if kind == "sign":
        stroke((0, 0.36 * k), (0, -0.36 * k), 0.022)
        stroke((-0.34 * k, -0.34 * k), (-0.02, 0.16 * k), 0.021)
        stroke((0.1 * k, 0.02), (0.36 * k, 0.02), 0.018, 9)
        stroke((0.27 * k, 0.1 * k), (0.37 * k, 0.02), 0.015, 7)
    elif kind == "thread":
        stroke((-0.8, 0), (0.78, k), 0.017, 26)
    else:
        for row in range(3):
            for i in range(9 - row * 2):
                stroke((-0.8 + i * 0.17, 0.26 - row * 0.27), (-0.79 + i * 0.17, 0.08 - row * 0.27), 0.013, 7)


def crumbs():
    """牆腳的碎石；坡上塌過一次"""
    dice, spots = random.Random(8), []
    rows = [("mouth", -2.7, -4.6, -2.7, 2.4, 12), ("drift", -1.85, -6, -1.85, -20, 22), ("drift", 1.85, -6, 1.85, -20, 22), ("hall", -6.1, -33, -6.1, -29.4, 9), ("hall", -5.8, -33.1, -1.6, -33.1, 10), ("hall", 2.2, -33.1, 6, -33.1, 9), ("hall", 6.1, -28, 6.1, -24.8, 7), ("gap", -12, -28.6, -7, -28.6, 9), ("slope", -16.3, -28, -16.3, -45.5, 26), ("slope", -12.9, -40, -12.9, -45.6, 10), ("niche", -12, -39.3, -9, -39.3, 7), ("door", -17.7, -49.8, -17.7, -46.4, 6), ("door", -11.5, -52.6, -11.5, -46.4, 9)]
    for room, x0, z0, x1, z1, n in rows:
        for _ in range(n):
            t, s = dice.random(), dice.uniform(0.08, 0.3)
            x, z = x0 + (x1 - x0) * t + dice.uniform(-0.14, 0.14), z0 + (z1 - z0) * t + dice.uniform(-0.14, 0.14)
            spots.append((x, LEVEL[room](x, z) + s * 0.2, z, s))
    for _ in range(26):
        x, z, s = dice.uniform(-13.6, -12.7), dice.uniform(-32.5, -31.3), dice.uniform(0.2, 0.62)
        spots.append((x, LEVEL["slope"](x, z) + s * 0.25 + (x + 13.6) * 0.45, z, s))
    ob = heap("crumbs", spots, 9000)
    for c in ob.data.color_attributes["Color"].data:
        r, g, b, a = c.color
        c.color = (r, g, min(b, 0.12), a)
    return ob


args = sys.argv[sys.argv.index("--") + 1 :]
OPEN = [r for r in ROOMS if r != "hall"]
PARTS = {
    **{"rock_" + r: lambda r=r: rocks(r) for r in OPEN},
    **{"rock_" + s: lambda s=s: side(s) for s in SIDES},
    "roof_hall": lambda: lid("hall"),
    **{"floor_" + r: lambda r=r: WAY.floor(r) for r in ROOMS},
    **{n: globals()[n] for n in ("wood_mouth", "wood_drift", "wood_hall", "wood_beams", "wood_gap", "wood_slope", "wood_door")},
    "cap": cap,
    "apron": skirt,
    "seal": sealed,
    "crumbs": crumbs,
    "lime": lambda: chalk(args[0], LEVEL, MARKS, draw, 12),
}

if __name__ == "__main__":
    run(PARTS, args, "dimming.glb")
