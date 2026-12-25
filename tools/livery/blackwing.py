"""黑翼：第 11 層風井的巨型飛獸。前身是沿風井爬到井口、喊了弓手名字、被射下來的人。
牠是真正的猛禽飛獸，前身只用殘留物件暗示：頸上的舊鉛工牌（霧面麻繩）、左腳踝的短斷繩、背羽間折斷的舊箭桿。
用法：python3 tools/livery/blackwing.py <flying-bald-eagle.glb> assets/models/boss_blackwing.glb"""
import sys

import numpy as np

from gear import Gear
from glb import Glb
from parts import normals, shell, tube
from plumage import Plumage, Scale, Tract, Vane
from riser import Chain, Joint, Riser
from stance import Clip, perform
from steps import rgb, smooth
from swell import Dye
from wing import SIDES, Talons, WingRig, flap, leg_joints, leg_region, pose_pitched, side_of, wing_joints, wing_region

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


def bw_pose(**kw):
    return pose_pitched(TALONS, **kw)


# ── 權重分區 ──
tail_mask = lambda p: smooth(0.58, 0.40, np.abs(X(p))) * smooth(-0.18, -0.34, Z(p)) * smooth(0.95, 0.78, Y(p))
neck_along = lambda p: (p - [0.0, 1.24, 0.48]) @ np.array([0.0, 0.42, 0.91])
neck_mask = lambda p: smooth(0.32, 0.22, np.abs(X(p))) * smooth(0.28, 0.42, Z(p)) * smooth(-0.08, 0.06, neck_along(p))
leg_mask = lambda p: smooth(0.84, 0.68, Y(p)) * smooth(-0.22, -0.05, Z(p)) * smooth(0.64, 0.50, np.abs(X(p))) * (1.0 - tail_mask(p))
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

# ── 外觀：風格化、低飽和、偏黑剪影；消除淺灰頭套斷層與塊狀白斑；眼睛不用元素色 ──
ALL = lambda p: np.ones(len(p))
BEAK = lambda p: smooth(0.95, 1.04, Z(p)) * smooth(1.18, 1.28, Y(p)) * smooth(0.16, 0.11, np.abs(X(p)))
FEET = lambda p: smooth(0.32, 0.24, Y(p)) * smooth(-0.18, 0.0, Z(p)) * smooth(0.45, 0.34, np.abs(X(p)))
# 拉寬過渡範圍，徹底壓平白頭原貼圖的高明度斷層
HEAD_FEATHERS = lambda p: smooth(0.42, 0.72, Z(p)) * smooth(1.02, 1.26, Y(p)) * (1.0 - BEAK(p))
WING_EDGES = lambda p: smooth(1.10, 1.75, np.abs(X(p))) * smooth(0.85, 1.15, Y(p))
# 左右眼窩的微小低飽和暗灰白點綴（嚴格不使用火橘／冰藍等元素色）
EYE = lambda p: (
    smooth(0.055, 0.072, np.abs(X(p)))
    * smooth(0.135, 0.112, np.abs(X(p)))
    * smooth(1.375, 1.40, Y(p))
    * smooth(1.465, 1.44, Y(p))
    * smooth(0.86, 0.89, Z(p))
    * smooth(0.96, 0.93, Z(p))
)

# ── 羽區 ──
SPAN = [0.2, 0.5, 0.8, 1.1, 1.4, 1.7, 2.0, 2.15]
WRIST = 1.32
lead = lambda p: np.interp(np.abs(X(p)), SPAN, [0.58, 0.52, 0.60, 0.82, 1.02, 1.15, 1.33, 1.24])
trail = lambda p: np.interp(np.abs(X(p)), SPAN, [-0.42, -0.44, -0.44, -0.36, -0.24, -0.11, 0.23, 0.49])
#: 從翅膀前緣往後緣走了幾成
chord = lambda p: ((lead(p) - Z(p)) / (lead(p) - trail(p))).clip(0, 1)


def fan(wide, turns):
    """腕以內一根根朝後並排，腕以外繞著腕展開成扇形。wide：一根多寬；turns：扇形裡每弧度幾根"""

    def across(p):
        out = np.abs(X(p)) - WRIST
        ang = np.arctan2(np.maximum(out, 0), np.maximum(0.92 - Z(p), 0.02) + 0.12)
        return np.minimum(np.abs(X(p)), WRIST) / wide + ang * turns

    return across


#: 頭 → 尾的背脊，(z, y)
RIDGE = np.array([[1.0, 1.42], [0.78, 1.42], [0.5, 1.30], [0.1, 1.04], [-0.3, 0.80], [-1.25, 0.34]])


def along_ridge(p):
    """→ (沿背脊走了多遠, 繞著身體轉到哪 -π～π，0 在背上)"""
    q, best, far, turn_ = np.stack([Z(p), Y(p)], 1), np.full(len(p), 9.0), np.zeros(len(p)), np.zeros(len(p))
    gone = 0.0
    for a, b in zip(RIDGE[:-1], RIDGE[1:]):
        d = b - a
        size = np.linalg.norm(d)
        t = ((q - a) @ d / size**2).clip(0, 1)
        off = q - (a + t[:, None] * d)
        miss = np.linalg.norm(off, axis=1)
        near = miss < best
        up = off @ (np.array([d[1], -d[0]]) / size)
        best = np.where(near, miss, best)
        far = np.where(near, gone + t * size, far)
        turn_ = np.where(near, np.arctan2(X(p), up), turn_)
        gone += size
    return far, turn_


def body_lay(p):
    """頭上細密，越往背越大片"""
    far, turn_ = along_ridge(p)
    rows = np.interp(far, [0, 0.25, 0.6, 1.1, 2.4], [0, 7, 14.5, 21, 36])
    return rows, turn_ / (2 * np.pi) * 26


def leg_lay(p):
    a = np.arctan2(np.abs(X(p)) - 0.2, Z(p) - 0.14)
    return (0.95 - Y(p)) / 0.05, a / (2 * np.pi) * 14


def tail_lay(p):
    back = np.maximum(-0.35 - Z(p), 0)
    return back * 3, X(p) / (0.16 + 0.24 * back) * 4.5 + 20


COAL, SLATE, NIGHT = rgb("#1c2026"), rgb("#262c34"), rgb("#15181d")
WINGS = lambda p: smooth(0.30, 0.42, np.abs(X(p))) * smooth(0.70, 0.80, Y(p))
PLUMAGE = Plumage(
    [
        Tract(ALL, body_lay, Scale(), COAL, deep=0.016, seed=31),
        Tract(lambda p: smooth(0.62, 0.5, Y(p)) * smooth(-0.22, -0.08, Z(p)), leg_lay, Scale(), NIGHT, deep=0.010, seed=37),
        Tract(tail_mask, tail_lay, Vane(), SLATE, deep=0.018, seed=41),
        Tract(WINGS, lambda p: (chord(p), fan(0.10, 7.5)(p)), Vane(), SLATE, deep=0.020, seed=43),
        # 覆羽從後往前一層壓一層
        Tract(WINGS, lambda p: (chord(p) / 0.145, fan(0.088, 8)(p)), Scale(3), COAL, deep=0.020, seed=47),
        Tract(WINGS, lambda p: (chord(p) / 0.05, fan(0.050, 13)(p)), Scale(5), COAL, deep=0.012, seed=53),
    ],
    fringe=rgb("#5d6771"),
    sheen=rgb("#2c3a4c"),
    bare=lambda p: np.maximum(BEAK(p), np.maximum(FEET(p), EYE(p))),
)

BENDS = [
    # 主體深炭黑：壓低塊狀 dust 斑點，保留乾淨羽毛層次
    Dye(ALL, rgb("#1b1e23"), keep=0.04, rough=0.88, gain=1.02, dust=(rgb("#4b535b"), 0.12), seed=7),
    # 頭頸：keep=0 徹底移除原本白頭海鵰的淺灰塑膠頭套落差，柔和過渡進胸羽
    Dye(HEAD_FEATHERS, rgb("#14171c"), keep=0.0, rough=0.92, gain=0.62, seed=11),
    # 翼尖飛羽微帶冷灰，在青白風井背景上讀出羽毛鋸齒層次
    Dye(WING_EDGES, rgb("#282e36"), keep=0.04, rough=0.84, gain=1.08, dust=(rgb("#586168"), 0.14), seed=13),
    PLUMAGE,
    # 喙與爪子：暗鐵灰，微微反光
    Dye(BEAK, rgb("#2e3136"), keep=0.08, rough=0.62, gain=1.02, seed=17),
    Dye(FEET, rgb("#2a2c30"), keep=0.08, rough=0.66, gain=1.0, seed=19),
    # 眼窩微小聚焦高光（低飽和暗骨灰白，非元素色）
    Dye(EYE, rgb("#7c7870"), keep=0.05, rough=0.35, gain=1.05, seed=23),
]


# ── 前身殘留物件 ──
class LeadTag(Gear):
    """舊鉛製工牌：掛在 Chest 上緣表面，低頭也不會穿進胸膛。"""

    def build(self, glb):
        center = np.array([0.0, 1.07, 0.84])
        a = np.linspace(0, 2 * np.pi, 24, endpoint=False)
        w, h, thick = 0.048, 0.072, 0.010
        edge = np.c_[
            np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.55 * w,
            np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.55 * h,
        ]
        tilt = lambda flat, off: center + np.c_[flat[:, 0], flat[:, 1], (flat[:, 1] * 0.42) + off]
        rows = [
            tilt(edge * 0.92, -thick),
            tilt(edge, 0.0),
            tilt(edge * 0.92, thick),
            tilt(edge * 0.2, thick),
            tilt(edge * 0.2, -thick),
            tilt(edge * 0.92, -thick),
        ]
        pos, tris = shell(rows)
        nrm = normals(pos, tris)
        uv = np.zeros((len(pos), 2))
        mat = {
            "pbrMetallicRoughness": {
                "baseColorFactor": [*map(float, rgb("#6c7076") ** 2.2), 1.0],
                "roughnessFactor": 0.62,
                "metallicFactor": 0.45,
            }
        }
        return pos, nrm, uv, tris, mat


class TagCord(Gear):
    """工牌細麻繩：與鉛牌共用 Chest 父骨（極端仰頭低頭皆不拉裂），使用霧面非金屬暗麻褐材質。"""

    def build(self, glb):
        loop_l = np.array([[0.0, 1.138, 0.865], [0.085, 1.178, 0.852], [0.165, 1.218, 0.792], [0.24, 1.255, 0.69]])
        loop_r = loop_l * [-1, 1, 1]
        p_l, n_l, t_l, _ = tube(loop_l, 0.008, 6)
        p_r, n_r, t_r, _ = tube(loop_r, 0.008, 6)
        pos = np.concatenate([p_l, p_r])
        nrm = np.concatenate([n_l, n_r])
        tris = np.concatenate([t_l, t_r + len(p_l)])
        uv = np.zeros((len(pos), 2))
        mat = {
            "pbrMetallicRoughness": {
                "baseColorFactor": [*map(float, rgb("#5a5042") ** 2.2), 1.0],
                "roughnessFactor": 0.94,
                "metallicFactor": 0.0,
            }
        }
        return pos, nrm, uv, tris, mat


class BrokenRope(Gear):
    """纏在左腳踝上的短斷繩：貼近腳踝，垂落極短，避免翻轉動作時拉出硬棍。"""

    def build(self, glb):
        cx, cy, cz = 0.21, 0.30, 0.14
        t = np.linspace(0, 2 * np.pi * 2.2, 48)
        coil = np.c_[
            cx + np.cos(t) * 0.068,
            cy + (t / t[-1] - 0.5) * 0.050,
            cz + np.sin(t) * 0.068,
        ]
        tail = np.array([
            coil[-1],
            coil[-1] + [0.018, -0.036, -0.012],
            coil[-1] + [0.032, -0.080, -0.025],
        ])
        line = np.concatenate([coil, tail[1:]])
        rad = np.concatenate([np.full(len(coil), 0.010), np.array([0.009, 0.0065])])
        pos, nrm, tris, _ = tube(line, rad, 8)
        uv = np.zeros((len(pos), 2))
        mat = {
            "pbrMetallicRoughness": {
                "baseColorFactor": [*map(float, rgb("#655b4b") ** 2.2), 1.0],
                "roughnessFactor": 0.94,
                "metallicFactor": 0.0,
            }
        }
        return pos, nrm, uv, tris, mat


class OldArrow(Gear):
    """折斷的舊箭桿：依人類箭矢尺寸縮小至約原本 45%，壓低角度貼近背羽（不血腥）。"""

    def build(self, glb):
        shaft = np.array([
            [0.10, 1.18, 0.16],
            [0.145, 1.255, 0.09],
            [0.185, 1.32, 0.03],
            [0.22, 1.38, -0.02],
        ])
        pos_s, nrm_s, tris_s, _ = tube(shaft, np.array([0.0065, 0.0062, 0.0058, 0.0052]), 8)
        d = shaft[-1] - shaft[0]
        d = d / np.linalg.norm(d)
        u = np.cross(d, [0, 0, 1])
        u = u / np.linalg.norm(u)
        v = np.cross(d, u)
        base = shaft[2]
        f1 = np.array([
            base + u * 0.005,
            base + d * 0.025 + u * 0.024,
            base + d * 0.08 + u * 0.018,
            base + d * 0.09 + u * 0.005,
        ])
        f2 = np.array([
            base - u * 0.005,
            base + d * 0.025 - u * 0.024,
            base + d * 0.08 - u * 0.018,
            base + d * 0.09 - u * 0.005,
        ])
        f3 = np.array([
            base + v * 0.005,
            base + d * 0.025 + v * 0.021,
            base + d * 0.08 + v * 0.016,
            base + d * 0.09 + v * 0.005,
        ])
        parts_p, parts_n, parts_t = [pos_s], [nrm_s], [tris_s]
        offset = len(pos_s)
        for vane in (f1, f2, f3):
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
                "roughnessFactor": 0.88,
                "metallicFactor": 0.0,
            }
        }
        return pos, nrm, uv, tris, mat


GEAR = [
    LeadTag("lead_tag", "Chest"),
    TagCord("tag_cord", "Chest"),
    BrokenRope("broken_rope", "LeftLowerLeg"),
    OldArrow("old_arrow", "Spine"),
]


# ── 動作資料表 ──
# 1. 空中盤旋待機（慢拍翅）
AIR_UP = bw_pose(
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
AIR_MID = bw_pose(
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
AIR_DOWN = bw_pose(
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

# 2. 停在高處：Z 字緊收貼身（寬度壓到 3.2～4.0m）、身軀挺直、爪趾緊扣橫木圓周
PERCH_WINGS = flap(
    shoulder=(18, 56, -30),
    elbow=(-14, 34, -18),
    wrist=(-10, 22, -8),
    tip=(-4, 12, -4),
    membrane=(12, 22, -16),
)
PERCH_LEGS = TALONS.legs(
    Left=((0.02, -0.02, 0.02), (16, 4, 0), (68, 0, 0)),
    Right=((-0.02, -0.02, 0.02), (16, -4, 0), (68, 0, 0)),
)
PERCH_A = bw_pose(
    hips=(0.0, 0.0, 0.0),
    pitch=-24,
    spine=(4, 0, 0),
    chest=(6, 0, 0),
    neck=(16, 0, 0),
    head=(12, 2, 0),
    tail=(26, 16),
    wings=PERCH_WINGS,
    legs=PERCH_LEGS,
)
PERCH_B = bw_pose(
    hips=(0.0, -0.02, 0.0),
    pitch=-21,
    spine=(5, 0, 0),
    chest=(8, 0, 0),
    neck=(14, -4, 0),
    head=(10, -6, 2),
    tail=(30, 18),
    wings=flap(
        shoulder=(20, 58, -32),
        elbow=(-14, 34, -19),
        wrist=(-10, 22, -8),
        tip=(-4, 12, -4),
        membrane=(12, 22, -17),
    ),
    legs=PERCH_LEGS,
)

# 3. 落地待機：與 perch 明顯不同——重心壓低前傾、雙腳分開踩實 y=0、緊收低垂（寬度 ≤ 5.0m）
GROUND_WINGS = flap(
    shoulder=(14, 58, -36),
    elbow=(-10, 34, -18),
    wrist=(-8, 22, -6),
    tip=(-4, 12, -2),
    membrane=(10, 22, -18),
)
GROUND_LEGS = TALONS.legs(
    Left=((0.08, -0.03, 0.05), (0, 10, 0), (0, 0, 0)),
    Right=((-0.08, -0.03, 0.05), (0, -10, 0), (0, 0, 0)),
)
GROUND_A = bw_pose(
    hips=(0.0, -0.10, 0.0),
    pitch=6,
    spine=(6, 0, 0),
    chest=(8, 0, 0),
    neck=(-10, 0, 0),
    head=(-4, 0, 0),
    tail=(6, 4),
    wings=GROUND_WINGS,
    legs=GROUND_LEGS,
)
GROUND_B = bw_pose(
    hips=(0.0, -0.13, 0.0),
    pitch=9,
    spine=(7, 0, 0),
    chest=(10, 0, 0),
    neck=(-12, 0, 0),
    head=(-6, 3, 0),
    tail=(9, 6),
    wings=flap(
        shoulder=(16, 60, -38),
        elbow=(-10, 34, -19),
        wrist=(-8, 22, -6),
        tip=(-4, 12, -2),
        membrane=(10, 22, -19),
    ),
    legs=GROUND_LEGS,
)

# 起飛 / 降落
CROUCH = bw_pose(
    hips=(0.0, -0.18, -0.04),
    pitch=12,
    spine=(6, 0, 0),
    chest=(8, 0, 0),
    neck=(-12, 0, 0),
    head=(4, 0, 0),
    tail=(10, 6),
    wings=flap(shoulder=(0, 10, 12), elbow=(0, 10, 10), wrist=(0, 6, 4), tip=(0, 4, 2), membrane=(4, 2, 6)),
    legs=GROUND_LEGS,
)
LAUNCH = bw_pose(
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
BRAKE = bw_pose(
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

# 招式：四招剪影徹底拉開，一眼可辨
# stoop：雙翼大幅向後收成尖矢俯衝，落地重踏急煞
STOOP_TOP = bw_pose(
    hips=(0.0, 0.46, -0.08),
    pitch=22,
    spine=(4, 0, 0),
    chest=(4, 0, 0),
    neck=(-14, 0, 0),
    head=(-4, 0, 0),
    tail=(-12, -8),
    wings=flap(shoulder=(14, 52, -16), elbow=(-8, 30, -8), wrist=(-6, 18, -4), tip=(-2, 10, 0), membrane=(10, 20, -10)),
    legs=TALONS.legs(
        Left=((0.0, 0.08, -0.14), (-26, 0, 0), (24, 0, 0)),
        Right=((0.0, 0.08, -0.14), (-26, 0, 0), (24, 0, 0)),
    ),
)
STOOP_DROP = bw_pose(
    hips=(0.0, 0.14, 0.10),
    pitch=36,
    neck=(-20, 0, 0),
    head=(-10, 0, 0),
    tail=(-16, -10),
    wings=flap(shoulder=(18, 56, -24), elbow=(-8, 32, -14), wrist=(-8, 20, -6), tip=(-4, 12, -2), membrane=(12, 22, -12)),
    legs=TALONS.legs(
        Left=((0.06, 0.04, 0.20), (-16, 0, 0), (-12, 0, 0)),
        Right=((-0.06, 0.04, 0.20), (-16, 0, 0), (-12, 0, 0)),
    ),
)
STOOP_IMPACT = bw_pose(
    hips=(0.0, -0.16, 0.10),
    pitch=-4,
    spine=(8, 0, 0),
    chest=(10, 0, 0),
    neck=(6, 0, 0),
    head=(2, 0, 0),
    tail=(22, 14),
    wings=flap(shoulder=(4, 14, -18), elbow=(0, 8, -10), wrist=(0, 6, -4), tip=(0, 2, -2), membrane=(6, 6, -8)),
    legs=GROUND_LEGS,
)

# gale：水平大角度向後拉開胸前挺，像拉滿弓向前合拍吹人
GALE_TOP = bw_pose(
    hips=(0.0, 0.30, -0.10),
    pitch=-6,
    spine=(-4, 0, 0),
    chest=(-6, 0, 0),
    neck=(4, 0, 0),
    head=(4, 0, 0),
    tail=(-8, -4),
    wings=flap(shoulder=(0, 34, 6), elbow=(0, 16, 4), wrist=(0, 6, 0), tip=(0, 2, 0), membrane=(2, 12, 2)),
    legs=TALONS.legs(
        Left=((0.04, 0.04, -0.08), (-18, 0, 0), (22, 0, 0)),
        Right=((-0.04, 0.04, -0.08), (-18, 0, 0), (22, 0, 0)),
    ),
)
GALE_BLAST = bw_pose(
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

# rake：側身滾轉低空掠掃，雙爪低垂前探
RAKE_TOP = bw_pose(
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
RAKE_SWEEP = bw_pose(
    hips=(-0.14, -0.04, 0.14),
    pitch=18,
    yaw=18,
    roll=14,
    neck=(-10, -14, -6),
    head=(-4, -10, -4),
    tail=(10, 6),
    wings=flap(shoulder=(-4, 16, -12), elbow=(-2, 10, -8), wrist=(0, 6, -4), tip=(0, 2, -2), membrane=(-2, 6, -6)),
    legs=TALONS.legs(
        Left=((0.08, -0.10, 0.34), (-26, 0, 0), (-24, 0, 0)),
        Right=((-0.08, -0.10, 0.32), (-26, 0, 0), (-24, 0, 0)),
    ),
)

# scatter：高懸前傾俯看地面、雙翼拱形罩下，再大力垂直下壓平展吹散地上元素
SCATTER_TOP = bw_pose(
    hips=(0.0, 0.44, 0.0),
    pitch=20,
    spine=(4, 0, 0),
    chest=(4, 0, 0),
    neck=(-10, 0, 0),
    head=(-6, 0, 0),
    tail=(-10, -6),
    wings=flap(shoulder=(16, 8, 30), elbow=(10, 6, 12), wrist=(8, 4, -8), tip=(4, 2, -10), membrane=(10, 4, 8)),
    legs=TALONS.legs(
        Left=((0.02, 0.08, -0.10), (-24, 0, 0), (30, 0, 0)),
        Right=((-0.02, 0.08, -0.10), (-24, 0, 0), (30, 0, 0)),
    ),
)
SCATTER_DOWN = bw_pose(
    hips=(0.0, 0.14, 0.04),
    pitch=16,
    spine=(6, 0, 0),
    chest=(8, 0, 0),
    neck=(-8, 0, 0),
    head=(2, 0, 0),
    tail=(22, 14),
    wings=flap(shoulder=(-10, 2, -24), elbow=(-6, 4, -14), wrist=(-2, 2, -4), tip=(0, 0, -2), membrane=(-10, 2, -12)),
    legs=TALONS.legs(
        Left=((0.02, 0.06, -0.08), (-20, 0, 0), (26, 0, 0)),
        Right=((-0.02, 0.06, -0.08), (-20, 0, 0), (26, 0, 0)),
    ),
)

# 反應與演出
FLINCH = bw_pose(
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
FLINCH_GROUND = bw_pose(
    hips=(0.04, -0.12, -0.08),
    pitch=-10,
    yaw=-6,
    roll=4,
    spine=(-4, 0, 0),
    neck=(-8, 8, 4),
    head=(6, 10, 4),
    tail=(10, 6),
    wings=flap(shoulder=(10, 42, -26), elbow=(-4, 24, -12), wrist=(-4, 14, -4), tip=(0, 8, 0), membrane=(8, 16, -12)),
    legs=GROUND_LEGS,
)

ICE_LOCK = bw_pose(
    hips=(0.0, 0.22, -0.04),
    pitch=-6,
    roll=18,
    neck=(4, 0, -8),
    head=(6, 0, -6),
    tail=(10, 8),
    wings=flap(shoulder=(8, 22, -10), elbow=(0, 16, -6), wrist=(0, 10, -4), tip=(0, 6, -2), membrane=(4, 8, -4)),
    legs=TALONS.legs(
        Left=((0.04, 0.04, -0.04), (-16, 0, 0), (18, 0, 0)),
        Right=((-0.04, 0.04, -0.04), (-16, 0, 0), (18, 0, 0)),
    ),
)
ICE_TUMBLE = bw_pose(
    hips=(0.04, 0.0, 0.02),
    pitch=18,
    roll=26,
    neck=(-6, 4, -10),
    head=(-4, 6, -8),
    tail=(-10, -6),
    wings=flap(shoulder=(12, 26, -16), elbow=(0, 18, -10), wrist=(0, 12, -6), tip=(0, 8, -4), membrane=(8, 10, -8)),
    legs=TALONS.legs(
        Left=((0.04, 0.02, 0.04), (-10, 0, 0), (12, 0, 0)),
        Right=((-0.04, 0.02, 0.0), (-14, 0, 0), (16, 0, 0)),
    ),
)

ROAR_IN = bw_pose(
    hips=(0.0, 0.26, -0.04),
    pitch=-24,
    spine=(-6, 0, 0),
    chest=(-8, 0, 0),
    neck=(-16, 0, 0),
    head=(-18, 0, 0),
    tail=(18, 12),
    wings=flap(shoulder=(10, -10, 28), elbow=(4, -6, 14), wrist=(0, -4, 6), tip=(0, -2, 2), membrane=(8, -4, 10)),
    legs=TALONS.legs(
        Left=((0.06, 0.02, 0.04), (-12, 0, 0), (16, 0, 0)),
        Right=((-0.06, 0.02, 0.04), (-12, 0, 0), (16, 0, 0)),
    ),
)

# 倒下：像解脫一樣伏地，胸腹貼近地面、雙翼鬆弛垂落攤平、頭頸低垂輕靠地面
RELEASE_MID = bw_pose(
    hips=(0.0, -0.20, 0.0),
    pitch=6,
    spine=(8, 0, 0),
    chest=(10, 0, 0),
    neck=(18, 0, 0),
    head=(12, 0, 0),
    tail=(14, 10),
    wings=flap(shoulder=(8, 20, -22), elbow=(4, 12, -10), wrist=(2, 6, 2), tip=(0, 2, 4), membrane=(6, 8, -8)),
    legs=GROUND_LEGS,
)
DOWN = bw_pose(
    hips=(0.0, -0.34, 0.0),
    pitch=10,
    spine=(8, 0, 0),
    chest=(10, 0, 0),
    neck=(28, 12, 4),
    head=(16, 10, 6),
    tail=(12, 8),
    wings=flap(shoulder=(12, 30, -26), elbow=(6, 16, -12), wrist=(2, 10, -4), tip=(0, 6, -4), membrane=(8, 12, -14)),
    legs=TALONS.legs(
        Left=((0.10, -0.02, -0.04), (10, 14, 0), (0, 0, 0)),
        Right=((-0.10, -0.02, -0.04), (10, -14, 0), (0, 0, 0)),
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
    # 反應與演出（含空中與地面版本）
    Clip("Hit", (0, AIR_MID), (0.133, FLINCH), (0.267, FLINCH), (0.6, AIR_MID)),
    Clip("HitGround", (0, GROUND_A), (0.133, FLINCH_GROUND), (0.267, FLINCH_GROUND), (0.6, GROUND_A)),
    Clip("IceFall", (0, AIR_MID), (0.35, ICE_LOCK), (0.85, ICE_TUMBLE), (1.15, DOWN), (1.4, DOWN)),
    Clip("Roar", (0, AIR_MID), (0.35, ROAR_IN), (0.95, ROAR_IN), (1.3, GALE_BLAST), (1.6, AIR_MID)),
    Clip("Fall", (0, FLINCH), (0.35, FLINCH), (0.85, RELEASE_MID), (1.25, DOWN), (1.5, DOWN)),
    Clip("FallGround", (0, FLINCH_GROUND), (0.35, FLINCH_GROUND), (0.85, RELEASE_MID), (1.25, DOWN), (1.5, DOWN)),
    Clip("Down", (0, DOWN), (1.0, DOWN)),
]


def report(glb):
    j = glb.json
    tris = sum(g.get("count", 0) // 3 for m in j["meshes"] for p in m["primitives"] for g in [j["accessors"][p["indices"]]])
    prim = j["meshes"][0]["primitives"][0]
    pos = glb.read(prim["attributes"]["POSITION"])
    lo, hi = pos.min(0), pos.max(0)
    size = hi - lo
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
