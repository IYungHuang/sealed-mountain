"""靜默修女 伊芙：第 17 層孩子們待的坑道魔王。
未染色粗布長袍與頭巾、下襬煤灰與孩子高度的小煤灰手印、蒼白安靜的臉、左手提熄掉的礦燈、右手食指舉在唇前。
用法：python3 tools/livery/eve.py <arab-woman-in-abaya.glb> <iron-lantern-low.glb> assets/models/boss_eve.glb"""
import sys

import numpy as np

from apose import APose, X, Y, Z
from gear import Borrowed
from glb import Glb
from riser import Chain, Riser
from stance import Clip, Pose, Reach, Rig, Stand, perform
from steps import noise, rgb, smooth
from swell import Bend, Dye, Skin, Swell

# ── 骨架（正規化座標：高=2、底=0、面向 +Z、+X 為左手）──
BODY = APose(
    trunk=((1.00, 0.00), (1.16, 0.00), (1.38, 0.00), (1.64, 0.00), (1.72, 0.01)),
    shoulder=(0.20, 1.56, 0.00),
    elbow=(0.27, 1.30, 0.01),
    wrist=(0.30, 1.04, 0.03),
    thigh=(0.10, 0.94, 0.00),
    knee=(0.105, 0.50, 0.02),
    ankle=(0.105, 0.10, 0.02),
    grip=(0.30, 0.95, 0.05),
    armpit=((0.85, 0.25), (0.98, 0.24), (1.15, 0.22), (1.30, 0.20), (1.45, 0.19), (1.60, 0.19)),
    soft=(0.08, 0.08, 0.06),
    crotch=(1.00, 0.80),
)

# 長袍下襬：隨臀部與雙腿平順彎折，避免走路與跪下時穿模
SKIRT = lambda p: smooth(0.86, 0.72, Y(p)) * (1.0 - BODY.arms(p))
REGIONS = [
    *BODY.regions(),
    Chain(["Hips"], [], Y, lambda p: SKIRT(p) * smooth(0.88, 0.56, Y(p))),
    Chain(["RightUpperLeg", "LeftUpperLeg"], [(0.0, 0.14)], X, lambda p: SKIRT(p) * smooth(0.68, 0.14, Y(p)) * 0.75),
]

# ── 外觀遮罩 ──
ALL = lambda p: np.ones(len(p))
# 臉部：頭巾開窗處的立體五官（石灰般蒼白、不發亮、無元素色）
FACE = lambda p: (
    smooth(1.66, 1.71, Y(p))
    * smooth(1.94, 1.90, Y(p))
    * smooth(0.088, 0.062, np.abs(X(p)))
    * smooth(0.02, 0.065, Z(p))
)
# 手部皮膚（雙手露在袖口外）
HANDS = lambda p: (
    smooth(1.06, 1.01, Y(p))
    * smooth(0.86, 0.90, Y(p))
    * smooth(0.24, 0.28, np.abs(X(p)))
)
# 原模型袖口帶金色蕾絲邊：範圍涵蓋整圈袖口，全部壓回低飽和暗灰粗布
CUFFS = lambda p: smooth(0.88, 0.94, Y(p)) * smooth(1.24, 1.18, Y(p)) * smooth(0.20, 0.25, np.abs(X(p)))
# 下襬煤灰漸層（越接近地面越黑）
SOOT = lambda p: smooth(0.56, 0.04, Y(p)) * (0.76 + 0.24 * noise(p, 8, 5))


class CutBag(Bend):
    """對照左側裙襬輪廓切除右側小包包，只刪除三角形不加跨面 caps，避免干擾貼圖 UV。"""

    def apply(self, riser):
        p = riser.rest
        # 左側沒有包包：量測左側各高度的最大外緣寬度，用來精準切掉右側凸出的包包
        right_arm_zone = (p[:, 0] < -0.20) & (p[:, 1] > 0.56) & (p[:, 1] < 0.92)
        ys = np.array([0.55, 0.65, 0.75, 0.85, 0.93])
        skirt_w = np.array([0.236, 0.236, 0.232, 0.235, 0.245])
        max_w = np.interp(p[:, 1], ys, skirt_w)
        gone = right_arm_zone & (p[:, 0] < -max_w - 0.004)
        keep = ~gone[riser.tris].any(1)
        riser.tris = riser.tris[keep].astype("u4")


class Handprints(Skin):
    """裙襬在孩子高度（離地約 0.7～1.3m，即正規化 y=0.34～0.66）的許多小小煤灰手印。"""

    # (中心 x, 中心 y, 旋轉角 rad, 縮放)
    PRINTS = [
        (0.085, 0.48, 0.14, 1.45),
        (-0.080, 0.56, -0.20, 1.35),
        (0.135, 0.37, 0.24, 1.30),
        (-0.125, 0.43, -0.26, 1.40),
        (0.015, 0.63, 0.06, 1.25),
        (-0.025, 0.34, -0.10, 1.32),
        (0.155, 0.55, 0.32, 1.28),
    ]

    def __init__(self, color, seed=19):
        self.color, self.seed = np.asarray(color, "f8"), seed

    def cover(self, p):
        # 只印在裙襬前側表面（Z > 0.08），不穿透背面
        front = smooth(0.08, 0.13, Z(p)) * smooth(0.24, 0.30, Y(p)) * smooth(0.76, 0.70, Y(p))
        total = np.zeros(len(p), "f8")
        for cx, cy, ang, sc in self.PRINTS:
            dx = (X(p) - cx) / sc
            dy = (Y(p) - cy) / sc
            ca, sa = np.cos(ang), np.sin(ang)
            u = dx * ca - dy * sa
            v = dx * sa + dy * ca
            palm = np.exp(-((u / 0.019) ** 2 + ((v + 0.004) / 0.021) ** 2) * 1.3)
            fingers = np.zeros(len(p), "f8")
            for fx, fy, rx, ry in (
                (-0.020, 0.004, 0.0060, 0.013),
                (-0.012, 0.025, 0.0046, 0.016),
                (-0.003, 0.030, 0.0046, 0.018),
                (0.006, 0.028, 0.0046, 0.016),
                (0.015, 0.022, 0.0044, 0.013),
            ):
                fingers = np.maximum(fingers, np.exp(-(((u - fx) / rx) ** 2 + ((v - fy) / ry) ** 2) * 1.6))
            total = np.maximum(total, np.clip(np.maximum(palm, fingers), 0, 1))
        smudge = 0.78 + 0.22 * noise(p, 24, self.seed)
        return np.clip(total * front * smudge * 0.96, 0, 1)

    def rise(self, p):
        return np.zeros(len(p))

    def tint(self, p, old):
        return np.broadcast_to(self.color, old.shape)

    def dull(self, p, old):
        return np.stack([old[:, 0], np.full(len(p), 0.96), np.zeros(len(p))], 1)


BENDS = [
    # 拉成瘦長高挑的 4 公尺魔王比例（水平略收窄、保留頭部正常比例避免臉變形）
    Swell(lambda p: smooth(1.66, 1.56, Y(p)), (0.0, 0.90, 0.0), (0.90, 1.0, 0.92)),
    # 未染色粗布長袍與頭巾（低飽和暖灰米，壓低塊狀 dust 讓布面乾淨）
    Dye(ALL, rgb("#9c9486"), keep=0.06, rough=0.92, gain=1.02, dust=(rgb("#5e584f"), 0.06), seed=3),
    # 袖口徹底壓回暗灰粗布（完全去除原模型金色蕾絲邊）
    Dye(CUFFS, rgb("#635b4f"), keep=0.0, rough=0.94, gain=0.78, seed=7),
    # 下襬煤灰漸層
    Dye(SOOT, rgb("#201e1c"), keep=0.02, rough=0.96, gain=0.90, seed=9),
    # 孩子高度的煤灰手印
    Handprints(rgb("#181614"), seed=19),
    # 臉與雙手：石灰般蒼白但不發亮，保留立體陰影
    Dye(FACE, rgb("#c8c2b8"), keep=0.22, rough=0.80, gain=0.98, seed=11),
    Dye(HANDS, rgb("#bfb8ae"), keep=0.14, rough=0.82, gain=0.96, seed=13),
    # CutBag 放在所有貼圖改色之後，確保 Riser.origin() 讀到完整原始裙襬三角形
    CutBag(),
]


class ExtinguishedLantern(Borrowed):
    """熄掉的鐵製礦燈：掛在左手，壓掉燭火與金屬亮光（無黃銅、無亮焰）。"""

    def repaint(self, image):
        # 轉成低飽和深鐵霧面，把原本米白蠟燭也壓暗成熄掉的冷灰蠟芯
        luma = image.mean(2, keepdims=True)
        dark = np.where(luma > 0.55, 0.22 + (luma - 0.55) * 0.20, luma * 0.52)
        return dark * np.array([0.92, 0.94, 0.98])


def gear(lantern_path):
    # 把提環放在左手握點 (0.30, 0.95, 0.05) 下方自然垂掛
    return [
        ExtinguishedLantern(
            "lantern",
            "HandL",
            lantern_path,
            grip=(0.0, 1.80, 0.0),
            at=(0.30, 0.95, 0.07),
            scale=0.16,
            shade=(0.32, 0.33, 0.35),
        )
    ]


# ── 動作資料表 ──
FEET = {
    "Left": Stand((0.11, 0.10, 0.02), (0.08, 0, 1), (0, 6, 0)),
    "Right": Stand((-0.11, 0.10, 0.02), (-0.08, 0, 1), (0, -6, 0)),
}
EL_L, EL_R = (0.58, 1.24, -0.08), (-0.58, 1.24, -0.08)


def eve_pose(
    hips=(0, 0, 0),
    spine=(0, 0, 0),
    chest=(0, 0, 0),
    neck=(0, 0, 0),
    head=(0, 0, 0),
    left=((0.30, 0.96, 0.16), EL_L, (0.0, -0.25, 0.97)),
    right=((-0.06, 1.60, 0.24), (-0.42, 1.38, 0.14), (0.12, 0.92, 0.36)),
    legs=None,
):
    trunk = {"Hips": spine, "Spine": spine, "Chest": chest, "Neck": neck, "Head": head}
    arms = {"Left": Reach(*left), "Right": Reach(*right)}
    return Pose(trunk, arms, hips, legs if legs is not None else FEET)


# 靜置右手往前移 5cm，整隻手與食指清楚停在蒼白嘴唇前面
IDLE_A = eve_pose(
    hips=(0, -0.02, 0),
    spine=(4, 0, 0),
    chest=(8, 0, 0),
    neck=(4, 6, 0),
    head=(6, 10, 0),
    left=((0.31, 0.94, 0.18), (0.56, 1.22, -0.06), (0.0, -0.22, 0.97)),
    right=((-0.02, 1.69, 0.30), (-0.34, 1.42, 0.22), (0.04, 0.96, 0.26)),
)
IDLE_B = eve_pose(
    hips=(0, -0.04, 0),
    spine=(5, 0, 0),
    chest=(10, 0, 0),
    neck=(3, -6, 0),
    head=(5, -10, 0),
    left=((0.31, 0.91, 0.20), (0.56, 1.20, -0.05), (0.0, -0.25, 0.96)),
    right=((-0.02, 1.67, 0.30), (-0.34, 1.40, 0.22), (0.04, 0.96, 0.26)),
)

# IdleRage：半血後直起身子，頭微揚，燈略抬高，右手微張
RAGE_A = eve_pose(
    hips=(0, 0.0, 0),
    spine=(-2, 0, 0),
    chest=(-2, 0, 0),
    neck=(-2, 0, 0),
    head=(-4, 4, 0),
    left=((0.34, 1.12, 0.24), (0.60, 1.30, 0.0), (0.0, -0.10, 0.99)),
    right=((-0.34, 1.24, 0.20), (-0.58, 1.36, -0.06), (-0.25, 0.15, 0.96)),
)
RAGE_B = eve_pose(
    hips=(0, -0.02, 0),
    spine=(-1, 0, 0),
    chest=(0, 0, 0),
    neck=(-3, 0, 0),
    head=(-5, -4, 0),
    left=((0.35, 1.15, 0.26), (0.60, 1.32, 0.02), (0.0, -0.08, 0.99)),
    right=((-0.35, 1.27, 0.22), (-0.58, 1.38, -0.05), (-0.25, 0.18, 0.95)),
)

# Walk：原地循環（1.2s），腳底踩實不滑，步幅在 bosses.js 記為 stride=2.4
WALK_L = eve_pose(
    hips=(0, -0.03, 0),
    spine=(3, -4, 0),
    chest=(5, -5, 0),
    neck=(2, 4, 0),
    head=(3, 5, 0),
    left=((0.30, 0.96, 0.16), (0.56, 1.22, -0.06), (0.0, -0.20, 0.98)),
    right=((-0.05, 1.58, 0.24), (-0.38, 1.34, 0.15), (0.10, 0.94, 0.30)),
    legs={
        "Left": Stand((0.11, 0.10, 0.22), (0.08, 0, 1), (-6, 4, 0)),
        "Right": Stand((-0.11, 0.14, -0.18), (-0.08, 0, 1), (18, -4, 0)),
    },
)
WALK_MID_A = eve_pose(
    hips=(0, -0.01, 0),
    spine=(3, 0, 0),
    chest=(5, 0, 0),
    neck=(2, 0, 0),
    head=(3, 0, 0),
    left=((0.30, 0.95, 0.18), (0.56, 1.22, -0.06), (0.0, -0.20, 0.98)),
    right=((-0.05, 1.60, 0.24), (-0.38, 1.35, 0.15), (0.10, 0.94, 0.30)),
)
WALK_R = eve_pose(
    hips=(0, -0.03, 0),
    spine=(3, 4, 0),
    chest=(5, 5, 0),
    neck=(2, -4, 0),
    head=(3, -5, 0),
    left=((0.30, 0.96, 0.20), (0.56, 1.22, -0.04), (0.0, -0.22, 0.97)),
    right=((-0.05, 1.58, 0.24), (-0.38, 1.34, 0.15), (0.10, 0.94, 0.30)),
    legs={
        "Left": Stand((0.11, 0.14, -0.18), (0.08, 0, 1), (18, 4, 0)),
        "Right": Stand((-0.11, 0.10, 0.22), (-0.08, 0, 1), (-6, -4, 0)),
    },
)

# 招式 1：Knock（指節敲地三下，地面會震）
KNOCK_TOP = eve_pose(
    hips=(0, -0.06, -0.04),
    spine=(6, -6, 0),
    chest=(10, -10, 0),
    neck=(2, 8, 0),
    head=(4, 10, 0),
    left=((0.36, 1.18, 0.06), (0.62, 1.34, -0.18), (0.0, -0.10, 0.99)),
    right=((-0.16, 1.68, 0.22), (-0.52, 1.62, 0.04), (0.0, -0.55, 0.84)),
)
KNOCK_HIT = eve_pose(
    hips=(0, -0.26, 0.08),
    spine=(16, 0, 0),
    chest=(20, 0, 0),
    neck=(-16, 0, 0),
    head=(-12, 0, 0),
    left=((0.36, 0.96, 0.04), (0.62, 1.18, -0.14), (0.0, -0.25, 0.97)),
    right=((-0.08, 0.72, 0.44), (-0.42, 1.02, 0.18), (0.0, -0.96, 0.28)),
    legs={
        "Left": Stand((0.14, 0.10, -0.08), (0.12, 0, 1), (0, 6, 0)),
        "Right": Stand((-0.14, 0.10, 0.16), (-0.12, 0, 1), (0, -6, 0)),
    },
)
KNOCK_BOUNCE = eve_pose(
    hips=(0, -0.20, 0.06),
    spine=(14, 0, 0),
    chest=(16, 0, 0),
    neck=(-12, 0, 0),
    head=(-8, 0, 0),
    left=((0.36, 1.00, 0.06), (0.62, 1.22, -0.14), (0.0, -0.25, 0.97)),
    right=((-0.08, 0.92, 0.40), (-0.42, 1.16, 0.16), (0.0, -0.82, 0.57)),
)

# 招式 2：Lantern（提燈大弧橫掃，左後拉滿停頓 → 末瞬加速大弧向右橫掃＋收招拖尾）
LANTERN_TOP = eve_pose(
    hips=(0, -0.04, -0.04),
    spine=(2, 14, 0),
    chest=(4, 24, 0),
    neck=(0, -18, 0),
    head=(0, -24, 0),
    left=((0.46, 1.28, -0.14), (0.68, 1.38, -0.34), (0.68, 0.10, -0.72)),
    right=((-0.24, 1.14, 0.16), (-0.54, 1.28, -0.06), (-0.20, 0.10, 0.97)),
)
LANTERN_SWEEP = eve_pose(
    hips=(0, -0.10, 0.08),
    spine=(6, -12, 0),
    chest=(8, -22, 0),
    neck=(-4, 18, 0),
    head=(-2, 22, 0),
    left=((-0.20, 1.12, 0.44), (0.28, 1.26, 0.34), (-0.82, -0.15, 0.55)),
    right=((-0.34, 1.18, -0.04), (-0.60, 1.32, -0.16), (-0.40, 0.05, 0.91)),
)
LANTERN_TRAIL = eve_pose(
    hips=(0, -0.12, 0.10),
    spine=(8, -16, 0),
    chest=(10, -28, 0),
    neck=(-6, 22, 0),
    head=(-4, 26, 0),
    left=((-0.28, 1.06, 0.38), (0.20, 1.22, 0.28), (-0.90, -0.22, 0.38)),
    right=((-0.36, 1.14, -0.08), (-0.62, 1.30, -0.18), (-0.45, 0.02, 0.89)),
)

# 招式 3：Gather（雙臂向前攬抱：大開後仰停頓 → 猛力前合環抱）
GATHER_TOP = eve_pose(
    hips=(0, -0.02, -0.08),
    spine=(-6, 0, 0),
    chest=(-10, 0, 0),
    neck=(8, 0, 0),
    head=(6, 0, 0),
    left=((0.56, 1.36, 0.08), (0.64, 1.32, -0.22), (0.86, 0.08, 0.50)),
    right=((-0.56, 1.36, 0.08), (-0.64, 1.32, -0.22), (-0.86, 0.08, 0.50)),
)
GATHER_CLASP = eve_pose(
    hips=(0, -0.14, 0.10),
    spine=(12, 0, 0),
    chest=(16, 0, 0),
    neck=(-6, 0, 0),
    head=(8, 0, 0),
    left=((0.06, 1.22, 0.42), (0.48, 1.28, 0.26), (-0.70, -0.10, 0.70)),
    right=((-0.06, 1.22, 0.42), (-0.48, 1.28, 0.26), (0.70, -0.10, 0.70)),
)

# 招式 4：Hush（食指舉到唇前，整個人往前壓，四周安靜下來）
HUSH_TOP = eve_pose(
    hips=(0, 0.02, -0.06),
    spine=(-4, 0, 0),
    chest=(-4, 0, 0),
    neck=(2, 0, 0),
    head=(4, 0, 0),
    left=((0.34, 1.06, 0.12), (0.58, 1.28, -0.08), (0.0, -0.18, 0.98)),
    right=((-0.03, 1.66, 0.24), (-0.34, 1.38, 0.20), (0.06, 0.96, 0.26)),
)
HUSH_PRESS = eve_pose(
    hips=(0, -0.10, 0.14),
    spine=(10, 0, 0),
    chest=(14, 0, 0),
    neck=(-10, 0, 0),
    head=(-4, 0, 0),
    left=((0.36, 0.98, 0.24), (0.60, 1.22, 0.04), (0.0, -0.14, 0.99)),
    right=((-0.03, 1.56, 0.36), (-0.32, 1.34, 0.30), (0.06, 0.94, 0.32)),
)

# 受擊 / 跪下放燈（是放下了，不是慘死）
FLINCH = eve_pose(
    hips=(0, -0.05, -0.08),
    spine=(-6, 6, 2),
    chest=(-8, 8, 2),
    neck=(6, -6, 0),
    head=(8, -8, 2),
    left=((0.38, 1.06, 0.06), (0.62, 1.26, -0.14), (0.15, -0.30, 0.94)),
    right=((-0.26, 1.34, 0.16), (-0.54, 1.34, -0.04), (-0.15, 0.35, 0.92)),
)
KNEEL = eve_pose(
    hips=(0, -0.14, 0.0),
    spine=(8, 0, 0),
    chest=(10, 0, 0),
    neck=(12, 0, 0),
    head=(12, 0, 0),
    left=((0.26, 0.72, 0.28), (0.50, 1.06, 0.10), (0.0, -0.55, 0.84)),
    right=((-0.22, 0.98, 0.18), (-0.48, 1.18, 0.02), (0.0, -0.45, 0.89)),
    legs={
        "Left": Stand((0.12, 0.10, -0.24), (0.08, -0.15, 1), (22, 4, 0)),
        "Right": Stand((-0.12, 0.10, 0.12), (-0.08, 0, 1), (0, -4, 0)),
    },
)
DOWN = eve_pose(
    hips=(0, -0.20, 0.0),
    spine=(14, 0, 0),
    chest=(16, 0, 0),
    neck=(18, 0, 0),
    head=(22, 0, 0),
    # 左手輕輕把熄掉的礦燈放在身前地上
    left=((0.24, 0.56, 0.34), (0.48, 0.96, 0.16), (0.0, -0.78, 0.62)),
    right=((-0.24, 0.74, 0.22), (-0.48, 1.04, 0.06), (0.0, -0.68, 0.73)),
    legs={
        "Left": Stand((0.14, 0.10, -0.26), (0.10, -0.2, 1), (26, 6, 0)),
        "Right": Stand((-0.14, 0.10, -0.24), (-0.10, -0.2, 1), (26, -6, 0)),
    },
)


def raising(name, top):
    return Clip(name, (0, IDLE_A), (0.033, IDLE_A), (0.45, top), (0.733, top))


def striking(name, top, hit, end=IDLE_A, *way):
    return Clip(name, (0, top), (0.033, top), *way, (0.267, hit), (0.4, hit), (0.667, end))


CLIPS = [
    Clip("Idle", (0, IDLE_A), (1.4, IDLE_B), (2.8, IDLE_A)),
    Clip("IdleRage", (0, RAGE_A), (1.2, RAGE_B), (2.4, RAGE_A)),
    Clip("Walk", (0, WALK_L), (0.3, WALK_MID_A), (0.6, WALK_R), (0.9, WALK_MID_A), (1.2, WALK_L)),
    # 預設組（對齊 Lantern）
    raising("Windup", LANTERN_TOP),
    Clip(
        "Strike",
        (0, LANTERN_TOP),
        (0.033, LANTERN_TOP),
        (0.18, LANTERN_TOP),
        (0.267, LANTERN_SWEEP),
        (0.42, LANTERN_TRAIL),
        (0.667, IDLE_A),
    ),
    # 四招具名動作
    raising("WindupKnock", KNOCK_TOP),
    Clip(
        "StrikeKnock",
        (0, KNOCK_TOP),
        (0.033, KNOCK_TOP),
        (0.267, KNOCK_HIT),
        (0.35, KNOCK_BOUNCE),
        (0.43, KNOCK_HIT),
        (0.51, KNOCK_BOUNCE),
        (0.58, KNOCK_HIT),
        (0.667, IDLE_A),
    ),
    raising("WindupLantern", LANTERN_TOP),
    Clip(
        "StrikeLantern",
        (0, LANTERN_TOP),
        (0.033, LANTERN_TOP),
        (0.18, LANTERN_TOP),
        (0.267, LANTERN_SWEEP),
        (0.42, LANTERN_TRAIL),
        (0.667, IDLE_A),
    ),
    raising("WindupGather", GATHER_TOP),
    striking("StrikeGather", GATHER_TOP, GATHER_CLASP, IDLE_A),
    raising("WindupHush", HUSH_TOP),
    striking("StrikeHush", HUSH_TOP, HUSH_PRESS, IDLE_A),
    Clip("Hit", (0, IDLE_A), (0.133, FLINCH), (0.267, FLINCH), (0.6, IDLE_A)),
    Clip("Fall", (0, FLINCH), (0.35, FLINCH), (0.85, KNEEL), (1.25, DOWN), (1.5, DOWN)),
    Clip("Down", (0, DOWN), (1.0, DOWN)),
]


def report(glb):
    j = glb.json
    tris = sum(j["accessors"][p["indices"]]["count"] // 3 for m in j["meshes"] for p in m["primitives"])
    print(f"Triangles: {tris}")
    print(f"Animations ({len(j['animations'])}):")
    for a in j["animations"]:
        inp = j["accessors"][a["samplers"][0]["input"]]
        print(f"  - {a['name']:15s}: {inp['max'][0]:.3f} s")


def main(src, lantern, out):
    glb = Glb(src)
    Riser(glb, BODY.joints(), REGIONS, BENDS).rise("eve")
    for piece in gear(lantern):
        piece.hang(glb)
    # 補齊 samplers 預設項，避免部分 glTF 匯入器在沒有 samplers 時讀到 None
    if not glb.json.get("samplers"):
        glb.json["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    perform(Rig(glb, BODY.holds(), bend=68, ease=0.10), CLIPS)
    glb.save(out)
    print("OK", out)
    report(Glb(out))


if __name__ == "__main__":
    main(*sys.argv[1:])
