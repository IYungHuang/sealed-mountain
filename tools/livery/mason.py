"""砌石像（Hunyuan 雕刻素體無損整合版）：
第 18～22 層塞滿坑道、伏地爬行的活體砌石巨像（背高 4m × 寬約 5m × 長約 9m）。
- 基底為 Hunyuan3D 多視圖雕刻並於 Blender 以熱擴散自動權重（ARMATURE_AUTO + CORRECTIVE_SMOOTH）
  無損重擺為雙前臂與膝蓋四點著地姿勢之 `ms_base.glb`（34.8k 面，2048×2048 BaseColor + ORM 貼圖，
  100% 保留原生未砌完斷垣石牆首、坑頂磨平背脊與濕灰漿石縫，零程序化方塊拼貼）。
- 背脊磨平頂板半嵌鑿刻議會徽記（`emblem_back`：開口倒梯形門楣＋雙平行弦＋底部橫向封楔，非十字）。
- 18 段動作：四點交替爬行 `Crawl` 支撐期零滑動且步幅精準對齊 `walk.stride = 1.98`；
  `Rewind`（3.0s）於相對站位 `(1.95, 0, -4.10)` 朝 `+Z` 時伸右手精準握轉計時者 `Wound` 背後的發條石柄。
用法：
  python3 tools/livery/mason.py [ms_base.glb] [assets/models/boss_mason.glb] [tk_handle_track.json]
"""
import json
import os
from pathlib import Path
import sys

import numpy as np

from council import QUAD_RELIC, BiomechanicalHold, CouncilEmblem, smooth_wrist_skinning
from crawler import CrawlSteps, CrawlStride, CrawlerRig
from glb import Glb
from heat_skin import apply_blender_heat_weights
from riser import Chain, Joint, Riser, rod
from stance import Clip, Pose, perform
from steps import smooth

X, Y, Z = (lambda p, i=i: p[:, i] for i in range(3))

SRC_DIR = os.environ.get("KEEPER_SOURCES") or str(Path(__file__).resolve().parents[3] / "keeper-sources")
DEFAULT_MS_BASE = f"{SRC_DIR}/hunyuan/ms_base.glb"

# ── 骨架（精確貼合 ms_base.glb 量測剖面：+X 左手，+Z 朝前，靜置高 2.0 → 4.0m，寬 4.96m，長 8.96m）──
JOINTS = {
    "Hips": Joint((0.0, 1.06, -0.82)),
    "Spine": Joint((0.0, 1.22, -0.18), "Hips"),
    "Chest": Joint((0.0, 1.30, 0.38), "Spine"),
    "Neck": Joint((0.0, 1.16, 0.88), "Chest"),
    "Head": Joint((0.0, 1.06, 1.22), "Neck"),
    "LeftShoulder": Joint((0.46, 1.44, 0.42), "Chest"),
    "LeftUpperArm": Joint((0.86, 1.44, 0.42), "LeftShoulder"),
    "LeftLowerArm": Joint((0.96, 0.24, 0.54), "LeftUpperArm"),
    "HandL": Joint((0.78, 0.20, 1.68), "LeftLowerArm"),
    "RightShoulder": Joint((-0.46, 1.44, 0.42), "Chest"),
    "RightUpperArm": Joint((-0.86, 1.44, 0.42), "RightShoulder"),
    "RightLowerArm": Joint((-0.96, 0.24, 0.54), "RightUpperArm"),
    "HandR": Joint((-0.78, 0.20, 1.68), "RightLowerArm"),
    "LeftUpperLeg": Joint((0.44, 1.18, -0.86), "Hips"),
    "LeftLowerLeg": Joint((0.47, 0.18, -0.94), "LeftUpperLeg"),
    "LeftFoot": Joint((0.40, 0.22, -1.56), "LeftLowerLeg"),
    "RightUpperLeg": Joint((-0.44, 1.18, -0.86), "Hips"),
    "RightLowerLeg": Joint((-0.47, 0.18, -0.94), "RightUpperLeg"),
    "RightFoot": Joint((-0.40, 0.22, -1.56), "RightLowerLeg"),
}

STEPS = CrawlSteps(
    hand_l=(0.78, 0.20, 1.68),
    hand_r=(-0.78, 0.20, 1.68),
    elbow_l=(0.96, 0.24, 0.54),
    elbow_r=(-0.96, 0.24, 0.54),
    foot_l=(0.40, 0.22, -1.56),
    foot_r=(-0.40, 0.22, -1.56),
    knee_way=(0.0, -0.88, 1.0),
)


def ground_front_forearms(glb):
    """將前肘與前拳底部（原 y_min≈0.076）微幅沉貼至 y=0.000，使雙前臂與雙後膝四點皆紮實貼地承重。"""
    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = glb.read(at["POSITION"]).astype("f8").copy()
    lo, hi = pos.min(0), pos.max(0)
    mid = (lo + hi) * 0.5
    sc = 2.0 / max(hi[1] - lo[1], 1e-6)
    p_norm = (pos - [mid[0], lo[1], mid[2]]) * sc
    w = smooth(-0.05, 0.48, p_norm[:, 2]) * smooth(1.08, 0.36, p_norm[:, 1]) * smooth(0.44, 0.58, np.abs(p_norm[:, 0]))
    p_norm[:, 1] = np.maximum(p_norm[:, 1] - 0.078 * w, 0.0)
    pos_out = p_norm / sc + [mid[0], lo[1], mid[2]]
    at["POSITION"] = glb.add(pos_out.astype("f4"), "VEC3")


def _limb_along(a, b, c):
    a = np.asarray(a, "f8")
    b = np.asarray(b, "f8")
    c = np.asarray(c, "f8")
    ab, bc = b - a, c - b
    ab2, bc2 = max(float(ab @ ab), 1e-8), max(float(bc @ bc), 1e-8)

    def fn(p):
        t1 = np.clip(((p - a) @ ab) / ab2, 0.0, 1.0)
        d1 = np.linalg.norm(p - (a + t1[:, None] * ab), axis=1)
        t2 = np.clip(((p - b) @ bc) / bc2, 0.0, 1.0)
        d2 = np.linalg.norm(p - (b + t2[:, None] * bc), axis=1)
        return np.where(d1 <= d2, t1, 1.0 + t2)

    return fn


def _front_arm_mask(s):
    side = "Left" if s > 0 else "Right"
    u = JOINTS[f"{side}UpperArm"].at
    lo = JOINTS[f"{side}LowerArm"].at
    ha = (s * 0.78, 0.26, 2.22)
    return (
        lambda p: np.maximum(rod(p, u, lo, 0.46, 0.14), rod(p, lo, ha, 0.46, 0.14))
        * smooth(0.45, 0.56, s * X(p))
        * smooth(1.74, 1.46, Y(p))
        * smooth(-0.22, 0.08, Z(p))
    )


def _hind_leg_mask(s):
    side = "Left" if s > 0 else "Right"
    u = JOINTS[f"{side}UpperLeg"].at
    lo = JOINTS[f"{side}LowerLeg"].at
    ft = (s * 0.38, 0.22, -2.24)
    return (
        lambda p: np.maximum(rod(p, u, lo, 0.40, 0.14), rod(p, lo, ft, 0.42, 0.14))
        * smooth(0.06, 0.20, s * X(p))
        * smooth(1.42, 1.12, Y(p))
        * smooth(-0.52, -0.78, Z(p))
    )


HEAD_MASK = lambda p: smooth(0.72, 0.92, Z(p)) * smooth(0.46, 0.34, np.abs(X(p))) * smooth(1.66, 1.46, Y(p))

REGIONS = [
    Chain(["Hips", "Spine", "Chest"], [(-0.56, 0.26), (-0.06, 0.22)], Z),
    Chain(["Chest", "Neck", "Head"], [(0.84, 0.14), (1.06, 0.14)], Z, HEAD_MASK),
    Chain(
        ["LeftUpperArm", "LeftLowerArm", "HandL"],
        [(0.96, 0.16), (1.68, 0.20)],
        _limb_along(JOINTS["LeftUpperArm"].at, JOINTS["LeftLowerArm"].at, JOINTS["HandL"].at),
        _front_arm_mask(1),
    ),
    Chain(
        ["RightUpperArm", "RightLowerArm", "HandR"],
        [(0.96, 0.16), (1.68, 0.20)],
        _limb_along(JOINTS["RightUpperArm"].at, JOINTS["RightLowerArm"].at, JOINTS["HandR"].at),
        _front_arm_mask(-1),
    ),
    Chain(
        ["LeftUpperLeg", "LeftLowerLeg", "LeftFoot"],
        [(0.96, 0.16), (1.66, 0.18)],
        _limb_along(JOINTS["LeftUpperLeg"].at, JOINTS["LeftLowerLeg"].at, JOINTS["LeftFoot"].at),
        _hind_leg_mask(1),
    ),
    Chain(
        ["RightUpperLeg", "RightLowerLeg", "RightFoot"],
        [(0.96, 0.16), (1.66, 0.18)],
        _limb_along(JOINTS["RightUpperLeg"].at, JOINTS["RightLowerLeg"].at, JOINTS["RightFoot"].at),
        _hind_leg_mask(-1),
    ),
]


def build_gear():
    # 背脊磨平頂板（z=0.22 處原生石面高 y=1.966）半嵌鑿刻議會徽記，頂高 1.978 < 2.000 不改變模型總高
    return [
        CouncilEmblem(
            "emblem_back",
            "Chest",
            (0.0, 1.966, 0.22),
            size=0.26,
            depth=0.024,
            turn=np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], "f8"),
            rough=0.92,
            quad=QUAD_RELIC,
        ),
    ]


# ── 18 段動作 ──
def pose(hips=(0, 0, 0), back=0, head=0, yaw=0, roll=0, arms=None, legs=None, sh_l=(0, 0, 0), sh_r=(0, 0, 0)):
    trunk = {
        "Hips": (back * 0.4, yaw * 0.4, roll * 0.4),
        "Spine": (back * 0.4, yaw * 0.4, roll * 0.4),
        "Chest": (back * 0.2, yaw * 0.2, roll * 0.2),
        "Neck": (head * 0.4, -yaw * 0.3, 0),
        "Head": (head * 0.6, -yaw * 0.3, 0),
        "LeftShoulder": sh_l,
        "RightShoulder": sh_r,
    }
    return Pose(trunk, STEPS.arms(**(arms or {})), hips, STEPS.legs(**(legs or {})))


IDLE = pose((0, 0, 0), back=6, head=6)
BREATH = pose((0, 0.06, 0.03), back=2, head=-2, sh_l=(-4, 0, 4), sh_r=(-4, 0, -4))

RAGE_A = pose((0, -0.04, 0.04), back=8, head=-8, yaw=5, sh_l=(-5, 4, 4), sh_r=(4, -4, -4))
RAGE_B = pose((0.03, -0.06, 0.08), back=10, head=-4, yaw=-6, sh_l=(4, -4, 4), sh_r=(-5, 4, -4))

# long=0.99 對應世界步幅 0.99 * (4.0 / 2.0) = 1.98m，與 bosses.js walk.stride=1.98 完全一致，支撐期零滑步
STRIDE = CrawlStride(long=0.99, seconds=2.0, planted=0.60, lift_arm=0.26, lift_leg=0.22, bob=0.042, sway=0.08)


def crawl_pose(phase):
    la_z, la_y = STRIDE.point(phase + 0.0, STRIDE.lift_arm)
    rk_z, rk_y = STRIDE.point(phase + 0.0, STRIDE.lift_leg)
    ra_z, ra_y = STRIDE.point(phase + 0.5, STRIDE.lift_arm)
    lk_z, lk_y = STRIDE.point(phase + 0.5, STRIDE.lift_leg)
    sw_l = (
        0.0
        if (phase % 1.0) < STRIDE.planted
        else float(np.sin(np.pi * ((phase % 1.0) - STRIDE.planted) / (1.0 - STRIDE.planted)))
    )
    sw_r = (
        0.0
        if ((phase + 0.5) % 1.0) < STRIDE.planted
        else float(np.sin(np.pi * (((phase + 0.5) % 1.0) - STRIDE.planted) / (1.0 - STRIDE.planted)))
    )
    a = 2 * np.pi * phase
    sh_heave = 9.0 * float(np.sin(a))
    return pose(
        (STRIDE.sway * float(np.sin(a)), -STRIDE.bob * float(np.cos(2 * a)), 0),
        back=6.0 + 4.0 * float(np.cos(2 * a)),
        head=5.0 + 3.5 * float(np.sin(2 * a)),
        yaw=9.0 * float(np.sin(a)),
        roll=8.0 * float(np.sin(a)),
        sh_l=(-sh_heave, 0, sh_heave * 0.5),
        sh_r=(sh_heave, 0, sh_heave * 0.5),
        arms={
            "Left": ((0.08 * sw_l, la_y, la_z), (0.12 * sw_l, la_y * 0.9, la_z * 0.55), (0, -0.10, 1)),
            "Right": ((-0.08 * sw_r, ra_y, ra_z), (-0.12 * sw_r, ra_y * 0.9, ra_z * 0.55), (0, -0.10, 1)),
        },
        legs={
            "Left": ((0.05 * sw_r, lk_y, lk_z), (0, 0, 0)),
            "Right": ((-0.05 * sw_l, rk_y, rk_z), (0, 0, 0)),
        },
    )


WIND_DEF = pose(
    (0.14, 0.14, -0.10),
    back=-16,
    yaw=-16,
    roll=-14,
    sh_r=(-18, -10, -14),
    sh_l=(6, 4, 4),
    arms={"Right": ((0.08, 0.86, -0.14), (0.06, 0.54, 0.02), (0, 0.36, 0.93))},
)
HIT_DEF = pose(
    (-0.06, -0.12, 0.14),
    back=22,
    yaw=10,
    roll=10,
    sh_r=(14, 6, 8),
    arms={"Right": ((0.04, -0.02, 0.28), (0.02, 0.02, 0.20), (0, -0.16, 0.98))},
)

WIND_LAY = pose(
    (0, 0.10, -0.14),
    back=-16,
    head=-8,
    sh_l=(-14, -6, 10),
    sh_r=(-14, 6, -10),
    arms={
        "Left": ((-0.20, 0.74, -0.14), (-0.10, 0.44, 0.02), (-0.18, 0.22, 0.96)),
        "Right": ((0.20, 0.74, -0.14), (0.10, 0.44, 0.02), (0.18, 0.22, 0.96)),
    },
)
HIT_LAY = pose(
    (0, -0.12, 0.22),
    back=18,
    head=10,
    sh_l=(10, 4, -6),
    sh_r=(10, -4, 6),
    arms={
        "Left": ((-0.14, -0.02, 0.32), (0.0, 0.02, 0.24), (0, -0.16, 0.98)),
        "Right": ((0.14, -0.02, 0.32), (0.0, 0.02, 0.24), (0, -0.16, 0.98)),
    },
)

WIND_PUSH = pose((0.12, -0.04, -0.38), back=16, yaw=-16, roll=-10, head=12, sh_l=(-8, -10, -6))
HIT_PUSH = pose((-0.10, -0.04, 0.44), back=8, yaw=20, roll=10, head=-8, sh_l=(12, 16, 10))

WIND_RAKE = pose(
    (0.06, 0.02, -0.12),
    back=6,
    yaw=-26,
    roll=-10,
    sh_r=(-6, -16, -10),
    arms={"Right": ((-0.56, 0.24, -0.20), (-0.36, 0.16, -0.08), (-0.48, -0.06, 0.87))},
)
HIT_RAKE = pose(
    (-0.06, -0.08, 0.20),
    back=12,
    yaw=24,
    roll=10,
    sh_r=(8, 16, 10),
    arms={"Right": ((0.52, 0.0, 0.28), (0.28, 0.02, 0.20), (0.52, -0.08, 0.85))},
)

WIND_BREATH = pose((0, 0.16, -0.12), back=-16, head=-22, sh_l=(-10, 0, 8), sh_r=(-10, 0, -8))
HIT_BREATH = pose((0, -0.10, 0.18), back=22, head=26, sh_l=(8, 0, -6), sh_r=(8, 0, 6))

FLINCH = pose((0.05, -0.04, -0.12), back=-8, head=-10, yaw=10, sh_l=(6, 0, 6), sh_r=(-6, 0, -6))
DOWN = pose(
    (0, -0.22, 0.0),
    back=14,
    head=16,
    sh_l=(8, 0, -6),
    sh_r=(8, 0, 6),
    arms={
        "Left": ((0.18, -0.04, 0.06), (0.20, -0.04, 0.02), (0.16, -0.12, 0.98)),
        "Right": ((-0.18, -0.04, 0.06), (-0.20, -0.04, 0.02), (-0.16, -0.12, 0.98)),
    },
    legs={
        "Left": ((0.10, -0.02, -0.08), (0, 0, 0)),
        "Right": ((-0.10, -0.02, -0.08), (0, 0, 0)),
    },
)

BURST_0 = pose(
    (0, 0.24, -0.55),
    back=-22,
    head=-16,
    sh_l=(-14, -14, 14),
    sh_r=(-14, 14, -14),
    arms={
        "Left": ((0.38, 0.62, -0.16), (0.24, 0.38, -0.04), (0.34, 0.18, 0.92)),
        "Right": ((-0.38, 0.62, -0.16), (-0.24, 0.38, -0.04), (-0.34, 0.18, 0.92)),
    },
)
BURST_1 = pose(
    (0, -0.12, 0.18),
    back=18,
    head=10,
    sh_l=(10, 6, -8),
    sh_r=(10, -6, 8),
    arms={
        "Left": ((0.14, 0.16, 0.20), (0.08, 0.08, 0.12), (0.08, -0.14, 0.98)),
        "Right": ((-0.14, 0.16, 0.20), (-0.08, 0.08, 0.12), (-0.08, -0.14, 0.98)),
    },
)
BURST_2 = pose(
    (0, -0.02, -0.04),
    back=8,
    head=4,
    arms={
        "Left": ((0.04, 0.04, 0.06), (0, 0.02, 0.04), (0, -0.12, 0.99)),
        "Right": ((-0.04, 0.04, 0.06), (0, 0.02, 0.04), (0, -0.12, 0.99)),
    },
)


def build_rewind_clip(track_path):
    """Rewind（3.0 秒）：砌石像於 (1.95, 0, -4.10) 朝 +Z 伸右手握轉計時者 (0, 0, 0) 背後的發條石柄。"""
    TK_SCALE = 1.7
    MS_SCALE = 2.0
    OFFSET_X = 1.95
    OFFSET_Z = 4.10
    if track_path:
        with open(track_path) as f:
            pts = json.load(f)
    else:
        pts = [
            {"t": 0.00, "p": [0.0, 0.6182, 0.6136]},
            {"t": 0.30, "p": [0.0, 0.6182, 0.6136]},
            {"t": 0.45, "p": [0.0, 0.8941, 0.4356]},
            {"t": 0.85, "p": [0.0, 0.9037, 0.4284]},
            {"t": 1.00, "p": [0.0, 1.1656, 0.1988]},
            {"t": 1.45, "p": [0.0, 1.1686, 0.1957]},
            {"t": 1.62, "p": [0.0, 1.3443, -0.0299]},
            {"t": 2.10, "p": [0.0, 1.3464, -0.0334]},
            {"t": 2.28, "p": [0.0, 1.4096, -0.1621]},
            {"t": 2.60, "p": [0.0, 1.4100, -0.1632]},
            {"t": 3.00, "p": [0.0, 1.4144, -0.2055]},
        ]

    ts = np.array([r["t"] for r in pts], "f8")
    ps = np.array([r["p"] for r in pts], "f8")

    def sample(t):
        row = np.array([np.interp(t, ts, ps[:, k]) for k in range(3)], "f8")
        return np.array(
            [
                (row[0] * TK_SCALE - OFFSET_X) / MS_SCALE,
                (row[1] * TK_SCALE) / MS_SCALE,
                (row[2] * TK_SCALE + OFFSET_Z) / MS_SCALE,
            ],
            "f8",
        )

    def rewind_pose(t, twist_deg):
        target = sample(t)
        h0 = np.array(STEPS.hand_r, "f8")
        delta = target - h0
        lean_z = float(np.clip(delta[2] - 0.32, 0.08, 0.42))
        hips = (0.0, 0.02, lean_z)
        ang = np.radians(twist_deg)
        way = (float(np.sin(ang) * 0.18), float(0.14 + delta[1] * 0.24), 0.94)
        de = (-0.06, 0.36 + delta[1] * 0.34, lean_z + 0.38)
        return pose(
            hips,
            back=5 - t * 1.6,
            head=-4,
            yaw=6,
            roll=-6,
            sh_r=(-8, 0, -6),
            arms={
                "Right": (tuple(delta), de, way),
                "Left": ((0.0, 0.0, lean_z * 0.25), (0.0, 0.0, lean_z * 0.20), (0, -0.12, 0.99)),
            },
        )

    return Clip(
        "Rewind",
        (0.00, IDLE),
        (0.30, rewind_pose(0.30, 0)),
        (0.45, rewind_pose(0.45, 32)),
        (0.85, rewind_pose(0.85, 32)),
        (1.00, rewind_pose(1.00, 0)),
        (1.45, rewind_pose(1.45, 0)),
        (1.62, rewind_pose(1.62, 36)),
        (2.10, rewind_pose(2.10, 36)),
        (2.28, rewind_pose(2.28, 0)),
        (2.60, rewind_pose(2.60, 0)),
        (3.00, IDLE),
    )


def raising(name, top):
    return Clip(name, (0, IDLE), (0.033, IDLE), (0.45, top), (0.733, top))


def striking(name, top, hit, heavy=False):
    hold = [(0.15, top)] if heavy else []
    return Clip(name, (0, top), (0.033, top), *hold, (0.267, hit), (0.4, hit), (0.667, IDLE))


def make_clips(track_path):
    return [
        Clip("Idle", (0, IDLE), (1.4, BREATH), (2.8, IDLE)),
        Clip("IdleRage", (0, RAGE_A), (0.8, RAGE_B), (1.6, RAGE_A), (2.4, RAGE_A)),
        STRIDE.clip("Crawl", crawl_pose, steps=16),
        raising("Windup", WIND_DEF),
        striking("Strike", WIND_DEF, HIT_DEF, heavy=True),
        raising("WindupLay", WIND_LAY),
        striking("StrikeLay", WIND_LAY, HIT_LAY, heavy=True),
        raising("WindupPush", WIND_PUSH),
        striking("StrikePush", WIND_PUSH, HIT_PUSH, heavy=True),
        raising("WindupRake", WIND_RAKE),
        striking("StrikeRake", WIND_RAKE, HIT_RAKE),
        raising("WindupBreath", WIND_BREATH),
        striking("StrikeBreath", WIND_BREATH, HIT_BREATH),
        Clip("Hit", (0, IDLE), (0.133, FLINCH), (0.25, FLINCH), (0.6, IDLE)),
        Clip("Fall", (0, FLINCH), (0.3, FLINCH), (0.95, DOWN), (1.5, DOWN)),
        Clip("Down", (0, DOWN), (1.0, DOWN)),
        Clip("Burst", (0.0, BURST_0), (0.9, BURST_1), (1.9, BURST_2), (3.0, IDLE)),
        build_rewind_clip(track_path),
    ]


def main(*args):
    if len(args) == 0:
        src, out, track_path = DEFAULT_MS_BASE, "assets/models/boss_mason.glb", None
    elif len(args) == 1:
        src, out, track_path = DEFAULT_MS_BASE, args[0], None
    else:
        raw_src = args[0]
        src = DEFAULT_MS_BASE if "gorilla" in raw_src else raw_src
        out = args[1]
        track_path = args[2] if len(args) > 2 else None

    glb = Glb(src)
    if "samplers" not in glb.json or not glb.json["samplers"]:
        glb.json["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]

    ground_front_forearms(glb)
    riser = Riser(glb, JOINTS, REGIONS, ())
    riser.rise("mason")
    apply_blender_heat_weights(glb, JOINTS, smooth_iters=5)
    smooth_wrist_skinning(glb, blend_start=0.45, blend_end=1.06, radius=0.38)

    for piece in build_gear():
        piece.hang(glb)

    fore_l = tuple(np.asarray(JOINTS["HandL"].at) - np.asarray(JOINTS["LeftLowerArm"].at))
    fore_r = tuple(np.asarray(JOINTS["HandR"].at) - np.asarray(JOINTS["RightLowerArm"].at))
    holds = {
        "Left": BiomechanicalHold(
            "HandL",
            JOINTS["HandL"].at,
            (0.0, -0.15, 1.0),
            roll=110.0,
            dorsal_rest=(0.0, 1.0, 0.0),
            forearm_axis=fore_l,
            forearm_dorsal=(0.0, 1.0, 0.0),
            dorsal_hint=(0.0, 1.0, 0.0),
            hint_weight=0.22,
            max_bend_deg=58.0,
        ),
        "Right": BiomechanicalHold(
            "HandR",
            JOINTS["HandR"].at,
            (0.0, -0.15, 1.0),
            roll=110.0,
            dorsal_rest=(0.0, 1.0, 0.0),
            forearm_axis=fore_r,
            forearm_dorsal=(0.0, 1.0, 0.0),
            dorsal_hint=(0.0, 1.0, 0.0),
            hint_weight=0.22,
            max_bend_deg=58.0,
        ),
    }
    rig = CrawlerRig(glb, holds, bend=62, ease=0.06)
    perform(rig, make_clips(track_path))
    glb.save(out)

    check = Glb(out)
    tris = sum(check.json["accessors"][p["indices"]]["count"] // 3 for m in check.json["meshes"] for p in m["primitives"])
    print(f"OK {out} tris={tris} clips={len(check.json['animations'])}")


if __name__ == "__main__":
    main(*sys.argv[1:])
