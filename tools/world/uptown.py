"""舊地城的樓上：石台、石階、修橋的鷹架、過街的高橋、晾衣閣樓、吊籃。
尺寸要與 src/rules/arenas/oldtown.ts 的 upper() 一致；座標都是場上的 (x, 離地高度, z)。
石階、鷹架、棧橋都收參數，別的場地直接拿去用。
"""
import math
import random

from mathutils import Matrix, Vector

from carpentry import board, kit, rod, tone
from dwelling import house, join, slab_roof
from masonry import quad
from rooftop import LINEN, WOOL
from stonework import TOP, rock
from timber import IRON, ROPE, RUNG, WOOD

ONE, TWO, THREE = 1.5, 3.0, 4.5
LANDING = (-8.7, -6, -7.75, -2.4)
SCAFFOLD = (-7.95, -6.05, -7.5, -4.2)
LOFT = (5.6, 8.6, -7.6, -3)
BRIDGE = (-8.8, 8.8, -7.6, -6)
STAIRS = {"landstairs": ((-7, -0.8), (-7, -2.4)), "washstairs": ((5.5, 3.6), (5.5, 2))}


# ── 可以搬去別的場地用的 ──


def stair(name, foot, head, half, high, count=6, tris=3600):
    """一道實心石階。foot、head：上下兩頭的 (x, z)，沿 x 或 z；每一階是一兩塊厚石頭，中間踩凹"""
    along = Vector((head[0] - foot[0], head[1] - foot[1]))
    way, side, stones = along.normalized(), Vector((-along.y, along.x)).normalized(), []
    for i in range(count):
        a, b = Vector(foot) + along * (i / count), Vector(foot) + along * ((i + 1) / count)
        top = TOP + high * (i + 1) / count
        cut = random.uniform(-0.3, 0.3) * half
        for p, q in ((-half, cut), (cut, half)) if i % 2 else ((-half, half),):
            p, q = p + 0.008 + random.uniform(-0.05, 0.0) * (p == -half), q - 0.008 + random.uniform(0, 0.05) * (q == half)
            ring = [a - way * 0.03 + side * p, a - way * 0.03 + side * q, b + side * q, b + side * p]
            if (ring[1] - ring[0]).cross(ring[2] - ring[1]) < 0:
                ring.reverse()
            stones.append((ring, top + random.uniform(-0.012, 0.012), TOP - 0.3))
    ob = rock(name, stones, (0, 0, 0), 0.045, tris, 0.45)
    mid = (Vector(foot) + Vector(head)) / 2
    for v in ob.data.vertices:
        off = (Vector((v.co.x, -v.co.y)) - mid).dot(side) / half
        if v.co.z > TOP + 0.05:
            v.co.z -= 0.028 * max(0, 1 - (off / 0.6) ** 2)
    return ob


def planking(k, box, y, across="x", gap=0.02, wide=0.27, col=RUNG, over=0.08):
    """一面木板地。across：木板順著哪個方向"""
    x0, x1, z0, z1 = box
    a, end = (z0, z1) if across == "x" else (x0, x1)
    while a < end - 0.06:
        w = min(random.uniform(wide * 0.8, wide * 1.15), end - a)
        c, dip = a + w / 2, random.uniform(-0.012, 0.008)
        s, t = random.uniform(-0.02, over), random.uniform(-0.02, over)
        if across == "x":
            board(k, (x0 - s, y - 0.03 + dip, c), (x1 + t, y - 0.03 + dip, c), (0, 0, 1), w - gap, 0.055, col)
        else:
            board(k, (c, y - 0.03 + dip, z0 - s), (c, y - 0.03 + dip, z1 + t), (1, 0, 0), w - gap, 0.055, col)
        a += w


def trestle(k, box, low, y, up=0.0, lean=0.05, skip=()):
    """木架子的一層：四角的立柱、橫檔、斜撐、上面的木板地。low 踩在多高、y 台面多高、up 立柱高過台面多少"""
    x0, x1, z0, z1 = box
    posts = [(x, z) for x in (x0 + 0.08, x1 - 0.08) for z in (z0 + 0.1, z1 - 0.1)]
    for x, z in posts:
        rod(k, (x + random.uniform(-lean, lean), low - 0.05, z + random.uniform(-lean, lean)), (x, y + up, z), 0.075, n=8, seg=10)
        k.lash(Vector((x, -z, TOP + y - 0.12)), 0.1, 4, 0.15)
    for x in (x0 + 0.08, x1 - 0.08):
        rod(k, (x, y - 0.13, z0 - 0.12), (x, y - 0.13, z1 + 0.12), 0.065, n=6)
        if x not in skip:
            rod(k, (x, low + 0.1, z0 + 0.12), (x, y - 0.18, z1 - 0.12), 0.042, n=6)
    for z in (z0 + 0.1, z1 - 0.1):
        rod(k, (x0 - 0.1, y - 0.2, z), (x1 + 0.1, y - 0.2, z), 0.055, n=5)
    planking(k, box, y)


def railing(k, x0, x1, y, z, gaps=(), high=0.82):
    """橋邊的欄杆：柱子之間只拉繩，看得到後面的人。gaps：[(x, 半寬)] 梯口讓開"""
    count = max(2, round((x1 - x0) / 1.35))
    stops = [x0 + (x1 - x0) * i / count for i in range(count + 1)]
    free = lambda x: all(abs(x - c) >= h for c, h in gaps)  # noqa: E731
    for x in stops:
        if free(x):
            rod(k, (x, y - 0.22, z), (x + random.uniform(-0.03, 0.03), y + high, z), 0.042, n=4, seg=8)
    for a, b in zip(stops, stops[1:]):
        if free(a) and free(b) and all(not a < c < b for c, _ in gaps):
            for h, sag in ((high - 0.06, 0.07), (high * 0.5, 0.09)):
                rod(k, (a, y + h, z), (b, y + h, z), 0.016, ROPE, sag, 7, 6)


def hung(k, a, b, sheets):
    """一條繩上晾的布，兩面都看得到。a、b：繩的兩端；sheets：[(從哪、多寬、垂多長、顏色)]"""
    a, b = Vector(a), Vector(b)
    flat = Vector((b.z - a.z, 0, a.x - b.x)).normalized()
    for start, wide, drop, col in sheets:
        grid = []
        for r in range(9):
            fall, row = r / 8, []
            for c in range(17):
                u = start + wide * c / 16
                p = a.lerp(b, u) + flat * math.sin(c * 1.15 + start * 40) * 0.05 * (0.3 + fall)
                row.append(Vector((p.x, -p.z, TOP + p.y - 0.16 * math.sin(math.pi * u) - fall * drop - 0.05 * fall * math.sin(c * 0.55 + start * 5))))
            grid.append(row)
        t = lambda r, c, p, col=col: [v * (0.8 + 0.25 * math.sin(c * 1.7 + r)) for v in col]  # noqa: E731
        k.patch(grid, t)
        k.patch([r[::-1] for r in grid], t)


# ── 舊地城的 ──


def landing():
    """石台：底下是兩間堵起來的店，上面是二樓住戶的門口"""
    return house("landing", LANDING, ONE - 0.2, {"east": {"door": (-1.35, 0.5, 1.0), "windows": [(0.9, 0.34, 0.42, 0.92)]}, "south": {}})


def scaffold():
    """修橋的鷹架，搭在石台上，頂著橋的西頭"""
    k = kit("scaffold")
    trestle(k, SCAFFOLD, ONE, TWO)
    x0, x1, z0, _ = SCAFFOLD
    for x in (x0 + 0.08, x1 - 0.08):
        for z in (z0 + 0.1, -6.12):
            rod(k, (x, TWO - 0.1, z), (x, THREE - 0.16, z), 0.07, n=6, seg=10)
            k.lash(Vector((x, -z, TOP + THREE - 0.3)), 0.095, 4, 0.14)
    rod(k, (x1 - 0.08, TWO + 0.1, z0 + 0.15), (x1 - 0.08, THREE - 0.25, -6.2), 0.04, n=6)
    # 工匠留下的一疊備料，靠牆
    for i in range(4):
        board(k, (-7.85, TWO + 0.04 + i * 0.055, -7.3), (-7.8 + 0.03 * i, TWO + 0.04 + i * 0.055, -5.6), (1, 0, 0), 0.22, 0.05)
    return k.mesh()


def wreck():
    """鷹架被拉倒之後：木頭橫七豎八攤在石台邊"""
    k = kit("wreck")
    for i in range(15):
        x, z = random.uniform(-5.7, -4.6), random.uniform(-5.9, -3.9)
        turn, long = random.uniform(0, math.pi), random.uniform(0.7, 1.35)
        dx, dz = math.cos(turn) * long / 2, math.sin(turn) * long / 2
        y = 0.06 + 0.045 * i
        ends = (x - dx, y + random.uniform(-0.04, 0.1), z - dz), (x + dx, y + random.uniform(-0.04, 0.25), z + dz)
        if i % 3:
            board(k, *ends, (-dz, 0.2, dx), 0.24, 0.05, RUNG)
        else:
            rod(k, *ends, 0.07, n=5, seg=9)
    # 還搭在石台上的兩根
    for z in (-4.7, -6.4):
        rod(k, (-4.9, 0.15, z + 0.3), (-6.3, 1.72, z), 0.07, n=6, seg=9)
    return k.mesh()


def footbridge():
    """過街的高橋：兩根大樑架在兩側的牆上，中間塌一點"""
    k = kit("footbridge")
    x0, x1, z0, z1 = BRIDGE
    planking(k, (x0, x1, z0, z1), THREE, across="z", wide=0.31, over=0.05)
    for z in (z0 + 0.22, z1 - 0.22):
        rod(k, (x0, THREE - 0.2, z), (x1, THREE - 0.2, z), 0.12, n=16, seg=12)
    # 牆上撐出來的斜木：鷹架拆了橋也不會掉
    for s in (-1, 1):
        for z in (z0 + 0.22, z1 - 0.22):
            rod(k, (s * 8.7, THREE - 1.5, z), (s * 7.2 if s > 0 else -7.4, THREE - 0.28, z), 0.075, n=6)
    railing(k, -8.4, 8.4, THREE, z0 + 0.04)
    railing(k, -8.4, 8.4, THREE, z1 - 0.04, gaps=((-6.6, 0.75), (7.3, 0.75), (0, 0.95)))
    # 橋中央的吊貨架與滑輪，伸到橋外
    for x in (-0.62, 0.62):
        rod(k, (x, THREE - 0.1, -6.5), (x * 0.25, THREE + 1.75, -6.15), 0.055, n=6)
    rod(k, (0, THREE + 1.72, -7.0), (0, THREE + 1.66, -5.55), 0.06, n=6)
    k.tube([Vector((q, 5.62, TOP + THREE + 1.52)) for q in (-0.04, 0.04)], 0.11, RUNG, 14)
    return k.mesh()


def bundle():
    """一大捆還在滴水的布，用網繩兜著。原點在網口"""
    k = kit("bundle")
    grid = []
    for r in range(15):
        v = r / 14
        fat = (math.sin(math.pi * min(1, v * 0.93 + 0.05)) ** 0.6) * 0.62 * (0.75 + 0.35 * v)
        row = []
        for c in range(29):
            a = c / 28 * math.tau
            f = fat * (1 + 0.07 * math.sin(a * 5 + v * 4) + 0.05 * math.sin(a * 9 - v * 7))
            row.append(Vector((f * math.cos(a), f * math.sin(a), -v * 1.25)))
        grid.append(row)
    hue = (LINEN, LINEN, WOOL, (0.30, 0.16, 0.12))
    k.patch(grid, lambda r, c, p: [v * (0.62 + 0.3 * math.sin(c * 2.1 + r * 0.8)) for v in hue[((c + r // 2) // 5) % 4]])
    return k.mesh()


def net():
    """兜著濕布的網繩"""
    k = kit("net")
    for i in range(6):
        a = i / 6 * math.tau
        pts = []
        for j in range(13):
            v = j / 12
            f = (math.sin(math.pi * min(1, v * 0.93 + 0.05)) ** 0.6) * 0.62 * (0.75 + 0.35 * v) + 0.03
            pts.append(Vector((f * math.cos(a + v * 0.7), f * math.sin(a + v * 0.7), -v * 1.25)))
        k.tube(pts, 0.016, ROPE, 6)
    k.tube([Vector((0, 0, 1.55 - i * 0.2)) for i in range(9)], 0.018, ROPE, 6)
    return k.mesh()


def loft():
    """晾衣閣樓：柱子站在洗衣房頂與街上，屋頂只有兩根橫樑，布都掛在這裡"""
    k = kit("loft")
    x0, x1, z0, z1 = LOFT
    planking(k, LOFT, TWO, across="z")
    for x, z, low in ((x0 + 0.1, z1 - 0.1, ONE), (x1 - 0.7, z1 - 0.1, ONE), (x0 + 0.1, -5.0, 0), (x0 + 0.1, z0 + 0.15, 0), (x1 - 0.7, z0 + 0.15, 0)):
        rod(k, (x, low - 0.05, z), (x, TWO + (0 if z < -6 else 1.75), z), 0.08, n=9, seg=10)
        k.lash(Vector((x, -z, TOP + TWO - 0.14)), 0.105, 4, 0.16)
    for x in (x0 + 0.1, 7.0, x1 - 0.1):
        rod(k, (x, TWO - 0.14, z0 - 0.05), (x, TWO - 0.14, z1 + 0.16), 0.07, n=8)
    for z in (z1 - 0.1, -5.0):
        rod(k, (x0 - 0.1, TWO + 1.72, z), (x1 + 0.1, TWO + 1.72, z), 0.06, n=6)
        rod(k, (x0 + 0.1, TWO - 0.75, z), (x0 + 0.75, TWO - 0.12, z), 0.04, n=4)
    # 吊籃的伸臂與滑輪
    rod(k, (8.7, 5.55, -5.4), (4.65, 5.5, -5.4), 0.085, n=10, seg=11)
    rod(k, (8.7, 4.7, -5.4), (6.9, 5.45, -5.4), 0.055, n=6)
    k.tube([Vector((4.95, 5.36, TOP + 5.3)), Vector((4.95, 5.44, TOP + 5.3))], 0.12, RUNG, 14)
    for a, b in (((8.35, TWO + 1.5, -5.05), (8.35, TWO + 1.5, -3.15)), ((5.75, TWO + 1.68, -4.98), (8.4, TWO + 1.68, -4.98))):
        rod(k, a, b, 0.014, ROPE, 0.16, 12, 6)
    return k.mesh()


def sheets():
    """閣樓上的白布：整條街最亮的一塊"""
    k = kit("sheets")
    pale = tuple(v * 1.35 for v in LINEN)
    hung(k, (8.35, TWO + 1.5, -5.05), (8.35, TWO + 1.5, -3.15), [(0.04, 0.4, 1.25, pale), (0.5, 0.44, 1.05, LINEN)])
    hung(k, (5.75, TWO + 1.68, -4.98), (8.4, TWO + 1.68, -4.98), [(0.52, 0.2, 0.8, pale), (0.75, 0.2, 1.1, (0.30, 0.17, 0.13))])
    return k.mesh()


def basket():
    """柳條編的大籃，站得下一個人。原點在籃底中央，繩子往上收成一點"""
    k = kit("basket")
    ring = lambda r, y: [Vector((r * math.cos(a), r * math.sin(a), y)) for a in (i / 22 * math.tau for i in range(23))]  # noqa: E731
    for i in range(12):
        k.tube(ring(0.4 + 0.008 * i, 0.05 + i * 0.05), 0.034, (0.36, 0.27, 0.15), 6)
    k.tube(ring(0.51, 0.66), 0.045, RUNG, 8)
    for i in range(16):
        a = i / 16 * math.tau
        k.tube([Vector((r * math.cos(a), r * math.sin(a), y)) for r, y in ((0.4, 0.02), (0.45, 0.33), (0.5, 0.67))], 0.02, WOOD, 6)
    for x in (-0.27, -0.09, 0.09, 0.27):
        w = math.sqrt(max(0.02, 0.4**2 - x * x))
        k.plank(Vector((x, -w, 0.03)), Vector((x, w, 0.03)), Vector((1, 0, 0)), 0.17, 0.04, tone(RUNG), x * 30, 5)
    for i in range(3):
        a = i / 3 * math.tau + 0.5
        k.tube([Vector((0.5 * math.cos(a), 0.5 * math.sin(a), 0.66)), Vector((0.24 * math.cos(a), 0.24 * math.sin(a), 1.55)), Vector((0, 0, 2.2))], 0.014, ROPE, 6)
    k.tube([Vector((0, 0, 2.16)), Vector((0, 0, 2.28))], 0.035, IRON, 8)
    return k.mesh()


PARTS = {
    "landing": landing,
    "landroof": lambda: slab_roof("landroof", LANDING, ONE),
    **{name: lambda name=name, ends=ends: stair(name, *ends, 0.65, ONE) for name, ends in STAIRS.items()},
    "scaffold": scaffold,
    "wreck": wreck,
    "footbridge": footbridge,
    "loft": loft,
    "sheets": sheets,
    "bundle": bundle,
    "net": net,
    "basket": basket,
}
