"""第 1～4 層舊地城：水道兩岸的地下街。兩側是開著門的拱廊店面，頭上三道大拱撐著上面的城。

blender -b -P tools/world/build_oldtown.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_oldtown.py -- assets/models merge <暫存資料夾>
輸出 oldtown.glb。尺寸要與 src/rules/arenas/oldtown.ts 一致；頂點色見 stonework.py。
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from carpentry import board, kit, rod, tone
from dwelling import face, house, join, raise_wall, slab_roof, street
from masonry import at, courses, quad, run, wall
from rooftop import LINEN, WOOL, Beams, Hatch, Parapet, WashLine, Bedrolls, fit
from stonework import TOP, rock
from timber import IRON, ROPE, RUNG, WOOD

from vault import Arch, arcade
import doors
import millrace
import plot
import uptown

#: 街道兩側的牆、水道半寬、水道比街面低多少
SIDE, CANAL, DEEP = 8.7, 1.8, 0.34
NORTH, SOUTH = -7.8, 13.0
WASH = (4.8, 8.6, -4.6, 2)
#: 店面的拱：中心 z。拱從 SPRING 起，柱子砌到那裡
BAYS, SPRING = (-5.7, -1.9, 1.9), 1.35
#: 東牆中段讓給水車：這一段沒有店面，(從, 到)
MILL = (millrace.SPAN[0] + 0.2, millrace.SPAN[1] - 0.2)
SHOP = Arch(1.3, 1.25)
#: 南邊那段水道往東南彎進磨坊；兩岸的街面與它共用同一條邊
WEST_BANK = [(-1.8, 1.1), (-1.2, 3.6), (1.4, 5.8), (4.6, 6.7), (8.9, 7.05)]
EAST_BANK = [(1.8, 1.1), (2.4, 2.6), (4.2, 3.9), (8.9, 4.75)]
BEND = [*WEST_BANK, *reversed(EAST_BANK)]
#: 塌掉的屋子臨街的那一圈，與街口另一邊那間斜著的屋子；與 oldtown.ts 的外形一致
FALLEN = [(-7.35, 2.6), (-5.95, 4.45), (-3.05, 5.85), (-2.25, 9), (-2.25, SOUTH)]
LEANING = [(8.7, 7.3), (3.65, 9.05), (3.65, SOUTH)]
RUIN = [(-8.5, 2.9), *FALLEN, (-8.5, SOUTH)]
#: 地窖口：塌屋臨街那面牆底下 (x, z)
CELLAR = (-4.35, 5.22)
#: 頭上的大拱在哪幾個 z
SPANS = (-4.4, 3.4, 10.4)
AWNING = ((0.36, 0.13, 0.10), (0.30, 0.29, 0.22), (0.17, 0.22, 0.22))


def lay(name, stones, voxel, tris, rough=0.5):
    return rock(name, stones, (0, 0, 0), voxel, tris, rough)


def kerbs():
    """水道兩岸的石緣，一塊塊被踩得磨圓；石橋的兩側也有"""
    stones = []
    for side in (-1, 1):
        stones += plot.edging([(side * CANAL, -4.6), (side * CANAL, -0.9)], side=-side)
    stones += plot.edging(WEST_BANK, side=1) + plot.edging(EAST_BANK, side=-1)
    for z0, z1 in ((-5.0, -4.6), (-1.0, -0.64), (0.84, 1.2)):
        x = -CANAL
        while x < CANAL - 0.05:
            e = min(CANAL, x + random.uniform(0.6, 1.0))
            e = CANAL if CANAL - e < 0.3 else e
            stones.append((quad(x + 0.012, e - 0.012, z0, z1), TOP + random.uniform(0.01, 0.035), TOP - 0.7))
            x = e
    return lay("kerbs", stones, 0.05, 9000)


def bed():
    """水道的底：鋪得比街面低"""
    ring = [(-CANAL, -4.7), (CANAL, -4.7), *EAST_BANK, *reversed(WEST_BANK)]
    return plot.ground("bed", ring, 70, 6500, -DEEP)


#: 西岸的街面太大一塊，切成三段各自鋪：名字 → 從哪個 z 到哪個 z
WEST = {"west": (-4.7, 1.9), "square": (1.9, 6.6), "south": (6.6, SOUTH)}


def west(name):
    """西岸的街面，一路鋪到街口；塌屋底下不鋪"""
    ring = [(-8.8, -4.7), (-CANAL, -4.7), *WEST_BANK, (8.9, 7.5), (3.9, 9.3), (3.9, SOUTH), (-2.5, SOUTH), (-2.5, 9), (-3.3, 6.1), (-6.2, 4.7), (-7.6, 2.9), (-8.8, 2.9)]
    z0, z1 = WEST[name]
    part = plot.within(ring, quad(-9, 9.2, z0, z1))
    return plot.ground(name, [tuple(p) for p in part], round(9 * (z1 - z0) + 14), round(1500 * (z1 - z0)))


def east():
    """東岸的窄街，與洗衣房腳下"""
    return plot.ground("east", [(CANAL, -4.7), (8.8, -4.7), *reversed(EAST_BANK)], 58, 11000)


def indoors():
    """塌屋與斜屋裡的地：踩實的土與裂掉的石板，比街面低一點"""
    rings = [RUIN, [(8.8, 7.2), *LEANING[1:], (8.8, SOUTH)]]
    return join("indoors", [plot.ground(f"in{i}", ring, 60, 4200, -0.1, 0.07, 0.075) for i, ring in enumerate(rings)])


def approach():
    """街口以南的路面：主角走進來的方向，只看得到走不到。兩側的牆由畫面端把街道轉過去再用一次"""
    return plot.ground("approach", quad(-8.8, 8.8, SOUTH, 34), 130, 5200, gap=0.06, voxel=0.11)


def ruin(kind):
    """塌掉的那間屋子：臨街剩一圈斷牆，裡頭是石堆、斷樑、沒帶走的東西，牆腳有個地窖口"""
    if kind == "wood":
        k = plot.timbers("ruin_wood", RUIN, 22, 0.95)
        x, z = CELLAR
        # 地窖的門：兩片厚板，斜斜蓋著
        way = Vector((2.9, 1.4)).normalized()
        for i in range(5):
            d = (i - 2) * 0.24
            board(k, (x + way.x * d - 0.25, 0.62, z + way.y * d + 0.42), (x + way.x * d + 0.24, 0.06, z + way.y * d - 0.46), (way.x, 0, way.y), 0.22, 0.05, RUNG)
        # 倒在石堆上的整根屋樑，一頭還靠著鄰居的牆
        rod(k, (-8.5, 3.3, 8.6), (-4.2, 0.55, 7.0), 0.13, RUNG, n=10, seg=11)
        rod(k, (-8.5, 2.5, 11.0), (-3.4, 0.4, 10.2), 0.12, RUNG, n=10, seg=11)
        for bx, bz, y, t in ((-7.15, 3.15, 0.05, 0.4), (-6.95, 3.1, 0.6, 1.0), (-3.6, 7.2, 0.75, 0.9)):
            crate(k, bx, bz, y=y, turn=t)
        return k.mesh()
    parts = [plot.rubble("heap", RUIN, 260, 0.95, 12000, clear=[(*CELLAR, 0.75)])]
    for i, (a, b) in enumerate(zip(FALLEN, FALLEN[1:])):
        parts.append(plot.stump(f"stump{i}", a, b, -1, 1.1, 2600, seed=i + 3))
    return join("ruin", parts)


def leaning():
    """街口東邊那間屋子：順著路斜著蓋，門封了，樓上的牆塌了一角"""
    parts = []
    for i, (a, b) in enumerate(zip(LEANING, LEANING[1:])):
        more = {"door": (0.6, 0.5, 1.5), "windows": [(-1.3, 0.4, 0.8, 1.6)]} if i == 0 else {"windows": [(0, 0.4, 0.8, 1.6)]}
        parts.append(plot.stump(f"lean{i}", a, b, 1, 3.0, 5000, low=2.3, seed=i + 9, **more))
    # 樓板塌進屋裡，石塊堆在牆角
    parts.append(plot.rubble("leanheap", [(8.4, 7.9), (4.2, 9.5), (4.2, SOUTH), (8.4, SOUTH)], 90, 0.9, 5000))
    return join("leaning", parts)


def rafters():
    """斜屋剩下的屋頂：三根樑還架在牆上，中間斷了一根，木板掉得剩幾片"""
    k = kit("rafters")
    for i, (z, sag) in enumerate(((9.6, 0), (10.9, 0.9), (12.2, 0))):
        rod(k, (3.6, 2.75, z), (8.5, 2.9 - sag, z - 0.5), 0.11, RUNG, 0.06, n=10, seg=10)
    for x, a, b in ((4.3, 9.4, 11.0), (4.75, 9.4, 12.4), (7.4, 9.1, 10.9), (7.9, 9.0, 12.2)):
        board(k, (x, 2.93, a), (x + random.uniform(-0.1, 0.1), 2.93, b), (1, 0, 0), 0.3, 0.05)
    for _ in range(6):
        x, z = random.uniform(4.8, 7.6), random.uniform(9.8, 12.3)
        turn, long = random.uniform(0, math.pi), random.uniform(0.6, 1.2)
        dx, dz = math.cos(turn) * long, math.sin(turn) * long
        board(k, (x - dx, 0.45, z - dz), (x + dx, random.uniform(0.6, 1.4), z + dz), (-dz, 0.3, dx), 0.26, 0.05, RUNG)
    return k.mesh()


def notices():
    """貼在牆上的告示：清空地下街的公文，撕得剩一半，一張壓著一張"""
    k = kit("notices")
    dice = random.Random(11)
    walls = [((side * (SIDE - 0.11), z), -side) for side, z in ((-1, 3.75), (-1, 0.95), (-1, -0.45))]
    for (x, z), out in walls:
        for _ in range(4):
            w, h = dice.uniform(0.13, 0.21), dice.uniform(0.2, 0.32)
            q, y, lean, torn = z + dice.uniform(-0.3, 0.3), dice.uniform(1.25, 1.85), dice.uniform(-0.12, 0.12), dice.uniform(0.35, 1)
            tint = dice.uniform(0.75, 1)
            grid = []
            for i in range(7):
                v, row = i / 6, []
                for j in range(6):
                    u = j / 5 * 2 - 1
                    # 下緣撕掉一塊；沒黏牢的角捲起來
                    drop = v * (torn + (1 - torn) * 0.5 * (1 + math.sin(u * 4 + q * 7)))
                    curl = 0.05 * max(0, v - 0.55) * (1 + u)
                    row.append(Vector((x + out * (0.02 + curl), -(q + u * w + lean * drop), TOP + y + h - 2 * h * drop + lean * u * w)))
                grid.append(row)
            col = lambda r, c, p, tint=tint: [0.52 * tint, 0.46 * tint, 0.34 * tint]  # noqa: E731
            k.patch(grid, col)
            k.patch([g[::-1] for g in grid], col)
    return k.mesh()


def bays(side):
    """這一側有店面的拱"""
    return [z for z in BAYS if side < 0 or not MILL[0] < z < MILL[1]]


def stretches(side):
    """這一側的牆從哪砌到哪"""
    return [(NORTH, SOUTH)] if side < 0 else [(NORTH, MILL[0]), (MILL[1], SOUTH)]


def piers(name, side):
    """店面之間的石柱，從街面砌到起拱點"""
    way = -side
    stones = []
    blocks = []
    for lo, hi in stretches(side):
        edges = [lo, *(v for z in bays(side) if lo < z < hi for v in (z - SHOP.half, z + SHOP.half)), hi]
        blocks += zip(edges[::2], edges[1::2])
    for a, b in blocks:
        lo, hi = sorted((a * -way, b * -way))
        y = 0.0
        while y < SPRING - 0.05:
            tall = min(random.uniform(0.34, 0.5), SPRING - y)
            tall = SPRING - y if SPRING - y - tall < 0.2 else tall
            split = [lo, hi] if hi - lo < 1.0 or random.random() < 0.3 else [lo, lo + (hi - lo) * random.uniform(0.35, 0.65), hi]
            for p, q in zip(split, split[1:]):
                stones.append((quad(p + 0.012, q - 0.012, y + 0.012, y + tall - 0.012), random.uniform(0.02, 0.09), -0.8))
            y += tall
    return raise_wall(name, stones, at(side * SIDE, TOP - 0.1, 0, side * -math.pi / 2), 9000, 0.06)


def above(name, side):
    """拱以上的牆與樓上的窗"""
    parts = []
    for i, (lo, hi) in enumerate(stretches(side)):
        share, mid = (hi - lo) / (SOUTH - NORTH), (lo + hi) / 2
        shops = [z for z in bays(side) if lo < z < hi]
        parts.append(arcade(f"{name}{i}", side * SIDE, side, lo, hi, SPRING + TOP - 0.1, 4.6, [(z, SHOP) for z in shops], int(17000 * share)))
        upper = face(hi - lo, 3.2, windows=[((z - mid) * side, 0.36, 0.55, 1.45) for z in shops], deep=0.45)
        parts.append(raise_wall(f"{name}u{i}", upper, at(side * SIDE, 4.6, mid, side * -math.pi / 2), int(11000 * share), 0.08))
    if side > 0:
        parts.append(millrace.mouth(SIDE, side))
    return join(name, parts)


def backs():
    """店裡的後牆與隔牆，走不進去，只看得到"""
    parts = []
    for side in (-1, 1):
        for i, z in enumerate(bays(side)):
            parts.append(wall(f"b{side}{i}", -1.5, 1.5, 2.7, 900, at(side * (SIDE + 1.75), TOP - 0.1, z, side * -math.pi / 2)))
            for d in (-1, 1):
                parts.append(wall(f"c{side}{i}{d}", -0.95, 0.95, 2.7, 700, at(side * (SIDE + 1.1), TOP - 0.1, z + d * 1.55, 0 if d < 0 else math.pi)))
    return join("backs", parts)


GATE = Arch(1.75, 1.7)


def north():
    """最裡面的牆：中間一道拱，石階從那裡往上走"""
    # 沿著 z 砌好再轉到橫的
    ob = arcade("north", 0, -1, -SIDE - 0.6, SIDE + 0.6, 1.6 + TOP - 0.1, 7.8, [(0, GATE)], 16000)
    stones = []
    for lo, hi in ((-SIDE - 0.6, -GATE.half), (GATE.half, SIDE + 0.6)):
        stones += [([Vector((p.x, p.y)) for p in q], t, b) for q, t, b in courses(lo, hi, 1.6) if q[0].y < 1.55]
    low = [(quad(q[0].x, q[1].x, q[0].y, min(1.6, q[2].y)), t, b) for q, t, b in stones if min(1.6, q[2].y) - q[0].y > 0.1]
    ob.data.transform(Matrix.Rotation(-math.pi / 2, 4, "Z"))
    ob.data.transform(Matrix.Translation((0, -NORTH, 0)))
    foot = raise_wall("northlow", low, at(0, TOP - 0.1, NORTH, 0), 9000, 0.08)
    return join("north", [ob, foot])


def steps():
    """往上的石階，中間踩凹了"""
    stones, z, y = [], NORTH + 0.35, TOP
    for i in range(15):
        a = -1.9
        while a < 1.85:
            b = min(1.9, a + random.uniform(1.0, 1.9))
            b = 1.9 if 1.9 - b < 0.5 else b
            stones.append((quad(a + 0.01, b - 0.01, z - 0.42, z), y + 0.02 + random.uniform(-0.012, 0.012), y - 0.6))
            a = b
        z -= 0.4
        y += 0.24
    ob = lay("steps", stones, 0.05, 8000)
    for v in ob.data.vertices:
        v.co.z -= 0.05 * max(0, 1 - (v.co.x / 0.9) ** 2)
    walls = [wall(f"stair{s}", -3.4, 3.4, 7.4, 5000, at(s * 1.9, TOP - 0.2, NORTH - 3.0, -s * math.pi / 2)) for s in (-1, 1)]
    return ob, join("stairwalls", walls)


def spans():
    """撐著上面那座城的三道大拱，橫跨整條街"""
    big, parts = Arch(SIDE - 0.5, 3.0), []
    for i, z in enumerate(SPANS):
        ob = arcade(f"span{i}", 0, -1, -SIDE - 0.4, SIDE + 0.4, 5.0, 9.4, [(0, big)], 7000, 0.9)
        ob.data.transform(Matrix.Rotation(-math.pi / 2, 4, "Z"))
        ob.data.transform(Matrix.Translation((0, -z + 0.45, 0)))
        parts.append(ob)
    return join("spans", parts)


# ── 木作 ──


def joists():
    """大拱之間的木樑與樓板。漏光的地方是上面那座城的格柵"""
    k = kit("joists")
    x = -SIDE + 0.5
    while x < SIDE:
        for a, b in zip(SPANS, SPANS[1:]):
            rod(k, (x, 8.55, a), (x, 8.55, b), 0.15, n=6)
        x += 1.45
    z = SPANS[0] + 0.5
    while z < SPANS[-1]:
        x = -SIDE
        while x < SIDE - 0.2:
            b = min(SIDE, x + random.uniform(2.4, 4.4))
            if not any(math.hypot((x + b) / 2 - gx, z - gz) < 1.7 for gx, gz in GRATES):
                board(k, (x + 0.02, 8.8, z), (b - 0.02, 8.8, z), (0, 0, 1), 0.42, 0.06)
            x = b
        z += 0.46
    return k.mesh()


#: 天光漏下來的格柵 (x, z)
GRATES = ((-3.6, 1.2), (4.2, 5.6))


def lump(k, x, y, z, r, tall, col, neck=0.0, seg=9):
    """圓的東西：麵包、菜、罐子、鼓鼓的袋子。neck 是口縮到幾成"""
    swell = lambda t: r * max(0.02, math.sin(math.pi * min(1, 0.12 + t * (0.88 if neck == 0 else 0.62))) if t < 0.99 or neck == 0 else neck)  # noqa: E731
    k.tube([Vector((x, -z, TOP + y + tall * i / 6)) for i in range(7)], swell, tone(col), seg, 0.05)


def bread(k, dice, at):
    for _ in range(9):
        x, z = at(dice.random(), dice.random())
        lump(k, x, 0.89, z, dice.uniform(0.07, 0.11), 0.11, (0.42, 0.25, 0.11))


def pots(k, dice, at):
    for i in range(6):
        x, z = at(0.2 + 0.6 * (i % 2), (i + 0.5) / 6)
        lump(k, x, 0.89, z, dice.uniform(0.09, 0.13), dice.uniform(0.18, 0.36), (0.40, 0.22, 0.13), neck=0.55)


def greens(k, dice, at):
    for i, col in enumerate(((0.20, 0.26, 0.10), (0.42, 0.20, 0.08), (0.45, 0.38, 0.22))):
        for _ in range(8):
            x, z = at(dice.random(), (i + dice.random()) / 3)
            lump(k, x, 0.89, z, dice.uniform(0.05, 0.085), 0.12, col)


def bolts(k, dice, at):
    for i in range(7):
        z = (i + 0.5) / 7
        a, b = at(0.02, z), at(0.98, z)
        rod(k, (a[0], 0.96, a[1]), (b[0], 0.96, b[1]), 0.075, dice.choice((*AWNING, LINEN, WOOL)), n=3, seg=10)


def ironware(k, dice, at):
    for i in range(5):
        x, z = at(0.5, (i + 0.5) / 5)
        lump(k, x, 0.89, z, 0.1, 0.13, IRON, neck=0.95)
        rod(k, (x, 0.99, z), (x + dice.uniform(-0.1, 0.1), 1.0, z + 0.24), 0.014, IRON, n=2, seg=6)


def open_shop(side, z):
    """這家店前面有沒有被洗衣房或石台擋住"""
    return z > MILL[1] if side > 0 else z > -0.6


#: 店種：檯面上擺什麼、棚下掛什麼顏色的東西、腳邊的袋子裝什麼。多一種店就多一筆
TRADES = (
    (bread, (0.36, 0.22, 0.10), (0.36, 0.32, 0.25)),
    (pots, (0.38, 0.22, 0.14), None),
    (bolts, (0.28, 0.13, 0.10), None),
    (greens, (0.44, 0.40, 0.30), (0.30, 0.25, 0.17)),
    (ironware, IRON, None),
)


def stock(k, side, z, trade, seed):
    """把一家店填滿：檯面、棚下、腳邊"""
    goods, hung, sack = trade
    dice = random.Random(seed + 40)
    front, back = side * (SIDE - 0.28), side * (SIDE + 0.12)
    goods(k, dice, lambda a, b: (back + (front - back) * a, z - 1.05 + 1.5 * b))
    # 棚桿上掛一排
    x = side * (SIDE - 0.98)
    for i in range(6):
        q = z - 1.25 + i * 0.48 + dice.uniform(-0.08, 0.08)
        drop = dice.uniform(0.12, 0.3)
        rod(k, (x, 2.43, q), (x, 2.43 - drop, q), 0.008, RUNG, n=2, seg=5)
        lump(k, x, 2.2 - drop, q, dice.uniform(0.045, 0.075), 0.24, hung, seg=8)
    if sack:
        for i in range(3):
            lump(k, side * (SIDE - 0.42), 0, z - 0.9 + i * 0.44, dice.uniform(0.17, 0.21), dice.uniform(0.36, 0.5), sack, neck=0.5, seg=12)


def shutters(side):
    """樓上的窗：框、窗臺、兩片往外開的窗板"""
    k = kit("shuttersL" if side < 0 else "shuttersR")
    for i, z in enumerate(BAYS):
        if z not in bays(side):
            continue
        x = side * (SIDE - 0.05)
        for y in (4.68, 5.78):
            board(k, (x, y, z - 0.58), (x, y, z + 0.58), (0, 1, 0), 0.13, 0.1, RUNG)
        for dz in (-0.5, 0, 0.5):
            rod(k, (x, 4.7, z + dz), (x, 5.8, z + dz), 0.03 if dz == 0 else 0.055, RUNG, n=3, seg=6)
        for q in (-1, 1):
            # 旁邊就是檢修門的那一片掉了，只剩窗洞
            if side > 0 and abs(z + q * 1.2 - EAST_DOOR[0][2]) < 0.5:
                continue
            swing = 0.2 + 0.25 * ((i * 7 + q * 3 + side) % 3)
            hinge = (x, 4.72, z + q * 0.56)
            for n in range(3):
                a = 0.08 + n * 0.16
                px, pz = hinge[0] - side * a * math.sin(swing), hinge[2] + q * a * math.cos(swing)
                board(k, (px, 4.7, pz), (px, 5.76, pz), (-side * math.sin(swing), 0, q * math.cos(swing)), 0.15, 0.03, (0.13, 0.17, 0.16))
    return k.mesh()


def shop(k, side, z, seed):
    """一家店：檯面、層板、貨、半開的門板"""
    dice = random.Random(seed)
    x = side * (SIDE + 0.15)
    out = -side
    # 檯面與腳
    for i in range(3):
        d = x + out * (0.02 + i * 0.2)
        board(k, (d, 0.86, z - 1.12), (d, 0.86, z + 0.55), (1, 0, 0), 0.19, 0.05, RUNG)
    for dz in (-1.0, 0.42):
        for d in (0, 0.38):
            rod(k, (x + out * d, 0, z + dz), (x + out * d, 0.85, z + dz), 0.045, n=4)
    board(k, (x + out * 0.42, 0.62, z - 1.1), (x + out * 0.42, 0.62, z + 0.52), (0, 1, 0), 0.22, 0.03)
    # 後牆兩層架子
    deep = side * (SIDE + 1.5)
    for y in (1.15, 1.75):
        board(k, (deep, y, z - 1.15), (deep, y, z + 1.15), (1, 0, 0), 0.3, 0.04)
        a = z - 1.0
        while a < z + 1.0:
            r = dice.uniform(0.07, 0.12)
            if dice.random() < 0.75:
                tall = dice.uniform(0.16, 0.34)
                k.tube([Vector((deep, -a, TOP + y + 0.03 + tall * t)) for t in (0, 0.2, 0.55, 0.85, 1)], lambda t, r=r: r * (0.75 + 0.5 * math.sin(math.pi * min(1, t * 1.05))), tone((0.36, 0.23, 0.15)), 10, 0.05)
            a += r * 2 + dice.uniform(0.05, 0.16)
    # 靠牆立著的門板：收到一半就走了
    for i in range(2 + seed % 2):
        board(k, (x + out * (0.12 + 0.05 * i), 0.02, z + 0.86 + i * 0.13), (x - out * 0.1, 2.0, z + 0.9 + i * 0.13), (0, 0, 1), 0.3, 0.04)


def crate(k, x, z, s=0.27, y=0.0, turn=0.0):
    c, w = math.cos(turn), math.sin(turn)
    p = lambda dx, h, dz: (x + dx * c - dz * w, y + h, z + dx * w + dz * c)  # noqa: E731
    for h in (0.1, 0.27, 0.44):
        for q in (-1, 1):
            board(k, p(-s, h, q * s), p(s, h, q * s), (0, 1, 0), 0.15, 0.03)
            board(k, p(q * s, h, -s), p(q * s, h, s), (0, 1, 0), 0.15, 0.03)
    for q in (-0.18, 0, 0.18):
        board(k, p(-s - 0.02, 0.54, q), p(s + 0.02, 0.54, q), (-w, 0, c), 0.16, 0.03)


def wares():
    """十家店、街邊的箱子、棚架"""
    k = kit("wares")
    for side in (-1, 1):
        for i, z in enumerate(BAYS):
            if not open_shop(side, z):
                continue
            seed = i * 2 + (side > 0)
            shop(k, side, z, seed)
            stock(k, side, z, TRADES[seed % len(TRADES)], seed)
            # 遮陽棚的桿子，釘在牆上斜撐出來
            for dz in (-1.45, 1.45):
                rod(k, (side * SIDE, 2.95, z + dz), (side * (SIDE - 1.05), 2.45, z + dz), 0.04, n=5)
                rod(k, (side * SIDE, 1.95, z + dz), (side * (SIDE - 0.8), 2.5, z + dz), 0.03, n=4)
            rod(k, (side * (SIDE - 1.05), 2.45, z - 1.55), (side * (SIDE - 1.05), 2.45, z + 1.55), 0.045, n=6)
    for x, z, y, t in ((5.6, -7.2, 0, 0.3), (6.3, -7.25, 0, 1.2)):
        crate(k, x, z, y=y, turn=t)
    return k.mesh()


#: 牆上的火把 (哪一側, z, 腳下那層多高)；火由 client/world/oldtown.js 點
TORCHES = ((-1, -3.3, 1.5), (-1, 0, 0), (-1, 3.8, 0), (-1, 7.6, 0), (1, 3.8, 0), (1, 7.6, 0), (1, -7.0, 0))


def sconces():
    """鐵架與纏了油布的火把"""
    k = kit("sconces")
    for side, z, up in TORCHES:
        x = side * (SIDE - 0.06)
        rod(k, (x, up + 1.62, z), (x - side * 0.27, up + 1.72, z), 0.022, IRON, n=3, seg=7)
        ring = [Vector((x - side * 0.27 + 0.055 * math.cos(a), -(z + 0.055 * math.sin(a)), TOP + up + 1.74)) for a in (i / 12 * math.tau for i in range(13))]
        k.tube(ring, 0.014, IRON, 6, 0.05)
        rod(k, (x - side * 0.22, up + 1.42, z), (x - side * 0.3, up + 2.0, z), lambda t: 0.024 + 0.014 * t, RUNG, n=5, seg=8)
        rod(k, (x - side * 0.285, up + 1.9, z), (x - side * 0.32, up + 2.12, z), 0.052, (0.05, 0.035, 0.025), n=4, seg=9)
    return k.mesh()


def cloths(side):
    """這一側的棚布：每家一塊，中間垂、前緣剪成波浪"""
    k = kit("clothsL" if side < 0 else "clothsR")
    for i, z in enumerate(BAYS):
        if not open_shop(side, z):
            continue
        col = AWNING[(i * 2 + (side > 0)) % 3]
        grid = []
        for r in range(9):
            t = r / 8
            row = []
            for c in range(25):
                u = c / 24
                # 最後兩排是垂下來的邊
                if r < 7:
                    w = r / 6
                    x, y = SIDE - 1.08 * w, 2.98 - 0.5 * w - 0.09 * math.sin(math.pi * u) * math.sin(math.pi * w)
                else:
                    x = SIDE - 1.09 + 0.015 * math.sin(c)
                    y = 2.48 - (r - 6) * 0.13 * (0.75 + 0.35 * abs(math.sin(u * math.pi * 6)))
                row.append(Vector((side * x, -(z - 1.5 + 3 * u), TOP + y + 0.02 * math.sin(c * 1.9 + t * 3))))
            grid.append(row)
        stripe = lambda r, c, p, col=col: [v * (1.7 if (c // 3) % 2 else 0.8) * (0.85 + 0.2 * noise.noise(p * 3)) for v in (col if (c // 3) % 2 else LINEN)]  # noqa: E731
        k.patch(grid, stripe)
        k.patch([r[::-1] for r in grid], stripe)
    return k.mesh()


#: 橫過水道的曬衣繩：(z, 高, [(從哪, 多寬, 垂多長, 顏色)])
LINES = (
    (7.6, 4.3, [(0.1, 0.09, 0.95, (0.30, 0.16, 0.12)), (0.22, 0.12, 1.25, LINEN), (0.7, 0.09, 0.8, WOOL), (0.82, 0.08, 1.0, LINEN)]),
)


def lines(kind):
    """晾在頭上的衣服被單：城裡人走得急，沒有收"""
    k = kit("lines_" + kind)
    for z, high, sheets in LINES:
        sag = lambda u, high=high: high - 0.55 * math.sin(math.pi * u)  # noqa: E731
        if kind == "wood":
            rod(k, (-SIDE, high, z), (SIDE, high, z), 0.018, ROPE, 0.55, 24, 6)
            continue
        for start, wide, drop, col in sheets:
            grid = []
            for r in range(9):
                fall = r / 8
                row = []
                for c in range(15):
                    u = start + wide * c / 14
                    ripple = math.sin(c * 1.15 + start * 40) * 0.05 * (0.3 + fall)
                    row.append(Vector((-SIDE + 2 * SIDE * u, -(z + ripple), TOP + sag(u) - fall * drop)))
                grid.append(row)
            t = lambda r, c, p, col=col: [v * (0.8 + 0.25 * math.sin(c * 1.7 + r)) for v in col]  # noqa: E731
            k.patch(grid, t)
            k.patch([r[::-1] for r in grid], t)
    return k.mesh()


def market():
    """趕集日鋪在水道上的木板"""
    # 板面要壓在預告範圍（地面上 0.035）底下，不然危險的地方會被木板蓋住
    LEVEL = -0.012
    k = kit("market")
    for a, b in ((-4.5, -1.0), (1.2, 7.0)):
        z = a + 0.16
        while z < b:
            lo, hi = plot.span(BEND, z) or (-CANAL, CANAL) if z > 1.1 else (-CANAL, CANAL)
            x, end = lo - random.uniform(0.18, 0.42), hi + random.uniform(0.18, 0.42)
            while x < end - 0.05:
                e = end if end - x < 4.4 else x + random.uniform(3, 4)
                board(k, (x, LEVEL, z), (e - 0.02, LEVEL, z + random.uniform(-0.03, 0.03)), (0, 0, 1), 0.31, 0.055, RUNG if random.random() < 0.4 else WOOD)
                x = e
            z += 0.33
    return k.mesh()


def barricade():
    """拆走的木板：哥布林拿去堵在石階口"""
    k = kit("barricade")
    for i in range(13):
        s = -1 if i % 2 else 1
        x = s * random.uniform(1.9, 3.3)
        z = NORTH + random.uniform(0.18, 0.75)
        lean = random.uniform(-0.55, 0.55)
        board(k, (x - lean, 0.0, z + 0.25), (x + lean, random.uniform(1.3, 2.2), z - 0.15), (1, 0, 0.1), 0.3, 0.05)
    for y in (0.6, 1.25):
        for s in (-1, 1):
            board(k, (s * 1.75, y, NORTH + 0.62), (s * 3.6, y + random.uniform(-0.15, 0.15), NORTH + 0.66), (0, 1, 0), 0.26, 0.05, RUNG)
    return k.mesh()


# ── 弩 ──

#: 每一條弩線：(牆上的位置, 朝哪個方向)；要與 oldtown.ts 的 LANES 一致
BOWS = {"west": ((-4.8, NORTH + 0.1), 0), "east": ((3.3, NORTH + 0.1), 0), "bridge": ((-SIDE + 0.15, 0.1), math.pi / 2)}


def bows():
    """守城的弩：三張並排固定在木座上，朝下一點"""
    k = kit("bows")
    for (x0, z0), yaw in BOWS.values():
        c, s = math.cos(yaw), math.sin(yaw)
        # 局部：u 沿牆、f 往外
        p = lambda u, y, f: (x0 + u * c + f * s, y, z0 - u * s + f * c)  # noqa: E731
        for y in (0.72, 1.32):
            board(k, p(-1.05, y, 0.12), p(1.05, y, 0.12), (0, 1, 0), 0.2, 0.12)
        for u in (-0.95, 0.95):
            board(k, p(u, 0.05, 0.14), p(u, 1.75, 0.14), (c, 0, -s), 0.18, 0.12)
        for u in (-0.62, 0, 0.62):
            rod(k, p(u, 1.12, 0.05), p(u, 1.0, 0.8), 0.055, RUNG, n=4, seg=8)
            for d in (-1, 1):
                rod(k, p(u, 1.03, 0.72), p(u + d * 0.27, 1.05, 0.52), lambda t: 0.032 * (1.15 - 0.6 * t), IRON, n=4, seg=7)
            rod(k, p(u - 0.27, 1.05, 0.52), p(u, 1.09, 0.32), 0.008, ROPE, n=2, seg=5)
            rod(k, p(u + 0.27, 1.05, 0.52), p(u, 1.09, 0.32), 0.008, ROPE, n=2, seg=5)
            rod(k, p(u, 1.12, 0.3), p(u, 1.03, 0.95), 0.013, WOOD, n=3, seg=6)
    return k.mesh()


#: 拉發的鏈子掛在哪根柱上 (x, z)；要與 oldtown.ts 的 CHAINS 一致
CHAINS = {"west": (-6.6, 2.2), "east": (7.3, 3.2), "bridge": (-2.6, 2.6)}


def winches():
    """三根柱子，各垂一條鏈子與木把手"""
    k = kit("winches")
    for x, z in CHAINS.values():
        rod(k, (x + 0.05, -0.1, z - 0.42), (x, 2.35, z - 0.42), 0.085, n=9, seg=11)
        rod(k, (x, 2.25, z - 0.55), (x, 2.3, z + 0.08), 0.055, n=5)
        k.lash(Vector((x, -(z - 0.42), TOP + 2.2)), 0.11, 4, 0.16)
        for i in range(14):
            y, turn = 2.2 - i * 0.075, i % 2 * math.pi / 2
            ring = [Vector((x + 0.026 * math.cos(a) * math.cos(turn), -z - 0.026 * math.cos(a) * math.sin(turn), TOP + y + 0.05 * math.sin(a))) for a in (j / 10 * math.tau for j in range(11))]
            k.tube(ring, 0.009, IRON, 5, 0.05)
        rod(k, (x - 0.13, 1.14, z), (x + 0.13, 1.14, z), 0.03, RUNG, n=4)
    return k.mesh()


def grooves():
    """三條弩線在石板上磨出來的刻痕：多年的箭頭都落在同一條線上"""
    k = kit("grooves")
    for lane, (x0, z0, x1, z1) in {"west": (-4.8, -7.3, -4.8, 4.75), "east": (3.3, -7.3, 3.3, 8.6), "bridge": (-8.3, 0.1, 4.6, 0.1)}.items():
        long = math.hypot(x1 - x0, z1 - z0)
        ux, uz = (x1 - x0) / long, (z1 - z0) / long
        for edge in (-1, 1):
            d = 0.0
            while d < long:
                e = min(long, d + random.uniform(0.25, 0.7))
                off = edge * (1 + random.uniform(-0.03, 0.03))
                p = (x0 + ux * d - uz * off, z0 + uz * d + ux * off)
                q = (x0 + ux * e - uz * off, z0 + uz * e + ux * off)
                # 橋以外的水道上沒有石板可刻
                if not (abs(p[0]) < CANAL and p[1] < -0.9) and not any(plot.holds(BEND, *c) for c in (p, q)):
                    w = random.uniform(0.018, 0.034)
                    row = lambda c: [Vector((c[0] - uz * w * s, -(c[1] + ux * w * s), TOP + 0.028)) for s in (-1, 1)]  # noqa: E731
                    k.patch([row(p), row(q)], lambda r, c, v: [0.66 * random.uniform(0.6, 1), 0.63 * random.uniform(0.6, 1), 0.57 * random.uniform(0.6, 1)])
                d = e + random.uniform(0.1, 0.45)
    return k.mesh()


def panes(side):
    """這一側窗裡的光：顏色就是亮度"""
    k = kit("panesL" if side < 0 else "panesR")
    for i, z in enumerate(BAYS):
        if z not in bays(side):
            continue
        lit = (i * 3 + (side > 0)) % 4 != 1
        col = (1.0, 0.46, 0.15) if lit else (0.05, 0.06, 0.08)
        x = side * (SIDE + 0.36)
        grid = [[Vector((x, -(z + dz), y)) for dz in ((-0.4, 0.4) if side < 0 else (0.4, -0.4))] for y in (5.1, 6.1)]
        k.patch(grid, lambda r, c, p, col=col: list(col))
    return k.mesh()


def washtop(kind):
    x0, x1, z0, z1 = WASH
    plan = lambda *_: [  # noqa: E731
        Beams([(5.5, 0.85)]),
        Parapet("east", lambda k: 0.4),
        Hatch(x1 - 1.0, z0 + 1.1),
        WashLine((x0 + 0.5, z0 - 0.05), (x1 - 0.1, z0 - 0.05), 1.5, [(0.06, 0.26, 1.0, LINEN), (0.38, 0.22, 0.8, (0.30, 0.16, 0.12)), (0.68, 0.24, 0.95, LINEN)]),
        Bedrolls([(x1 - 0.55, z1 - 0.7, 1.5, WOOL)]),
    ]
    made = fit(plan, WASH, 1.5, kind)
    return join(f"{kind}_wash", made if isinstance(made, list) else [made])


DOOR = (0.5, 0.45, 1.1)
EAST_DOOR = ((SIDE - 0.1, TOP + uptown.THREE + 0.03, -7.08), -math.pi / 2)
PARTS = {
    **{name: lambda name=name: west(name) for name in WEST},
    "east": east,
    "plaza": lambda: street("plaza", -8.8, 8.8, NORTH - 0.1, -4.7, 40, 9000, packed=True),
    "ruin": lambda: ruin("stone"),
    "ruin_wood": lambda: ruin("wood"),
    "leaning": leaning,
    "rafters": rafters,
    "indoors": indoors,
    "approach": approach,
    "notices": notices,
    "bridge": lambda: street("bridge", -CANAL, CANAL, -0.9, 1.1, 9, 3000, packed=True),
    "bed": bed,
    "kerbs": kerbs,
    "pierL": lambda: piers("pierL", -1),
    "pierR": lambda: piers("pierR", 1),
    "aboveL": lambda: above("aboveL", -1),
    "aboveR": lambda: above("aboveR", 1),
    "backs": backs,
    "northwall": north,
    "stairs": steps,
    "spans": spans,
    "wash": lambda: house("wash", WASH, 1.3, {"south": {"door": DOOR}, "west": {"door": (-1.7, 0.45, 1.1), "windows": [(1.3, 0.3, 0.45, 0.95)]}, "north": {"windows": [(0.5, 0.3, 0.45, 0.95)]}}),
    "washroof": lambda: slab_roof("washroof", WASH, 1.5),
    **{f"{k}_wash": lambda k=k: washtop(k) for k in ("stone", "wood", "cloth")},
    **uptown.PARTS,
    **millrace.PARTS,
    "sluice": lambda: millrace.sluice((7.4, 3, -4.4), (4.3, 0, -1.5)),
    "millrope": lambda: millrace.hoist([(8.35, 2.86, -0.5), (8.3, 5.25, -5.1), (4.95, 5.35, -5.4)]),
    # 高橋東端：從第五層那一邊閂上的檢修門
    "eastdoor": lambda: doors.shut("eastdoor", *EAST_DOOR),
    "eastlight": lambda: doors.leak("eastlight", *EAST_DOOR),
    "joists": joists,
    "wares": wares,
    "sconces": sconces,
    "lines_wood": lambda: lines("wood"),
    "lines_cloth": lambda: lines("cloth"),
    "market": market,
    "barricade": barricade,
    "bows": bows,
    "winches": winches,
    "grooves": grooves,
    **{f"{name}{tag}": lambda make=make, side=side: make(side) for name, make in (("cloths", cloths), ("shutters", shutters), ("panes", panes)) for tag, side in (("L", -1), ("R", 1))},
}

if __name__ == "__main__":
    run(PARTS, sys.argv[sys.argv.index("--") + 1 :], "oldtown.glb")
