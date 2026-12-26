"""領班：替大家排隊的人。油布長衣、兜帽壓得看不見臉，拖著一把敲門用的大錘；敲了一輩子，門沒開。
用法：python3 tools/livery/gaffer.py <coat.glb> <sledge.glb> assets/models/boss_gaffer.glb
只改動作：python3 tools/livery/gaffer.py --moves assets/models/boss_gaffer.glb
兩種做完都要接著跑 retarget_bosses.py gaffer、clasp.py boss_gaffer"""
import sys
from dataclasses import replace

import numpy as np

from apose import APose, X, Y, Z
from gear import Borrowed, Hoop, Tags
from glb import Glb
from riser import Chain, Riser
from stance import Clip, Pose, Reach, Rig, Stand, Stride, haft, perform, walking
from steps import noise, rgb, smooth
from swell import Dye, Fade, Rind, Swell

BODY = APose(
    trunk=((1.0, -0.01), (1.12, -0.01), (1.32, -0.01), (1.64, 0.0), (1.71, 0.02)),
    shoulder=(0.23, 1.56, -0.02),
    elbow=(0.375, 1.3, -0.01),
    wrist=(0.48, 1.035, 0.07),
    thigh=(0.13, 0.95, -0.01),
    knee=(0.17, 0.52, -0.02),
    ankle=(0.2, 0.15, -0.05),
    grip=(0.468, 0.925, 0.11),
    armpit=((0.7, 0.38), (1.0, 0.385), (1.15, 0.335), (1.28, 0.262), (1.45, 0.235), (1.62, 0.225)),
    soft=(0.08, 0.06, 0.06),
)
#: 長衣的下襬：前後各一片，往兩條腿分但不全跟著走
COAT = lambda p: smooth(0.505, 0.52, Y(p)) * (1 - BODY.arms(p))
REGIONS = [
    *BODY.regions(),
    Chain(["Hips"], [], Y, lambda p: COAT(p) * smooth(1.05, 0.95, Y(p))),
    Chain(["RightUpperLeg", "LeftUpperLeg"], [(0, 0.16)], X, lambda p: COAT(p) * smooth(1.0, 0.55, Y(p)) * 0.72),
]

# ── 樣子 ──
ALL = lambda p: np.ones(len(p))
HOLLOW = lambda p: smooth(1.62, 1.68, Y(p)) * smooth(1.87, 1.84, Y(p)) * smooth(0.115, 0.095, abs(X(p))) * smooth(-0.02, 0.02, Z(p)) * smooth(0.2, 0.17, Z(p) - 0.6 * np.maximum(0, Y(p) - 1.78))
BOOTS = lambda p: smooth(0.51, 0.5, Y(p))
GLOVES = lambda p: smooth(1.03, 1.01, Y(p)) * BODY.arms(p)
STAIN = lambda p: smooth(1.0, 0.45, Y(p)) * smooth(0.42, 0.68, noise(p, 5, 8))
SHOULDERS = lambda p: smooth(1.42, 1.56, Y(p)) * smooth(0.12, 0.2, abs(X(p))) * smooth(1.72, 1.68, Y(p))
#: 背上與敲門的那隻手臂，石灰越積越厚
BACKBONE = lambda p: smooth(1.12, 1.4, Y(p)) * smooth(0.02, -0.08, Z(p)) * smooth(1.74, 1.68, Y(p)) * (1 - BODY.arms(p))
HAMMER_ARM = lambda p: BODY.arms(p) * (X(p) < 0) * smooth(1.02, 1.1, Y(p)) * smooth(1.52, 1.4, Y(p))
STONE = {"grain": 12, "stone": rgb("#5a5b54"), "lime": rgb("#96917f")}
BENDS = [
    # 肩背厚實、頭小：站在礦工旁邊一眼看出誰帶隊
    Swell(lambda p: smooth(1.2, 1.5, Y(p)) * smooth(1.72, 1.62, Y(p)) * (1 - BODY.arms(p) * 0.6), (0, 1.45, -0.02), (1.22, 1.0, 1.28)),
    Swell(BODY.arms, (0, 1.4, 0.0), (1.1, 1.0, 1.25)),
    *BODY.fist(0.885, 0.482, (0.512, 0.87), 40),
    Fade(ALL, 0.1, rgb("#a8a294"), rough=0.7),
    Dye(ALL, rgb("#4a463b"), keep=0.25, rough=0.78, gain=1.05, dust=(rgb("#8f8a78"), 0.5)),
    Dye(BOOTS, rgb("#2b2621"), keep=0.15, rough=0.7),
    Dye(GLOVES, rgb("#3a2f25"), keep=0.15, rough=0.8),
    Dye(HOLLOW, rgb("#070706"), keep=0.03, rough=1.0),
    Dye(STAIN, rgb("#6d683f"), keep=0.25, rough=0.78),
    # 在門前站太久，肩上積了一層石灰殼
    Rind(lambda p: np.maximum.reduce([SHOULDERS(p) * 1.05, BACKBONE(p) * 0.85, HAMMER_ARM(p) * 0.72]), 0.075, **STONE),
]


def rope(k):
    """腰間勒著一圈拉車的繩"""
    a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    return np.c_[np.sin(a) * 0.278 * k, 1.09 + 0.012 * np.cos(2 * a), np.cos(a) * 0.222 * k + 0.0]


def gear(path):
    """錘頭朝前橫著；比人用的大一號"""
    lie = [[1, 0, 0], [0, 0, -1], [0, 1, 0]]
    return [
        Sledge("sledge", "HandR", path, (0, 0.95, 0), BODY.mirror(BODY.grip, -1), lie, 0.7, (0.3, 0.29, 0.27)),
        Hoop("rope", "Spine", rope(1.0), 0.019, rgb("#6b5d42") ** 2.2),
        # 沒有等到門的人，工牌都掛在他身上
        Tags("tags", "Spine", rope(1.07)[::2] - [0, 0.03, 0], (0.052, 0.085), rgb("#8b8a80") ** 2.2),
        Tags("tags2", "Spine", rope(1.09)[1::2] - [0, 0.055, 0], (0.05, 0.08), rgb("#74736b") ** 2.2, seed=9),
        Hoop("rope2", "Spine", rope(1.01) - [0, 0.036, 0], 0.019, rgb("#5d5039") ** 2.2),
    ]


class Sledge(Borrowed):
    """錘頭放大，柄照舊"""

    HEAD = 1.78

    def shape(self, pos):
        k = smooth(self.HEAD - 0.02, self.HEAD + 0.02, pos[:, 1])[:, None]
        return pos + (pos - [0, 1.8, 0]) * k * [1.75, 1.5, 2.15]

    def repaint(self, image):
        """原本是剝落的白漆；壓成一整塊用舊的鐵"""
        tone = image.mean(2, keepdims=True)
        return np.where(tone > 0.42, 0.42 + (tone - 0.42) * 0.25, tone) * 0.75 * [1.0, 0.97, 0.92] + 0.12 * image + 0.05


# ── 動作 ──
FEET = {"Left": Stand((0.26, 0.15, 0.14), (0.3, 0, 1), (0, 16, 0)), "Right": Stand((-0.25, 0.15, -0.2), (-0.35, 0, 1), (0, -24, 0))}
OUT_R, OUT_L = (-0.75, 1.15, -0.35), (0.8, 1.15, -0.2)


def pose(hips, spine, chest, head, right, way, span=0.42, er=OUT_R, el=OUT_L, **legs):
    trunk = {"Hips": spine, "Spine": spine, "Chest": chest, "Neck": tuple(v * 0.4 for v in head), "Head": tuple(v * 0.6 for v in head)}
    return Pose(trunk, haft(right, er, way, span, el), hips, {**FEET, **{k: Stand(*v) for k, v in legs.items()}})


# 錘頭垂在身側，柄橫在肚子前面，兩隻手提著，等人先動
IDLE = pose((0, -0.04, 0), (4, -5, 0), (8, -6, 0), (8, 12, 0), (-0.34, 0.95, 0.43), (-0.62, -0.76, 0.1), 0.3, OUT_R, (0.75, 0.95, 0.1))
HEAVE = pose((0, -0.055, 0.01), (5, -5, 0), (11, -6, 0), (4, 12, 0), (-0.34, 0.925, 0.44), (-0.61, -0.77, 0.12), 0.3, OUT_R, (0.75, 0.93, 0.1))

# 裂地：錘舉過頭，砸進地板
RAISE = pose((0, -0.02, -0.13), (-10, -4, 0), (-20, -6, 0), (24, 8, 0), (-0.08, 1.98, -0.1), (0.0, 0.42, -0.9), 0.32, (-0.7, 1.8, 0.2), (0.7, 1.8, 0.2), Left=((0.27, 0.2, 0.24), (0.3, 0, 1), (-12, 12, 0)))
SMASH = pose((0, -0.36, 0.2), (26, 2, 0), (30, 4, 0), (-32, -4, 0), (-0.04, 0.66, 0.98), (0.0, -0.4, 0.92), 0.32, (-0.7, 0.9, 0.5), (0.7, 0.9, 0.5), Left=((0.27, 0.15, 0.36), (0.3, 0, 1), (0, 10, 0)))

# 錘頭嵌在石板裡，整個人往後坐才拔得出來
WRENCH = pose((0, -0.27, -0.06), (14, -4, 0), (12, -8, 0), (-10, 6, 0), (-0.08, 0.76, 0.78), (0.0, -0.5, 0.87), 0.32, (-0.7, 1.0, 0.1), (0.7, 1.0, 0.1), Left=((0.27, 0.15, 0.36), (0.3, 0, 1), (0, 10, 0)))

#: 拔出來以後先往身前提，再垂回身側
HAUL_UP = pose((0, -0.14, -0.02), (8, -4, 0), (10, -7, 0), (0, 9, 0), (-0.24, 0.92, 0.58), (-0.34, -0.66, 0.67), 0.3)

# 掄錘：右後方掄到左邊；再反手回來
COIL = pose((0, -0.1, -0.05), (0, -18, 0), (0, -30, 2), (4, 40, 0), (-0.36, 1.26, -0.12), (-0.72, 0.3, -0.62), 0.4, (-0.8, 1.2, -0.5), (0.4, 1.1, 0.5))
PASS = pose((0, -0.15, 0.07), (8, 0, 0), (8, 0, 0), (-4, 0, 0), (-0.14, 0.98, 0.72), (-0.35, -0.12, 0.93), 0.38, (-0.8, 1.1, 0), (0.7, 1.0, 0.0))
SWUNG = pose((0, -0.15, 0.1), (8, 14, 0), (8, 22, 0), (-6, -28, 0), (0.22, 1.0, 0.6), (0.86, -0.05, 0.5), 0.3, (-0.5, 1.2, 0.5), (0.8, 1.0, -0.4))
BACK = pose((0, -0.09, 0.02), (4, 20, 0), (2, 30, 0), (0, -38, 0), (0.24, 1.32, 0.42), (0.82, 0.46, 0.2), 0.3, (-0.4, 1.3, 0.5), (0.8, 1.0, -0.4))
#: 錘頭從右邊經過身前換到左邊
ACROSS = pose((0, -0.08, 0.02), (4, 4, 0), (6, 6, 0), (0, -8, 0), (-0.08, 1.1, 0.58), (-0.1, -0.25, 0.96), 0.28)
RETURN = pose((0, -0.15, 0.08), (8, -14, 0), (8, -24, 0), (-6, 32, 0), (-0.42, 1.0, 0.56), (-0.88, -0.05, 0.46), 0.38)

# 拖行：右手單手拖著，錘頭落在身後地上，整個人壓低往前跑，在石板上刮出火星
LOW = ((-0.52, 0.84, -0.2), (-0.16, -0.42, -0.9), 0.36, (-0.9, 1.1, -0.4), (0.3, 0.9, 0.5))
TRAIL = pose((0, -0.17, -0.06), (12, -14, 0), (14, -20, 0), (-20, 30, 0), *LOW)
RUN_R = pose((0, -0.13, 0.12), (16, -8, 0), (16, -14, 0), (-26, 20, 0), *LOW, Left=((0.2, 0.32, -0.54), (0.1, 0, 1), (48, 6, 0)), Right=((-0.18, 0.17, 0.42), (-0.15, 0, 1), (-6, -6, 0)))
RUN_L = pose((0, -0.13, 0.12), (16, -12, 0), (16, -20, 0), (-26, 30, 0), *LOW, Left=((0.2, 0.17, 0.44), (0.1, 0, 1), (-6, 6, 0)), Right=((-0.2, 0.34, -0.56), (-0.15, 0, 1), (50, -8, 0)))
REAP = pose((0, -0.18, 0.18), (14, 10, 0), (14, 18, 0), (-18, -24, 0), (0.04, 1.06, 0.92), (0.3, 0.12, 0.94), 0.36, (-0.6, 1.1, 0.3), (0.8, 1.0, -0.1), Left=((0.26, 0.15, 0.44), (0.2, 0, 1), (0, 6, 0)))

# 點名：錘頭朝下，往地上一頓一頓
def upended(still, at, elbow):
    """錘頭朝下拄著：左手拇指朝上，從側面握住柄"""
    way = still.arms["Right"].way
    return replace(still, arms={**still.arms, "Left": Reach(at, elbow, tuple(-v for v in way))})


CALL = upended(pose((0, -0.01, -0.03), (-4, 0, 0), (-8, 0, 0), (-4, 0, 0), (-0.06, 1.34, 0.48), (0.0, -1, 0.0), er=(-0.7, 1.4, 0)), (-0.04, 1.12, 0.48), (0.8, 0.95, 0.1))
KNOCK = upended(pose((0, -0.18, 0.04), (10, 0, 0), (14, 0, 0), (-8, 0, 0), (-0.05, 0.98, 0.62), (0.0, -1, -0.1), er=(-0.7, 1.2, 0)), (-0.04, 0.78, 0.6), (0.8, 0.7, 0.15))

FLINCH = pose((0, -0.06, -0.12), (-6, 8, 3), (-10, 10, 4), (-6, -12, 4), (-0.33, 1.02, 0.33), (-0.72, -0.62, 0.0), 0.3)
# 倒下：錘頭落地，拄著柄跪下，額頭靠在手背上，像敲累了
KNEEL_L = ((0.26, 0.15, 0.22), (0.3, 0, 1), (0, 10, 0))
KNEEL_R = ((-0.19, 0.19, -0.48), (-0.1, -0.6, 1), (70, -8, 0))
SAG = pose((0, -0.38, -0.02), (10, 0, 0), (14, 0, 0), (12, 0, 2), (-0.04, 0.92, 0.54), (0.0, -1, -0.06), -0.22, (-0.7, 0.9, 0), (0.7, 1.0, 0), Left=KNEEL_L, Right=KNEEL_R)
SPENT = pose((0, -0.48, -0.02), (9, 0, 0), (11, 0, 2), (24, 0, 7), (-0.02, 0.8, 0.44), (0.0, -1, 0.12), -0.2, (-0.7, 0.7, 0), (0.7, 0.8, 0), Left=KNEEL_L, Right=KNEEL_R)


def raising(name, top, *way):
    return Clip(name, (0, IDLE), (0.033, IDLE), *way, (0.45, top), (0.733, top))


def striking(name, top, hit, *way, after=()):
    return Clip(name, (0, top), (0.033, top), *way, (0.267, hit), (0.4, hit), *after, (0.667, IDLE))


CLIPS = [
    Clip("Idle", (0, IDLE), (1.4, HEAVE), (2.8, IDLE)),
    raising("Windup", RAISE),
    striking("Strike", RAISE, SMASH, after=[(0.5, WRENCH), (0.59, HAUL_UP)]),
    raising("WindupSweep", COIL),
    striking("StrikeSweep", COIL, SWUNG, (0.17, PASS)),
    raising("WindupBack", BACK, (0.24, ACROSS)),
    striking("StrikeBack", BACK, RETURN, (0.17, PASS)),
    raising("WindupDrag", TRAIL),
    striking("StrikeDrag", TRAIL, REAP, (0.11, RUN_R), (0.19, RUN_L)),
    raising("WindupCall", CALL),
    striking("StrikeCall", CALL, KNOCK),
    # 一步一頓，身子左右搖
    walking("Walk", IDLE, Stride(1.15, 1.7, 0.66, 0.1, 0.03, 0.055, 24), 8, 5),
    Clip("Hit", (0, IDLE), (0.133, FLINCH), (0.25, FLINCH), (0.6, IDLE)),
    Clip("Fall", (0, FLINCH), (0.3, FLINCH), (0.75, SAG), (1.2, SPENT), (1.5, SPENT)),
]


def crop(glb, grip=BODY.grip[2], butt=0.38):
    """柄尾只留 butt 那麼長：再長，揮起來就會插進自己的肚子"""
    for mesh in glb.json["meshes"]:
        for prim in mesh["primitives"]:
            if glb.json["materials"][prim["material"]].get("name") != "sledge":
                continue
            pos = glb.read(prim["attributes"]["POSITION"]).copy()
            z, start = pos[:, 2], grip - 0.12
            tail = z.min()
            if tail < grip - butt - 0.01:
                pos[:, 2] = np.where(z < start, start + (z - start) * (grip - butt - start) / (tail - start), z)
                prim["attributes"]["POSITION"] = glb.add(pos.astype("f4"), "VEC3", True)


def move(glb, out):
    crop(glb)
    perform(Rig(glb, BODY.holds(), bend=68, ease=0.12), CLIPS)
    glb.save(out)
    print("OK", out)


def main(src, tool, out):
    glb = Glb(src)
    Riser(glb, BODY.joints(), REGIONS, BENDS).rise("gaffer")
    for piece in gear(tool):
        piece.hang(glb)
    move(glb, out)


if __name__ == "__main__":
    if sys.argv[1] == "--moves":
        move(Glb(sys.argv[2]), sys.argv[2])
    else:
        main(*sys.argv[1:])
