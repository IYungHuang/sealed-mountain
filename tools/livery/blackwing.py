"""黑翼：第 11 層風井的巨型飛獸。前身是沿風井爬到井口、喊了弓手名字、被射下來的人。
牠是真正的猛禽飛獸，前身只用殘留物件暗示：頸上的舊鉛工牌、左腳踝的斷繩、背羽間折斷的舊箭桿。
用法：python3 tools/livery/blackwing.py <flying-bald-eagle.glb> assets/models/boss_blackwing.glb"""
import sys

import numpy as np

from gear import Gear
from glb import Glb
from parts import normals, shell, tube
from riser import Chain, Joint, Riser
from stance import Clip, Pose, perform
from steps import noise, rgb, smooth
from swell import Dye
from wing import SIDES, Talons, WingRig, leg_joints, leg_region, side_of, wing_joints, wing_pair, wing_region

X, Y, Z = (lambda p, i=i: p[:, i] for i in range(3))

# ── 骨架（正規化座標：高=2、底=0、面向 +Z、+X 為左翼）──
JOINTS = {
    "Hips": Joint((0.0, 0.88, -0.15)),
    "Spine": Joint((0.0, 1.02, 0.08), "Hips"),
    "Chest": Joint((0.0, 1.18, 0.34), "Spine"),
    "Neck": Joint((0.0, 1.32, 0.56), "Chest"),
    "Head": Joint((0.0, 1.41, 0.84), "Neck"),
    "Tail1": Joint((0.0, 0.72, -0.45), "Hips"),
    "Tail2": Joint((0.0, 0.48, -0.92), "Tail1"),
    **wing_joints(
        "Chest",
        shoulder=(0.30, 1.18, 0.28),
        elbow=(0.76, 1.24, 0.24),
        wrist=(1.32, 1.36, 0.38),
        tip=(1.92, 1.62, 0.68),
        membrane=(0.86, 1.12, -0.26),
    ),
    **leg_joints(
        "Hips",
        upper=(0.18, 0.74, 0.14),
        lower=(0.20, 0.44, 0.10),
        foot=(0.22, 0.18, 0.22),
        talon=(0.22, 0.08, 0.32),
    ),
}
TALONS = Talons(JOINTS)

# ── 權重分區 ──
tail_mask = lambda p: smooth(0.58, 0.40, np.abs(X(p))) * smooth(-0.18, -0.34, Z(p)) * smooth(0.95, 0.78, Y(p))
neck_along = lambda p: (p - [0.0, 1.24, 0.48]) @ np.array([0.0, 0.42, 0.91])
neck_mask = lambda p: smooth(0.32, 0.22, np.abs(X(p))) * smooth(0.28, 0.42, Z(p)) * smooth(-0.08, 0.06, neck_along(p))
leg_mask = lambda p: smooth(0.84, 0.68, Y(p)) * smooth(-0.22, -0.05, Z(p)) * smooth(0.46, 0.34, np.abs(X(p))) * (1.0 - tail_mask(p))
wing_mask = lambda p: smooth(0.28, 0.46, np.abs(X(p))) * smooth(0.68, 0.86, Y(p)) * (1.0 - tail_mask(p) * 0.85)
membrane_mask = lambda p: (
    smooth(0.36, 0.56, np.abs(X(p)))
    * smooth(1.28, 1.02, np.abs(X(p)))
    * smooth(0.18, -0.08, Z(p))
    * smooth(0.68, 0.86, Y(p))
    * (1.0 - tail_mask(p) * 0.8)
)

REGIONS = [
    Chain(["Hips", "Spine", "Chest"], [(-0.04, 0.16), (0.22, 0.14)], Z),
    Chain(["Chest", "Neck", "Head"], [(0.10, 0.11), (0.34, 0.09)], neck_along, neck_mask),
    Chain(["Hips", "Tail1", "Tail2"], [(-0.38, 0.14), (-0.72, 0.14)], lambda p: -Z(p), tail_mask),
    *[
        reg
        for side in SIDES
        for reg in wing_region(
            side,
            JOINTS,
            lambda p, k=side_of(side): k(p) * wing_mask(p),
            soft=(0.14, 0.16, 0.14),
            membrane_where=lambda p, k=side_of(side): k(p) * membrane_mask(p) * 0.55,
        )
    ],
    *[leg_region(side, JOINTS, lambda p, k=side_of(side): k(p) * leg_mask(p), soft=(0.07, 0.045, 0.03)) for side in SIDES],
]

# ── 外觀：風格化、低飽和、偏黑剪影，喙與爪暗鐵灰，眼睛不用元素色 ──
ALL = lambda p: np.ones(len(p))
BEAK = lambda p: smooth(0.95, 1.04, Z(p)) * smooth(1.18, 1.28, Y(p)) * smooth(0.16, 0.11, np.abs(X(p)))
FEET = lambda p: smooth(0.32, 0.24, Y(p)) * smooth(-0.18, 0.0, Z(p)) * smooth(0.45, 0.34, np.abs(X(p)))
HEAD_FEATHERS = lambda p: smooth(0.54, 0.68, Z(p)) * smooth(1.12, 1.25, Y(p)) * (1.0 - BEAK(p))
WING_EDGES = lambda p: smooth(1.10, 1.75, np.abs(X(p))) * smooth(0.85, 1.15, Y(p))

BENDS = [
    # 主體深炭黑：壓掉原模型的白頭與咖啡色，保留羽毛明暗與細紋
    Dye(ALL, rgb("#1b1e23"), keep=0.05, rough=0.88, gain=1.08, dust=(rgb("#4b535b"), 0.32), seed=7),
    # 頭頸略暗，剪影與胸前工牌對比清楚
    Dye(HEAD_FEATHERS, rgb("#171a1f"), keep=0.04, rough=0.90, gain=0.95, seed=11),
    # 翼尖飛羽微帶冷灰，在青白風井背景上讀出羽毛層次
    Dye(WING_EDGES, rgb("#272c33"), keep=0.05, rough=0.84, gain=1.12, dust=(rgb("#586168"), 0.28), seed=13),
    # 喙與爪子：暗鐵灰，微微反光
    Dye(BEAK, rgb("#2e3136"), keep=0.08, rough=0.62, gain=1.05, seed=17),
    Dye(FEET, rgb("#2a2c30"), keep=0.08, rough=0.66, gain=1.02, seed=19),
]


# ── 前身殘留物件 ──
class LeadTag(Gear):
    """舊鉛製工牌：掛在頸下羽毛前，用細麻繩繫著。"""

    def build(self, glb):
        center = np.array([0.0, 1.06, 0.80])
        a = np.linspace(0, 2 * np.pi, 24, endpoint=False)
        w, h, thick = 0.052, 0.078, 0.010
        edge = np.c_[
            np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.55 * w,
            np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.55 * h,
        ]
        # 微微向前傾貼合胸羽斜率，並帶厚度
        tilt = lambda flat, off: center + np.c_[flat[:, 0], flat[:, 1], (flat[:, 1] * 0.42) + off]
        rows = [
            tilt(edge * 0.92, -thick),
            tilt(edge, 0.0),
            tilt(edge * 0.92, thick),
            tilt(edge * 0.2, thick),
            tilt(edge * 0.2, -thick),
            tilt(edge * 0.92, -thick),
        ]
        pos_tag, tris_tag = shell(rows)
        nrm_tag = normals(pos_tag, tris_tag)
        # 細麻繩沿胸頸兩側向上收進頸羽
        loop_l = np.array([[0.0, 1.135, 0.835], [0.08, 1.175, 0.825], [0.16, 1.215, 0.775], [0.24, 1.255, 0.68]])
        loop_r = loop_l * [-1, 1, 1]
        p_l, n_l, t_l, _ = tube(loop_l, 0.008, 6)
        p_r, n_r, t_r, _ = tube(loop_r, 0.008, 6)
        pos = np.concatenate([pos_tag, p_l, p_r])
        nrm = np.concatenate([nrm_tag, n_l, n_r])
        off1 = len(pos_tag)
        off2 = off1 + len(p_l)
        tris = np.concatenate([tris_tag, t_l + off1, t_r + off2])
        uv = np.zeros((len(pos), 2))
        mat = {
            "pbrMetallicRoughness": {
                "baseColorFactor": [*map(float, rgb("#73787e") ** 2.2), 1.0],
                "roughnessFactor": 0.62,
                "metallicFactor": 0.50,
            }
        }
        return pos, nrm, uv, tris, mat


class BrokenRope(Gear):
    """纏在左腳踝上的斷繩，垂落一小段在風裡晃。"""

    def build(self, glb):
        cx, cy, cz = 0.21, 0.30, 0.14
        t = np.linspace(0, 2 * np.pi * 2.2, 48)
        coil = np.c_[
            cx + np.cos(t) * 0.072,
            cy + (t / t[-1] - 0.5) * 0.055,
            cz + np.sin(t) * 0.072,
        ]
        tail = np.array([
            coil[-1],
            coil[-1] + [0.04, -0.06, -0.02],
            coil[-1] + [0.09, -0.15, -0.06],
            coil[-1] + [0.13, -0.24, -0.09],
        ])
        line = np.concatenate([coil, tail[1:]])
        rad = np.concatenate([np.full(len(coil), 0.011), np.array([0.010, 0.0085, 0.006])])
        pos, nrm, tris, _ = tube(line, rad, 8)
        uv = np.zeros((len(pos), 2))
        mat = {
            "pbrMetallicRoughness": {
                "baseColorFactor": [*map(float, rgb("#655b4b") ** 2.2), 1.0],
                "roughnessFactor": 0.92,
                "metallicFactor": 0.0,
            }
        }
        return pos, nrm, uv, tris, mat


class OldArrow(Gear):
    """折斷的舊箭桿，斜插在背羽間（不血腥，暗示當年被弓手射下來的過去）。"""

    def build(self, glb):
        # 從左肩背斜向後上方伸出
        shaft = np.array([
            [0.10, 1.18, 0.16],
            [0.19, 1.38, 0.05],
            [0.27, 1.56, -0.05],
            [0.34, 1.72, -0.14],
        ])
        pos_s, nrm_s, tris_s, _ = tube(shaft, np.array([0.011, 0.0105, 0.010, 0.009]), 8)
        # 兩片褪色灰羽（薄片）
        d = shaft[-1] - shaft[0]
        d = d / np.linalg.norm(d)
        u = np.cross(d, [0, 0, 1])
        u = u / np.linalg.norm(u)
        v = np.cross(d, u)
        base = shaft[2]
        f1 = np.array([
            base + u * 0.008,
            base + d * 0.05 + u * 0.048,
            base + d * 0.16 + u * 0.036,
            base + d * 0.18 + u * 0.008,
        ])
        f2 = np.array([
            base - u * 0.008,
            base + d * 0.05 - u * 0.048,
            base + d * 0.16 - u * 0.036,
            base + d * 0.18 - u * 0.008,
        ])
        f3 = np.array([
            base + v * 0.008,
            base + d * 0.05 + v * 0.042,
            base + d * 0.16 + v * 0.032,
            base + d * 0.18 + v * 0.008,
        ])
        parts_p, parts_n, parts_t = [pos_s], [nrm_s], [tris_s]
        offset = len(pos_s)
        for vane in (f1, f2, f3):
            # 雙面薄羽
            p = np.concatenate([vane, vane[::-1]])
            t = np.array([[0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7]])
            n = normals(p, t)
            parts_p.append(p)
            parts_n.append(n)
            parts_t.append(t + offset)
            offset += len(p)
        pos = np.concatenate(parts_p)
        nrm = np.concatenate(parts_n)
        tris = np.concatenate(parts_t)
        uv = np.zeros((len(pos), 2))
        mat = {
            "pbrMetallicRoughness": {
                "baseColorFactor": [*map(float, rgb("#5d5142") ** 2.2), 1.0],
                "roughnessFactor": 0.86,
                "metallicFactor": 0.0,
            }
        }
        return pos, nrm, uv, tris, mat


GEAR = [
    LeadTag("lead_tag", "Neck"),
    BrokenRope("broken_rope", "LeftLowerLeg"),
    OldArrow("old_arrow", "Spine"),
]


def flap(shoulder=(0, 0, 0), elbow=(0, 0, 0), wrist=(0, 0, 0), tip=(0, 0, 0), membrane=(0, 0, 0)):
    """以直覺方向指定雙翼：(前緣俯仰 pitch, 向後收 back, 向上抬 up)。
    stance.turn 中左翼(+X)：yaw>0 是往後(-Z)收、roll>0 是往上(+Y)抬。"""
    conv = lambda a: (a[0], a[1], a[2])
    return wing_pair(conv(shoulder), conv(elbow), conv(wrist), conv(tip), conv(membrane))


# ── 動作資料表 ──
def pose_pitched(
    hips=(0, 0, 0),
    pitch=0.0,
    yaw=0.0,
    roll=0.0,
    spine=(0, 0, 0),
    chest=(0, 0, 0),
    neck=(0, 0, 0),
    head=(0, 0, 0),
    tail=(0, 0),
    wings=None,
    legs=None,
):
    """帶整體俯仰/偏航/滾轉（寫在 Hips）的姿勢。"""
    trunk = {
        "Hips": (pitch, yaw, roll),
        "Spine": spine,
        "Chest": chest,
        "Neck": neck,
        "Head": head,
        "Tail1": (tail[0], 0, 0),
        "Tail2": (tail[1], 0, 0),
    }
    return Pose(
        trunk=trunk,
        arms=wings if wings is not None else wing_pair(),
        hips=hips,
        legs=legs if legs is not None else TALONS.legs(),
    )


# 三種待機
# 1. 空中盤旋（慢拍翅）
AIR_UP = pose_pitched(
    hips=(0.0, 0.34, 0.0),
    pitch=-4,
    spine=(2, 0, 0),
    chest=(4, 0, 0),
    neck=(-4, 0, 0),
    head=(6, 0, 0),
    tail=(-6, -4),
    wings=flap(shoulder=(4, 6, 22), elbow=(2, 6, 14), wrist=(0, 4, 8), tip=(0, 2, 4), membrane=(4, 2, 8)),
    legs=TALONS.legs(
        Left=((0.0, 0.08, -0.10), (-26, 0, 0), (32, 0, 0)),
        Right=((0.0, 0.08, -0.10), (-26, 0, 0), (32, 0, 0)),
    ),
)
AIR_MID = pose_pitched(
    hips=(0.0, 0.24, 0.0),
    pitch=0,
    neck=(-2, 0, 0),
    head=(4, 0, 0),
    tail=(-2, -2),
    wings=flap(shoulder=(0, 4, 0), elbow=(0, 2, 0), wrist=(0, 2, 0), tip=(0, 0, 0), membrane=(0, 0, 0)),
    legs=TALONS.legs(
        Left=((0.0, 0.06, -0.08), (-22, 0, 0), (26, 0, 0)),
        Right=((0.0, 0.06, -0.08), (-22, 0, 0), (26, 0, 0)),
    ),
)
AIR_DOWN = pose_pitched(
    hips=(0.0, 0.14, 0.0),
    pitch=5,
    spine=(3, 0, 0),
    chest=(4, 0, 0),
    neck=(-4, 0, 0),
    head=(2, 0, 0),
    tail=(8, 4),
    wings=flap(shoulder=(-6, 2, -20), elbow=(-4, 4, -14), wrist=(0, 4, -8), tip=(0, 2, -4), membrane=(-6, 2, -8)),
    legs=TALONS.legs(
        Left=((0.0, 0.06, -0.08), (-20, 0, 0), (28, 0, 0)),
        Right=((0.0, 0.06, -0.08), (-20, 0, 0), (28, 0, 0)),
    ),
)

# 2. 停在高處（收翅貼身、向後折收、抓緊橫木）
PERCH_WINGS = flap(
    shoulder=(8, 42, -16),
    elbow=(-4, 24, -10),
    wrist=(-4, 14, -4),
    tip=(0, 8, 0),
    membrane=(6, 14, -10),
)
PERCH_LEGS = TALONS.legs(
    Left=((0.02, -0.02, 0.02), (10, 4, 0), (48, 0, 0)),
    Right=((-0.02, -0.02, 0.02), (10, -4, 0), (48, 0, 0)),
)
PERCH_A = pose_pitched(
    hips=(0.0, -0.02, 0.0),
    pitch=-18,
    spine=(4, 0, 0),
    chest=(6, 0, 0),
    neck=(12, 0, 0),
    head=(12, 2, 0),
    tail=(22, 14),
    wings=PERCH_WINGS,
    legs=PERCH_LEGS,
)
PERCH_B = pose_pitched(
    hips=(0.0, -0.04, 0.0),
    pitch=-15,
    spine=(5, 0, 0),
    chest=(8, 0, 0),
    neck=(10, -4, 0),
    head=(10, -6, 2),
    tail=(26, 16),
    wings=flap(
        shoulder=(10, 44, -18),
        elbow=(-4, 24, -11),
        wrist=(-4, 14, -4),
        tip=(0, 8, 0),
        membrane=(6, 14, -11),
    ),
    legs=PERCH_LEGS,
)

# 3. 落地待機（收翅貼身、重心低、雙腳平踩 y=0）
GROUND_WINGS = flap(
    shoulder=(8, 42, -16),
    elbow=(-4, 24, -10),
    wrist=(-4, 14, -4),
    tip=(0, 8, 0),
    membrane=(6, 14, -10),
)
GROUND_LEGS = TALONS.legs(
    Left=((0.06, -0.02, 0.04), (0, 8, 0), (0, 0, 0)),
    Right=((-0.06, -0.02, 0.04), (0, -8, 0), (0, 0, 0)),
)
GROUND_A = pose_pitched(
    hips=(0.0, -0.08, 0.0),
    pitch=-10,
    spine=(6, 0, 0),
    chest=(8, 0, 0),
    neck=(8, 0, 0),
    head=(2, 0, 0),
    tail=(14, 10),
    wings=GROUND_WINGS,
    legs=GROUND_LEGS,
)
GROUND_B = pose_pitched(
    hips=(0.0, -0.11, 0.0),
    pitch=-8,
    spine=(7, 0, 0),
    chest=(10, 0, 0),
    neck=(6, 0, 0),
    head=(0, 3, 0),
    tail=(18, 12),
    wings=flap(
        shoulder=(10, 44, -18),
        elbow=(-4, 24, -11),
        wrist=(-4, 14, -4),
        tip=(0, 8, 0),
        membrane=(6, 14, -11),
    ),
    legs=GROUND_LEGS,
)

# 起飛 / 降落
CROUCH = pose_pitched(
    hips=(0.0, -0.18, -0.04),
    pitch=10,
    spine=(6, 0, 0),
    chest=(8, 0, 0),
    neck=(-12, 0, 0),
    head=(4, 0, 0),
    tail=(10, 6),
    wings=flap(shoulder=(0, 10, 12), elbow=(0, 10, 10), wrist=(0, 6, 4), tip=(0, 4, 2), membrane=(4, 2, 6)),
    legs=GROUND_LEGS,
)
LAUNCH = pose_pitched(
    hips=(0.0, 0.28, 0.06),
    pitch=-14,
    neck=(-6, 0, 0),
    head=(8, 0, 0),
    tail=(12, 8),
    wings=flap(shoulder=(-8, -4, -26), elbow=(-6, 4, -18), wrist=(0, 4, -10), tip=(0, 2, -4), membrane=(-8, 0, -10)),
    legs=TALONS.legs(
        Left=((0.02, -0.04, -0.22), (30, 0, 0), (18, 0, 0)),
        Right=((-0.02, -0.04, -0.22), (30, 0, 0), (18, 0, 0)),
    ),
)
BRAKE = pose_pitched(
    hips=(0.0, 0.26, -0.06),
    pitch=-26,
    spine=(-4, 0, 0),
    neck=(12, 0, 0),
    head=(12, 0, 0),
    tail=(28, 18),
    wings=flap(shoulder=(14, -12, 22), elbow=(8, -6, 12), wrist=(4, 0, 6), tip=(2, 0, 4), membrane=(10, -4, 6)),
    legs=TALONS.legs(
        Left=((0.06, 0.04, 0.20), (-14, 0, 0), (-10, 0, 0)),
        Right=((-0.06, 0.04, 0.20), (-14, 0, 0), (-10, 0, 0)),
    ),
)

# 招式：stoop（俯衝落地）、gale（拍翅吹人）、rake（低空掠擊）、scatter（高處振翅吹散元素）
STOOP_TOP = pose_pitched(
    hips=(0.0, 0.50, -0.10),
    pitch=18,
    spine=(4, 0, 0),
    chest=(4, 0, 0),
    neck=(-12, 0, 0),
    head=(-4, 0, 0),
    tail=(-12, -8),
    wings=flap(shoulder=(16, 26, 18), elbow=(-4, 20, 8), wrist=(-6, 16, 4), tip=(-2, 12, 0), membrane=(8, 10, 8)),
    legs=TALONS.legs(
        Left=((0.0, 0.10, -0.14), (-26, 0, 0), (24, 0, 0)),
        Right=((0.0, 0.10, -0.14), (-26, 0, 0), (24, 0, 0)),
    ),
)
STOOP_DROP = pose_pitched(
    hips=(0.0, 0.14, 0.10),
    pitch=34,
    neck=(-20, 0, 0),
    head=(-10, 0, 0),
    tail=(-16, -10),
    wings=flap(shoulder=(18, 34, -22), elbow=(-6, 26, -14), wrist=(-8, 18, -8), tip=(-4, 12, -4), membrane=(10, 12, -10)),
    legs=TALONS.legs(
        Left=((0.05, 0.04, 0.22), (-16, 0, 0), (-12, 0, 0)),
        Right=((-0.05, 0.04, 0.22), (-16, 0, 0), (-12, 0, 0)),
    ),
)
STOOP_IMPACT = pose_pitched(
    hips=(0.0, -0.14, 0.08),
    pitch=-8,
    spine=(8, 0, 0),
    chest=(10, 0, 0),
    neck=(6, 0, 0),
    head=(2, 0, 0),
    tail=(20, 14),
    wings=flap(shoulder=(6, 14, -18), elbow=(0, 10, -12), wrist=(0, 8, -6), tip=(0, 4, -2), membrane=(6, 6, -8)),
    legs=GROUND_LEGS,
)

GALE_TOP = pose_pitched(
    hips=(0.0, 0.36, -0.08),
    pitch=-14,
    spine=(-4, 0, 0),
    chest=(-6, 0, 0),
    neck=(6, 0, 0),
    head=(10, 0, 0),
    tail=(-10, -6),
    wings=flap(shoulder=(6, 12, 34), elbow=(4, 8, 20), wrist=(2, 4, 10), tip=(0, 0, 4), membrane=(6, 4, 14)),
    legs=TALONS.legs(
        Left=((0.04, 0.04, -0.08), (-18, 0, 0), (22, 0, 0)),
        Right=((-0.04, 0.04, -0.08), (-18, 0, 0), (22, 0, 0)),
    ),
)
GALE_BLAST = pose_pitched(
    hips=(0.0, 0.20, 0.14),
    pitch=14,
    spine=(6, 0, 0),
    chest=(8, 0, 0),
    neck=(-8, 0, 0),
    head=(-4, 0, 0),
    tail=(14, 8),
    wings=flap(shoulder=(-8, -22, -22), elbow=(-6, -16, -14), wrist=(-4, -10, -8), tip=(-2, -6, -4), membrane=(-6, -6, -10)),
    legs=TALONS.legs(
        Left=((0.04, 0.06, -0.10), (-22, 0, 0), (26, 0, 0)),
        Right=((-0.04, 0.06, -0.10), (-22, 0, 0), (26, 0, 0)),
    ),
)

RAKE_TOP = pose_pitched(
    hips=(0.14, 0.18, -0.06),
    pitch=6,
    yaw=-18,
    roll=-16,
    neck=(-4, 14, 8),
    head=(2, 10, 6),
    tail=(4, 4),
    wings=flap(shoulder=(4, 6, 18), elbow=(2, 4, 10), wrist=(0, 4, 4), tip=(0, 2, 2), membrane=(4, 0, 6)),
    legs=TALONS.legs(
        Left=((0.04, 0.02, 0.18), (-14, 0, 0), (-12, 0, 0)),
        Right=((-0.04, 0.06, 0.08), (-20, 0, 0), (14, 0, 0)),
    ),
)
RAKE_SWEEP = pose_pitched(
    hips=(-0.14, -0.02, 0.14),
    pitch=18,
    yaw=18,
    roll=14,
    neck=(-10, -14, -6),
    head=(-4, -10, -4),
    tail=(10, 6),
    wings=flap(shoulder=(-4, 16, -12), elbow=(-2, 10, -8), wrist=(0, 6, -4), tip=(0, 2, -2), membrane=(-2, 6, -6)),
    legs=TALONS.legs(
        Left=((0.08, -0.06, 0.28), (-18, 0, 0), (-16, 0, 0)),
        Right=((-0.08, -0.06, 0.26), (-18, 0, 0), (-16, 0, 0)),
    ),
)

SCATTER_TOP = pose_pitched(
    hips=(0.0, 0.44, -0.04),
    pitch=-18,
    spine=(-6, 0, 0),
    chest=(-6, 0, 0),
    neck=(8, 0, 0),
    head=(12, 0, 0),
    tail=(-10, -6),
    wings=flap(shoulder=(8, 4, 36), elbow=(4, 4, 22), wrist=(2, 2, 10), tip=(0, 0, 4), membrane=(8, 2, 14)),
    legs=TALONS.legs(
        Left=((0.02, 0.08, -0.10), (-24, 0, 0), (30, 0, 0)),
        Right=((-0.02, 0.08, -0.10), (-24, 0, 0), (30, 0, 0)),
    ),
)
SCATTER_DOWN = pose_pitched(
    hips=(0.0, 0.18, 0.04),
    pitch=10,
    spine=(6, 0, 0),
    chest=(8, 0, 0),
    neck=(-4, 0, 0),
    head=(4, 0, 0),
    tail=(22, 14),
    wings=flap(shoulder=(-10, 6, -28), elbow=(-8, 6, -18), wrist=(-4, 4, -10), tip=(0, 2, -6), membrane=(-10, 4, -14)),
    legs=TALONS.legs(
        Left=((0.02, 0.06, -0.08), (-20, 0, 0), (26, 0, 0)),
        Right=((-0.02, 0.06, -0.08), (-20, 0, 0), (26, 0, 0)),
    ),
)

# 反應與演出
FLINCH = pose_pitched(
    hips=(0.04, 0.18, -0.14),
    pitch=-18,
    yaw=-8,
    roll=6,
    spine=(-6, 0, 0),
    neck=(-10, 10, 4),
    head=(8, 12, 4),
    tail=(14, 10),
    wings=flap(shoulder=(12, 16, 12), elbow=(6, 12, 8), wrist=(4, 8, 4), tip=(0, 4, 0), membrane=(8, 8, 6)),
    legs=TALONS.legs(
        Left=((0.04, 0.04, -0.06), (-18, 0, 0), (14, 0, 0)),
        Right=((-0.04, 0.04, -0.06), (-18, 0, 0), (14, 0, 0)),
    ),
)

ICE_LOCK = pose_pitched(
    hips=(0.0, 0.22, -0.04),
    pitch=-6,
    roll=24,
    neck=(4, 0, -10),
    head=(8, 0, -8),
    tail=(10, 8),
    wings=flap(shoulder=(8, 20, -10), elbow=(0, 16, -6), wrist=(0, 10, -4), tip=(0, 6, -2), membrane=(4, 8, -4)),
    legs=TALONS.legs(
        Left=((0.04, 0.06, -0.06), (-18, 0, 0), (22, 0, 0)),
        Right=((-0.04, 0.06, -0.06), (-18, 0, 0), (22, 0, 0)),
    ),
)
ICE_TUMBLE = pose_pitched(
    hips=(0.06, -0.02, 0.04),
    pitch=22,
    roll=38,
    neck=(-8, 6, -12),
    head=(-4, 8, -10),
    tail=(-12, -8),
    wings=flap(shoulder=(12, 26, -18), elbow=(0, 18, -12), wrist=(0, 12, -6), tip=(0, 8, -4), membrane=(8, 10, -8)),
    legs=TALONS.legs(
        Left=((0.08, 0.04, 0.08), (-10, 0, 0), (12, 0, 0)),
        Right=((-0.06, 0.06, -0.02), (-16, 0, 0), (18, 0, 0)),
    ),
)

ROAR_IN = pose_pitched(
    hips=(0.0, 0.26, -0.04),
    pitch=-22,
    spine=(-6, 0, 0),
    chest=(-8, 0, 0),
    neck=(-16, 0, 0),
    head=(-18, 0, 0),
    tail=(18, 12),
    wings=flap(shoulder=(10, -10, 26), elbow=(4, -6, 14), wrist=(0, -4, 6), tip=(0, -2, 2), membrane=(8, -4, 10)),
    legs=TALONS.legs(
        Left=((0.06, 0.02, 0.04), (-12, 0, 0), (16, 0, 0)),
        Right=((-0.06, 0.02, 0.04), (-12, 0, 0), (16, 0, 0)),
    ),
)

# 倒下：像解脫一樣緩緩伏地，雙翼平鋪地面，頭頸安靜放下
RELEASE_MID = pose_pitched(
    hips=(0.0, -0.14, 0.0),
    pitch=6,
    spine=(8, 0, 0),
    chest=(10, 0, 0),
    neck=(18, 0, 0),
    head=(12, 0, 0),
    tail=(14, 10),
    wings=flap(shoulder=(6, 14, -18), elbow=(4, 10, -10), wrist=(2, 6, -4), tip=(0, 2, -2), membrane=(4, 6, -8)),
    legs=GROUND_LEGS,
)
DOWN = pose_pitched(
    hips=(0.0, -0.46, 0.0),
    pitch=10,
    spine=(8, 0, 0),
    chest=(10, 0, 0),
    neck=(24, 12, 4),
    head=(10, 10, 4),
    tail=(16, 10),
    wings=flap(shoulder=(8, 22, -16), elbow=(6, 14, -8), wrist=(4, 8, -2), tip=(2, 4, 0), membrane=(6, 8, -8)),
    legs=TALONS.legs(
        Left=((0.08, -0.02, -0.06), (12, 12, 0), (0, 0, 0)),
        Right=((-0.08, -0.02, -0.06), (12, -12, 0), (0, 0, 0)),
    ),
)


def raising(name, start, top):
    return Clip(name, (0, start), (0.033, start), (0.45, top), (0.733, top))


def striking(name, top, hit, end, *way):
    return Clip(name, (0, top), (0.033, top), *way, (0.267, hit), (0.4, hit), (0.667, end))


CLIPS = [
    # 三種待機
    Clip("Idle", (0, AIR_MID), (0.6, AIR_UP), (1.2, AIR_MID), (1.8, AIR_DOWN), (2.4, AIR_MID)),
    Clip("IdlePerch", (0, PERCH_A), (1.4, PERCH_B), (2.8, PERCH_A)),
    Clip("IdleGround", (0, GROUND_A), (1.4, GROUND_B), (2.8, GROUND_A)),
    # 起飛 / 降落
    Clip("Takeoff", (0, GROUND_A), (0.28, CROUCH), (0.62, LAUNCH), (0.95, AIR_UP), (1.2, AIR_MID)),
    Clip("Land", (0, AIR_MID), (0.35, BRAKE), (0.75, STOOP_IMPACT), (1.2, GROUND_A)),
    # 預設組（對齊 Gale）
    raising("Windup", AIR_MID, GALE_TOP),
    striking("Strike", GALE_TOP, GALE_BLAST, AIR_MID),
    # 四招具名動作
    raising("WindupStoop", PERCH_A, STOOP_TOP),
    striking("StrikeStoop", STOOP_TOP, STOOP_IMPACT, GROUND_A, (0.14, STOOP_DROP)),
    raising("WindupGale", AIR_MID, GALE_TOP),
    striking("StrikeGale", GALE_TOP, GALE_BLAST, AIR_MID),
    raising("WindupRake", AIR_MID, RAKE_TOP),
    striking("StrikeRake", RAKE_TOP, RAKE_SWEEP, AIR_MID),
    raising("WindupScatter", AIR_MID, SCATTER_TOP),
    striking("StrikeScatter", SCATTER_TOP, SCATTER_DOWN, AIR_MID),
    # 反應與演出
    Clip("Hit", (0, AIR_MID), (0.133, FLINCH), (0.267, FLINCH), (0.6, AIR_MID)),
    Clip("IceFall", (0, AIR_MID), (0.35, ICE_LOCK), (0.85, ICE_TUMBLE), (1.15, DOWN), (1.4, DOWN)),
    Clip("Roar", (0, AIR_MID), (0.35, ROAR_IN), (0.95, ROAR_IN), (1.3, GALE_BLAST), (1.6, AIR_MID)),
    Clip("Fall", (0, FLINCH), (0.35, FLINCH), (0.85, RELEASE_MID), (1.25, DOWN), (1.5, DOWN)),
    Clip("Down", (0, DOWN), (1.0, DOWN)),
]


def report(glb):
    j = glb.json
    tris = sum(g.get("count", 0) // 3 for m in j["meshes"] for p in m["primitives"] for g in [j["accessors"][p["indices"]]])
    prim = j["meshes"][0]["primitives"][0]
    pos = glb.read(prim["attributes"]["POSITION"])
    lo, hi = pos.min(0), pos.max(0)
    size = hi - lo
    # 目標翼展約 11m
    target_span = 11.0
    scale = target_span / size[0]
    print(f"Triangles: {tris}")
    print(f"Normalized size (X,Y,Z): {np.round(size, 4).tolist()}")
    print(f"At 11.0m wingspan -> scale={scale:.4f}, height={size[1]*scale:.3f}m, depth={size[2]*scale:.3f}m")
    for k in ("LeftWingShoulder", "LeftFoot", "LeftTalon", "RightFoot", "RightTalon"):
        p = np.array(JOINTS[k].at) * scale
        print(f"  {k:18s}: {np.round(p, 3).tolist()} m")
    print(f"Animations ({len(j['animations'])}):")
    for a in j["animations"]:
        inp = j["accessors"][a["samplers"][0]["input"]]
        print(f"  - {a['name']:15s}: {inp['max'][0]:.3f} s")


def main(src, out):
    glb = Glb(src)
    Riser(glb, JOINTS, REGIONS, BENDS).rise("blackwing")
    for gear in GEAR:
        gear.hang(glb)
    perform(WingRig(glb, {}), CLIPS)
    glb.save(out)
    print("OK", out)
    report(Glb(out))


if __name__ == "__main__":
    main(*sys.argv[1:])
