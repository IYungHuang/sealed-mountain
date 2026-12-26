"""旋臂木人：舊地城民兵練刀的靶。十字枕木、會轉的立柱、塞稻草的靶身、兩條掛著重物的橫臂、頭頂一根甩槌。

blender -b --python-exit-code 1 -P tools/livery/quintain.py -- <輸出.glb> [rigged]
rigged：第二課的那一座，多掛一圈沙袋與擋板。單位是公尺，腳底在原點，面向遊戲的 +z。
每個零件只跟一根骨頭；新的器械照樣寫一份 BONES、一組 Part 與一份 Clip。
"""
import math
import os
import random
import sys
from dataclasses import dataclass, field

import bpy
from mathutils import Quaternion, Vector, noise

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "world"))
from tackle import LIME, OAK, PALE, ROPE, SACK, STEEL, STONE, Part, v  # noqa: E402

#: 關節在哪、掛在誰底下
TURN, SPIN, HINGE = 1.15, 2.05, (0, 4.55, 0.55)
SPAN, BOOM = 3.3, 3.6
BONES = {
    "Base": ((0, 0, 0), None),
    "Post": ((0, TURN, 0), "Base"),
    "Chest": ((0, 2.3, 0), "Post"),
    "Head": ((0, 3.55, 0.05), "Chest"),
    "Collar": ((0, SPIN, 0), "Post"),
    "FlailL": ((SPAN - 0.12, SPIN - 0.08, 0), "Collar"),
    "FlailR": ((-SPAN + 0.12, SPIN - 0.08, 0), "Collar"),
    "Boom": (HINGE, "Post"),
    "Mallet": ((0, HINGE[1], HINGE[2] + BOOM - 0.1), "Boom"),
}


def base():
    k = Part("Base")
    for i, (dx, dz) in enumerate(((1, 0.12), (-0.12, 1))):
        y = 0.2 + 0.2 * i
        n = math.hypot(dx, dz)
        s = 1.75 / n
        k.plank(v(dx * s, y, dz * s), v(-dx * s, y, -dz * s), Vector((0, 0, 1)), 0.34, 0.36, OAK, 3.1 + i, 12)
        for e in (1, -1):
            # 枕木兩頭壓的石頭：這東西會把自己甩倒
            k.lump((dx * s * 0.86 * e, y + 0.32, dz * s * 0.86 * e), (0.34, 0.23, 0.3), STONE, 0.3, 4.3 * i + e, box=3)
            k.lump((dx * s * 0.7 * e + 0.1, y + 0.25, dz * s * 0.7 * e - 0.12), (0.2, 0.15, 0.22), STONE, 0.34, 9.1 * i + e, 12, 16, 3)
            k.log((dx * s * 0.58 * e, y + 0.14, dz * s * 0.58 * e), (dx * 0.2 * e, 1.02, dz * 0.2 * e), 0.085, PALE)
            k.coil((dx * s * 0.54 * e, y + 0.2, dz * s * 0.54 * e), (dx * e * -0.8, 0.75, dz * e * -0.8), 0.095, 3)
    k.log((0, 0.1, 0), (0, TURN - 0.02, 0), 0.25)
    k.hoop((0, 0.62, 0), (0, 1, 0), 0.262)
    k.hoop((0, 1.04, 0), (0, 1, 0), 0.268, 0.1)
    return k


def post(rigged):
    k = Part("Post")
    k.log((0, TURN, 0), (0, 4.95, 0), lambda t: 0.225 - 0.045 * t, OAK, 18, 22)
    k.hoop((0, TURN + 0.08, 0), (0, 1, 0), 0.25, 0.1)
    # 托住甩槌的木叉
    for s in (-1, 1):
        k.log((s * 0.17, 4.05, 0.05), (s * 0.24, 4.75, 0.62), 0.07, PALE)
        k.log((s * 0.2, 4.62, -0.1), (s * 0.24, 4.6, 0.72), 0.06, PALE)
    k.log((-0.36, HINGE[1], HINGE[2]), (0.36, HINGE[1], HINGE[2]), 0.05, STEEL, 12, 4, 0.05)
    k.coil((0, 4.12, 0), (0, 1, 0), 0.215, 6)
    if rigged:
        # 第二座多一圈撐竿，吊著一袋袋沙
        for i in range(5):
            a = i / 5 * math.tau + 0.9
            x, z = math.sin(a), math.cos(a)
            tip = (x * 1.25, 3.95 - 0.1 * (i % 2), z * 1.25)
            k.log((x * 0.15, 3.85, z * 0.15), tip, 0.05, PALE, 10, 8)
            low = 0.55 + 0.22 * (i % 3)
            k.chain((tip[0] * 0.95, tip[1] - 0.03, tip[2] * 0.95), (tip[0] * 0.95, tip[1] - low, tip[2] * 0.95), 0.055)
            k.lump((tip[0] * 0.95, tip[1] - low - 0.22, tip[2] * 0.95), (0.17, 0.25, 0.17), SACK, 0.12, i * 3.3, 14, 18)
            k.coil((tip[0] * 0.95, tip[1] - low - 0.02, tip[2] * 0.95), (0, 1, 0), 0.07, 2, 0.03)
    return k


def chest(rigged):
    k = Part("Chest")

    def ring(p):
        """胸口用石灰畫的靶：一圈加一點，刷過很多次，邊緣斑駁"""
        x, y, z = p.x, p.z, -p.y
        if z < 0.12:
            return None
        d = math.hypot(x, y - 2.92) + 0.02 * noise.noise(p * 14)
        worn = noise.noise(p * 6) > -0.32
        return LIME if worn and (0.27 < d < 0.36 or d < 0.09) else None

    k.lump((0, 2.9, 0.06), (0.56, 0.66, 0.42), SACK, 0.09, 2.2, 96, 140, 2.7, ring)
    for y, r in ((2.46, 0.5), (3.32, 0.49)):
        k.tube([v(math.cos(t) * r * 1.06, y + 0.015 * math.sin(t * 5), 0.06 + math.sin(t) * r * 0.8) for t in (i / 30 * math.tau for i in range(31))], 0.03, ROPE, 8, 0.2)
    # 正中一道縫線，左肩補過一塊
    for i in range(9):
        y = 2.5 + i * 0.1
        k.tube([v(0.43, y, 0.31), v(0.47, y + 0.04, 0.24)], 0.011, ROPE, 5, 0)
    k.log((-0.78, 3.38, 0), (0.78, 3.42, 0), 0.075, OAK)
    for s in (-1, 1):
        k.coil((s * 0.2, 3.4, 0), (1, 0, 0), 0.085, 3)
        k.tuft((s * 0.74, 3.4, 0.02), (s, -0.1, 0.1), 22, 0.26)
    k.tuft((0.1, 2.28, 0.3), (0.1, -1, 0.5), 18)
    k.tuft((-0.5, 2.72, 0.2), (-1, -0.2, 0.5), 16)
    k.tuft((0.42, 3.1, 0.34), (0.7, 0, 1), 12, 0.15)
    # 折斷在身上沒拔出來的練習劍與弩矢
    k.log((-0.3, 3.02, 0.3), (-0.62, 3.22, 0.92), 0.03, PALE, 8, 6)
    k.log((0.26, 2.62, 0.34), (0.34, 2.66, 0.74), 0.014, PALE, 7, 5)
    k.log((0.12, 2.7, 0.36), (0.1, 2.76, 0.7), 0.014, PALE, 7, 5)
    if rigged:
        for s in (-1, 1):
            k.plank(v(s * 0.36, 2.35, 0.42), v(s * 0.34, 3.36, 0.42), Vector((1, 0, 0)), 0.2, 0.05, PALE, 5 + s, 8)
    return k


def head():
    k = Part("Head")
    k.lump((0, 3.82, 0.07), (0.25, 0.28, 0.25), SACK, 0.1, 6.4, 22, 28, 2.2)
    k.coil((0, 3.58, 0.05), (0, 1, 0), 0.17, 4, 0.035)
    k.tuft((0, 3.55, 0.2), (0, -1, 0.6), 16, 0.16)
    # 民兵淘汰的舊鐵盔：帽簷敲凹了一邊
    rows = []
    for i in range(9):
        a = i / 8 * math.pi / 2
        rows.append((math.sin(a) * 0.29, 3.93 + math.cos(a) * 0.24))
    rows += [(0.3, 3.91), (0.44, 3.86), (0.47, 3.84), (0.44, 3.835), (0.29, 3.87)]
    grid = []
    for r, y in rows:
        ring = []
        for j in range(30):
            t = j / 30 * math.tau
            dent = 0.05 * math.exp(-((t - 1.1) ** 2) * 5)
            ring.append(v(math.cos(t) * r * (1 - dent), y - (0.05 * math.exp(-((t - 1.1) ** 2) * 3) if r > 0.4 else 0), 0.07 + math.sin(t) * r))
        grid.append(ring)
    k.patch(grid, lambda r, c, p: [x * (1.25 + 0.5 * noise.noise(p * 11)) for x in STEEL], close=True)
    return k


def collar():
    k = Part("Collar")
    k.hoop((0, SPIN, 0), (0, 1, 0), 0.27, 0.34, STEEL, 0.045)
    for s in (-1, 1):
        k.log((s * 0.16, SPIN, 0), (s * SPAN, SPIN, 0), lambda t: 0.105 - 0.03 * t, OAK, 16, 20)
        k.hoop((s * (SPAN - 0.14), SPIN, 0), (1, 0, 0), 0.088, 0.09)
        k.hoop((s * 0.5, SPIN, 0), (1, 0, 0), 0.115, 0.08)
        # 斜拉的繩，臂才不會下垂
        k.tube([v(s * 0.2, SPIN + 0.17, 0.02), v(s * 0.95, SPIN + 0.1, 0.02), v(s * 1.7, SPIN + 0.09, 0)], 0.02, ROPE, 6, 0.15)
        k.coil((s * 1.72, SPIN, 0), (1, 0, 0), 0.1, 4)
        k.coil((s * 2.5, SPIN, 0), (1, 0, 0), 0.09, 3)
    return k


def flail(name):
    k, s = Part(name), 1 if name == "FlailL" else -1
    x, y = s * (SPAN - 0.12), SPIN - 0.1
    k.chain((x, y, 0), (x, y - 0.52, 0))
    if s > 0:
        # 左手：鐵箍圓木
        k.log((x, y - 0.5, 0), (x, y - 1.32, 0), 0.155, OAK)
        k.hoop((x, y - 0.62, 0), (0, 1, 0), 0.165)
        k.hoop((x, y - 1.18, 0), (0, 1, 0), 0.165)
    else:
        # 右手：一袋沙，補過
        k.lump((x, y - 0.92, 0), (0.25, 0.4, 0.24), SACK, 0.12, 8.8, 26, 30, 2.3)
        k.coil((x, y - 0.56, 0), (0, 1, 0), 0.1, 3, 0.035)
        k.tuft((x - 0.2, y - 1.15, 0.05), (-1, -0.6, 0.3), 10, 0.13)
    return k


def boom():
    """休息時往前平伸著建模，動作再把它扳到後面去"""
    k = Part("Boom")
    _, y, z = HINGE
    k.log((0, y, z - 0.95), (0, y, z + BOOM), lambda t: 0.12 - 0.045 * t, OAK, 16, 22)
    k.hoop((0, y, z), (0, 0, 1), 0.13, 0.16)
    k.hoop((0, y, z + BOOM - 0.1), (0, 0, 1), 0.09, 0.08)
    k.coil((0, y, z + 1.4), (0, 0, 1), 0.105, 5)
    # 短的那頭壓兩袋沙當配重
    for s in (-1, 1):
        k.lump((s * 0.24, y - 0.2, z - 0.8), (0.17, 0.27, 0.19), SACK, 0.12, 3 + s, 16, 20)
        k.tube([v(s * 0.24, y + 0.02, z - 0.8), v(0, y + 0.13, z - 0.8), v(-s * 0.02, y + 0.12, z - 0.78)], 0.022, ROPE, 6, 0.1)
    return k


def mallet():
    k = Part("Mallet")
    _, y, z = HINGE
    z += BOOM - 0.1
    k.chain((0, y - 0.06, z), (0, y - 0.72, z))
    k.log((0, y - 0.7, z), (0, y - 1.62, z), 0.24, OAK, 20)
    for dy in (0.84, 1.48):
        k.hoop((0, y - dy, z), (0, 1, 0), 0.25, 0.09)
    k.lump((0, y - 1.63, z), (0.2, 0.05, 0.2), PALE, 0.1, 1.1, 8, 18)
    return k


@dataclass
class Clip:
    """一段動作。keys：{ 骨頭: [(秒, (繞 x, 繞 y, 繞 z))] }，角度照遊戲的軸，從擺好的站姿算起"""

    name: str
    length: float
    keys: dict = field(default_factory=dict)


#: 平常：甩槌扳在後上方，像上了弦的投石機
COCK = -152
REST = {"Boom": (COCK, 0, 0), "Mallet": (-COCK, 0, 0)}
UP = 0.45
HIT = 0.267


def wave(length, n, make):
    return [(length * i / n, make(i / n * math.tau)) for i in range(n + 1)]


def clips():
    s = math.sin
    out = [
        Clip("Idle", 2.2, {
            "FlailL": wave(2.2, 12, lambda t: (4 * s(t), 0, 2.5 * s(t + 1))),
            "FlailR": wave(2.2, 12, lambda t: (4 * s(t + 2.4), 0, 2.5 * s(t + 3.6))),
            "Collar": wave(2.2, 12, lambda t: (0, 2.2 * s(t), 0)),
            "Boom": wave(2.2, 12, lambda t: (1.1 * s(t + 0.8), 0, 0)),
            "Mallet": wave(2.2, 12, lambda t: (3 * s(t + 1.9) - 1.1 * s(t + 0.8), 0, 0)),
            "Head": wave(2.2, 12, lambda t: (1.4 * s(t + 0.5), 0, 1.6 * s(t))),
        }),
        Clip("Hit", 0.6, {
            "Post": [(0, (0, 0, 0)), (0.07, (-5, 0, 2)), (0.22, (3, 0, -1)), (0.4, (-1, 0, 0)), (0.6, (0, 0, 0))],
            "Chest": [(0, (0, 0, 0)), (0.08, (-9, 8, 0)), (0.26, (4, -4, 0)), (0.6, (0, 0, 0))],
            "Head": [(0, (0, 0, 0)), (0.1, (-20, 0, 6)), (0.28, (11, 0, -4)), (0.6, (0, 0, 0))],
            "Collar": [(0, (0, 0, 0)), (0.12, (0, 15, 0)), (0.36, (0, -6, 0)), (0.6, (0, 0, 0))],
            "FlailL": [(0, (0, 0, 0)), (0.14, (24, 0, 8)), (0.36, (-13, 0, -4)), (0.6, (0, 0, 0))],
            "FlailR": [(0, (0, 0, 0)), (0.14, (-24, 0, -8)), (0.36, (13, 0, 4)), (0.6, (0, 0, 0))],
            "Mallet": [(0, (0, 0, 0)), (0.16, (18, 0, 0)), (0.4, (-9, 0, 0)), (0.6, (0, 0, 0))],
        }),
        # 立柱從鐵圈那裡折斷，往旁邊倒，橫臂與甩槌都拍在地上
        Clip("Fall", 1.4, {
            "Post": [(0, (0, 0, 0)), (0.2, (0, 0, 7)), (0.42, (0, 0, -6)), (0.95, (0, 0, -86)), (1.06, (0, 0, -80)), (1.2, (0, 0, -87)), (1.4, (0, 0, -86))],
            "Collar": [(0, (0, 0, 0)), (0.5, (0, -70, 0)), (0.95, (0, -90, 0)), (1.4, (0, -90, 0))],
            "Boom": [(0, (0, 0, 0)), (0.3, (20, 0, 0)), (0.9, (-COCK - 6, 0, 0)), (1.05, (-COCK + 3, 0, 0)), (1.4, (-COCK, 0, 0))],
            "Mallet": [(0, (0, 0, 0)), (0.5, (30, 0, 0)), (0.95, (COCK - 80, 0, 0)), (1.4, (COCK - 84, 0, 0))],
            "FlailL": [(0, (0, 0, 0)), (0.6, (0, 0, 40)), (1.0, (0, 0, 84)), (1.4, (0, 0, 80))],
            "FlailR": [(0, (0, 0, 0)), (0.6, (0, 0, -40)), (1.0, (0, 0, -84)), (1.4, (0, 0, -80))],
            "Head": [(0, (0, 0, 0)), (0.95, (0, 0, 10)), (1.05, (0, 0, -16)), (1.4, (0, 0, -10))],
        }),
        # 甩槌：先往後多壓一點，放手之後整根翻過頭頂砸下來
        Clip("Windup", 0.7, {
            "Boom": [(0, (0, 0, 0)), (0.12, (3, 0, 0)), (UP, (-22, 0, 0)), (0.7, (-24, 0, 0))],
            "Mallet": [(0, (0, 0, 0)), (UP, (16, 0, 0)), (0.7, (24, 0, 0))],
            "Post": [(0, (0, 0, 0)), (UP, (-5, 0, 0)), (0.7, (-5.5, 0, 0))],
            "Collar": [(0, (0, 0, 0)), (UP, (0, 6, 0)), (0.7, (0, 6, 0))],
        }),
        Clip("Strike", 0.633, {
            "Boom": [(0, (-22, 0, 0)), (0.08, (20, 0, 0)), (0.17, (112, 0, 0)), (HIT, (204, 0, 0)), (0.33, (199, 0, 0)), (0.42, (203, 0, 0)), (0.633, (200, 0, 0))],
            "Mallet": [(0, (16, 0, 0)), (0.08, (-46, 0, 0)), (0.17, (-150, 0, 0)), (HIT, (-206, 0, 0)), (0.36, (-190, 0, 0)), (0.633, (-200, 0, 0))],
            "Post": [(0, (-5, 0, 0)), (0.17, (3, 0, 0)), (HIT, (9, 0, 0)), (0.36, (4, 0, 0)), (0.633, (5, 0, 0))],
            "Collar": [(0, (0, 6, 0)), (HIT, (0, -5, 0)), (0.633, (0, 0, 0))],
            "FlailL": [(0, (0, 0, 0)), (HIT, (-14, 0, 0)), (0.4, (12, 0, 0)), (0.633, (0, 0, 0))],
            "FlailR": [(0, (0, 0, 0)), (HIT, (-14, 0, 0)), (0.4, (12, 0, 0)), (0.633, (0, 0, 0))],
        }),
    ]
    # 橫掃：先往後擰，放開後整圈甩過來；鏈子上的東西被甩得往外飛平
    for side, k in (("L", 1), ("R", -1)):
        mine, other = ("FlailL", "FlailR") if k > 0 else ("FlailR", "FlailL")
        out += [
            Clip("Windup" + side, 0.7, {
                "Collar": [(0, (0, 0, 0)), (UP, (0, 58 * k, 0)), (0.7, (0, 62 * k, 0))],
                "Chest": [(0, (0, 0, 0)), (UP, (0, 24 * k, 0)), (0.7, (0, 26 * k, 0))],
                "Post": [(0, (0, 0, 0)), (UP, (-2, 0, -3 * k)), (0.7, (-2, 0, -3 * k))],
                mine: [(0, (0, 0, 0)), (0.2, (-16, 0, 6 * k)), (UP, (8, 0, 0)), (0.7, (0, 0, 0))],
                other: [(0, (0, 0, 0)), (0.2, (16, 0, -6 * k)), (UP, (-8, 0, 0)), (0.7, (0, 0, 0))],
            }),
            Clip("Strike" + side, 0.633, {
                "Collar": [(0, (0, 58 * k, 0)), (0.07, (0, 34 * k, 0)), (0.17, (0, -30 * k, 0)), (HIT, (0, -88 * k, 0)), (0.38, (0, -128 * k, 0)), (0.5, (0, -138 * k, 0)), (0.633, (0, -132 * k, 0))],
                "Chest": [(0, (0, 24 * k, 0)), (HIT, (0, -20 * k, 0)), (0.45, (0, -26 * k, 0)), (0.633, (0, -18 * k, 0))],
                "Post": [(0, (-2, 0, -3 * k)), (HIT, (5, 0, 2 * k)), (0.633, (2, 0, 1 * k))],
                mine: [(0, (0, 0, 0)), (0.07, (12, 0, 14 * k)), (0.17, (22, 0, 52 * k)), (HIT, (10, 0, 74 * k)), (0.4, (-16, 0, 60 * k)), (0.633, (-6, 0, 22 * k))],
                other: [(0, (0, 0, 0)), (0.17, (-20, 0, -44 * k)), (HIT, (-8, 0, -60 * k)), (0.45, (12, 0, -40 * k)), (0.633, (4, 0, -14 * k))],
            }),
        ]
    return out


def turn(rot):
    """遊戲軸的角度 → Blender 的旋轉；先 z 再 x 再 y"""
    x, y, z = (math.radians(a) for a in rot)
    q = Quaternion
    return q(v(0, 1, 0), y) @ q(v(1, 0, 0), x) @ q(v(0, 0, 1), z)


def assemble(parts):
    """網格、骨架、每個零件整個跟著一根骨頭"""
    me = bpy.data.meshes.new("quintain")
    verts, faces, cols, owner = [], [], [], []
    for p in parts:
        base_ = len(verts)
        verts += p.verts
        cols += p.cols
        faces += [tuple(i + base_ for i in f) for f in p.faces]
        owner += [p.bone] * len(p.verts)
    me.from_pydata(verts, [], faces)
    att = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(cols):
        att.data[i].color = (*[max(0, min(1, x)) for x in c], 1)
    me.color_attributes.active_color = att
    me.polygons.foreach_set("use_smooth", [len(f) == 4 for f in faces])
    ob = bpy.data.objects.new("quintain", me)
    mat = bpy.data.materials.new("oak")
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = 0.86
    vc = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    mat.node_tree.links.new(vc.outputs[0], shader.inputs["Base Color"])
    me.materials.append(mat)
    arm = bpy.data.objects.new("rig", bpy.data.armatures.new("rig"))
    for o in (arm, ob):
        bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (at, parent) in BONES.items():
        b = arm.data.edit_bones.new(name)
        b.head, b.tail = v(*at), v(*at) + v(0, 0.4, 0)
        if parent:
            b.parent = arm.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for name in BONES:
        g = ob.vertex_groups.new(name=name)
        g.add([i for i, o in enumerate(owner) if o == name], 1, "REPLACE")
    ob.parent = arm
    ob.modifiers.new("rig", "ARMATURE").object = arm
    return arm


def animate(arm, clip):
    act = bpy.data.actions.new(clip.name)
    arm.animation_data_create().action = act
    fps = bpy.context.scene.render.fps
    for name, pb in arm.pose.bones.items():
        pb.rotation_mode = "QUATERNION"
        rest = pb.bone.matrix_local.to_quaternion()
        home = turn(REST.get(name, (0, 0, 0)))
        last = None
        # 沒有動的骨頭也要記站姿，不然會停在上一段的樣子
        for t, rot in clip.keys.get(name, [(0, (0, 0, 0)), (clip.length, (0, 0, 0))]):
            q = rest.inverted() @ (turn(rot) @ home) @ rest
            if last and q.dot(last) < 0:
                q.negate()
            last = q.copy()
            pb.rotation_quaternion = q
            pb.keyframe_insert("rotation_quaternion", frame=t * fps)
    track = arm.animation_data.nla_tracks.new()
    track.name = clip.name
    track.strips.new(clip.name, 0, act)
    arm.animation_data.action = None


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    rigged = "rigged" in args
    random.seed(41)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 60
    arm = assemble([base(), post(rigged), chest(rigged), head(), collar(), flail("FlailL"), flail("FlailR"), boom(), mallet()])
    for c in clips():
        animate(arm, c)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=args[0], export_format="GLB", export_animation_mode="NLA_TRACKS", export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_texcoords=False, export_force_sampling=True)
    print("DONE", len(bpy.data.meshes[0].polygons))


if __name__ == "__main__":
    main()
