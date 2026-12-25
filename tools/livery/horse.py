"""坑馬：在礦道裡拉車拉到死的重輓馬。頸圈、肚帶與挽繩都還在，頭上綁著擋落石的皮罩，蓋住了眼睛。
用法：python3 tools/livery/horse.py <percheron-horse.glb> assets/models/foe_horse.glb"""
import sys

import numpy as np

from gear import Hoop
from glb import Glb
from quad import FRONT, HIND, QuadRig, Steps, leg_region, limb, side_of
from riser import Chain, Joint, Riser
from stance import Clip, Pose, Stride, perform
from steps import noise, rgb, smooth
from swell import Bend, Dye, Strap, Swell

X, Y, Z = (lambda p, i=i: p[:, i] for i in range(3))
JOINTS = {
    "Hips": Joint((0, 1.15, -0.47)),
    "Spine": Joint((0, 1.14, -0.2), "Hips"),
    "Chest": Joint((0, 1.13, 0.03), "Spine"),
    "Neck": Joint((0, 1.28, 0.25), "Chest"),
    "Head": Joint((0, 1.7, 0.58), "Neck"),
    "Tail1": Joint((0, 1.3, -0.82), "Hips"),
    "Tail2": Joint((0, 1.02, -0.92), "Tail1"),
    **limb("Front", "Chest", (0.2, 0.92, 0.17), (0.185, 0.48, 0.17), (0.19, 0.17, 0.17)),
    **limb("Hind", "Hips", (0.17, 1.0, -0.47), (0.165, 0.6, -0.67), (0.175, 0.2, -0.63)),
}
STEPS = Steps(JOINTS)

#: 沿著脖子往上的座標：0 是頸根
UP_NECK = np.array([0, 0.77, 0.64])
neck = lambda p: (p - [0, 1.22, 0.23]) @ UP_NECK
tail = lambda p: smooth(0.1, 0.07, abs(X(p))) * smooth(-0.75, -0.8, Z(p)) * smooth(1.4, 1.34, Y(p))
front = lambda p: smooth(-0.03, 0.07, Z(p)) * smooth(0.98, 0.78, Y(p))
hind = lambda p: smooth(-0.26, -0.37, Z(p)) * smooth(1.08, 0.8, Y(p)) * (1 - tail(p))

REGIONS = [
    Chain(["Hips", "Spine", "Chest"], [(-0.33, 0.12), (-0.08, 0.12)], Z),
    Chain(["Chest", "Neck", "Head"], [(0.08, 0.13), (0.45, 0.06)], neck, lambda p: smooth(0.0, 0.17, Z(p)) * smooth(-0.02, 0.06, neck(p))),
    *[leg_region(leg, JOINTS, lambda p, k=side_of(leg): k(p) * front(p)) for leg in FRONT],
    *[leg_region(leg, JOINTS, lambda p, k=side_of(leg): k(p) * hind(p)) for leg in HIND],
    Chain(["Hips", "Tail1", "Tail2"], [(-1.36, 0.03), (-1.04, 0.08)], lambda p: -Y(p), tail),
]


# ── 樣子 ──  餓瘦的：肋骨一條條看得見，肚子收上去
def barrel(p):
    return smooth(-0.38, -0.3, Z(p)) * smooth(0.07, -0.05, Z(p)) * smooth(0.14, 0.24, abs(X(p))) * smooth(0.8, 0.92, Y(p)) * smooth(1.4, 1.3, Y(p))


def ribs(p):
    """0～1：肋骨頂上是 1。越往下越往後斜"""
    s = (Z(p) + 0.35 * (1.3 - Y(p))) / 0.062
    return 0.5 + 0.5 * np.cos(2 * np.pi * s)


class Ribs(Bend):
    def apply(self, riser):
        k = barrel(riser.rest) * (ribs(riser.rest) - 0.7) * 0.012
        riser.pos = riser.pos + np.c_[np.sign(X(riser.rest)) * k, k * 0, k * 0]


def band(at, half, soft=0.008):
    """沿某個座標的一圈：中心、半寬"""
    return lambda s: smooth(half + soft, half, abs(s - at))


GIRTH = lambda p: band(-0.12, 0.03)(Z(p)) * smooth(0.7, 0.74, Y(p))
TRACE = lambda p: band(1.06, 0.03)(Y(p) + 0.08 * Z(p)) * smooth(-0.85, -0.77, Z(p)) * smooth(0.29, 0.21, Z(p)) * smooth(0.18, 0.22, abs(X(p)))
BREECH = lambda p: band(-0.49, 0.028)(Z(p)) * smooth(1.05, 1.1, Y(p))
#: 皮罩從額頭蓋到鼻樑中段，兩隻耳朵露在外面
MUZZLE = np.array([0, -0.65, 0.76])
along = lambda p: (p - [0, 1.78, 0.61]) @ MUZZLE
MASK = lambda p: smooth(0.42, 0.46, neck(p)) * smooth(-0.1, -0.06, along(p)) * smooth(0.25, 0.23, along(p)) * smooth(1.9, 1.86, Y(p)) * smooth(-0.13, -0.1, (p - [0, 1.78, 0.61]) @ [0, 0.76, 0.65])
NOSEBAND = lambda p: band(0.33, 0.018)(along(p)) * (neck(p) > 0.4)
HIDE, WORN = rgb("#2c2119"), rgb("#3a2d22")
ALL = lambda p: np.ones(len(p))
HOOF = lambda p: smooth(0.1, 0.07, Y(p))

BENDS = [
    Swell(lambda p: smooth(-0.4, -0.25, Z(p)) * smooth(0.02, -0.12, Z(p)) * smooth(1.05, 0.8, Y(p)), (0, 1.12, -0.2), (0.9, 0.72, 1)),
    Ribs(),
    Dye(ALL, rgb("#5a554c"), keep=0.1, rough=0.95, dust=(rgb("#8d8878"), 0.55)),
    Dye(lambda p: barrel(p) * (1 - ribs(p)) * 0.75, rgb("#28251f"), keep=0.1, rough=1.0),
    Dye(lambda p: smooth(0.62, 0.3, Y(p)) * 0.8, rgb("#221e1a"), keep=0.1, rough=0.95),
    Dye(HOOF, rgb("#17130f"), keep=0.1, rough=0.6),
    Strap(TRACE, 0.004, WORN),
    Strap(BREECH, 0.004, WORN),
    Strap(GIRTH, 0.005, WORN),
    Strap(MASK, 0.007, HIDE),
    Strap(NOSEBAND, 0.004, WORN),
]

# ── 動作 ──
def pose(hips=(0, 0, 0), back=0.0, rump=0.0, neck=(0, 0, 0), head=(0, 0, 0), tail=0.0, twist=0.0, **legs):
    """back：胸口往下壓幾度；rump：臀部的仰俯（負的是前身抬起來）"""
    trunk = {"Hips": (rump, twist, 0), "Spine": (back * 0.5, -twist * 0.5, 0), "Chest": (back * 0.5, -twist * 0.5, 0), "Neck": neck, "Head": head, "Tail1": (tail, 0, 0), "Tail2": (tail * 0.7, 0, 0)}
    return Pose(trunk, {}, hips, STEPS.legs(**legs))


L, R, LH, RH = "LeftFront", "RightFront", "LeftHind", "RightHind"
# 垂著頭站著，像還在等人來牽
REST = pose((0, 0.0, 0), neck=(26, 3, 0), head=(6, 2, 3), LeftHind=((0, 0.02, 0.05), (14, 0, 0)))
SWAY = pose((0, -0.006, 0.0), 0.5, neck=(30, -2, 0), head=(4, -4, -2), tail=4, LeftHind=((0, 0.02, 0.05), (14, 0, 0)))

# 奔街：後腳蹬住、身體壓低，再整個撲出去
PAW = pose((0, -0.08, -0.12), 4, 3, (20, 0, 0), (16, 0, 0), -4, RightFront=((0, 0.2, 0.16), (50, 0, 0)))
GATHER = pose((0, -0.05, 0.02), -4, 6, (6, 0, 0), (4, 0, 0), -30, LeftFront=((0, 0.3, 0.02), (70, 0, 0)), RightFront=((0, 0.22, -0.1), (60, 0, 0)), LeftHind=((0, 0.02, 0.42), (-10, 0, 0)), RightHind=((0, 0.08, 0.3), (0, 0, 0)))
REACH = pose((0, 0.04, 0.12), 4, -4, (22, 0, 0), (-8, 0, 0), -40, LeftFront=((0, 0.16, 0.5), (-20, 0, 0)), RightFront=((0, 0.1, 0.36), (-10, 0, 0)), LeftHind=((0, 0.16, -0.36), (50, 0, 0)), RightHind=((0, 0.1, -0.26), (40, 0, 0)))
SKID = pose((0, -0.12, 0.06), 5, 6, (2, 0, 0), (18, 0, 0), -10, LeftFront=((0.03, 0, 0.26), (0, 0, 0)), RightFront=((-0.03, 0, 0.2), (0, 0, 0)), LeftHind=((0, 0, 0.3), (0, 0, 0)), RightHind=((0, 0, 0.22), (0, 0, 0)))

# 踏蹄：人立起來，兩隻前蹄砸下去
REAR = pose((0, -0.14, -0.1), -8, -44, (26, 0, 0), (22, 0, 0), 24, LeftFront=((0.02, 0.98, 0.0), (80, 0, 0)), RightFront=((-0.02, 0.86, 0.06), (70, 0, 0)), LeftHind=((0.03, 0, 0.12), (0, 0, 0)), RightHind=((-0.03, 0, 0.2), (0, 0, 0)))
STAMP = pose((0, -0.08, 0.06), 6, 9, (34, 0, 0), (-6, 0, 0), -16, LeftFront=((0, 0, 0.12), (0, 0, 0)), RightFront=((0, 0, 0.16), (0, 0, 0)), LeftHind=((0, 0.05, 0.05), (20, 0, 0)))

# 後踢：前腳撐住，臀部翹起來，兩隻後蹄往後蹬
COIL = pose((0, -0.1, 0.05), 4, 8, (34, 14, 0), (0, 16, 0), 0, LeftHind=((0, 0.24, 0.3), (30, 0, 0)), RightHind=((0, 0.2, 0.26), (30, 0, 0)))
KICK = pose((0, 0.12, 0.06), 4, 26, (30, 16, 0), (8, 14, 0), -50, LeftHind=((0.02, 0.86, -0.62), (100, 0, 0)), RightHind=((-0.02, 0.74, -0.56), (96, 0, 0)), LeftFront=((0, 0, 0.04), (0, 0, 0)), RightFront=((0, 0, 0.0), (0, 0, 0)))

FLINCH = pose((0.02, -0.06, -0.1), -3, -3, (-8, -14, 6), (14, -12, 8), 14, twist=4, LeftFront=((0, 0.06, -0.06), (20, 0, 0)))
# 倒下：前膝先跪，再整個伏到地上，頭最後放下
KNEEL = pose((0, -0.18, 0.0), 14, 10, (14, 0, 0), (10, 0, 0), 10, LeftFront=((0, -0.06, -0.3), (90, 0, 0)), RightFront=((0, -0.06, -0.34), (90, 0, 0)))
DOWN = pose((0, -0.68, 0.0), 3, 0, (34, 40, 8), (0, 26, 16), 26, LeftFront=((0.04, -0.08, -0.26), (90, 0, 0)), RightFront=((-0.04, -0.08, -0.3), (90, 0, 0)), LeftHind=((0.1, -0.08, 0.5), (0, 8, 0)), RightHind=((-0.1, -0.08, 0.46), (0, -8, 0)))


#: 拖著腳走：四隻蹄子一隻接一隻落地
STRIDE = Stride(1.25, 1.5, 0.66, 0.1, 0.014, 0.012, 40)
BEAT = {LH: 0.0, L: 0.25, RH: 0.5, R: 0.75}


def plod(phase):
    legs = {}
    for leg, o in BEAT.items():
        z, y, pitch = STRIDE.foot(phase + o)
        legs[leg] = ((0, y, z), (pitch, 0, 0))
    a = 2 * np.pi * phase
    # 每踏一步前腳，頭往下點一次
    nod = 5 * np.cos(2 * a - 2.6)
    return pose((0.012 * np.sin(a), -0.03 - 0.012 * np.cos(2 * a), 0), 1.5 * np.cos(2 * a), 1.2 * np.sin(2 * a), (22 + nod, 2 * np.sin(a), 0), (6 - nod * 0.5, 0, 2 * np.sin(a)), 5 * np.sin(a), 1.8 * np.sin(a), **legs)


def raising(name, top, *way):
    return Clip(name, (0, REST), (0.033, REST), *way, (0.45, top), (0.733, top))


def striking(name, top, hit, after=None, *way):
    return Clip(name, (0, top), (0.033, top), *way, (0.267, hit), (0.4, after or hit), (0.667, REST))


CLIPS = [
    Clip("Idle", (0, REST), (1.4, SWAY), (2.8, REST)),
    raising("Windup", REAR),
    striking("Strike", REAR, STAMP),
    raising("WindupCharge", PAW),
    striking("StrikeCharge", PAW, REACH, SKID, (0.12, GATHER), (0.18, REACH), (0.23, GATHER)),
    raising("WindupKick", COIL),
    striking("StrikeKick", COIL, KICK),
    STRIDE.clip("Walk", plod),
    Clip("Hit", (0, REST), (0.133, FLINCH), (0.25, FLINCH), (0.6, REST)),
    Clip("Fall", (0, FLINCH), (0.3, FLINCH), (0.7, KNEEL), (1.15, DOWN), (1.5, DOWN)),
]


#: 頸圈：斜斜地套在脖子根，下寬上窄
def collar(k):
    a = np.linspace(0, 2 * np.pi, 26, endpoint=False)
    up, mid = np.array([0, 0.8, -0.6]), np.array([0, 1.2, 0.2])
    return mid + np.c_[np.sin(a) * (0.24 - 0.07 * np.cos(a)) * k, a * 0, a * 0] + (np.cos(a) * 0.36 * k)[:, None] * up


#: 原本的前後座標 → 腰縮短之後的
BARREL = ([-1.3, -0.5, 0.1, 1.3], [-1.04, -0.24, 0.1, 1.3])
GEAR = [
    Hoop("collar", "Chest", collar(1.04), 0.078, rgb("#33251a") ** 2.2),
    Hoop("hames", "Chest", collar(1.24) + [0, 0, 0.02], 0.02, rgb("#4a4a48") ** 2.2, 0.55),
]


def lean(glb):
    """原本的身子太長：把腰縮短，其餘不動"""
    at = glb.json["meshes"][0]["primitives"][0]["attributes"]
    pos = glb.read(at["POSITION"])
    unit = (pos[:, 1].max() - pos[:, 1].min()) / 2
    pos[:, 2] = np.interp(pos[:, 2] / unit, *BARREL) * unit
    at["POSITION"] = glb.add(pos, "VEC3", True)


def main(src, out):
    glb = Glb(src)
    lean(glb)
    Riser(glb, JOINTS, REGIONS, BENDS).rise("horse")
    for gear in GEAR:
        gear.hang(glb)
    perform(QuadRig(glb, {}), CLIPS)
    glb.save(out)
    print("OK", out)


if __name__ == "__main__":
    main(*sys.argv[1:])
