"""門衛隊長布倫：盾舉在身前的死人騎士。
用法：python3 tools/livery/brann.py <armored-skeleton-knight.glb> assets/models/boss_brann.glb"""
import sys

import numpy as np

from glb import Glb
from riser import Chain, Drape, Joint, Riser, Solid, cut, rod
from stance import Clip, Hold, Pose, Reach, Rig, Stand, perform
from steps import rgb, smooth
from swell import Rind, Swell

# 盾面：中心、朝向、半徑
DISC, FACE, RIM = np.array([0.545, 1.086, 0.097]), np.array([0.866, 0.276, 0.418]), 0.352
GRIP, BLADE = np.array([-0.365, 0.925, 0.03]), np.array([-0.382, -0.683, 0.623])
ELBOW_L, HAND_L = (0.42, 1.28, -0.14), (0.52, 0.97, 0.02)
ELBOW_R, WRIST_R = (-0.27, 1.25, -0.15), (-0.345, 1.0, -0.01)
CAPE = {"L": 0.36, "M": 0.09, "R": -0.2}
FOLDS = [(1.5, -0.29), (1.12, -0.335), (0.72, -0.36), (0.27, -0.39)]

JOINTS = {
    "Hips": Joint((0.085, 0.95, -0.12)),
    "Spine": Joint((0.085, 1.1, -0.11), "Hips"),
    "Chest": Joint((0.085, 1.27, -0.11), "Spine"),
    "Neck": Joint((0.08, 1.6, -0.11), "Chest"),
    "Head": Joint((0.078, 1.67, -0.1), "Neck"),
    "LeftShoulder": Joint((0.16, 1.5, -0.13), "Chest"),
    "LeftUpperArm": Joint((0.33, 1.5, -0.14), "LeftShoulder"),
    "LeftLowerArm": Joint(ELBOW_L, "LeftUpperArm"),
    "HandL": Joint(HAND_L, "LeftLowerArm"),
    "RightShoulder": Joint((0.0, 1.5, -0.13), "Chest"),
    "RightUpperArm": Joint((-0.19, 1.5, -0.15), "RightShoulder"),
    "RightLowerArm": Joint(ELBOW_R, "RightUpperArm"),
    "HandR": Joint(WRIST_R, "RightLowerArm"),
    "LeftUpperLeg": Joint((0.22, 0.92, -0.12), "Hips"),
    "LeftLowerLeg": Joint((0.285, 0.6, -0.07), "LeftUpperLeg"),
    "LeftFoot": Joint((0.325, 0.15, -0.14), "LeftLowerLeg"),
    "RightUpperLeg": Joint((-0.05, 0.92, -0.12), "Hips"),
    "RightLowerLeg": Joint((-0.115, 0.6, -0.07), "RightUpperLeg"),
    "RightFoot": Joint((-0.145, 0.15, -0.14), "RightLowerLeg"),
}
for side, x in CAPE.items():
    for k in range(3):
        (y, z), (y2, z2) = FOLDS[k], FOLDS[k + 1]
        JOINTS[f"Cape{side}{k + 1}"] = Joint((x, y, z), f"Cape{side}{k}" if k else "Chest", (0, y2 - y, z2 - z))

X, Y, Z = (lambda p, i=i: p[:, i] for i in range(3))
DOWN = lambda p: -p[:, 1]


def cape(p):
    line = np.interp(Y(p), [1.35, 1.5, 1.6], [-0.28, -0.27, -0.262])
    return smooth(line + 0.012, line - 0.012, Z(p))


def disc(p):
    d = p - DISC
    h = d @ FACE
    r = np.linalg.norm(d - h[:, None] * FACE, axis=1)
    rim = (h > -0.085) & (h < 0.06) & (r < RIM + 0.03) & (r > 0.24) & (X(p) > 0.27)
    face = (h > -0.045) & (r < 0.26)
    return (rim | face).astype("f8") * (1 - cape(p))


def sword(p):
    """整把劍加上握著它的手"""
    blade = ((X(p) < -0.33) & (Z(p) > 0.09) & (Y(p) < 0.95)).astype("f8")
    palm = smooth(1.02, 0.98, Y(p)) * (X(p) < -0.25) * (Y(p) > 0.72) * (1 - cape(p))
    return np.maximum(blade, palm)


def leg(side):
    inner = (lambda p: smooth(0.15, 0.2, X(p))) if side == "Left" else (lambda p: smooth(0.03, -0.02, X(p)))
    # 腰前垂著的破布跟著骨盆，兩側才是腿
    rag = lambda p: smooth(0.05, 0.08, Z(p)) * smooth(0.22, 0.2, X(p)) * smooth(-0.06, -0.04, X(p)) * smooth(0.4, 0.44, Y(p))
    where = lambda p: inner(p) * smooth(0.94, 0.8, Y(p)) * (1 - rag(p))
    return Chain([f"{side}UpperLeg", f"{side}LowerLeg", f"{side}Foot"], [(-0.6, 0.045), (-0.17, 0.03)], DOWN, where)


REGIONS = [
    Chain(["Hips", "Spine", "Chest", "Neck", "Head"], [(1.06, 0.05), (1.2, 0.05), (1.6, 0.03), (1.655, 0.025)], Y),
    # 領口很寬，只有中間那一圈才是脖子
    Solid("Chest", lambda p: smooth(0.13, 0.16, np.hypot(X(p) - 0.078, Z(p) + 0.09)) * smooth(1.72, 1.66, Y(p)) * smooth(1.45, 1.5, Y(p))),
    leg("Left"),
    leg("Right"),
    Chain(["LeftUpperArm", "LeftLowerArm"], [(-1.28, 0.035)], DOWN, lambda p: smooth(0.28, 0.34, X(p)) * smooth(1.1, 1.16, Y(p))),
    Solid("LeftLowerArm", lambda p: rod(p, ELBOW_L, HAND_L, 0.1) * smooth(1.3, 1.26, Y(p)) * smooth(0, 0.03, X(p) - np.interp(Y(p), [1, 1.2], [0.44, 0.36]))),
    Chain(["RightUpperArm", "RightLowerArm"], [(-1.25, 0.035)], DOWN, lambda p: smooth(-0.15, -0.2, X(p)) * smooth(1.1, 1.16, Y(p))),
    Solid("RightLowerArm", lambda p: rod(p, ELBOW_R, WRIST_R, 0.1) * smooth(1.27, 1.23, Y(p))),
    Drape([("CapeR", CAPE["R"]), ("CapeM", CAPE["M"]), ("CapeL", CAPE["L"])], [f[0] for f in FOLDS[:3]], cape),
    Solid("HandL", disc),
    Solid("HandR", sword),
]


def off_rod(p):
    """手裡多出來的一截木棍：從手背後穿過披風"""
    end = np.array([-0.258, 0.872, -0.61])
    way = (end - GRIP) / np.linalg.norm(end - GRIP)
    t = (p - GRIP) @ way
    return (np.linalg.norm(p - GRIP - t[:, None] * way, axis=1) < 0.075) & (t > 0.14)


# ── 體型 ──  守了太久，門上的石頭長進鎧甲裡
def pauldron(p):
    """兩邊肩頭，不含披風與領口"""
    return smooth(0.2, 0.3, abs(X(p) - 0.075)) * smooth(1.27, 1.4, Y(p)) * (1 - cape(p)) * (1 - disc(p)) * smooth(0.62, 0.5, abs(X(p) - 0.075))


def torso(p):
    return smooth(0.95, 1.15, Y(p)) * smooth(1.66, 1.5, Y(p)) * smooth(0.42, 0.25, abs(X(p) - 0.085)) * (1 - disc(p)) * (1 - sword(p))


def edge(p):
    """盾面：越靠外緣石頭越密，下半邊比上半邊多"""
    d = p - DISC
    r = np.linalg.norm(d - (d @ FACE)[:, None] * FACE, axis=1)
    return disc(p) * (smooth(0.2, 0.34, r) * (0.72 + 0.35 * smooth(0.12, -0.25, d[:, 1])))


def greave(p):
    return smooth(0.62, 0.1, Y(p)) * 0.8 * (1 - cape(p)) * (Z(p) < 0.3)


STONE = {"grain": 13, "stone": rgb("#4d5057"), "lime": rgb("#8a8478")}
BENDS = [
    Swell(torso, (0.085, 1.25, -0.11), (1.14, 1.0, 1.16)),
    Swell(lambda p: pauldron(p) * (X(p) > 0.075), (0.28, 1.4, -0.14), 1.42),
    Swell(lambda p: pauldron(p) * (X(p) < 0.075), (-0.14, 1.4, -0.15), 1.42),
    Swell(cape, (0.085, 1.5, -0.3), (1.28, 1.0, 1.0)),
    Swell(disc, DISC, 1.42),
    Swell(lambda p: smooth(0.12, 0.2, (p - GRIP) @ BLADE) * sword(p), GRIP, 1.3, BLADE),
    Rind(lambda p: pauldron(p) * (0.95 - 0.35 * (X(p) < 0)), 0.075, **STONE),
    Rind(edge, 0.05, **STONE),
    Rind(greave, 0.03, **STONE),
]

# ── 動作 ──  手的位置以盾心算比較好想：盾在身前、劍收在身側
FEET = {"Left": Stand((0.36, 0.15, 0.1), (0.25, 0, 1), (0, 14, 0)), "Right": Stand((-0.2, 0.15, -0.34), (-0.35, 0, 1), (0, -28, 0))}


def pose(hips, spine, chest, head, shield, sword, left=None, right=None):
    legs = {"Left": left or FEET["Left"], "Right": right or FEET["Right"]}
    return Pose({"Hips": spine, "Spine": spine, "Chest": chest, "Head": head}, {"Left": Reach(*shield), "Right": Reach(*sword)}, hips, legs)


OUT_L, OUT_R = (0.75, 1.1, 0.0), (-0.7, 1.15, -0.25)
# 盾擋住胸口到大腿，眼睛從盾緣上看出來；劍尖朝前，藏在盾後
WALL = ((0.3, 1.14, 0.34), OUT_L, (0.12, 0.05, 1))
LOW_BLADE = ((-0.4, 1.02, -0.02), OUT_R, (-0.18, -0.35, 0.92))
GUARD = pose((0, -0.07, 0), (4, -6, 0), (4, -8, 0), (-6, 14, 0), WALL, LOW_BLADE)
BREATH = pose((0, -0.085, 0), (5, -6, 0), (5, -8, 0), (-8, 14, 0), ((0.3, 1.11, 0.35), OUT_L, (0.12, 0.08, 1)), ((-0.41, 1.0, -0.03), OUT_R, (-0.18, -0.38, 0.9)))

# 盾擊：收到肩後，整個人撞出去
COCK = pose((0, -0.12, -0.1), (2, 16, 0), (0, 22, 0), (0, -34, 0), ((0.46, 1.22, 0.06), (0.8, 1.1, -0.3), (0.45, 0.1, 0.9)), ((-0.38, 1.05, 0.12), OUT_R, (-0.3, -0.4, 0.87)))
BASH = pose((0, -0.14, 0.2), (12, -14, 0), (10, -20, 0), (-10, 30, 0), ((0.16, 1.26, 0.6), (0.7, 1.15, 0.3), (0.0, 0.12, 1)), ((-0.42, 1.0, -0.2), OUT_R, (-0.45, -0.8, 0.4)), left=Stand((0.34, 0.15, 0.36), (0.2, 0, 1), (0, 6, 0)))

# 迴身斬：劍從右後方平揮到左邊
HAUL = pose((0, -0.08, -0.04), (0, -18, 0), (-2, -28, 3), (4, 42, 0), ((0.36, 1.15, 0.22), OUT_L, (0.4, 0.05, 0.92)), ((-0.42, 1.42, -0.26), (-0.75, 1.2, -0.45), (-0.62, 0.42, -0.66)))
THROUGH = pose((0, -0.12, 0.08), (6, 0, 0), (6, 0, 0), (-4, 0, 0), ((0.42, 1.12, 0.12), OUT_L, (0.7, 0.05, 0.7)), ((-0.2, 1.24, 0.42), (-0.7, 1.15, 0.1), (-0.34, 0.0, 0.94)))
CARVE = pose((0, -0.14, 0.1), (8, 18, 0), (8, 26, 0), (-6, -36, 0), ((0.5, 1.12, -0.06), (0.8, 1.1, -0.35), (0.95, 0.05, 0.3)), ((0.02, 1.12, 0.44), (-0.6, 1.0, 0.25), (0.78, -0.1, 0.62)))
# 反手回來
WRAP = pose((0, -0.09, 0.0), (4, 16, 0), (4, 24, 0), (0, -34, 0), ((0.48, 1.12, 0.0), (0.8, 1.1, -0.35), (0.9, 0.05, 0.42)), ((-0.02, 1.36, 0.32), (-0.55, 1.05, 0.3), (0.85, 0.42, 0.3)))
RETURN = pose((0, -0.14, 0.08), (6, -14, 0), (6, -22, 0), (-4, 32, 0), ((0.36, 1.14, 0.22), OUT_L, (0.35, 0.05, 0.94)), ((-0.46, 1.1, 0.2), (-0.75, 1.0, -0.2), (-0.88, -0.06, 0.46)))

# 衝撞：縮在盾後，跑起來，肩膀頂進去
CROUCH = pose((0, -0.2, -0.1), (14, 8, 0), (14, 12, 0), (-24, -20, 0), ((0.3, 1.0, 0.3), OUT_L, (0.15, 0.1, 1)), ((-0.42, 0.95, -0.2), OUT_R, (-0.45, -0.75, 0.5)))
STRIDE_R = pose((0, -0.13, 0.12), (18, 2, 0), (16, 4, 0), (-28, -6, 0), ((0.26, 1.08, 0.5), OUT_L, (0.08, 0.08, 1)), ((-0.42, 0.98, -0.28), OUT_R, (-0.5, -0.8, 0.3)), left=Stand((0.3, 0.3, -0.52), (0.1, 0, 1), (48, 6, 0)), right=Stand((-0.12, 0.17, 0.4), (-0.15, 0, 1), (-6, -6, 0)))
STRIDE_L = pose((0, -0.13, 0.12), (18, -4, 0), (16, -8, 0), (-28, 12, 0), ((0.24, 1.1, 0.52), OUT_L, (0.04, 0.08, 1)), ((-0.42, 0.98, -0.2), OUT_R, (-0.5, -0.8, 0.3)), left=Stand((0.3, 0.17, 0.42), (0.1, 0, 1), (-6, 6, 0)), right=Stand((-0.14, 0.32, -0.54), (-0.15, 0, 1), (50, -8, 0)))
RAM = pose((0, -0.16, 0.24), (20, -10, 0), (16, -18, 0), (-28, 28, 0), ((0.04, 1.24, 0.62), (0.6, 1.1, 0.4), (0.0, 0.18, 1)), ((-0.44, 0.98, -0.26), OUT_R, (-0.55, -0.8, 0.2)), left=Stand((0.3, 0.15, 0.44), (0.1, 0, 1), (0, 6, 0)), right=Stand((-0.16, 0.22, -0.52), (-0.2, 0, 1), (32, -14, 0)))

# 落鎖：劍倒過來舉高，直直插進地板
KEY = pose((0, -0.02, -0.04), (-4, -4, 0), (-8, -6, 0), (10, 10, 0), ((0.42, 1.2, 0.18), OUT_L, (0.55, 0.05, 0.83)), ((-0.2, 1.62, 0.32), (-0.75, 1.75, 0.0), (0.02, -1, 0.12)))
TURN = pose((0, -0.24, 0.1), (16, -4, 0), (16, -6, 0), (-14, 10, 0), ((0.56, 1.0, 0.2), OUT_L, (0.7, 0.05, 0.7)), ((-0.18, 1.0, 0.48), (-0.8, 1.35, 0.2), (0.0, -1, 0.1)))

FLINCH = pose((0, -0.08, -0.16), (-8, 8, 4), (-10, 10, 4), (-6, -10, 4), ((0.44, 1.12, 0.12), OUT_L, (0.6, 0.2, 0.78)), ((-0.46, 1.08, -0.1), OUT_R, (-0.6, -0.3, 0.74)))
# 倒下：劍尖撐地，單膝跪下，盾垂到地上
KNEEL_L = Stand((0.36, 0.15, 0.22), (0.2, 0, 1), (0, 10, 0))
KNEEL_R = Stand((-0.16, 0.2, -0.5), (-0.1, -0.6, 1), (70, -8, 0))
SAG = pose((0, -0.34, -0.06), (12, 0, 0), (14, 2, 3), (14, 0, 4), ((0.66, 0.9, 0.0), OUT_L, (0.95, 0.2, 0.22)), ((-0.24, 0.92, 0.42), OUT_R, (0.02, -0.98, 0.18)), KNEEL_L, KNEEL_R)
SPENT = pose((0, -0.44, -0.04), (20, 0, 0), (22, 4, 5), (30, 0, 6), ((0.7, 0.62, -0.06), OUT_L, (0.93, 0.36, 0.05)), ((-0.22, 0.86, 0.46), OUT_R, (0.02, -0.98, 0.2)), KNEEL_L, KNEEL_R)


def raising(name, top, *way):
    return Clip(name, (0, GUARD), (0.033, GUARD), *way, (0.45, top), (0.733, top))


def striking(name, top, hit, after=None, *way):
    return Clip(name, (0, top), (0.033, top), *way, (0.267, hit), (0.4, after or hit), (0.667, GUARD))


CLIPS = [
    Clip("Idle", (0, GUARD), (1.2, BREATH), (2.4, GUARD)),
    raising("Windup", COCK),
    striking("Strike", COCK, BASH),
    raising("WindupSweep", HAUL),
    striking("StrikeSweep", HAUL, CARVE, None, (0.17, THROUGH)),
    raising("WindupBack", WRAP),
    striking("StrikeBack", WRAP, RETURN, None, (0.17, THROUGH)),
    raising("WindupCharge", CROUCH),
    striking("StrikeCharge", CROUCH, RAM, None, (0.11, STRIDE_R), (0.19, STRIDE_L)),
    raising("WindupLock", KEY),
    striking("StrikeLock", KEY, TURN),
    Clip("Hit", (0, GUARD), (0.133, FLINCH), (0.25, FLINCH), (0.6, GUARD)),
    Clip("Fall", (0, FLINCH), (0.3, FLINCH), (0.7, SAG), (1.1, SPENT), (1.5, SPENT)),
]


def main(src, out):
    glb = Glb(src)
    riser = Riser(glb, JOINTS, REGIONS, BENDS)
    caps, kept = cut(riser.pos, riser.tris, off_rod(riser.pos))
    riser.tris = np.concatenate([kept, caps])
    riser.rise("brann")
    holds = {"Left": Hold("HandL", HAND_L, FACE, 180), "Right": Hold("HandR", GRIP, BLADE, 150)}
    perform(Rig(glb, holds, bend=70, ease=0.16), CLIPS)
    glb.save(out)
    print("OK", out, len(riser.tris))


if __name__ == "__main__":
    main(*sys.argv[1:])
