"""大水車與它住的水道：木輪、渡槽、輪軸與捲繩、對岸一層層的人家。哪一座場地都能放；座標是場上的 (x, 離地高度, z)。
輪子的零件以輪心為原點，畫面端才轉得動；其餘照場地座標。尺寸要與 client/set/millrace.js 一致。"""
import math
import random

from mathutils import Vector

from carpentry import board, kit, rod, tone
from dwelling import face, join, raise_wall
from masonry import at, quad
from stonework import TOP, rock
from timber import IRON, ROPE, RUNG, WOOD
from vault import Arch, arcade, pale

#: 輪心 (x, 高, z)、半徑、半寬
HUB, R, HALF = (9.7, 2.6, -0.5), 3.5, 0.52
BUCKETS, ARMS = 28, 8
#: 對岸人家的牆在哪個 x；水面多低
FAR, WATER = 13.6, -1.9
WET, SLIME = (0.115, 0.082, 0.055), (0.085, 0.10, 0.045)
#: 對岸的窗：(z, 窗臺高, 半寬, 高, 亮不亮)
HOMES = (
    (-6.6, 1.0, 0.34, 0.8, 1), (-7.4, 3.4, 0.3, 0.7, 0), (6.2, 0.5, 0.34, 0.8, 1), (6.9, 2.9, 0.3, 0.75, 0),
    (-5.4, 5.3, 0.3, 0.7, 0), (-2.4, 6.3, 0.34, 0.8, 1), (0.9, 6.1, 0.3, 0.7, 1), (3.9, 6.0, 0.34, 0.8, 0),
    (-4.2, 8.4, 0.3, 0.7, 1), (-0.6, 8.8, 0.3, 0.7, 0), (2.2, 8.4, 0.3, 0.7, 1),
)  # fmt: skip

#: 對岸的大暗渠口：中心 z、底邊半寬、起拱的高度、拱頂的高度。整座水車都塞得進去，旁邊的窗還不到它的十分之一。
#: 水從這裡出山；與 client/set/millrace.js 的 DRAIN 一致
DRAIN = (0.5, 4.3, 1.2, 5.1)


def bore(y):
    """這個高度的洞有多寬（半寬）"""
    _, half, spring, top = DRAIN
    return half if y <= spring else half * math.sqrt(max(0, 1 - ((y - spring) / (top - spring)) ** 2)) ** 0.9


def slabs(tall=0.3):
    """把拱切成一層層，給 face() 的 gaps"""
    _, half, spring, top = DRAIN
    out, y = [(half, WATER - 0.6, spring)], spring
    while y < top - 0.05:
        out.append((bore(y + tall * 0.6), y, min(top, y + tall)))
        y += tall
    return out


def on(a, r):
    """輪上的一點：a 是從最高處往南轉多少"""
    return -TOP + r * math.cos(a), r * math.sin(a)


def wheel():
    k = kit("wheel")
    step = math.tau / BUCKETS
    for side in (-1, 1):
        x = side * HALF
        # 兩圈輪緣：外圈拼木、內圈壓條，接頭錯開
        for i in range(BUCKETS):
            for r, wide, dx, shift in ((R - 0.2, 0.4, 0, 0), (R - 0.52, 0.16, side * 0.05, 0.5)):
                a, b = (i + shift) * step, (i + 1.04 + shift) * step
                (y0, z0), (y1, z1) = on(a, r), on(b, r)
                mid = (a + b) / 2
                board(k, (x + dx, y0, z0), (x + dx, y1, z1), (0, math.cos(mid), math.sin(mid)), wide, 0.09, WET if i % 5 else SLIME)
        # 輻條成對夾住輪軸
        for i in range(ARMS):
            a = i * math.tau / ARMS
            for off in (-0.17, 0.17):
                ux, uz = math.cos(a), math.sin(a)
                p = lambda r, ux=ux, uz=uz, off=off: (x * 0.9, -TOP + r * ux - off * uz, r * uz + off * ux)  # noqa: E731
                board(k, p(0.1), p(R - 0.3), (0, -uz, ux), 0.15, 0.12, WOOD)
        # 輻條之間的斜撐
        for i in range(ARMS):
            (y0, z0), (y1, z1) = on(i * math.tau / ARMS, 1.9), on((i + 1) * math.tau / ARMS, 1.9)
            rod(k, (x * 0.9, y0, z0), (x * 0.9, y1, z1), 0.055, RUNG, n=5, seg=7)
    # 水斗：底在前、口朝後，下降的那一側才裝得住水
    for i in range(BUCKETS):
        a = i * step
        (y0, z0), (y1, z1), (y2, z2) = on(a, R - 0.55), on(a - step * 0.25, R - 0.3), on(a - step * 1.0, R - 0.02)
        for (p, q), (s, t) in (((y0, z0), (y1, z1)), ((y1, z1), (y2, z2))):
            cy, cz = (p + s) / 2, (q + t) / 2
            long = math.hypot(s - p, t - q)
            board(k, (-HALF, cy, cz), (HALF, cy, cz), (0, (s - p) / long, (t - q) / long), long + 0.03, 0.045, SLIME if i % 3 == 0 else WET)
    # 輪軸與鐵箍
    rod(k, (-0.95, -TOP, 0), (0.95, -TOP, 0), 0.27, WOOD, n=10, seg=14)
    for x in (-0.62, -0.38, 0.38, 0.62):
        ring = [Vector((x, 0.29 * math.cos(a), 0.29 * math.sin(a))) for a in (i / 18 * math.tau for i in range(19))]
        k.tube(ring, 0.035, IRON, 7, 0.05)
    return k.mesh()


def shaft():
    """跟著輪子一起轉的軸：穿過牆口，捲著繩"""
    k = kit("shaft")
    rod(k, (-1.75, -TOP, 0), (1.35, -TOP, 0), 0.2, WOOD, n=12, seg=12)
    for i in range(9):
        x = -1.62 + i * 0.062
        k.tube([Vector((x, 0.235 * math.cos(a), 0.235 * math.sin(a))) for a in (j / 16 * math.tau for j in range(17))], 0.034, ROPE, 6, 0.1)
    for x in (-1.7, -1.02):
        for i in range(8):
            a = i * math.tau / 8
            board(k, (x, -TOP + 0.36 * math.cos(a), 0.36 * math.sin(a)), (x, -TOP + 0.36 * math.cos(a + 0.82), 0.36 * math.sin(a + 0.82)), (0, math.cos(a + 0.4), math.sin(a + 0.4)), 0.2, 0.05, RUNG)
    return k.mesh()


def flume(k):
    """渡槽：從北邊的山壁出來，一路架到輪頂"""
    x, z0, z1 = HUB[0], -9.4, HUB[2] - 0.35
    high = lambda z: 6.42 - 0.02 * (z - z0)  # noqa: E731
    for i in range(3):
        d = -0.26 + i * 0.26
        board(k, (x + d, high(z0), z0), (x + d, high(z1), z1), (1, 0, 0), 0.27, 0.06, WET)
    for s in (-1, 1):
        for h in (0.13, 0.36):
            board(k, (x + s * 0.4, high(z0) + h, z0), (x + s * 0.4, high(z1) + h, z1), (0, 1, 0), 0.24, 0.055, WOOD if h > 0.2 else WET)
        z = z0 + 0.4
        while z < z1:
            board(k, (x + s * 0.45, high(z) - 0.1, z), (x + s * 0.45, high(z) + 0.55, z), (0, 0, 1), 0.12, 0.07, RUNG)
            z += 1.05
    for z in (-8.0, -4.7):
        # 兩腳架：腳站在水裡，中間兩道交叉
        for s in (-1, 1):
            rod(k, (x + s * 0.95, WATER - 0.4, z), (x + s * 0.5, high(z) - 0.12, z), 0.115, WOOD, n=10, seg=10)
        rod(k, (x - 0.75, high(z) - 0.14, z), (x + 0.75, high(z) - 0.14, z), 0.1, RUNG, n=5)
        for a, b in ((0.2, 2.9), (3.1, 5.6)):
            rod(k, (x - 0.8, a, z + 0.1), (x + 0.75, b, z + 0.1), 0.055, RUNG, n=6, seg=7)
            rod(k, (x + 0.8, a, z - 0.1), (x - 0.75, b, z - 0.1), 0.055, RUNG, n=6, seg=7)


def grate():
    """暗渠口的大鐵柵：直柱比人的腿還粗，中間兩根被什麼從裡面頂開了；兩道橫箍只剩兩頭"""
    k = kit("millgrate")
    c, half, *_ = DRAIN
    x = FAR + 0.25
    n = 8
    for i in range(n):
        off = -half + 0.5 + i * (2 * half - 1.0) / (n - 1)
        z, top = c + off, DRAIN[2]
        while bore(top) > abs(off) + 0.05 and top < DRAIN[3]:
            top += 0.1
        # 被頂開的那兩根：各往旁邊、往外彎
        push = {4: -0.42, 5: 0.5}.get(i, 0.0)
        pts = []
        for j in range(23):
            t = j / 22
            b = math.exp(-(((t - 0.36) / 0.2) ** 2))
            pts.append(Vector((x - abs(push) * 1.1 * b, -(z + push * b), TOP + WATER - 0.4 + (top + 0.25 - WATER + 0.4) * t)))
        k.tube(pts, 0.135, IRON, 10, 0.1)
    for y in (2.1,):
        for s in (-1, 1):
            a, b = c + s * (half - 0.15), c + s * 1.75
            k.tube([Vector((x - 0.02, -(a + (b - a) * t), TOP + y + 0.12 * t * t)) for t in (j / 8 for j in range(9))], 0.1, IRON, 8, 0.1)
    return k.mesh()


def alms(k):
    """上頭人家垂到水面的籃子：很長的一條繩"""
    bx, bz = FAR - 0.62, 2.0
    high = 6.1 - 0.55
    rod(k, (bx, high, 1.3), (bx, high, bz + 0.1), 0.05, RUNG, n=4, seg=6)
    rod(k, (bx, high, bz), (bx, -0.9, bz), 0.018, ROPE, 0.03, 16, 6)
    for i in range(7):
        r, y = 0.2 + 0.05 * math.sin(i / 6 * math.pi * 0.8), -1.3 + i * 0.062
        k.tube([Vector((bx + r * math.cos(a), -bz + r * math.sin(a), TOP + y)) for a in (j / 14 * math.tau for j in range(15))], 0.036, WOOD if i % 2 else RUNG, 6, 0.12)
    for a in (0.4, 2.5, 4.6):
        rod(k, (bx + 0.21 * math.cos(a), -0.92, bz + 0.21 * math.sin(a)), (bx, -0.5, bz), 0.012, ROPE, n=3, seg=5)


def works():
    """不會轉的木頭：渡槽、軸座、對岸人家的陽台與跳板"""
    k = kit("millworks")
    flume(k)
    alms(k)
    x, y, z = HUB
    # 軸座：街這一側兩根粗柱夾著
    for px in (8.62, 10.75):
        for s in (-1, 1):
            rod(k, (px, WATER if px > 9 else -0.1, z + s * 0.42), (px, y + 0.5, z + s * 0.24), 0.13, WOOD, n=8, seg=10)
        board(k, (px, y - 0.3, z - 0.55), (px, y - 0.3, z + 0.55), (1, 0, 0), 0.3, 0.16, RUNG)
        board(k, (px, y + 0.42, z - 0.5), (px, y + 0.42, z + 0.5), (1, 0, 0), 0.26, 0.12, RUNG)
    # 對岸的陽台：斜撐、板、欄杆，各家長短不一
    dice = random.Random(7)
    for i, (hz, sill, half, _, lit) in enumerate(HOMES):
        if i % 3 == 1:
            continue
        deep, w, low = dice.uniform(0.7, 1.1), half + dice.uniform(0.35, 0.7), sill - 0.55
        for q in range(4):
            d = FAR - 0.1 - deep * (q + 0.5) / 4
            board(k, (d, low, hz - w), (d, low, hz + w), (1, 0, 0), deep / 4 - 0.02, 0.05, WOOD)
        for s in (-1, 1):
            rod(k, (FAR, low - 0.8, hz + s * w * 0.8), (FAR - deep, low - 0.05, hz + s * w * 0.8), 0.045, RUNG, n=4, seg=6)
            rod(k, (FAR - deep, low, hz + s * w), (FAR - deep, low + 0.72, hz + s * w), 0.035, RUNG, n=4, seg=6)
        for h in (0.4, 0.72):
            rod(k, (FAR - deep, low + h, hz - w), (FAR - deep, low + h, hz + w), 0.028, RUNG, n=5, seg=6)
    return k.mesh()


def homes():
    """晾在對岸的布，和各家的燈（顏色就是亮度）"""
    k = kit("millpanes")
    for z, sill, half, tall, lit in HOMES:
        col = [(0.05, 0.06, 0.08), (0.95, 0.44, 0.15)][lit]
        grid = [[Vector((FAR + 0.24, -(z + d * half), TOP + y)) for d in (1, -1)] for y in (sill, sill + tall)]
        k.patch(grid, lambda r, c, p, col=col: [v * random.uniform(0.7, 1) for v in col])
    return k.mesh()


def race():
    """水道的石頭：對岸一整面人家的牆、北邊渡槽出來的山壁、街邊的石檻與輪坑"""
    lo, hi = -10.5, 8.5
    mid, base = (lo + hi) / 2, WATER - 0.6
    windows = [(z - mid, half, sill - base, sill + tall - base) for z, sill, half, tall, _ in HOMES]
    far = raise_wall("far", face(hi - lo, 14, windows=windows, deep=0.4, gaps=[(DRAIN[0] - mid, half, y0 - base, y1 - base) for half, y0, y1 in slabs()]), at(FAR, TOP + base, mid, -math.pi / 2), 15000, 0.09)
    end = raise_wall("end", face(5.4, 13.0, windows=[(1.3, 0.62, 7.7, 9.6)], deep=0.5), at(11, TOP + base, -9.4, 0), 6000, 0.09)
    sill, z = [], HUB[2] - 3.9
    while z < 7.1:
        e = min(7.2, z + random.uniform(0.7, 1.2))
        sill.append((quad(8.5, 9.0, z + 0.015, e - 0.015), TOP + random.uniform(0.3, 0.42), WATER - 0.5))
        z = e
    return join("race", [far, end, rock("sill", sill, (0, 0, 0), 0.06, 3500, 0.5)])


#: 牆上給水車開的口：[(中心 z, 拱)]，南邊那道小的看得到落水；從多高起拱、牆頂多高
MOUTHS, SPRING, CROWN = ((HUB[2], Arch(3.55, 2.7)), (5.6, Arch(1.6, 1.6))), 4.3, 7.8
#: 開口這一段牆從哪到哪
SPAN = (HUB[2] - 4.3, 7.6)


def mouth(x, side):
    """牆上的大口：這圈老石拱比整條街都早"""
    mid = sum(SPAN) / 2
    ob = arcade("mouth", x, side, *SPAN, SPRING, CROWN, MOUTHS, 12000, 1.0)
    edges = [SPAN[0], *(v for z, arch in MOUTHS for v in (z - arch.half - 0.02, z + arch.half + 0.02)), SPAN[1]]
    stones = []
    for lo, hi in zip(edges[::2], edges[1::2]):
        a, b = sorted(((lo - mid) * side, (hi - mid) * side))
        # 柱腳一路砌到水裡
        y = WATER - 0.4
        while y < SPRING:
            tall = min(random.uniform(0.45, 0.62), SPRING - y)
            tall = SPRING - y if SPRING - y - tall < 0.25 else tall
            stones.append((quad(a + 0.012, b - 0.012, y + 0.012, y + tall - 0.012), random.uniform(0.1, 0.18), -1.0))
            y += tall
    legs = raise_wall("legs", stones, at(x, TOP - 0.05, mid, side * -math.pi / 2), 7000, 0.06)
    return join("mouth", [ob, pale(legs, 0.25)])


def hoist(points):
    """從輪軸牽出去的繩：依序經過這些點"""
    k = kit("millrope")
    for a, b in zip(points, points[1:]):
        rod(k, a, b, 0.02, ROPE, 0.05 * math.dist(a, b) / 3, 12, 6)
    for x, y, z in points[1:-1]:
        ring = [Vector((x, -z + 0.13 * math.cos(a), TOP + y + 0.13 * math.sin(a))) for a in (i / 14 * math.tau for i in range(15))]
        k.tube(ring, 0.045, tone(RUNG), 7, 0.05)
    return k.mesh()


def sluice(loft, street):
    """水閘的把手：閣樓上一根長木桿，另外牽一條繩子垂到街上。loft、street：(x, 離地高度, z)"""
    k = kit("sluice")
    x, y, z = loft
    for s in (-1, 1):
        rod(k, (x + 0.45, y, z + s * 0.14), (x + 0.45, y + 0.95, z + s * 0.1), 0.055, RUNG, n=4, seg=8)
    rod(k, (x + 0.45, y + 0.86, z - 0.24), (x + 0.45, y + 0.86, z + 0.24), 0.035, IRON, n=2, seg=8)
    rod(k, (x - 0.35, y + 1.18, z), (x + 1.5, y + 0.45, z), lambda t: 0.035 + 0.03 * t, WOOD, n=8, seg=9)
    x, y, z = street
    # 從洗衣房的牆上伸出來的木臂，繩子末端打著結，紅布條看得遠
    rod(k, (x + 0.75, y + 2.55, z), (x - 0.02, y + 2.6, z), 0.05, RUNG, n=5, seg=8)
    rod(k, (x + 0.7, y + 1.75, z), (x + 0.2, y + 2.55, z), 0.035, RUNG, n=4, seg=7)
    rod(k, (x, y + 2.6, z), (x + 0.02, y + 0.95, z), 0.022, ROPE, n=10, seg=7)
    k.lash(Vector((x + 0.02, -z, TOP + y + 1.0)), 0.04, 4, 0.14)
    for i in range(3):
        a = (x + 0.02, y + 1.3, z)
        board(k, a, (x + 0.12 * (i - 1), y + 0.98 - 0.05 * i, z + 0.07 * (i - 1)), (1, 0, 0.3 * i), 0.07, 0.01, (0.34, 0.09, 0.06))
    return k.mesh()


PARTS = {"wheel": wheel, "shaft": shaft, "millworks": works, "millpanes": homes, "millgrate": grate, "race": race}
