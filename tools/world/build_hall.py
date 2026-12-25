"""第 5 層山門大廳：地面、哨台、側牆、背牆、柱子、拱廊與拱頂、塌下來的柱廊，還有木造的走道屋頂與擺設。

blender -b -P tools/world/build_hall.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_hall.py -- assets/models merge <暫存資料夾>
blender -b -P tools/world/build_hall.py -- assets/models column|block|wood
輸出 hall.glb（每個零件一個節點，座標就是場上的位置）、hall_column.glb（一根柱子，底在 0）、hall_block.glb（落石）與 hall_wood.glb（木作）。
尺寸要與 src/rules/arenas/hall.ts 一致；頂點色見 stonework.py。
"""
import math
import os
import random
import sys

import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from drift import Shoring
from masonry import at, debris, floor, heap, quad, reset, run, wall
from stonework import TOP, rock, write
from timber import ROPE
from vault import Arch, arcade, join, pale, vault

OUT = sys.argv[sys.argv.index("--") + 1]


SIDE = 7.2 + 12.5
MID = (12.5 - 7.2) / 2


def gap(y):
    """門洞在這個高度半邊多寬：下半直、上半圓，比石拱的外緣小一圈"""
    return math.sqrt(max(0, 3.1**2 - max(0, y - 6.4) ** 2))


#: 柱子的中心；最南邊那根是砌死的墩子，立在走不到的地方
COLUMNS = (-3, 0.4, 3.8)
PIER = 10.3
#: 柱頭、拱廊頂、拱頂起拱的高度
CAP, EAVES, SPRING = TOP + 3.88, 7.1, 6.9
NAVE = Arch(4.35, 4.45)
END = 13.6


def bays():
    """柱子之間的拱：[(中心 z, 拱)]"""
    out = []
    for a, b, rise in ((-7.2, -3.45, 2.0), (-2.55, -0.05, 1.7), (0.85, 3.35, 1.7), (4.25, 9.75, 2.25)):
        out.append(((a + b) / 2, Arch((b - a) / 2, rise)))
    return out


#: 天光從拱頂的破洞進來：[z, 沿拱多遠, 半徑]，與 client/world/hall.js 的 HOLES 同一份數字
HOLES = ((-5.83, 1.4, 0.8), (1.78, 3.0, 1.05), (6.61, 1.9, 0.95))


def ragged(s, z):
    return noise.noise(Vector((s * 1.7, z * 1.7, 4))) * 0.5


def west(s, z):
    """西半邊：只掉了幾塊石頭"""
    return all(math.hypot(z - hz, (s - hs) * 1.15) > r + ragged(s, z) * 0.5 for hz, hs, r in HOLES)


def torn(s, z):
    """東半邊垮掉之後：從牆根往上缺了一大塊，邊緣是一階階的石頭"""
    edge = 5.4 * max(0, 1 - ((z + 2.0) / 4.7) ** 2) ** 0.5
    return s > edge + ragged(s, z) * 1.3


def stump(z, y):
    """東側拱廊垮掉之後，靠哨台那根柱子上還懸著的一角"""
    return z > 3.45 - (y - CAP) * 0.3 + ragged(y, z)


def aisle(name, side, keep=None):
    # 牆厚 0.8，正面在柱子中線往中廳 0.4
    return arcade(name, side * 4.2, side, -7.2, END, CAP, EAVES, bays(), 9000 if not keep else 5000, 0.8, keep)


def pier(side):
    """最南邊的墩子，從地面砌到拱廊"""
    layers, y = [], TOP - 0.05
    while y < CAP - 0.05:
        tall = min(random.uniform(0.5, 0.65), CAP - y)
        if CAP - y - tall < 0.3:
            tall = CAP - y
        ob = rock(f"p{len(layers)}", [(quad(side * 4.6 - 0.5, side * 4.6 + 0.5, PIER - 0.55, PIER + 0.55), y + tall - 0.012, y)], (0, 0, 0), 0.05, 500, 0.3)
        layers.append(pale(ob))
        y += tall
    return join("pierL" if side < 0 else "pierR", layers)


def post(name, x0, x1):
    """哨台：兩層收進去的砌石，上面壓一圈挑出來的石板"""
    high = TOP + 0.7
    parts = [floor("cap", x0, x1, 5, 8.6, 3600, high, 0.2)]
    for y0, y1, back in ((TOP - 0.5, TOP + 0.26, 0.05), (TOP + 0.26, high - 0.19, 0.12)):
        ring, x = [], x0
        for a, b, along in ((x0, x1, "s"), (x0, x1, "n"), (5, 8.6, "w"), (5, 8.6, "e")):
            t = a
            while t < b - 0.05:
                wide = min(random.uniform(0.6, 1.1), b - t)
                if b - t - wide < 0.35:
                    wide = b - t
                p, q = max(t + 0.015, a + back), min(t + wide - 0.015, b - back)
                deep = 0.5
                if along == "s":
                    ring.append(quad(p, q, 8.6 - back - deep, 8.6 - back))
                elif along == "n":
                    ring.append(quad(p, q, 5 + back, 5 + back + deep))
                elif t > 5.4 and t + wide < 8.2:
                    ring.append(quad(x0 + back, x0 + back + deep, p, q) if along == "w" else quad(x1 - back - deep, x1 - back, p, q))
                t += wide
        parts.append(pale(rock("c", [(poly, y1 - 0.015, y0) for poly in ring], (0, 0, 0), 0.05, 1500, 0.35), 0.3))
    return join(name, parts)


#: 零件名 → 怎麼做。各自一個程序跑，最後用 merge 併成一個檔
PARTS = {
    "nave": lambda: floor("nave", -4.6, 4.6, -7.2, 12.5, 24000),
    "west": lambda: floor("west", -8.7, -4.6, -7.2, 5, 8000),
    "east": lambda: floor("east", 4.6, 8.7, -7.2, 5, 8000),
    "postL": lambda: post("postL", -8.7, -4.6),
    "postR": lambda: post("postR", 4.6, 8.7),
    "endL": lambda: floor("endL", -8.7, -4.6, 8.6, 12.5, 3000),
    "endR": lambda: floor("endR", 4.6, 8.7, 8.6, 12.5, 3000),
    # 側牆：正面朝中廳
    "wallL": lambda: wall("wallL", -SIDE / 2, SIDE / 2, 6.6, 14000, at(-8.7, TOP - 0.1, MID, math.pi / 2)),
    "wallR": lambda: wall("wallR", -SIDE / 2, SIDE / 2, 6.6, 14000, at(8.7, TOP - 0.1, MID, -math.pi / 2)),
    "back": lambda: wall("back", -9.2, 9.2, 11.7, 18000, at(0, TOP - 0.1, -7.2), gap),
    # 頭上的東西：完好的一套，與東邊垮掉之後的一套
    "arcL": lambda: aisle("arcL", -1),
    "arcR": lambda: aisle("arcR", 1),
    "arcTorn": lambda: aisle("arcTorn", 1, stump),
    "pierL": lambda: pier(-1),
    "pierR": lambda: pier(1),
    "vaultL": lambda: vault("vaultL", NAVE, SPRING, -1, -7.3, END, (*COLUMNS, PIER), 13000, west),
    "vaultR": lambda: vault("vaultR", NAVE, SPRING, 1, -7.3, END, (*COLUMNS, PIER), 13000),
    "vaultTorn": lambda: vault("vaultTorn", NAVE, SPRING, 1, -7.3, END, (*COLUMNS, PIER), 11000, torn),
    "fallen": lambda: heap("fallen", debris(4.9, 8.6, -6.6, 3.0, 90, 2.6), 20000),
}


def column():
    """柱子：方座、切了角的柱身、一層層往外挑的柱頭；有兩塊崩了角，看得出年紀"""
    reset(77)
    parts, y = [], 0

    def ring(half, cut):
        c = half - cut
        return [(-c, -half), (c, -half), (half, -c), (half, c), (c, half), (-c, half), (-half, c), (-half, -c)]

    #: 半寬、多高、切掉多少角
    layers = [(0.62, 0.26, 0.04), (0.56, 0.12, 0.1), (0.5, 0.12, 0.14)]
    layers += [(0.43, tall, 0.15) for tall in (0.62, 0.5, 0.66, 0.54, 0.48)]
    layers += [(0.47, 0.09, 0.15), (0.5, 0.14, 0.15), (0.57, 0.14, 0.1), (0.62, 0.14, 0.04)]
    for i, (half, tall, cut) in enumerate(layers):
        shaft = tall > 0.4
        turn, push = (random.uniform(-0.03, 0.03), random.uniform(-0.02, 0.02)) if shaft else (0, 0)
        poly = [Vector((x * math.cos(turn) - z * math.sin(turn) + push, x * math.sin(turn) + z * math.cos(turn))) for x, z in ring(half, cut)]
        if i in (4, 6):
            # 崩掉的一角
            poly = [p - Vector((0.12, 0.1)) if p.x > 0.2 and p.y > 0.2 else p for p in poly]
        ob = rock(f"c{i}", [(poly, tall - (0.014 if shaft else 0.004), 0.0)], (0, 0, 0), 0.028, 800 if shaft else 420, 0.3 if shaft else 0.12)
        ob.location.z = y
        parts.append(ob)
        y += tall
    ob = join("column", parts)
    lo = min(v.co.z for v in ob.data.vertices)
    for v in ob.data.vertices:
        v.co.z -= lo
    # 每塊自己的下半截不該當成「離地面很深」而發黑
    pale(ob)
    print("COLUMN", y)
    write(os.path.join(OUT, "hall_column.glb"))


def wood():
    """木作：走道的斜屋頂（西邊完好、東邊完好與垮掉各一份）、門下那根撞門的坑木、斷掉的長凳。每件一個節點"""
    dice, objs = random.Random(9), []

    def piece(name, draw):
        # Timber 的建構會清空場景，做完的網格先留著
        kit = Shoring.__new__(Shoring)
        kit.name, kit.verts, kit.faces, kit.cols = name, [], [], []
        kit.level, kit.dice = (lambda x, z: 0), dice
        draw(kit)
        objs.append(kit.done())

    def roof(side, keep=lambda z: True):
        def draw(kit):
            wall_, arc = (8.75, 6.55), (4.95, 7.0)
            z = -6.9
            while z < END - 0.4:
                if keep(z):
                    kit.log((side * wall_[0], wall_[1] - 0.16, z), (side * arc[0], arc[1] - 0.16, z), 0.105, 0.7)
                z += 1.42
            # 順著屋脊方向的板子，有幾片掉了，天光從縫裡進來
            for i in range(9):
                t = (i + 0.5) / 9
                x, y = wall_[0] + (arc[0] - wall_[0]) * t, wall_[1] + (arc[1] - wall_[1]) * t
                a = -7.2
                while a < END:
                    b = min(END, a + dice.uniform(2.2, 3.4))
                    if dice.random() > 0.07 and keep((a + b) / 2):
                        kit.board((side * x, y + dice.uniform(-0.01, 0.03), a + 0.02), (side * x, y + dice.uniform(-0.01, 0.03), b - 0.02), 0.4, 0.05, (1, 0, 0), 0.6)
                    a = b
            for z in (*COLUMNS, PIER):
                if keep(z):
                    kit.log((side * 8.75, CAP + 0.18, z), (side * 4.9, CAP + 0.18, z), 0.15, 0.75)

        return draw

    def ram(kit):
        """拆下來的坑木，兩側綁了繩圈當把手；頭撞裂了"""
        a, b = kit.p(-3.5, 0.17, -6.25), kit.p(0.2, 0.2, -5.75)
        way = (b - a).normalized()
        side = way.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(way)
        # 劈出來的坑木：四面削過，粗細不勻
        kit.tube([a.lerp(b, i / 34) + side * noise.noise(Vector((i * 0.2, 1, 5))) * 0.03 for i in range(35)], lambda t: 0.175 * (1.05 - 0.12 * t + 0.05 * noise.noise(Vector((t * 9, 3, 1)))), kit.tone(0.8), 16, 0.34)
        # 兩人一組的繩圈，繞兩圈再垂到地上
        for t in (0.14, 0.38, 0.62, 0.86):
            mid, turns = a.lerp(b, t), 32
            coil = [mid + way * (i / turns - 0.5) * 0.07 + (side * math.cos(i / 16 * math.tau) + up * math.sin(i / 16 * math.tau)) * 0.2 for i in range(turns + 1)]
            kit.tube(coil, 0.017, ROPE, 6, 0.2)
            out = side * (1 if t < 0.5 else -1)
            loop = [mid + out * (0.19 + 0.2 * math.sin(k * math.pi)) + way * (k - 0.5) * 0.3 + Vector((0, 0, 0.03 - 0.17 * math.sin(k * math.pi))) for k in (i / 14 for i in range(15))]
            kit.tube(loop, 0.015, ROPE, 6, 0.2)
        for i in range(5):
            y, z = 0.1 + dice.uniform(0, 0.2), -5.75 + dice.uniform(-0.16, 0.16)
            kit.board((0.12, y, z), (0.12 + dice.uniform(0.3, 0.6), y + dice.uniform(-0.12, 0.05), z + dice.uniform(-0.2, 0.2)), 0.08, 0.035, (0, 0, 1), 1.1)

    def bench(kit):
        kit.board((2.0, 0.42, -6.3), (3.9, 0.4, -6.05), 0.34, 0.07, (0, 0, 1), 0.9)
        for x, z in ((2.25, -6.27), (3.6, -6.08)):
            kit.board((x, 0, z), (x, 0.4, z), 0.28, 0.06, (0, 0, 1), 0.8)
        # 另一張翻倒了，一條腿斷在旁邊
        kit.board((2.7, 0.2, -5.5), (4.2, 0.24, -5.75), 0.32, 0.07, (0, 1, 0.12), 0.85)
        kit.board((2.95, 0.2, -5.5), (3.0, 0.24, -5.12), 0.26, 0.055, (0, 1, 0), 0.8)
        kit.board((3.7, 0.04, -5.2), (4.05, 0.05, -5.3), 0.24, 0.055, (0, 0, 1), 0.8)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    piece("roofL", roof(-1))
    piece("roofR", roof(1))
    piece("roofTorn", roof(1, lambda z: z > 3.0))
    piece("ram", ram)
    piece("bench", bench)
    write(os.path.join(OUT, "hall_wood.glb"))


def block():
    """滾到中廳的落石：一大塊，旁邊幾塊碎的。底在 0"""
    reset(31)
    near = [(0, 0.55, 0, 1.45), (0.05, 1.0, -0.1, 0.8)]
    for i in range(6):
        a = i * 1.05 + random.uniform(-0.3, 0.3)
        near.append((math.cos(a) * 0.72, 0.2, math.sin(a) * 0.72, random.uniform(0.35, 0.65)))
    ob = heap("block", near, 1600)
    lo = min(v.co.z for v in ob.data.vertices)
    for v in ob.data.vertices:
        v.co.z -= lo
    print("BLOCK", max(v.co.z for v in ob.data.vertices), max(v.co.x for v in ob.data.vertices))
    write(os.path.join(OUT, "hall_block.glb"))


run(PARTS, sys.argv[sys.argv.index("--") + 1 :], "hall.glb", {"column": column, "block": block, "wood": wood})
