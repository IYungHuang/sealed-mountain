"""赫蘭：用身體頂住火門的老國王。骨架沿用 boss_lich.glb，網格全部換掉。
blender -b -P tools/livery/herlan.py -- 骨架模型 輸出 頭（beard 或 bare）"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import numpy as np

from body import Body
from graft import Graft, bust, golem
from hands import Grasp, Transplant
from loft import Book, Loft, Ring, area
from mage import lend
from crust import Along, Crust, Emboss, Rays
from masonry import Masonry
from petrified import Cuff, Mail, Mask, Petrify, Scab
from herlan_moves import CLIPS
from stance import Hold, Rig, perform
from steps import Canvas, Drop, Paint, Step, noise, rgb, smooth

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(HERE, "../../assets/models")
HEADS = os.path.join(HERE, "heads")

WOOL, SOOT = rgb("#4a4644"), rgb("#1d1b1c")
STONE, LIME = rgb("#5c5e63"), rgb("#a9a294")
OAK, IRON, RUST = rgb("#5a4634"), rgb("#3c3f45"), rgb("#5b3a2a")
SHOULDER, ELBOW, WRIST = (np.array(p) for p in ((0.24, 1.48, 0.0), (0.48, 1.24, 0.02), (0.68, 0.98, 0.05)))
MIRROR = np.array([-1, 1, 1])


def curve(table):
    k, *cols = np.array(table).T
    return lambda y: [np.interp(y, k, c) for c in cols]


# ---- 布 ----
# 高、半寬、往前、往後、中心往前移多少（駝背）
FIGURE = curve([
    (0.0, 0.60, 0.32, 0.64, 0.0), (0.15, 0.43, 0.25, 0.46, 0.0), (0.4, 0.335, 0.215, 0.36, 0.0), (0.8, 0.265, 0.185, 0.285, 0.0),
    (1.05, 0.215, 0.165, 0.215, 0.0), (1.2, 0.245, 0.18, 0.225, 0.01), (1.36, 0.285, 0.19, 0.245, 0.02), (1.47, 0.275, 0.165, 0.245, 0.035),
    (1.55, 0.205, 0.125, 0.205, 0.05), (1.62, 0.125, 0.1, 0.135, 0.06), (1.7, 0.1, 0.09, 0.1, 0.06),
])


def around(turn, y, out=0.0):
    """身體外形上的點。turn：0 是正面，繞一圈 0～1"""
    a = turn * 2 * np.pi
    half, front, back, lean = FIGURE(y)
    s, c = np.sin(a), np.cos(a)
    depth = np.where(c > 0, front, back)
    # 比橢圓方一點，肩背才厚
    k = (np.abs(s) ** 2.5 + np.abs(c) ** 2.5) ** (-1 / 2.5)
    return np.stack([(half + out) * s * k, y, (depth + out) * c * k + lean], -1)


def pleat(x):
    """布摺：圓背、窄溝"""
    return 1 - np.abs(np.sin(np.pi * x)) ** 0.6


def trunk(y):
    """袍子與領口跟著哪一節脊椎"""
    foot = smooth(1.0, 0.62, y)
    return {
        "Hem": foot,
        "Hips": smooth(1.24, 1.04, y) * (1 - foot),
        "Spine": smooth(1.04, 1.24, y) * smooth(1.44, 1.26, y),
        "Chest": smooth(1.26, 1.44, y),
    }


class Robe(Loft):
    """舊王袍：腰上貼身斜裹，腰下重摺垂地"""

    def point(self, u, v):
        top = 1.6 - 0.13 * np.exp(-(((u + 0.5) % 1 - 0.5) / 0.09) ** 2)
        y = v * top
        a = (u + 0.5) % 1 - 0.5
        soft = noise(np.stack([a * 9, y * 1.2, 0 * a], -1), 1.6, 4) - 0.5
        down = smooth(1.06, 0.35, y)
        skirt = (0.5 - pleat(u * 13 + soft * 0.9)) * (0.012 + 0.05 * down)
        wrap = (0.5 - pleat(u * 7 + y * 6.5 + soft * 0.8)) * 0.026 * smooth(1.02, 1.12, y) * smooth(1.62, 1.45, y)
        waist = -0.012 * np.exp(-(((y - 1.06) / 0.03) ** 2))
        return around(u, y, skirt * smooth(1.1, 1.0, y) + wrap + waist)

    def skin(self, body, pos, v):
        return trunk(pos[:, 1])


class Belt(Ring):
    """寬皮帶，勒在兩段布之間"""

    def point(self, u, v):
        a = v * 2 * np.pi
        y = 1.065 + 0.03 * np.clip(np.sin(a) * 1.5, -1, 1) + 0.012 * np.sin(u * 2 * np.pi + 0.6)
        return around(u, y, 0.004 + 0.016 * np.clip(np.cos(a) * 1.6, -1, 1))

    def skin(self, body, pos, v):
        return trunk(pos[:, 1])


class Mantle(Loft):
    """厚氈披肩：罩住雙肩與背，下緣燒破"""

    def point(self, u, v):
        a = (u + 0.5) % 1 - 0.5
        front = np.exp(-((a / 0.13) ** 2))
        tear = noise(np.stack([u * 17, 0 * u, 0 * u], -1), 1, 9) * 0.1 + np.abs(noise(np.stack([u * 47, 0 * u, 0 * u], -1), 1, 10) - 0.5) * 0.1
        low = 1.13 + 0.3 * front - 0.05 * np.cos(a * 4 * np.pi) + tear
        high = 1.61 - 0.12 * front
        y = high + (low - high) * v
        side = np.abs(np.sin(u * 2 * np.pi)) ** 1.5
        soft = noise(np.stack([a * 9, y * 2, 0 * a], -1), 1.4, 12) - 0.5
        fold = (0.5 - pleat(u * 17 + soft * 1.6 + (1 - v) * 0.4)) * 0.045 * smooth(0.1, 0.9, v)
        p = around(u, np.maximum(y, 1.36), 0.04 + fold)
        # 肩膀以下直直垂著，不跟著腰收進去；兩側撐開蓋住上臂
        p[..., 1] = y
        p[..., 0] += np.sign(p[..., 0]) * side * 0.15 * smooth(0.08, 0.5, v)
        p[..., 1] += side * 0.045 * np.sin(np.pi * np.clip(v * 1.6, 0, 1))
        return p

    def skin(self, body, pos, v):
        x, arm = np.abs(pos[:, 0]), {}
        for side, s in (("Left", 1), ("Right", -1)):
            arm[side] = np.where(pos[:, 0] * s > 0, smooth(0.17, 0.36, x), 0) * 0.62
        rest = 1 - arm["Left"] - arm["Right"]
        return {"Chest": rest, "LeftUpperArm": arm["Left"], "RightUpperArm": arm["Right"]}


class Cowl(Ring):
    """堆在頸子上的厚領"""

    def point(self, u, v):
        a = v * 2 * np.pi
        lump = noise(np.stack([np.sin(u * 2 * np.pi) * 2, np.cos(u * 2 * np.pi) * 2, v * 0 + np.sin(a) * 0.7], -1), 1.7, 21)
        twist = (0.5 - pleat(u * 5 + v * 1.0 + lump * 0.7)) * 0.022
        r = 0.04 + 0.03 * (lump - 0.4) + twist
        front = np.exp(-((((u + 0.5) % 1 - 0.5) / 0.14) ** 2))
        y = 1.6 - 0.095 * front
        ring = around(u, np.full_like(u, 1.57), 0.0)
        away = ring - [0, 0, 0.05]
        away[..., 1] = 0
        away /= np.linalg.norm(away, axis=-1, keepdims=True)
        p = np.stack([0 * u, 0 * u, 0 * u + 0.05], -1) + away * (0.135 + 0.03 * front)[..., None]
        p[..., 1] = y
        return p + away * (np.cos(a) * r)[..., None] + np.stack([0 * u, np.sin(a) * r * 1.15, 0 * u], -1)

    def skin(self, body, pos, v):
        k = smooth(1.58, 1.68, pos[:, 1]) * 0.5
        return {"Chest": 1 - k, "Neck": k}


# ---- 右臂 ----
class Limb(Loft):
    """沿著手臂骨頭的管子。radius(s)：s 從肩 0 到腕 1"""

    line = np.stack([SHOULDER, ELBOW, WRIST]) * MIRROR
    span = (-0.12, 1.0)

    def point(self, u, v):
        s = self.span[0] + v * (self.span[1] - self.span[0])
        mid = 0.5
        a, b, c = self.line
        p = np.where((s < mid)[:, None], a + (b - a) * (s / mid)[:, None], b + (c - b) * ((s - mid) / (1 - mid))[:, None])
        way = (b - a) / np.linalg.norm(b - a) * (1 - smooth(0.4, 0.6, s))[:, None] + (c - b) / np.linalg.norm(c - b) * smooth(0.4, 0.6, s)[:, None]
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        side = np.cross(way, [0, 0, 1.0])
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        up = np.cross(side, way)
        t = u * 2 * np.pi
        r = self.radius(s, t)
        return p + side * (np.cos(t) * r)[:, None] + up * (np.sin(t) * r)[:, None]

    def skin(self, body, pos, v):
        s = self.span[0] + v * (self.span[1] - self.span[0])
        k, c = smooth(0.42, 0.58, s), smooth(0.06, -0.12, s) * 0.7
        return {"RightUpperArm": (1 - k) * (1 - c), "RightLowerArm": k, "RightShoulder": c}


class Forearm(Limb):
    """老了但還有力氣的前臂：肌肉、筋與腕骨"""

    span = (0.4, 1.04)

    def radius(self, s, t):
        r = np.interp(s, [0.4, 0.5, 0.6, 0.7, 0.85, 0.95, 1.04], [0.05, 0.056, 0.066, 0.062, 0.047, 0.041, 0.042])
        cord = 0.005 * np.cos(3 * t + s * 5) * smooth(0.5, 0.65, s) + 0.003 * np.cos(7 * t + 1) * smooth(0.7, 0.9, s)
        flat = 1 + 0.12 * np.cos(2 * t) * smooth(0.8, 1, s)
        return (r + cord) * flat


class Sleeve(Limb):
    """袖子捲到手肘下面，堆成一圈"""

    span = (-0.14, 0.66)

    def radius(self, s, t):
        r = np.interp(s, [-0.14, 0.0, 0.2, 0.4, 0.52, 0.58, 0.62, 0.655, 0.66], [0.03, 0.05, 0.072, 0.086, 0.092, 0.1, 0.1, 0.082, 0.055])
        n = noise(np.stack([np.cos(t) * 1.2, np.sin(t) * 1.2, s * 9], -1), 1.5, 17)
        crease = (0.5 - pleat(s * 9 + np.sin(t + 1) * 0.8 + n)) * 0.022 * smooth(-0.1, 0.2, s) * smooth(0.665, 0.6, s)
        return r + crease


class Wraps(Limb):
    """前臂的布條，一圈壓一圈"""

    span = (0.74, 0.97)

    def radius(self, s, t):
        r = np.interp(s, [0.74, 0.85, 0.97], [0.064, 0.054, 0.049])
        turn = (s - 0.74) * 26 + t / (2 * np.pi)
        return r + 0.006 * (turn % 1) + 0.003 * noise(np.stack([np.cos(t), np.sin(t), s * 20], -1), 2, 8) - 0.014 * (smooth(0.755, 0.74, s) + smooth(0.955, 0.97, s))


DOWN = (WRIST - ELBOW) * MIRROR / np.linalg.norm(WRIST - ELBOW)
GRIP = Grasp("Right", WRIST * MIRROR + DOWN * 0.09, np.array([0, 0.17, 0.985]) - DOWN * (DOWN @ [0, 0.17, 0.985]), WRIST * MIRROR)


class Fist(Step):
    def apply(self, body):
        body.add_bone("FistR", "RightLowerArm", GRIP.pivot)


class Bar(Loft):
    """門閂：從火門上拆下來的方木，兩頭包鐵，握的地方磨細了"""

    ends = (-0.27, 1.16)
    straps = (-0.215, 0.3, 0.72, 1.06)

    def rows(self):
        lo, hi = self.ends
        s = list(np.linspace(lo, hi, 46))
        for k in self.straps:
            s += [k - 0.0335, k - 0.032, k + 0.032, k + 0.0335]
        s = np.sort(np.array([lo, lo, *s, hi, hi]))
        s[0], s[-1] = lo - 1e-4, hi + 1e-4
        return (s - lo) / (hi - lo)

    def point(self, u, v):
        lo, hi = self.ends
        s = lo + v * (hi - lo)
        t = u * 2 * np.pi
        hold = smooth(0.17, 0.09, np.abs(s))
        # 方木：角削掉一點
        box = (np.abs(np.cos(t)) ** 7 + np.abs(np.sin(t)) ** 7) ** (-1 / 7)
        wide, tall = 0.074 + 0.012 * smooth(0.2, 1.1, s), 0.058 + 0.01 * smooth(0.2, 1.1, s)
        chip = (noise(np.stack([np.cos(t) * 2, np.sin(t) * 2, s * 14], -1), 1.5, 40) - 0.6).clip(0) * 0.03 * smooth(1.0, 1.25, box)
        strap = np.any([np.abs(s - k) < 0.0328 for k in self.straps], 0)
        r = box * (1 - 0.0 * s) - np.where(strap, 0, chip / 0.06)
        a = np.cos(t) * (r * wide + 0.007 * strap) * (1 - hold) + np.cos(t) * 0.041 * hold
        b = np.sin(t) * (r * tall + 0.007 * strap) * (1 - hold) + np.sin(t) * 0.041 * hold
        end = (v < 0) | (v > 1)
        a, b = np.where(end, 0, a), np.where(end, 0, b)
        way = GRIP.axis
        side = np.cross(way, DOWN)
        return GRIP.pivot + way * np.clip(s, lo, hi)[:, None] + side * a[:, None] + DOWN * b[:, None]

    def skin(self, body, pos, v):
        return {"FistR": 1}


# ---- 頭 ----
class Face:
    """胸像怎麼變成赫蘭的頭：eye 是眼睛的高度與前後，keep 是要留下的點"""

    def __init__(self, file, eye, eyes, scale, fine, keep):
        self.fine = fine
        self.file, self.eye, self.eyes, self.scale, self.keep = file, np.array(eye), eyes, scale, keep

    # 眼睛落在這裡，頭往前探、微微低著
    seat, bow = np.array([0, 1.795, 0.185]), 0.16

    def put(self, p):
        c, s = np.cos(self.bow), np.sin(self.bow)
        turn = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
        return (p - self.eye) @ turn.T * self.scale + self.seat

    def place(self, src, used):
        return self.put(src.pos[used]), self.put(src.nrm[used] / self.scale + self.eye) - self.seat

    def skin(self, body, pos, used):
        y = pos[:, 1]
        k = smooth(1.55, 1.64, y) if self.file != "elderly-man-bust.glb" else np.ones(len(y))
        return {"Head": k, "Neck": 1 - k}


FACES = {
    "beard": Face("elderly-man-bust.glb", (0, 0.5, 0.42), 0.13, 0.36, 0.6, lambda s: (s.pos[:, 1] > 0.02) | (s.pos[:, 1] > -0.32) & (s.pos[:, 2] > 0.24) & (np.abs(s.pos[:, 0]) < 0.33)),
}


class Band(Ring):
    """矮鐵箍：被壓扁、嵌進額頭。圈的大小照頭量"""

    def __init__(self, name, page, grid, face):
        super().__init__(name, page, grid)
        self.face = face

    def apply(self, body):
        # 量頭：在箍的高度往外看，每個方向最遠的點
        up = np.array([0, np.cos(self.face.bow + 0.1), -np.sin(self.face.bow + 0.1)])
        self.mid, self.up = np.array([0, 1.862, 0.07]), up
        self.side, self.fore = np.array([1.0, 0, 0]), np.cross([1.0, 0, 0], up)
        q = body.pos - self.mid
        near = (np.abs(q @ up) < 0.014) & (body.share("Head") > 0.5)
        turn, far = np.arctan2(q @ self.side, q @ self.fore)[near], np.hypot(q @ self.side, q @ self.fore)[near]
        k = np.linspace(-np.pi, np.pi, 49)[:-1]
        r = np.array([far[np.abs((turn - a + np.pi) % (2 * np.pi) - np.pi) < 0.07].max(initial=0.08) for a in k])
        r = (np.roll(r, 1) + r * 2 + np.roll(r, -1)) / 4
        self.reach = lambda a: np.interp((a + np.pi) % (2 * np.pi) - np.pi, np.append(k, np.pi), np.append(r, r[0]))
        super().apply(body)

    def point(self, u, v):
        t, a = u * 2 * np.pi, v * 2 * np.pi
        dent = noise(np.stack([np.sin(t) * 3, np.cos(t) * 3, 0 * t], -1), 1.3, 50) - 0.5
        box = (np.abs(np.cos(a)) ** 5 + np.abs(np.sin(a)) ** 5) ** (-1 / 5)
        r = self.reach(t) - 0.003 + 0.012 * dent + 0.0065 * np.cos(a) * box
        h = 0.0155 * np.sin(a) * box * (1 + 0.5 * dent) + 0.016 * dent - 0.014 * np.exp(-(((t - 0.5) / 0.35) ** 2))
        return self.mid + self.side * (np.sin(t) * r)[:, None] + self.fore * (np.cos(t) * r)[:, None] + self.up * h[:, None]

    def skin(self, body, pos, v):
        return {"Head": 1}


# ---- 左臂：頂了二十年門，已經變成石頭 ----
class StoneArm:
    size = 0.66
    # 石像的關節 → 赫蘭的關節
    joints = {
        "LeftUpperArm": ((0.47, 1.62, -0.06), (0.73, 1.17, -0.06), SHOULDER + [-0.035, -0.01, 0], ELBOW),
        "LeftLowerArm": ((0.73, 1.17, -0.06), (0.83, 0.76, 0.02), ELBOW, WRIST),
        "LeftHand": ((0.83, 0.76, 0.02), (0.86, 0.45, 0.05), WRIST, WRIST + (WRIST - ELBOW)),
    }

    @staticmethod
    def take(src):
        return src.on(*StoneArm.joints)

    @staticmethod
    def frame(way):
        way = way / np.linalg.norm(way)
        side = np.cross(way, [0, 0, 1.0])
        side /= np.linalg.norm(side)
        return np.stack([side, way, np.cross(side, way)], 1)

    @classmethod
    def place(cls, src, used):
        pos, nrm = src.pos[used].astype("f8"), src.nrm[used].astype("f8")
        for bone, (a, b, c, d) in cls.joints.items():
            m = src.on(bone)[used]
            a, b = np.array(a), np.array(b)
            turn = cls.frame(d - c) @ cls.frame(b - a).T
            pos[m], nrm[m] = (pos[m] - a) @ turn.T * cls.size + c, nrm[m] @ turn.T
        return pos, nrm

    @staticmethod
    def skin(body, pos, used):
        # 手肘與手腕前後一段漸漸換手，彎起來才不會拉成刀片
        way = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)
        past = lambda joint, soft: smooth(-soft, soft, (pos - joint) @ way)
        lower, hand = past(ELBOW, 0.085), past(WRIST, 0.04)
        return {"LeftUpperArm": 1 - lower, "LeftLowerArm": lower * (1 - hand), "HandL": lower * hand}

    @classmethod
    def load(cls):
        cls.source = golem(os.path.join(MODELS, "boss_sentinel.glb"))()
        return cls.source


class Hem(Step):
    """袍襬拖在地上，身體往後坐、往前傾都不跟著跑"""

    def apply(self, body):
        nodes = body.glb.json["nodes"]
        k = next(i for i, n in enumerate(nodes) if n.get("name") == "Hips")
        body.add_bone("Hem", next(n["name"] for n in nodes if k in n.get("children", [])), (0, 0, 0))


class Palm(Step):
    def apply(self, body):
        body.add_bone("HandL", "LeftLowerArm", WRIST)


# ---- 石殼 ----
def slab(p, center, half, turn):
    """歪著的方石"""
    c, d = np.cos(turn), np.sin(turn)
    q = p - center
    q = np.stack([q[..., 0] * c + q[..., 1] * d, q[..., 1] * c - q[..., 0] * d, q[..., 2]], -1)
    k = (np.abs(q / half) ** 6).sum(-1) ** (1 / 6)
    return (k - 1) * np.min(half)


def jamb(p):
    """還連在左肩後面的一段門框"""
    return slab(p, FRAME, [0.105, 0.24, 0.11], -0.16)


FRAME = np.array([0.27, 1.77, -0.13])


EYE = (0.047, 1.795, 0.185)
# 額頭、眉心、鼻樑、兩頰、嘴、鬍子、兩側、頭頂、後腦
PLATES = [(0.07, 1.89, 0.2), (-0.08, 1.88, 0.19), (0.0, 1.76, 0.24), (0.1, 1.74, 0.17), (-0.1, 1.735, 0.17), (0.0, 1.68, 0.22), (0.05, 1.58, 0.21), (-0.06, 1.57, 0.2),
          (0.15, 1.82, 0.05), (-0.15, 1.82, 0.05), (0.13, 1.65, 0.07), (-0.13, 1.65, 0.07), (0.07, 1.98, 0.08), (-0.07, 1.98, 0.06), (0.06, 1.88, -0.09), (-0.07, 1.8, -0.08)]
HELM = Crust("helm", (1024, 768), ["head", "band"], Rays((0, 1.77, 0.06)), Mask(EYE), PLATES, 0, level=5, fine=lambda p: (p[:, 2] > 0.02) & (p[:, 1] > 1.5))
SHELL = Crust("shell", (960, 512), ["mantle", "robe", "cowl"], Rays((0, 1.36, 0.0)), Mail(Cuff(SHOULDER, ELBOW)), 20, 20, level=5, fine=lambda p: p[:, 1] > 1.2)
SCAB = Crust("scab", (288, 256), ["forearm", "wraps"], Along(ELBOW * MIRROR, WRIST * MIRROR), Scab(ELBOW * MIRROR, WRIST * MIRROR), 7, 50, level=5)
CUFF = Crust("cuff", (512, 384), ["mantle", "arm"], Along(SHOULDER * 1.4 - ELBOW * 0.4, ELBOW, 0.36), Cuff(SHOULDER, ELBOW), 9, 70, level=5)
CRUSTS = (HELM, SHELL, CUFF, SCAB)
JAMB = Masonry("jamb", (448, 256), jamb, FRAME, 7, lambda s: True, lambda s: "Chest", level=4, seed=8, first=60)


# ---- 上色 ----
def wool(at, facing, old):
    warp = noise(at * [1, 0.22, 1], 150, 1) * 0.5 + noise(at, 60, 2) * 0.5
    stain = noise(at, 7, 3)
    burnt = smooth(1.32, 1.12, at[:, 1]) * smooth(0.35, 0.7, noise(at, 11, 4)) * 0.0
    color = WOOL * (0.78 + 0.34 * warp + 0.3 * (stain - 0.5))[:, None]
    ash = smooth(0.45, 0.9, facing[:, 1]) * smooth(0.4, 0.7, noise(at, 16, 6)) * 0.45
    color = color + (LIME * 0.8 - color) * ash[:, None]
    return color + (SOOT - color) * burnt[:, None], 0.95, 0


def felt(at, facing, old):
    """披肩：比袍子深一階，下緣燒焦"""
    color, rough, _ = wool(at, facing, old)
    char = smooth(1.36, 1.16, at[:, 1] + (noise(at, 14, 7) - 0.5) * 0.12)
    color = color * [0.72, 0.7, 0.72]
    return color + (SOOT - color) * (char * 0.8)[:, None], rough, 0


def weave(at):
    """粗羊毛的織紋與毛球"""
    return noise(at * [1, 0.3, 1], 190, 1) * 0.003 + noise(at * [0.4, 1, 0.4], 240, 3) * 0.002 + noise(at, 60, 2) * 0.003


def grit(at):
    return noise(at, 60, 5) * 0.004 + noise(at, 210, 6) * 0.002


def leather(at, facing, old):
    return rgb("#33271f") * (0.75 + 0.5 * noise(at, 60, 14))[:, None], 0.7, 0


def bandage(at, facing, old):
    return rgb("#7d7364") * (0.7 + 0.45 * noise(at * [1, 0.4, 1], 90, 15))[:, None], 0.95, 0


def skin(at, facing, old):
    spots = smooth(0.62, 0.75, noise(at, 40, 16)) * 0.25
    return rgb("#8a6552") * ((0.82 + 0.3 * noise(at, 18, 18)) * (1 - spots))[:, None], 0.75, 0


def aged(at, facing, old):
    """臉：退掉紅潤，沾上灰；白鬚白髮壓暗，暖光才不會洗白"""
    lum = old.mean(1, keepdims=True)
    red = np.clip((old[:, :1] - old[:, 2:]) * 2.2, 0, 1)
    flesh = (lum + (old - lum) * 0.5) * [0.66, 0.61, 0.57]
    strand = noise(at * [1, 0.18, 1], 230, 19)[:, None]
    hair = (lum * 0.62 + (strand - 0.5) * 0.2) * [0.98, 0.95, 0.9]
    color = hair + (flesh - hair) * smooth(0.12, 0.34, red)
    soot = smooth(0.5, 0.8, noise(at, 13, 20))[:, None] * 0.3
    return color * (1 - soot), 0.78, 0


def bark(at, facing, old):
    s = (at - GRIP.pivot) @ GRIP.axis
    side = np.cross(GRIP.axis, DOWN)
    q = np.stack([s * 0.05, (at - GRIP.pivot) @ side, (at - GRIP.pivot) @ DOWN], -1)
    grain = noise(q, 130, 23) * 0.6 + noise(q, 52, 24) * 0.4
    color = OAK * (0.55 + 0.75 * grain)[:, None]
    worn = smooth(0.17, 0.08, np.abs(s))[:, None]
    color = color * (1 - worn * 0.35)
    end = smooth(0.98, 1.16, s + (noise(at, 20, 25) - 0.5) * 0.1)[:, None]
    color = color + (SOOT - color) * end * 0.6
    iron = np.any([np.abs(s - k) < 0.0345 for k in Bar.straps], 0)
    metal, rough, _ = wrought(at, facing, old)
    return np.where(iron[:, None], metal, color), np.where(iron, rough, 0.85), np.where(iron, 0.7, 0)


def wrought(at, facing, old):
    rust = smooth(0.45, 0.8, noise(at, 24, 26))[:, None] * 0.7
    color = IRON * (0.75 + 0.6 * noise(at, 70, 27))[:, None]
    return color + (RUST - color) * rust, 0.6, 0.7


def rock(at, facing, old=None, joint=None):
    """封坑的石頭：灰石，縫裡是石灰漿"""
    tone = 0.7 + 0.3 * noise(at, 8, 28) + 0.24 * (noise(at, 45, 29) - 0.5) + 0.2 * (noise(at, 130, 30) - 0.5)
    color = STONE * tone[:, None]
    dust = smooth(0.35, 0.9, facing[:, 1]) * smooth(0.35, 0.65, noise(at, 18, 34)) * 0.4
    color = color + (LIME - color) * dust[:, None]
    if joint is not None:
        color = color + (LIME * 0.62 - color) * joint[:, None]
    return color, 0.92, 0


def masonry(wall):
    return lambda at, facing, old: rock(at, facing, old, smooth(0.012, 0.003, wall.gap(at)) * smooth(0.3, 0.55, noise(at, 22, 35)))


def weathered(at, facing, old):
    """石臂：石像原來的明暗留著，青苔和符文洗掉"""
    base, rough, metal = rock(at, facing)
    shade = np.clip(old.min(1) / 0.42, 0.45, 1.25)
    runes = smooth(0.1, 0.25, old[:, 2] - old[:, 0])
    # 越靠肩膀越接近石片的灰，兩種石頭才接得起來
    pale = 1 + 0.8 * smooth(0.52, 0.3, at[:, 0])
    return base * ((shade + (0.9 - shade) * runes) * pale)[:, None], rough, metal


def veins(p, scale, seed):
    """裂紋：碎塊的邊界"""
    q = p * scale + (np.stack([noise(p, scale * 1.6, seed + k) for k in range(3)], -1) - 0.5) * 0.9
    i = np.floor(q)
    best = np.full((len(p), 2), 9.0)
    for d in np.ndindex(3, 3, 3):
        c = i + np.array(d) - 1
        jitter = np.stack([np.modf(np.abs(np.sin(c @ k + seed) * 43758.5453))[0] for k in ([127.1, 311.7, 74.7], [269.5, 183.3, 246.1], [113.5, 271.9, 124.6])], -1)
        r = np.linalg.norm(c + jitter - q, axis=1)
        best = np.sort(np.concatenate([best, r[:, None]], 1), 1)[:, :2]
    return (best[:, 1] - best[:, 0]) / scale


class Heat(Step):
    """受熱發白的地方：r 是裂紋（由門那一側往身體傳），g 是眼睛（一直亮著）"""

    def __init__(self, face):
        self.face = face

    def apply(self, body):
        def crack(where, scale, wide, seed, gate=None):
            m = where(body)
            at = body.at[m]
            v = smooth(wide, wide * 0.25, veins(at, scale, seed)) * smooth(0.38, 0.6, noise(at, scale * 0.6, seed + 9))
            if gate is not None:
                v = v * gate(at)
            body.flare[m, 0] = np.maximum(body.flare[m, 0], v)
            body.color[m] *= (1 - 0.55 * v)[:, None]

        crack(area("arm"), 9, 0.007, 61)
        for wall in (*CRUSTS, JAMB):
            crack(area(wall.name), 11, 0.004, 62, lambda p: smooth(-0.1, 0.25, p[:, 0]) * 0.8)
            m = area(wall.name)(body)
            body.flare[m, 0] = np.maximum(body.flare[m, 0], smooth(0.003, 0.0008, wall.gap(body.at[m])))
        # 皮膚只從額頭和左邊裂開
        bare = lambda b: area("head")(b) & (np.ptp(b.color, axis=-1) > 0.1)
        crack(bare, 26, 0.0022, 63, lambda p: smooth(1.83, 1.87, p[:, 1]) + smooth(0.02, 0.07, p[:, 0]) * smooth(1.86, 1.8, p[:, 1]))
        m = area("head")(body)
        at = body.at[m]
        for s in (-1, 1):
            eye = self.face.put(np.array([[s * self.face.eyes, self.face.eye[1], self.face.eye[2]]]))[0]
            d = np.linalg.norm((at - eye) * [1, 1.8, 0.45], axis=1)
            body.flare[m, 1] = np.maximum(body.flare[m, 1], smooth(0.0165, 0.009, d))


class Fresh(Step):
    """網格都接好了，重新攤一次貼圖"""

    def apply(self, body):
        body.map()
        # 空地裡沒有網格的邊邊交還給自動補色，縮圖時才不會滲進舊顏色
        for spot in body.areas.values():
            body.kept[spot & (body.bone < 0)] = False


LOFTS = (Robe("robe", (1024, 544), (46, 156)), Mantle("mantle", (800, 256), (15, 140)), Bar("bar", (224, 736), (0, 24)))


def steps(face):
    return [
        Drop(["*"], lambda p: p[:, 1] > -1),
        Canvas(4096),
        Book(*CRUSTS, *LOFTS),
        JAMB,
        Fist(),
        Palm(),
        Hem(),
        *LOFTS,
        Graft("head", bust(os.path.join(HEADS, face.file)), face.keep, face.place, face.skin, face.fine * 2),
        Graft("arm", StoneArm.load, StoneArm.take, StoneArm.place, StoneArm.skin, 1.0),
        Cowl("cowl", (512, 96), (13, 72)),
        Belt("belt", (512, 48), (9, 72)),
        Sleeve("sleeve", (256, 224), (34, 28)),
        Forearm("forearm", (160, 160), (16, 20)),
        Wraps("wraps", (160, 96), (28, 20)),
        Transplant(lend(lambda c, o: (c * [0.6, 0.56, 0.54], o), 0.6), GRIP, 1.62),
        Band("band", (384, 32), (9, 64), face),
        *CRUSTS,
        Fresh(),
        Paint(area("robe", "sleeve"), wool),
        Paint(area("mantle", "cowl"), felt),
        Paint(area("belt"), leather),
        Paint(area("wraps"), bandage),
        Paint(area("forearm"), skin),
        Paint(area("head"), aged),
        Paint(area("bar"), bark),
        Paint(area("band"), wrought),
        Paint(area("arm"), weathered),
        Petrify(HELM, 1.0),
        Petrify(SHELL, 0),
        Petrify(CUFF, 0),
        Petrify(SCAB, 0),
        Paint(area("jamb"), masonry(JAMB)),
        Heat(face),
        *(Emboss(area(c.name), c.rise, 0.75) for c in CRUSTS),
        Emboss(area("robe", "mantle", "cowl", "sleeve"), weave, 0.8),
        Emboss(area("jamb", "belt", "band", "wraps"), grit),
    ]


def rig(glb):
    return Rig(glb, {"Right": Hold("FistR", GRIP.pivot, GRIP.axis, 165), "Left": Hold("HandL", WRIST, WRIST - ELBOW)})


if __name__ == "__main__":
    source, out, head = sys.argv[-3:]
    body = Body(source)
    for step in steps(FACES[head]):
        step.apply(body)
    print("骨頭", len(body.bones), "石塊", [len(w.blocks) for w in (*CRUSTS, JAMB)], body.pos[np.unique(body.tris)].min(0), body.pos[np.unique(body.tris)].max(0))
    perform(rig(body.glb), CLIPS)
    body.save(out)
    print("寫出", out, len(body.tris), "面")
