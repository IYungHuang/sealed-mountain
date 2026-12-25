"""等門開的礦工：餓死在排隊的地方，臉用破布蒙著，手裡還握著鎬。
用法：python3 tools/livery/miner.py <gaunt.glb> <pickaxe.glb> assets/models/foe_miner.glb"""
import sys

import numpy as np

from apose import APose, X, Y, Z
from gear import Borrowed, Ribbon
from glb import Glb
from riser import Riser
from stance import Clip, Pose, Reach, Rig, Stand, Stride, haft, perform, walking
from steps import noise, rgb, smooth
from swell import Dye, Fade, Press, Swathe, Swell

BODY = APose(
    trunk=((1.02, -0.03), (1.14, -0.03), (1.32, -0.04), (1.66, -0.05), (1.74, -0.03)),
    shoulder=(0.2, 1.565, -0.07),
    elbow=(0.315, 1.31, -0.06),
    wrist=(0.44, 1.035, -0.015),
    thigh=(0.1, 0.96, -0.03),
    knee=(0.14, 0.55, -0.03),
    ankle=(0.165, 0.12, -0.07),
    grip=(0.432, 0.932, 0.0),
    armpit=((0.8, 0.31), (1.12, 0.3), (1.2, 0.235), (1.35, 0.2), (1.6, 0.19)),
)

# ── 樣子 ──  皮膚像蠟，衣褲都是灰；口鼻蒙著浸過藥的破布，頭上纏布
ALL = lambda p: np.ones(len(p))
ARMS = BODY.arms
FLESH = lambda p: np.maximum(smooth(1.165, 1.19, Y(p)), ARMS(p))
HEAD = lambda p: smooth(0.16, 0.13, abs(X(p)))
#: 布邊不整齊
ragged = lambda p, k=0.012: k * (noise(p, 30, 5) - 0.5) * 2
RAG = lambda p: smooth(1.705, 1.713, Y(p) + ragged(p)) * smooth(1.815, 1.807, Y(p) - 0.12 * Z(p) + ragged(p, 0.006)) * HEAD(p)
WRAP = lambda p: smooth(1.868, 1.876, Y(p) + 0.1 * Z(p) + ragged(p, 0.005)) * HEAD(p)
EYES = lambda p: smooth(1.8, 1.82, Y(p)) * smooth(1.88, 1.86, Y(p)) * smooth(0.03, 0.06, Z(p))
STAIN = lambda p: smooth(0.75, 0.1, Y(p)) * smooth(0.42, 0.7, noise(p, 6, 8))
BENDS = [
    # 比常人瘦一圈，手腳顯得長
    Swell(lambda p: smooth(1.12, 1.2, Y(p)) * smooth(1.42, 1.3, Y(p)) * (1 - ARMS(p)), (0, 1.25, -0.04), (0.88, 1, 0.8)),
    Swell(lambda p: HEAD(p) * smooth(1.66, 1.76, Y(p)), (0, 1.74, -0.03), 1.1),
    Swell(lambda p: smooth(1.05, 0.99, Y(p)) * smooth(0.3, 0.32, abs(X(p))), (0, 0.97, 0), (1, 1.14, 1.25)),
    # 頭髮壓平，纏上布才像頭巾
    Swell(lambda p: HEAD(p) * smooth(1.85, 1.93, Y(p)), (0, 1.87, -0.05), (0.9, 0.6, 0.9)),
    *BODY.fist(0.907, 0.432, (0.462, 0.9), 62),
    Fade(ALL, 0.12, rgb("#b7b3a4"), rough=0.88),
    Dye(FLESH, rgb("#77756a"), keep=0.14, rough=0.85, gain=0.6),
    Dye(lambda p: (1 - FLESH(p)), rgb("#4b463c"), keep=0.1, rough=0.95, gain=1.25, dust=(rgb("#8f8b7c"), 0.6)),
    Dye(EYES, rgb("#2a2824"), keep=0.2, rough=0.9),
    # 毒土：靴子與褲腳一層發黃的漬
    Dye(STAIN, rgb("#6d683f"), keep=0.25, rough=0.8),
    # 先把口鼻壓平，布才會是繃在臉上的一塊，不是畫上去的嘴
    Press(RAG, (0, 1.76, -0.03), 0.118),
    Swathe(RAG, 0.016, rgb("#6d6652"), 11, sag=1.6),
    Swathe(WRAP, 0.018, rgb("#5a5446"), 21, folds=42),
]


def knot():
    """布在腦後打的結，兩條布尾垂在肩上"""
    tone = rgb("#6d6652") ** 2.2
    return [
        Ribbon("knot", "Head", [(-0.03, 1.775, -0.135), (0.0, 1.785, -0.16), (0.03, 1.77, -0.135)], 0.05, tone),
        Ribbon("tailL", "Head", [(0.005, 1.775, -0.15), (0.03, 1.72, -0.17), (0.045, 1.64, -0.165), (0.05, 1.57, -0.175)], 0.034, tone),
        Ribbon("tailR", "Head", [(-0.005, 1.775, -0.15), (-0.035, 1.735, -0.175), (-0.04, 1.68, -0.17), (-0.055, 1.62, -0.18)], 0.03, tone * 0.85),
    ]


def pick(path):
    """鎬柄朝前，鎬尖上下"""
    lie = [[1, 0, 0], [0, 0, -1], [0, 1, 0]]
    return Borrowed("pick", "HandR", path, (0, 0.62, 0), BODY.mirror(BODY.grip, -1), lie, 0.52, (0.42, 0.4, 0.38))


# ── 動作 ──  左手離柄頭近、右手在柄尾
FEET = {"Left": Stand((0.2, 0.12, 0.14), (0.25, 0, 1), (0, 14, 0)), "Right": Stand((-0.19, 0.12, -0.24), (-0.3, 0, 1), (0, -26, 0))}
OUT_R, OUT_L = (-0.55, 1.15, -0.45), (0.7, 1.0, 0.1)


def pose(hips, spine, chest, head, arms, **legs):
    return Pose({"Hips": spine, "Spine": spine, "Chest": chest, "Neck": tuple(v * 0.4 for v in head), "Head": head}, arms, hips, {**FEET, **{k: Stand(*v) for k, v in legs.items()}})


def both(right, way, span=-0.3, el=OUT_L, er=OUT_R):
    return haft(right, er, way, span, el)


def one(right, way, left=(0.36, 0.88, 0.16), er=OUT_R, el=(0.5, 1.15, -0.5), lway=(0, -0.3, 1)):
    return {"Right": Reach(right, er, way), "Left": Reach(left, el, lway)}


# 駝著背、鎬拖在身側，一邊排隊一邊等
IDLE = pose((0, -0.05, 0), (7, 0, 0), (12, -4, 0), (6, 6, 5), one((-0.34, 0.86, 0.06), (0.1, -0.55, 0.83)))
SWAY = pose((0.02, -0.065, 0.01), (9, 2, -1), (15, 0, -2), (10, -4, -5), one((-0.33, 0.84, 0.05), (0.1, -0.58, 0.81), (0.35, 0.86, 0.17)))

LIFT = pose((0, -0.1, -0.08), (-6, -8, 0), (-14, -12, 0), (12, 14, 0), both((-0.12, 1.92, -0.06), (0.1, 0.55, -0.83), 0.3, (0.6, 1.8, 0.2), (-0.6, 1.8, 0.2)))
CHOP = pose((0, -0.26, 0.16), (18, 6, 0), (24, 8, 0), (-20, -8, 0), both((-0.05, 0.72, 0.93), (0.05, -0.62, 0.78), 0.24, (0.6, 0.9, 0.5), (-0.65, 0.95, 0.45)), Left=((0.22, 0.12, 0.34), (0.2, 0, 1), (0, 8, 0)))

# 擲：單手繞到腦後甩出去
COCK = pose((0, -0.08, -0.08), (0, -16, 0), (-8, -26, 4), (6, 34, 0), one((-0.4, 1.72, -0.24), (0.1, 0.62, -0.78), (0.3, 1.45, 0.4), (-0.75, 1.5, -0.1), (0.7, 1.2, 0.2)))
FLING = pose((0, -0.14, 0.14), (12, 18, 0), (16, 26, 0), (-10, -30, 0), one((0.0, 1.2, 0.98), (0.1, -0.1, 1), (0.42, 1.05, -0.2), (-0.6, 1.2, 0.5)), Left=((0.2, 0.12, 0.3), (0.2, 0, 1), (0, 8, 0)))

# 吐息：先弓起來憋著，再整個人往前傾倒出去
HOLD = pose((0, -0.12, -0.05), (16, 0, 0), (26, 0, 0), (16, 0, 0), one((-0.36, 0.86, 0.1), (0.1, -0.6, 0.8), (0.1, 1.36, 0.27), el=(0.65, 1.05, 0.2), lway=(-0.9, 0.3, 0.3)))
RETCH = pose((0, -0.14, 0.08), (8, 0, 0), (6, 0, 0), (-26, 0, 0), one((-0.46, 0.92, -0.1), (-0.1, -0.6, 0.8), (0.48, 1.05, -0.1)))

FLINCH = pose((0, -0.06, -0.12), (-8, 8, 4), (-12, 12, 5), (-8, -12, 6), one((-0.42, 0.98, 0.06), (-0.1, -0.4, 0.9), (0.45, 1.15, 0.1)))
KNEEL_L = ((0.2, 0.12, 0.2), (0.2, 0, 1), (0, 10, 0))
KNEEL_R = ((-0.17, 0.16, -0.46), (-0.1, -0.6, 1), (70, -8, 0))
# 倒下：跪下去，把鎬靠在身前，像終於輪到他了
SAG = pose((0, -0.42, -0.04), (12, 0, 0), (18, 2, 0), (14, 0, 4), one((-0.22, 0.82, 0.34), (0, -0.9, 0.44), (0.34, 0.8, 0.2)), Left=KNEEL_L, Right=KNEEL_R)
SPENT = pose((0, -0.5, -0.06), (22, 0, 0), (30, 3, 4), (28, 0, 6), one((-0.2, 0.7, 0.36), (0, -0.88, 0.47), (0.24, 0.62, 0.26)), Left=KNEEL_L, Right=KNEEL_R)


def raising(name, top):
    return Clip(name, (0, IDLE), (0.033, IDLE), (0.45, top), (0.733, top))


def striking(name, top, hit):
    return Clip(name, (0, top), (0.033, top), (0.267, hit), (0.4, hit), (0.667, IDLE))


CLIPS = [
    Clip("Idle", (0, IDLE), (1.5, SWAY), (3.0, IDLE)),
    raising("Windup", LIFT),
    striking("Strike", LIFT, CHOP),
    raising("WindupHurl", COCK),
    striking("StrikeHurl", COCK, FLING),
    raising("WindupCough", HOLD),
    striking("StrikeCough", HOLD, RETCH),
    # 一條腿拖著走
    walking("Walk", IDLE, Stride(1.3, 1.25, 0.62, 0.08, 0.02, 0.035, 24), 7, 5, limp=0.25),
    Clip("Hit", (0, IDLE), (0.133, FLINCH), (0.25, FLINCH), (0.6, IDLE)),
    Clip("Fall", (0, FLINCH), (0.3, FLINCH), (0.7, SAG), (1.1, SPENT), (1.5, SPENT)),
]


def main(src, tool, out):
    glb = Glb(src)
    Riser(glb, BODY.joints(), BODY.regions(), BENDS).rise("miner")
    for piece in (pick(tool), *knot()):
        piece.hang(glb)
    perform(Rig(glb, BODY.holds(), bend=66, ease=0.12), CLIPS)
    glb.save(out)
    print("OK", out)


if __name__ == "__main__":
    main(*sys.argv[1:])
