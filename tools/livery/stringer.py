"""守弦槍手：把自己當成錨座的人。弦斷了，他把弦接到自己身上，用身體撐著，還在值勤。造型與動作見 docs/stringer-look.md。
座標直接用公尺（身高 2.05）。用法：python3 tools/livery/stringer.py <身體.glb> <套件.glb> assets/models/boss_stringer.glb"""
import io
import sys
from dataclasses import replace

import numpy as np
from PIL import Image

from apose import APose, X, Y, Z
from crest import bar, gate
from gear import Gear, Hoop, Piece
from glb import Glb
from parts import normals
from riser import Chain, Riser
from stance import Clip, Hold, Pose, Reach, Rig, Stand, Stride, perform, walking
from steps import noise, rgb, smooth
from swell import Dye, Skin

BODY = APose(
    trunk=((1.0, -0.01), (1.14, -0.01), (1.36, -0.02), (1.65, -0.035), (1.732, -0.007)),
    shoulder=(0.27, 1.56, -0.05),
    elbow=(0.385, 1.29, -0.02),
    wrist=(0.478, 1.035, 0.035),
    thigh=(0.14, 0.95, -0.01),
    knee=(0.178, 0.53, -0.015),
    ankle=(0.2, 0.14, -0.05),
    grip=(0.47, 0.905, 0.055),
    armpit=((0.7, 0.4), (0.8, 0.39), (0.9, 0.347), (1.0, 0.347), (1.1, 0.312), (1.2, 0.275), (1.3, 0.255), (1.42, 0.24), (1.55, 0.232), (1.66, 0.235)),
    soft=(0.09, 0.06, 0.055),
)
#: 短襖的下擺包在褲子外面：離腿的中心夠遠的才是襖
HEM = lambda p: smooth(0.69, 0.72, Y(p)) * smooth(0.95, 1.1, ((abs(X(p)) - 0.18) / 0.125) ** 2 + ((Z(p) + 0.01) / 0.155) ** 2 + smooth(0.76, 0.8, Y(p))) * (1 - BODY.arms(p))
REGIONS = [
    *BODY.regions(),
    Chain(["Hips"], [], Y, lambda p: HEM(p) * smooth(1.08, 0.98, Y(p))),
    Chain(["RightUpperLeg", "LeftUpperLeg"], [(0, 0.12)], X, lambda p: HEM(p) * smooth(1.0, 0.68, Y(p)) * 0.8),
]


class Stamp(Skin):
    """衝壓在鐵牌上的徽記：凹下去的地方黑、邊緣磨亮。shape(x, y)：內負外正；center：牌子的中央，朝 +Z"""

    def __init__(self, center, half, shapes, k=1.0):
        self.center, self.half, self.shapes, self.k = center, half, shapes, k

    def far(self, p):
        x, y = (p[:, 0] - self.center[0]) / self.k, (p[:, 1] - self.center[1]) / self.k
        return np.minimum.reduce([shape(x, y) for shape in self.shapes]) * self.k

    def cover(self, p):
        on = (abs(p[:, 0] - self.center[0]) < self.half[0]) & (abs(p[:, 1] - self.center[1]) < self.half[1]) & (p[:, 2] > self.center[2])
        return on * smooth(0.009, 0.004, self.far(p))

    def rise(self, p):
        return np.zeros(len(p))

    def tint(self, p, old):
        d = self.far(p)
        edge = smooth(0.006, 0.0, abs(d - 0.003))[:, None]
        return old * (0.42 + 0.95 * edge)

    def dull(self, p, old):
        return old


ALL = lambda p: np.ones(len(p))
CLOTH = lambda p: smooth(0.7, 0.74, Y(p)) * (1 - LEATHER(p))
LEATHER = lambda p: BODY.arms(p) * smooth(1.16, 1.14, Y(p))
SHINS = lambda p: smooth(0.66, 0.63, Y(p)) * smooth(0.18, 0.22, Y(p)) * smooth(0.0, 0.04, Z(p))
BENDS = [
    # 鉛布是啞光的：壓掉生成時的油亮
    Dye(lambda p: ALL(p) * (1 - SHINS(p)) * (1 - LEATHER(p) * 0.4), rgb("#7f8f8d"), keep=0.86, rough=0.86, gain=1.06, dust=(rgb("#8f8d84"), 0.28)),
    # 英雄的徽記拆了，他的還在
    Stamp((0.0, 1.2, 0.15), (0.14, 0.1), (gate, bar), 0.82),
]


class Lid(Gear):
    """弦鼓的鼓蓋：打凹過的鐵盤，邊緣捲起，中間一圈一圈的壓筋。at：鼓心；way：朝外的方向"""

    RINGS = 22
    TURN = 56

    def __init__(self, name, bone, at, way, radius):
        super().__init__(name, bone)
        self.at, self.way, self.radius = np.asarray(at, "f8"), np.asarray(way, "f8") / np.linalg.norm(way), radius

    def profile(self, r):
        """離圓心多遠（0～1）→ 鼓起多高（公尺）"""
        ribs = sum(0.0055 * np.exp(-(((r - c) / 0.028) ** 2)) for c in (0.34, 0.62))
        return 0.056 * (1 - r**2.2) + ribs + 0.012 * smooth(0.93, 0.985, r) - 0.03 * smooth(0.985, 1.0, r)

    def picture(self, size=512):
        """鐵鏽、刮痕與徽記"""
        g = (np.arange(size) + 0.5) / size * 2 - 1
        x, y = np.meshgrid(g, -g)
        r = np.hypot(x, y)
        at = np.c_[x.ravel(), y.ravel(), np.zeros(size * size)]
        mottle = noise(at, 5, 3).reshape(size, size)
        fine = noise(at, 42, 6).reshape(size, size)
        tone = rgb("#3c3f45") * (0.72 + 0.4 * mottle + 0.24 * fine)[..., None]
        rust = np.clip(smooth(0.5, 0.75, mottle) * 0.55 + smooth(0.86, 0.98, r) * 0.6 * fine, 0, 1)[..., None]
        tone = tone * (1 - rust) + rgb("#5a3d2a") * (0.7 + 0.5 * fine)[..., None] * rust
        for c in (0.34, 0.62):
            tone *= (1 + 0.5 * np.exp(-(((r - c) / 0.014) ** 2)) - 0.35 * np.exp(-(((r - c - 0.045) / 0.016) ** 2)))[..., None]
        rng = np.random.default_rng(11)
        for _ in range(46):
            a, o = rng.uniform(0, np.pi), rng.uniform(-0.9, 0.9)
            along, off = x * np.cos(a) + y * np.sin(a), -x * np.sin(a) + y * np.cos(a) - o
            mid, half = rng.uniform(-0.6, 0.6), rng.uniform(0.05, 0.3)
            tone += (np.exp(-((off / 0.0035) ** 2)) * smooth(half, half * 0.6, abs(along - mid)) * rng.uniform(0.05, 0.22))[..., None]
        d = np.minimum(gate(x * 0.4, y * 0.4), bar(x * 0.4, y * 0.4)) / 0.4
        inside, edge = smooth(0.012, -0.004, d)[..., None], smooth(0.016, 0.0, abs(d - 0.008))[..., None]
        tone = tone * (1 - 0.5 * inside) + 0.16 * edge * (0.5 + fine[..., None])
        rough = np.clip(0.55 + 0.3 * rust[..., 0] + 0.15 * fine, 0, 1)
        pages = []
        for image in (np.clip(tone, 0, 1), np.stack([np.ones_like(rough), rough, 0.85 - 0.7 * rust[..., 0]], -1)):
            out = io.BytesIO()
            Image.fromarray((image * 255).astype("u1")).save(out, "JPEG", quality=88)
            pages.append(out.getvalue())
        return pages

    def build(self, glb):
        r = np.linspace(0, 1, self.RINGS) ** 0.8
        a = np.linspace(0, 2 * np.pi, self.TURN, endpoint=False)
        rr, aa = (v.ravel() for v in np.meshgrid(r, a, indexing="ij"))
        flat = np.c_[np.cos(aa) * rr, np.sin(aa) * rr]
        dent = 0.012 * (noise(np.c_[flat * 2, np.zeros(len(flat))], 2, 5) - 0.5) * (1 - rr**4)
        side = np.cross([0, 1, 0], self.way)
        side /= np.linalg.norm(side)
        up = np.cross(self.way, side)
        pos = self.at + (flat[:, :1] * side + flat[:, 1:] * up) * self.radius + (self.profile(rr) + dent)[:, None] * self.way
        tris = []
        for i in range(self.RINGS - 1):
            for k in range(self.TURN):
                p, q = i * self.TURN + k, i * self.TURN + (k + 1) % self.TURN
                tris += [(p, p + self.TURN, q + self.TURN), (p, q + self.TURN, q)]
        tris = np.array(tris)
        g = glb.json
        slots = {}
        for slot, raw in zip(("baseColorTexture", "metallicRoughnessTexture"), self.picture()):
            g["images"].append({"bufferView": glb.view(raw), "mimeType": "image/jpeg", "name": f"{self.name}_{slot}"})
            g["textures"].append({"sampler": 0, "source": len(g["images"]) - 1})
            slots[slot] = {"index": len(g["textures"]) - 1}
        uv = np.c_[(flat[:, 0] + 1) / 2, (1 - flat[:, 1]) / 2]
        return pos, normals(pos, tris), uv, tris, {"doubleSided": True, "pbrMetallicRoughness": slots}


class Pauldron(Lid):
    """左肩的鉛板：同一種打凹的鐵盤，壓成蓋住肩頭的弧面"""

    def __init__(self, name, bone, at, way, half, drop):
        super().__init__(name, bone, at, way, 1.0)
        self.half, self.drop = half, drop

    def build(self, glb):
        pos, _, uv, tris, mat = super().build(glb)
        side = np.cross([0, 1, 0], self.way)
        side /= np.linalg.norm(side)
        up = np.cross(self.way, side)
        d = pos - self.at
        x, y, z = d @ side, d @ up, d @ self.way
        # 圓的攤成方的，再往四邊垂下去
        far, big = np.hypot(x, y), np.maximum(abs(x), abs(y))
        k = np.where(big > 1e-6, 0.35 + 0.65 * far / np.maximum(big, 1e-6), 1)
        x, y = x * k, y * k
        pos = self.at + side * (x * self.half[0])[:, None] + up * (y * self.half[1])[:, None] + self.way * (z * 0.35 - self.drop[0] * x**2 - self.drop[1] * y**2)[:, None]
        return pos, normals(pos, tris), uv, tris, mat


# ── 身上帶的 ──
HEAD = np.array(BODY.trunk[4]) @ np.array([[0, 1, 0], [0, 0, 1]])
#: 弦鼓貼著背、微微後傾
LEAN = np.radians(9)
BACK = np.array([0, np.sin(LEAN), -np.cos(LEAN)])
DRUM = np.array([0, 1.45, -0.325])
#: 鼓蓋蓋在離背多遠
LID = DRUM + BACK * 0.008
#: 左肩鉛板
SHOULDER = np.array([0.3, 1.635, -0.05])
OUTLET = DRUM + np.array([0.15, 0.2, -0.02])


def coil(a, b, turns, r):
    """纏在前臂上的弦：從 a 到 b 繞 turns 圈"""
    t = np.linspace(0, 1, turns * 14)
    a, b = np.asarray(a, "f8"), np.asarray(b, "f8")
    way = (b - a) / np.linalg.norm(b - a)
    u = np.cross(way, [0, 0, 1])
    u /= np.linalg.norm(u)
    v = np.cross(way, u)
    s = t * turns * 2 * np.pi
    k = r[0] + (r[1] - r[0]) * t
    # 來回兩層，收尾時交叉
    along = 0.5 - 0.5 * np.cos(np.pi * 2 * t) + 0.06 * np.sin(s * 0.31)
    return a + np.outer(along, b - a) + np.outer(np.cos(s) * k, u) + np.outer(np.sin(s) * k, v)


def gear(kit):
    tilt = np.array([[-1, 0, 0], [0, np.cos(LEAN), np.sin(LEAN)], [0, np.sin(LEAN), -np.cos(LEAN)]])
    # 槍口順著前臂往下，槍背朝虎口；鉤柄從拳頭前後穿過，鉤在前
    drawn = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]])
    held = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]])
    return [
        Piece("head", "Head", kit, HEAD),
        Piece("mask", "Mask", kit, HEAD),
        Piece("drum", "Chest", kit, DRUM, tilt),
        Lid("lid", "Lid", LID, BACK, 0.186),
        Pauldron("plate", "Plate", SHOULDER, (0.5, 1, 0), (0.105, 0.125), (0.05, 0.045)),
        Piece("gun", "HandR", kit, BODY.mirror(BODY.grip, -1), drawn),
        Piece("hook", "Hook", kit, BODY.grip, held),
        Hoop("coil", "Coil", coil((0.392, 1.25, -0.01), (0.462, 1.07, 0.03), 9, (0.088, 0.09)), 0.0085, rgb("#6a6a6e") ** 2.2, rough=0.5, sides=6),
    ]


#: 會自己掉、會自己長出來的東西各掛一根骨頭
LOOSE = (("Mask", "Head", HEAD + [0, 0.14, 0.12]), ("Lid", "Chest", LID), ("Plate", "LeftUpperArm", SHOULDER), ("Hook", "HandL", BODY.grip), ("Coil", "LeftLowerArm", (0.427, 1.16, 0.01)))


# ── 動作 ──
FEET = {"Left": Stand((0.27, 0.14, -0.27), (0.45, 0, 1), (0, 34, 0)), "Right": Stand((-0.2, 0.155, 0.24), (-0.25, 0, 1), (8, -10, 0))}
OUT_R, OUT_L = (-0.8, 1.05, -0.3), (0.85, 1.2, -0.15)


def pose(hips, spine, chest, head, gun, aim, hook, way, er=OUT_R, el=OUT_L, **legs):
    """gun／hook：兩隻手的位置；aim：槍口指哪；way：鉤柄指哪"""
    trunk = {"Hips": spine, "Spine": spine, "Chest": chest, "Neck": tuple(v * 0.4 for v in head), "Head": tuple(v * 0.6 for v in head)}
    return Pose(trunk, {"Right": Reach(gun, er, aim), "Left": Reach(hook, el, way)}, hips, {**FEET, **{k: Stand(*v) for k, v in legs.items()}})


# 重量交給左手的鉤，往左後坐，像在拔河；槍垂在腰邊，一直很穩
IDLE = pose((0.05, -0.09, -0.1), (-3, 6, -2), (-3, 8, -3), (8, -14, 3), (-0.33, 1.06, 0.2), (-0.06, -0.5, 0.86), (0.53, 1.76, 0.14), (0.16, 0.93, 0.24), el=(1.0, 1.25, -0.1))
PULL = pose((0.065, -0.115, -0.125), (-4, 7, -2), (-5, 10, -4), (10, -16, 4), (-0.33, 1.045, 0.18), (-0.06, -0.5, 0.86), (0.54, 1.71, 0.12), (0.16, 0.95, 0.2), el=(1.0, 1.2, -0.1))
# 第二階段：弦纏在前臂上，整個人被往上吊著，槍抬高了
BOUND = pose((0.07, -0.13, -0.08), (4, 8, -4), (10, 12, -6), (-6, -18, 5), (-0.3, 1.16, 0.3), (0.02, -0.18, 0.98), (0.5, 1.92, 0.12), (0.2, 0.96, 0.14), el=(1.0, 1.4, 0.0))
STRAIN = pose((0.09, -0.16, -0.1), (5, 9, -4), (14, 14, -8), (-8, -20, 7), (-0.29, 1.14, 0.31), (0.02, -0.2, 0.98), (0.52, 1.86, 0.1), (0.2, 0.97, 0.1), el=(1.0, 1.35, 0.0))

# 沿弦：槍口貼著自己的索，側耳聽，一發
LISTEN = pose((0.0, -0.1, -0.06), (2, 10, 3), (0, 14, 4), (6, -20, 14), (-0.12, 1.5, 0.42), (0.1, 0.16, 0.98), (0.27, 1.72, 0.4), (-0.25, 0.75, 0.6), (-0.85, 1.2, 0.0), (0.85, 1.25, 0.2))
SHOT = pose((0.02, -0.12, -0.14), (-3, 6, 3), (-7, 4, 4), (6, -8, 10), (-0.14, 1.62, 0.3), (0.06, 0.62, 0.78), (0.29, 1.7, 0.34), (-0.2, 0.8, 0.55), (-0.85, 1.25, -0.1), (0.85, 1.25, 0.2))
LOWER = pose((0.02, -0.1, -0.09), (0, 6, 1), (-2, 6, 1), (6, -10, 6), (-0.2, 1.4, 0.38), (0.04, 0.14, 0.99), (0.31, 1.7, 0.32), (-0.1, 0.9, 0.4), (-0.85, 1.15, -0.1), (0.85, 1.25, 0.2))

# 齊鳴：鉤把索拉低，槍橫壓上去成一個叉，兩響
CROSS = pose((0.0, -0.16, 0.0), (8, 0, 0), (10, 0, 0), (-10, 0, 0), (-0.2, 1.24, 0.42), (0.55, 0.3, 0.78), (0.22, 1.2, 0.46), (-0.62, 0.42, 0.66), (-0.8, 1.0, 0.0), (0.8, 1.0, 0.0))
CROSS_SHOT = pose((0.0, -0.17, -0.07), (2, 0, 0), (2, 0, 0), (-4, 0, 0), (-0.22, 1.33, 0.36), (0.42, 0.62, 0.66), (0.23, 1.2, 0.42), (-0.62, 0.42, 0.66), (-0.8, 1.0, -0.1), (0.8, 1.0, 0.0))
WIDE = pose((0.0, -0.14, -0.04), (4, 6, 0), (2, 10, 0), (-4, -8, 0), (-0.42, 1.36, 0.34), (-0.3, 0.16, 0.94), (0.42, 1.34, 0.3), (0.45, 0.6, 0.66), (-0.85, 1.05, -0.2), (0.85, 1.05, -0.1))
WIDE_SHOT = pose((0.0, -0.17, -0.12), (-2, 6, 0), (-6, 8, 0), (2, -6, 0), (-0.42, 1.46, 0.24), (-0.24, 0.58, 0.78), (0.42, 1.32, 0.28), (0.45, 0.62, 0.64), (-0.85, 1.1, -0.2), (0.85, 1.05, -0.1))

# 散射：槍貼右腰，左前臂托著，低低橫甩
LOW = pose((-0.03, -0.24, -0.02), (10, -16, 0), (8, -22, 0), (-10, 32, 0), (-0.3, 1.0, 0.16), (-0.5, -0.02, 0.86), (0.02, 1.02, 0.36), (-0.7, 0.3, 0.6), (-0.8, 1.05, -0.4), (0.55, 0.85, 0.3), Left=((0.32, 0.14, -0.2), (0.6, 0, 1), (0, 40, 0)), Right=((-0.3, 0.14, 0.24), (-0.5, 0, 1), (0, -24, 0)))
SPRAY = replace(pose((0.0, -0.25, -0.04), (8, 4, 0), (6, 10, 0), (-8, -6, 0), (-0.22, 1.05, 0.26), (0.1, 0.16, 0.98), (0.12, 1.04, 0.42), (-0.7, 0.35, 0.6), (-0.8, 1.05, -0.3), (0.65, 0.85, 0.3)), legs=LOW.legs)
SWEPT = replace(pose((0.03, -0.24, -0.04), (8, 14, 0), (6, 24, 0), (-8, -26, 0), (-0.12, 1.06, 0.34), (0.52, 0.1, 0.85), (0.24, 1.06, 0.36), (-0.5, 0.45, 0.7), (-0.8, 1.05, -0.2), (0.75, 0.9, 0.1)), legs=LOW.legs)

# 墜鉤：從弦上盪下來，縮成一團；槍底的鐵墩往下砸，再用鉤反手短掃
BALL = pose((0, 0.1, -0.02), (18, 6, 0), (20, 8, 0), (-22, -6, 0), (-0.24, 1.76, 0.2), (-0.1, 0.92, -0.35), (0.24, 1.98, 0.2), (0.05, 0.98, 0.15), (-0.8, 1.7, 0.2), (0.7, 1.6, 0.3), Left=((0.2, 0.62, 0.12), (0.4, 0.3, 1), (30, 10, 0)), Right=((-0.18, 0.56, 0.2), (-0.3, 0.3, 1), (30, -10, 0)))
POUND = pose((0, -0.4, 0.02), (17, 0, 0), (18, 6, 0), (-18, -6, 0), (-0.15, 0.6, 0.78), (-0.05, 0.6, 0.8), (0.52, 1.0, -0.02), (0.75, 0.1, 0.55), (-0.8, 1.1, 0.2), (0.9, 1.2, -0.4), Left=((0.3, 0.17, -0.34), (0.5, 0, 1), (22, 24, 0)), Right=((-0.24, 0.14, 0.34), (-0.4, 0, 1), (0, -14, 0)))
REACH = replace(pose((0, -0.34, 0.02), (14, 18, 0), (12, 26, 0), (-14, -34, 0), (-0.28, 0.9, 0.34), (-0.12, 0.2, 0.96), (0.56, 1.06, -0.04), (0.8, 0.1, 0.55), (-0.8, 0.9, -0.2), (0.85, 1.3, -0.5)), legs=POUND.legs)
RAKE = replace(pose((0, -0.32, 0.08), (16, -14, 0), (14, -26, 0), (-16, 30, 0), (-0.36, 0.9, 0.1), (-0.2, 0.3, 0.93), (0.0, 0.96, 0.62), (-0.72, 0.05, 0.68), (-0.85, 1.0, -0.3), (0.8, 1.0, 0.4)), legs=POUND.legs)

FLINCH = pose((0.03, -0.1, -0.16), (-7, 8, 4), (-12, 10, 6), (-4, -10, 6), (-0.4, 1.16, 0.12), (-0.3, -0.35, 0.88), (0.4, 1.66, 0.14), (0.25, 0.95, 0.1), el=(0.95, 1.3, 0.0))
# 沿著弦盪過去：左手吊著，兩腳離地併攏
HANG = pose((0.1, 0.16, -0.04), (-4, 6, -6), (-8, 6, -8), (4, 4, 6), (-0.3, 1.2, 0.26), (-0.1, -0.3, 0.95), (0.4, 2.24, 0.1), (0.05, 1, 0.1), el=(1.0, 1.9, 0.1), Left=((0.16, 0.42, -0.24), (0.3, 0.1, 1), (46, 8, 0)), Right=((-0.06, 0.52, -0.06), (-0.2, 0.2, 1), (38, -6, 0)))
SWING = pose((0.1, 0.2, 0.06), (8, 4, -6), (6, 4, -8), (-8, 2, 6), (-0.32, 1.26, 0.28), (-0.1, -0.2, 0.97), (0.42, 2.28, 0.12), (0.05, 1, 0.0), el=(1.0, 1.95, 0.1), Left=((0.17, 0.56, 0.22), (0.3, 0.2, 1), (12, 8, 0)), Right=((-0.05, 0.5, 0.34), (-0.2, 0.2, 1), (6, -6, 0)))
ALIGHT = pose((0.03, -0.26, 0.0), (12, 4, 0), (12, 4, 0), (-14, -4, 0), (-0.34, 1.0, 0.24), (-0.08, -0.3, 0.95), (0.34, 1.56, 0.26), (0.1, 0.95, 0.25), el=(0.9, 1.2, 0.0))

# 倒下：槍舉起，沒有開；槍掛到弦上，左手終於鬆開，坐下、低頭
KNEEL_L = ((0.27, 0.14, 0.2), (0.35, 0, 1), (0, 14, 0))
KNEEL_R = ((-0.19, 0.18, -0.46), (-0.15, -0.6, 1), (70, -8, 0))
RAISED = pose((0.02, -0.08, -0.06), (0, 4, 0), (-2, 4, 0), (2, -4, 0), (-0.14, 1.5, 0.44), (0.02, 0.05, 1), (0.36, 1.66, 0.26), (0.1, 0.93, 0.3), (-0.85, 1.15, 0.0), (0.9, 1.3, 0.1))
SPARED = pose((0.02, -0.16, -0.04), (4, 0, 0), (8, 0, 0), (10, 0, 2), (-0.24, 1.16, 0.34), (0.1, -0.5, 0.86), (0.34, 1.5, 0.28), (0.1, 0.93, 0.3), (-0.85, 1.05, -0.1), (0.9, 1.15, 0.1))
SAG = pose((0.0, -0.42, -0.04), (8, 0, 0), (12, 0, 0), (16, 0, 3), (-0.3, 0.74, 0.3), (0.05, -0.55, 0.83), (0.32, 1.06, 0.3), (0.2, 0.75, 0.6), (-0.8, 0.8, -0.2), (0.85, 0.9, 0.0), Left=KNEEL_L, Right=KNEEL_R)
SPENT = pose((0.0, -0.52, -0.05), (10, 0, 0), (16, 0, 2), (30, 0, 6), (-0.3, 0.56, 0.24), (0.1, -0.5, 0.86), (0.28, 0.66, 0.34), (0.1, 0.05, 1), (-0.8, 0.7, -0.2), (0.8, 0.75, 0.0), Left=KNEEL_L, Right=KNEEL_R)


def raising(name, top, *way):
    return Clip(name, (0, IDLE), (0.033, IDLE), *way, (0.45, top), (0.733, top))


def firing(name, aim, kick, rest=IDLE, *after):
    """槍打出去才彈，不是揮過去"""
    return Clip(name, (0, aim), (0.255, aim), (0.31, kick), (0.44, LOWER if rest is IDLE else rest), *after, (0.667, rest))


CLIPS = [
    Clip("Idle", (0, IDLE), (1.4, PULL), (2.8, IDLE)),
    Clip("IdleBound", (0, BOUND), (0.9, STRAIN), (1.3, STRAIN), (2.4, BOUND)),
    raising("Windup", LISTEN),
    firing("Strike", LISTEN, SHOT),
    raising("WindupChord", CROSS),
    firing("StrikeChord", CROSS, CROSS_SHOT, CROSS),
    raising("WindupChordWide", WIDE),
    firing("StrikeChordWide", WIDE, WIDE_SHOT),
    raising("WindupScatter", LOW),
    Clip("StrikeScatter", (0, LOW), (0.12, LOW), (0.267, SPRAY), (0.42, SWEPT), (0.667, SWEPT)),
    raising("WindupScatterBack", SWEPT),
    Clip("StrikeScatterBack", (0, SWEPT), (0.12, SWEPT), (0.267, SPRAY), (0.42, LOW), (0.667, IDLE)),
    raising("WindupHook", BALL),
    Clip("StrikeHook", (0, BALL), (0.1, BALL), (0.267, POUND), (0.42, POUND), (0.667, REACH)),
    raising("WindupRake", REACH),
    Clip("StrikeRake", (0, REACH), (0.08, REACH), (0.267, RAKE), (0.4, RAKE), (0.667, IDLE)),
    walking("Walk", IDLE, Stride(1.1, 1.3, 0.62, 0.09, 0.03, 0.04, 26), 7, 4),
    Clip("Shift", (0, IDLE), (0.16, ALIGHT), (0.36, HANG), (0.72, SWING), (0.96, ALIGHT), (1.2, IDLE)),
    Clip("Hit", (0, IDLE), (0.133, FLINCH), (0.25, FLINCH), (0.6, IDLE)),
    Clip("Fall", (0, FLINCH), (0.22, RAISED), (0.5, RAISED), (0.75, SPARED), (1.1, SAG), (1.5, SPENT)),
]


def main(src, kit, out):
    glb = Glb(src)
    Riser(glb, BODY.joints(), REGIONS, BENDS, fitted=True, blend=14).rise("stringer")
    for name, up, at in LOOSE:
        glb.add_bone(name, up, at)
    for piece in gear(kit):
        piece.hang(glb)
    holds = BODY.holds()
    holds["Right"] = Hold("HandR", BODY.mirror(BODY.grip, -1), (0, -1, 0.05), 130)
    perform(Rig(glb, holds, bend=62, ease=0.08), CLIPS)
    glb.save(out)
    print("OK", out)


if __name__ == "__main__":
    main(*sys.argv[1:])
