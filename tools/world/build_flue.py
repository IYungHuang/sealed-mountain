"""第 26 層的煙道：火門背後、襯著鐵板的斜坑、轉進來的彎道、第一處營火、通往豎井的門洞。

blender -b -P tools/world/build_flue.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_flue.py -- assets/models merge <暫存資料夾>
輸出 flue.glb。尺寸要與 src/rules/walk/areas/flue.ts 一致（test/passage.spec.ts 會對）。
門洞外面的棧道與豎井是 well.glb，見 build_well.py。
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from drift import WX, WZ, Drifts, chalk, ease
from hewn import join  # noqa: F401
from ironwork import BRASS, HEMP, Cladding, Ironwork
from masonry import heap, run
from smith import IRON, WORN

#: (x0, x1, z0, z1)
ROOMS = {
    "sill": (-4.6, 4.6, -7.4, 3),
    "climb": (-1.7, 1.7, -17, -7.4),
    "bend": (-1.7, 7.5, -20.4, -17),
    "camp": (7.5, 15.9, -24.4, -17),
    "arch": (10, 12.6, -25.1, -24.4),
}
#: 牆高
HIGH = {"sill": 7.4, "climb": 3.4, "bend": 3.5, "camp": 4.6, "arch": 3.15}
#: 每一段的地面高度，與規則的 Slope 一致
LEVEL = {
    "sill": lambda x, z: 0,
    "climb": lambda x, z: 3 * ease(-7.4, -17, z),
    "bend": lambda x, z: 3 + ease(1.9, 6.3, x),
    "camp": lambda x, z: 4,
    "arch": lambda x, z: 4,
}
H = HIGH
DOOR = (11.3, 1.3, 2.95)
WALLS = {
    "sill": [
        WX(-4.6, -7.4, 3.6, 1, H["sill"]),
        WX(4.6, -7.4, 3.6, -1, H["sill"]),
        WZ(-7.4, -5, -1.7, 1, H["sill"]),
        WZ(-7.4, 1.7, 5, 1, H["sill"]),
        WZ(-7.4, -2.1, 2.1, 1, H["sill"] - 3, 3),
    ],
    "climb": [WX(-1.7, -17.2, -7.4, 1, H["climb"]), WX(1.7, -17, -7.4, -1, H["climb"])],
    "bend": [
        WX(-1.7, -20.4, -17, 1, H["bend"]),
        WZ(-20.4, -1.9, 7.5, 1, H["bend"]),
        WZ(-17, 1.7, 7.5, -1, H["bend"]),
    ],
    "camp": [
        # 門洞兩側與門楣
        WZ(-24.4, 7.3, 9.95, 1, H["camp"]),
        WZ(-24.4, 12.65, 16.1, 1, H["camp"]),
        WZ(-24.4, 9.6, 13, 1, H["camp"] - 3, 3),
        WX(7.5, -24.4, -20.4, 1, H["camp"]),
        WX(7.5, -20.6, -16.8, 1, 1.5, 3.2),
        WX(15.9, -24.4, -17, -1, H["camp"]),
        WZ(-17, 7.3, 16.1, -1, H["camp"]),
    ],
    "arch": [WX(10, -25.1, -24.4, 1, H["arch"]), WX(12.6, -25.1, -24.4, -1, H["arch"])],
}
WAY = Drifts(ROOMS, HIGH, LEVEL, WALLS, {"arch": (6, 900)}, backed=True)


def rocks(room):
    return WAY.rock(room, [*WAY.faces(room), WAY.lid(room)])


def kit(name, room, seed, maker=Ironwork):
    return maker(name, LEVEL[room], seed)


def lining():
    """斜坑的襯板：議會把煙道包了鐵。被火燒過，有的鼓、有的掉了，露出後面的石頭"""
    t = kit("metal_lining", "climb", 5, Cladding)
    d = t.dice
    for side, face in ((-1, (1, 0)), (1, (-1, 0))):
        z = -7.9
        while z > -16.6:
            wide = min(d.uniform(1.0, 1.5), z + 17)
            if wide < 0.5:
                break
            for low, tall in ((0.04, 1.02), (1.08, 0.86)):
                if d.random() < (0.12 if low < 0.5 else 0.34):
                    continue
                t.on((side * 1.52, low, z - wide / 2), face)
                t.plate(-wide / 2, wide / 2, 0, tall, 0, d.random() * 90)
            z -= wide + 0.03
    return t.done()


def ribs():
    """箍住煙道的鐵環：一根一根往上，看得出它原本是一條管子"""
    t = kit("metal_ribs", "climb", 9)
    for z in (-7.7, -10.1, -12.5, -14.9, -16.9):
        knee, top = 1.95, 2.9
        for s in (-1, 1):
            t.girder((s * 1.4, -0.1, z), (s * 1.4, 0.02, z), 0.1)
            t.bar((s * 1.42, -0.12, z), (s * 1.4, knee, z), 0.17, 0.09, (0, 0, 1), IRON, 12)
            t.bar((s * 1.4, knee - 0.03, z), (s * 0.82, top - 0.16, z), 0.17, 0.09, (0, 0, 1), IRON, 6)
            t.bar((s * 0.84, top - 0.17, z), (0, top, z), 0.17, 0.09, (0, 0, 1), IRON, 6)
            for x, y in ((1.36, 0.5), (1.35, 1.3), (1.33, 1.9)):
                t.bolt(s * x, y, z, (-s, 0, 0), 0.03)
        t.sleeve(0, top - 0.02, z, 0.09, 0.2, IRON)
    return t.done()


def conduits():
    """第一次看到黃銅：三根導管從石頭裡鑽出來，沿著彎道一路進到營火那一間，再穿出去"""
    t = kit("metal_conduits", "camp", 13)
    wall, end = -20.4 + 0.42, 7.5 + 0.42
    floor = LEVEL["bend"]
    pipes = ((2.55, 0.12), (2.2, 0.085), (2.86, 0.06))
    for h, r in pipes:
        out = r - 0.12
        # 沿著北牆水平走；到營火那一間轉彎貼著西牆，再往北穿進豎井
        t.pipe([(-1.9, h - 0.35, wall + out), (1.4, h - 0.35, wall + out), (2.0, h, wall + out), (end - 0.35 + out, h, wall + out), (end + out, h, wall - 0.35 + out), (end + out, h, -24.6)], r)
    for i in range(8):
        x = -1.0 + i * 1.15
        for h, r in pipes:
            y = h - (0.35 if x < 1.5 else 0)
            t.ring((x, y, wall + r - 0.12), (1, 0, 0), r * 1.02, 0.14, 0.03, [c * 0.85 for c in BRASS], 16)
        low, high = (1.7, 2.65) if x < 1.5 else (2.05, 3.0)
        t.bar((x + 0.3, low, wall - 0.2), (x + 0.3, high, wall - 0.2), 0.08, 0.05, (1, 0, 0), IRON, 6)
        for y in (low + 0.06, high - 0.06):
            t.bar((x + 0.3, y, wall - 0.4), (x + 0.3, y, wall + 0.02), 0.06, 0.04, (1, 0, 0), IRON, 3)
    for z in (-21.6, -23.4):
        for h, r in pipes:
            t.ring((end + r - 0.12, h, z), (0, 0, 1), r * 1.02, 0.14, 0.03, [c * 0.85 for c in BRASS], 16)
        t.bar((end - 0.22, 2.05, z + 0.3), (end - 0.22, 3.0, z + 0.3), 0.08, 0.05, (0, 0, 1), IRON, 6)
    # 人的痕跡：漏氣的接頭用布一圈一圈纏住
    for x in (3.1, 6.2):
        t.rope([(x + 0.018 * i, 2.55 + math.sin(i * 0.7) * 0.13, wall + math.cos(i * 0.7) * 0.13) for i in range(15)], 0.022, HEMP, seg=6)
    return t.done()


def frame():
    """門洞的鐵框：外面就是豎井"""
    t = kit("metal_frame", "camp", 17)
    x, half, tall = DOOR
    for z in (-24.32, -25.0):
        for s in (-1, 1):
            t.bar((x + s * half, -0.05, z), (x + s * half, tall - 0.5, z), 0.2, 0.16, (0, 0, 1), IRON, 14)
            t.bar((x + s * half, tall - 0.52, z), (x + s * (half - 0.5), tall, z), 0.2, 0.16, (0, 0, 1), IRON, 5)
            for y in (0.3, 1.1, 1.9):
                t.bolt(x + s * (half - 0.09), y, z, (-s, 0, 0), 0.035)
        t.bar((x - half + 0.48, tall - 0.02, z), (x + half - 0.48, tall - 0.02, z), 0.2, 0.18, (0, 0, 1), IRON, 8)
    # 門檻：磨亮的一條鐵
    t.bar((x - half, 0.03, -24.72), (x + half, 0.03, -24.72), 0.5, 0.05, (0, 0, 1), WORN, 12)
    return t.done()


#: 行囊的位置（與 client/walk/views/flue.js 一致），繩子一個一個穿過去
PACKS = [(15.25, -21.6), (15.2, -20.45), (13.75, -17.75)]


def tether():
    """同繩：每個人的行囊都綁在同一條繩子上，另一頭從門洞牽出去"""
    t = kit("metal_tether", "camp", 23)
    x = DOOR[0] + DOOR[1] - 0.12
    stops = [(PACKS[2][0], 0.34, PACKS[2][1]), (PACKS[1][0], 0.4, PACKS[1][1]), (PACKS[0][0], 0.4, PACKS[0][1]), (14.2, 0.02, -23.2), (x, 1.03, -24.2), (x, 1.03, -25.1)]
    for a, b in zip(stops, stops[1:]):
        gap = math.dist(a, b)
        sag = 0.12 * gap
        pts = []
        for k in range(25):
            q = k / 24
            y = a[1] + (b[1] - a[1]) * q - sag * (1 - (2 * q - 1) ** 2)
            pts.append((a[0] + (b[0] - a[0]) * q + math.sin(q * 9) * 0.03, max(0.022, y), a[2] + (b[2] - a[2]) * q + math.sin(q * 7) * 0.05 * (1 - abs(2 * q - 1))))
        t.rope(pts, 0.021, HEMP, seg=6)
    for z in (-24.32, -25.0):
        t.rope([(x + 0.12 + math.cos(i / 8 * math.tau) * 0.14, 1.06 - 0.01 * i, z + math.sin(i / 8 * math.tau) * 0.12) for i in range(25)], 0.02, HEMP, seg=6)
    # 地上剩下的一圈
    t.rope([(14.35 + math.cos(i * 0.42) * (0.2 + 0.0012 * i), 0.03 + 0.0009 * i, -23.35 + math.sin(i * 0.42) * (0.2 + 0.0012 * i)) for i in range(76)], 0.021, HEMP, seg=6)
    return t.done()


def crumbs():
    dice, spots = random.Random(8), []
    # 門邊燒熔又凝住的石渣
    for cx, cz, n, spread in ((-3.9, -4.5, 26, 0.7), (4.0, -0.6, 18, 0.55)):
        for _ in range(n):
            s = dice.uniform(0.2, 0.62)
            x, z = cx + dice.uniform(-spread, spread), cz + dice.uniform(-1, 1) * spread * 1.3
            spots.append((x, s * 0.22 + 0.5 * dice.random() * max(0, 1 - abs(x - cx) / spread), z, s))
    rows = [("sill", -4.3, -7, -4.3, 2.6, 14), ("sill", 4.3, -7, 4.3, 2.6, 14), ("sill", -4, -7.1, -1.9, -7.1, 7), ("climb", -1.42, -8, -1.42, -16.6, 12), ("climb", 1.42, -8, 1.42, -16.6, 11), ("bend", -1.4, -20, -1.4, -17.4, 6), ("bend", 2.4, -17.2, 7, -17.2, 8), ("bend", 0, -20.1, 7, -20.1, 8), ("camp", 8, -17.3, 11.6, -17.3, 7), ("camp", 15.6, -23.8, 15.6, -18, 7), ("camp", 13, -24.1, 15.4, -24.1, 6)]
    for room, x0, z0, x1, z1, n in rows:
        for _ in range(n):
            q, s = dice.random(), dice.uniform(0.07, 0.27)
            x, z = x0 + (x1 - x0) * q + dice.uniform(-0.12, 0.12), z0 + (z1 - z0) * q + dice.uniform(-0.12, 0.12)
            spots.append((x, LEVEL[room](x, z) + s * 0.2, z, s))
    return heap("crumbs", spots, 8000)


#: 石灰記號：門後的第一個是舊的；營火旁邊那個剛畫完，還在往下滴
MARKS = [
    ("sill", 3.0, 1.5, -5.4, (0, -1), 1, "sign", 1.0),
    ("camp", 13.6, 1.72, -21.0, (1, 0), 1, "wet", 1.25),
]


def draw(stroke, kind, k):
    stroke((0, 0.36 * k), (0, -0.36 * k), 0.022 * k)
    stroke((-0.34 * k, -0.34 * k), (-0.02, 0.16 * k), 0.021 * k)
    stroke((0.1 * k, 0.02), (0.36 * k, 0.02), 0.018 * k, 9)
    stroke((0.27 * k, 0.1 * k), (0.37 * k, 0.02), 0.015 * k, 7)
    if kind == "wet":
        for x, y, long in ((0, -0.36, 0.3), (-0.33, -0.34, 0.2), (0.14, 0.02, 0.24), (0.31, 0.02, 0.13), (-0.16, -0.06, 0.16)):
            stroke((x * k, y * k), (x * k + 0.004, (y - long) * k), 0.0065, 9)


args = sys.argv[sys.argv.index("--") + 1 :]
PARTS = {
    **{"rock_" + r: lambda r=r: rocks(r) for r in ROOMS},
    **{"floor_" + r: lambda r=r: WAY.floor(r) for r in ROOMS},
    "metal_lining": lining,
    "metal_ribs": ribs,
    "metal_conduits": conduits,
    "metal_frame": frame,
    "metal_tether": tether,
    "crumbs": crumbs,
    "lime": lambda: chalk(args[0], LEVEL, MARKS, draw, 12),
}

if __name__ == "__main__":
    run(PARTS, args, "flue.glb")
