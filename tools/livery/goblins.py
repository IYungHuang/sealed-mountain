"""舊地城的哥布林：住在牆縫裡的窮鄰居，身上全是撿來、改小的城裡東西。
小的一副身體給兩個角色：拾荒鬼（門閂鉤、油罐）與弩手（鍋盔、弩）；大的是鏈主，拿吊架的配重石當鏈頭。
座標直接用公尺（小的 1.25、鏈主 1.48），進遊戲再放大。

python3 tools/livery/goblins.py <來源資料夾> assets/models [scrapper bolter chief]"""
import subprocess
import sys
from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np

from apose import APose, X, Y, Z
from gear import Borrowed, Cut, Glazed
from glb import Glb
from retarget_bosses import BACKHAND, CHOP, CLEAVE, SLASH, SLASH_LEFT, THROW, THRUST, blow, flinch, idle
from retarget_heroes import HeroClipRefiner
from riser import Chain, Riser
from stance import Clip, Hold, Pose, Reach, Rig, Stand, Stride, haft, perform, turn, walking
from steps import rgb, smooth
from swell import Dye

MODELS = Path(__file__).resolve().parents[2] / "assets" / "models"
ALL = lambda p: np.ones(len(p))


@dataclass(frozen=True)
class Goblin(APose):
    """頭大、耳朵往兩旁張開、圍裙前後兩片。chin：y + slant·z 過了這條線就是頭；apron：(下擺, 腰)"""

    chin: tuple = (0.97, 1.0)
    slant: float = 0.3
    apron: tuple = (0.36, 0.62)
    #: 離腿中心多遠算圍裙：(腿的 x, 腿的 z, 半寬, 半深)
    leg: tuple = (0.11, -0.05, 0.09, 0.085)

    def flap(self, p):
        """圍裙的前後兩片"""
        x, z, a, b = self.leg
        off = ((abs(X(p)) - x) / a) ** 2 + ((Z(p) - z) / b) ** 2
        return smooth(self.apron[0] - 0.03, self.apron[0], Y(p)) * smooth(0.9, 1.15, off) * (1 - self.arms(p))

    def regions(self):
        low, waist = self.apron
        return [
            *super().regions(),
            Chain(["Hips"], [], Y, lambda p: self.flap(p) * smooth(waist + 0.05, waist - 0.02, Y(p))),
            # 布跟著腿走，但走得比腿少
            Chain(["RightUpperLeg", "LeftUpperLeg"], [(0, 0.09)], X, lambda p: self.flap(p) * smooth(waist, low, Y(p)) * 0.8),
            Chain(["Head"], [], Y, lambda p: smooth(*self.chin, Y(p) + self.slant * Z(p))),
        ]


SMALL = Goblin(
    trunk=((0.5, -0.05), (0.64, -0.05), (0.77, -0.055), (0.95, -0.045), (1.0, -0.015)),
    shoulder=(0.15, 0.9, -0.06),
    elbow=(0.25, 0.72, -0.075),
    wrist=(0.33, 0.55, -0.035),
    thigh=(0.1, 0.47, -0.055),
    knee=(0.115, 0.285, -0.055),
    ankle=(0.115, 0.09, -0.09),
    grip=(0.335, 0.45, 0.0),
    armpit=((0.36, 0.28), (0.52, 0.25), (0.6, 0.238), (0.65, 0.21), (0.7, 0.18), (0.76, 0.182), (0.8, 0.17), (0.84, 0.158), (0.88, 0.142), (0.96, 0.13), (0.985, 0.2), (1.0, 0.6)),
    soft=(0.05, 0.04, 0.035),
    crotch=(0.52, 0.4),
)
BIG = Goblin(
    trunk=((0.58, 0.0), (0.74, 0.0), (0.9, 0.0), (1.1, -0.03), (1.17, 0.01)),
    shoulder=(0.25, 1.03, -0.03),
    elbow=(0.36, 0.82, -0.01),
    wrist=(0.43, 0.665, 0.055),
    thigh=(0.15, 0.56, -0.02),
    knee=(0.165, 0.33, -0.045),
    ankle=(0.175, 0.12, -0.09),
    grip=(0.425, 0.55, 0.085),
    armpit=((0.46, 0.345), (0.54, 0.31), (0.65, 0.3), (0.72, 0.28), (0.76, 0.258), (0.83, 0.246), (0.9, 0.235), (0.95, 0.222), (1.0, 0.215), (1.06, 0.21), (1.2, 0.2), (1.23, 0.3), (1.25, 0.7)),
    soft=(0.06, 0.05, 0.04),
    crotch=(0.62, 0.46),
    chin=(1.15, 1.19),
    slant=0.5,
    apron=(0.32, 0.72),
    leg=(0.165, -0.05, 0.12, 0.13),
)

#: 小個子的手指彎攏，繞著前後向的柄
CLOSED = tuple(SMALL.fist(0.445, 0.28, (0.352, 0.45), 68))

# 生成時的皮膚偏粉、布偏黃：往灰褐壓一點，讓他像不見天日的人
GRIME = Dye(ALL, rgb("#6f665a"), keep=0.8, rough=0.88, gain=0.92, dust=(rgb("#8f897c"), 0.18))


# ── 裝備 ──
#: 長東西：原本朝上的一端朝前，鉤尖朝下
AHEAD = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]])


def pole(src):
    return Borrowed("hook", "HandR", src / "WoodenHookPole_v1_single_atlas.glb", (0, 0.62, -0.03), SMALL.mirror(SMALL.grip, -1), AHEAD, 0.47)


def pot(_):
    """抓著罐頸，罐身垂在拳頭下面；跟玩家丟的是同一種油罐"""
    lie = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]])
    return Glazed("pot", "HandL", MODELS / "flasks.glb", SMALL.grip, lie, 0.72, item="oil")


#: 弩托斜斜地順著前臂，不是跟前臂垂直：瞄的時候手腕才不用硬折
STOCK = np.radians(55)


def crossbow(src):
    down = np.array([[1, 0, 0], [0, np.cos(STOCK), -np.sin(STOCK)], [0, np.sin(STOCK), np.cos(STOCK)]])
    return Borrowed("bow", "HandR", src / "HandCrossbow_v1_single_atlas.glb", (0, 1.08, -1.25), SMALL.mirror(SMALL.grip, -1), down, 0.092, (0.8, 0.8, 0.8))


def cradled():
    """右手順著弩身；左手從下面托著"""
    rest = lambda a: (0, -np.sin(a), np.cos(a))
    return {side: Hold(f"Hand{side[0]}", SMALL.mirror(SMALL.grip, s), rest(a), 130) for side, s, a in (("Left", 1, STOCK * 0.4), ("Right", -1, STOCK))}


def helmet(src):
    """倒扣的鍋子。鍋緣四角各有一個口，斜對的兩個正好給兩隻耳朵；先把斜的鍋緣擺平再轉過去，鍋柄落在腦後"""
    # 兩側垂下來的內襯轉過去會擋在臉前
    lining = lambda p: ~((p[:, 1] < np.interp(abs(np.degrees(np.arctan2(X(p), Z(p)))), [40, 48, 60, 82, 100], [0, 0.5, 0.46, 0.42, 0])))
    return Cut("helm", "Head", src / "PotHelmet_v1_single_atlas.glb", None, lining, (0.08, 0.36, 0.03), (0, 1.105, 0.02), turn(-13) @ turn(0, -51) @ turn(15), 0.148, (0.86, 0.82, 0.76))


#: 鏈頭的中心：平常放在右腳外側的地上
WEIGHT = np.array([-0.5, 0.16, 0.12])


def weight(part, material):
    """吊架底下的配重石：石頭與外面的鐵箍、掛環各一塊"""
    far = lambda p: (p[:, 1] < -1.8) & (abs(p[:, 0]) < 0.3)

    def build(src):
        return Cut(part, "Weight", src / "prop_pulley_hoist.glb", material, far, (0.0, -2.12, 0.0), WEIGHT, scale=0.72)

    return build


# ── 動作 ──
class Troupe:
    """一種體型的站姿與出招節奏。姿勢寫法跟其他人形一樣：手到哪、兵器指哪"""

    def __init__(self, feet, right, left):
        self.feet, self.right, self.left = feet, right, left

    def pose(self, hips, spine, chest, head, arms, **legs):
        trunk = {"Hips": spine, "Spine": spine, "Chest": chest, "Neck": tuple(v * 0.4 for v in head), "Head": tuple(v * 0.6 for v in head)}
        return Pose(trunk, arms, hips, {**self.feet, **{k: Stand(*v) for k, v in legs.items()}})

    def each(self, right, way, left, lway, er=None, el=None):
        return {"Right": Reach(right, er or self.right, way), "Left": Reach(left, el or self.left, lway)}

    def both(self, right, way, span, er=None, el=None):
        return haft(right, er or self.right, way, -span, el or self.left)


def raising(name, still, top, *way):
    return Clip(name, (0, still), (0.033, still), *way, (0.45, top), (0.733, top))


def striking(name, top, hit, end, *after):
    return Clip(name, (0, top), (0.033, top), (0.267, hit), (0.38, hit), *after, (0.667, end))


def basics(still, flinched, *fall):
    return [
        Clip("Hit", (0, still), (0.133, flinched), (0.25, flinched), (0.6, still)),
        Clip("Fall", (0, flinched), (0.25, flinched), *fall),
    ]


S = Troupe({"Left": Stand((0.15, 0.09, 0.07), (0.3, 0, 1), (0, 16, 0)), "Right": Stand((-0.14, 0.09, -0.15), (-0.35, 0, 1), (0, -24, 0))}, (-0.42, 0.7, -0.25), (0.45, 0.72, -0.2))
B = Troupe({"Left": Stand((0.21, 0.12, 0.08), (0.3, 0, 1), (0, 16, 0)), "Right": Stand((-0.21, 0.12, -0.18), (-0.35, 0, 1), (0, -24, 0))}, (-0.65, 0.8, -0.25), (0.65, 0.8, -0.2))

KNEES = dict(Left=((0.14, 0.09, 0.1), (0.25, 0, 1), (0, 10, 0)), Right=((-0.12, 0.12, -0.25), (-0.1, -0.6, 1), (62, -8, 0)))


def scrapper():
    """撿東西的：縮著脖子、腳步碎、鉤子舉在身前試探；左手提著一罐油"""
    down = (0.05, 1, 0.05)
    held = (0.27, 0.56, 0.1)
    still = S.pose((0, -0.055, 0.0), (7, 4, 0), (12, 6, 0), (-16, -8, 4), S.each((-0.24, 0.62, 0.17), (0.2, 0.62, 0.75), held, down))
    sniff = S.pose((0.012, -0.075, 0.015), (9, -3, 1), (15, -6, 2), (-20, 16, -5), S.each((-0.23, 0.6, 0.19), (0.24, 0.56, 0.78), (0.27, 0.545, 0.09), down))
    # 撲：先整個人縮成一團，鉤子舉過頭；撲下去時鉤尖朝地
    coil = S.pose((0, -0.15, -0.05), (14, -10, 0), (6, -18, 0), (-14, 22, 0), S.each((-0.2, 1.16, -0.1), (0.1, 0.55, -0.83), (0.3, 0.62, 0.12), (0.15, 0.95, 0.25), (-0.5, 1.0, 0.0)))
    rake = S.pose((0, -0.13, 0.08), (20, 8, 0), (24, 16, 0), (-32, -16, 0), S.each((-0.06, 0.52, 0.42), (0.05, -0.42, 0.9), (0.33, 0.6, -0.12), (0.2, 0.9, -0.3), (-0.4, 0.6, 0.1)), Left=((0.15, 0.09, 0.17), (0.2, 0, 1), (0, 8, 0)))
    # 丟：左手把罐子掄到腦後
    cock = S.pose((0, -0.07, -0.05), (0, 16, 0), (-8, 28, -4), (4, -36, 0), S.each((-0.25, 0.68, 0.24), (0.1, 0.5, 0.85), (0.24, 1.12, -0.17), (0.0, 0.75, -0.66), None, (0.55, 0.95, -0.1)))
    fling = S.pose((0, -0.08, 0.06), (9, -8, 0), (11, -14, 0), (-14, 18, 0), S.each((-0.31, 0.62, -0.08), (-0.1, 0.4, 0.9), (0.1, 0.92, 0.38), (0.0, 0.75, 0.66), None, (0.42, 0.8, 0.2)))
    # 拉水閘：鉤子勾住繩子，整個人掛上去往下扯
    hitch = S.pose((0, 0.0, 0.03), (-2, 0, 0), (-6, 0, 0), (-20, 0, 0), S.each((-0.1, 1.24, 0.17), (0.05, 0.9, 0.42), (0.27, 0.62, 0.06), down, (-0.4, 1.05, 0.1)))
    yank = S.pose((0, -0.19, -0.1), (10, -6, 0), (14, -8, 0), (-16, 6, 0), S.each((-0.12, 0.66, 0.27), (0.05, 0.86, 0.5), (0.3, 0.5, 0.05), down))
    ouch = S.pose((0, -0.05, -0.08), (-8, 8, 4), (-12, 12, 6), (-6, -12, 8), S.each((-0.32, 0.7, 0.06), (-0.2, 0.5, 0.84), (0.34, 0.62, 0.0), down))
    # 倒下：跪坐、抱頭縮起來。他本來就沒想打
    sag = S.pose((0, -0.2, -0.03), (14, 0, 0), (18, 4, 0), (10, -6, 0), S.each((-0.24, 0.46, 0.2), (0.3, -0.35, 0.88), (0.24, 0.5, 0.16), (0.1, 0.95, 0.2)), **KNEES)
    curl = S.pose((0, -0.26, -0.06), (24, 0, 0), (30, 4, 0), (26, -8, 4), S.each((-0.23, 0.3, 0.25), (0.45, -0.1, 0.88), (0.2, 0.34, 0.24), (0.0, 0.9, 0.4)), **KNEES)
    return still, [
        Clip("Idle", (0, still), (0.9, sniff), (1.4, sniff), (2.4, still)),
        raising("Windup", still, coil),
        striking("Strike", coil, rake, still),
        raising("WindupPot", still, cock),
        striking("StrikePot", cock, fling, still),
        raising("WindupTug", still, hitch),
        striking("StrikeTug", hitch, yank, still),
        walking("Walk", still, Stride(1.1, 0.42, 0.42, 0.085, 0.022, 0.02, 26), 9, 9),
        *basics(still, ouch, (0.65, sag), (1.05, curl), (1.5, curl)),
    ]


def bolter():
    """守著遠處的：弩抱在胸前，瞄的時候整張臉貼上去"""
    span = 0.19
    under, wing = (0.3, 0.55, 0.15), (-0.42, 0.68, -0.12)

    def hold(at, way, er=wing, el=under):
        arms = S.both(at, way, span, er, el)
        x, y, z = arms["Left"].hand
        return {**arms, "Left": replace(arms["Left"], hand=(x, y - 0.045, z))}

    still = S.pose((0, -0.04, 0), (4, -8, 0), (6, -10, 0), (-8, 16, 0), hold((-0.13, 0.62, 0.15), (0.35, 0.12, 0.93)))
    shift = S.pose((0.012, -0.055, 0), (6, -4, 1), (8, -6, 1), (-10, -8, -3), hold((-0.12, 0.605, 0.155), (0.38, 0.06, 0.92)))
    aim = S.pose((0, -0.06, -0.03), (4, -14, 0), (4, -16, 0), (4, 28, 7), hold((-0.12, 0.88, 0.14), (0.04, 0.0, 1.0), (-0.42, 0.74, -0.05), (0.24, 0.62, 0.2)))
    kick = S.pose((0, -0.05, -0.08), (-4, -14, 0), (-9, -18, 0), (2, 30, 6), hold((-0.13, 0.91, 0.09), (0.02, 0.2, 0.98), (-0.42, 0.74, -0.08), (0.24, 0.64, 0.16)))
    # 被貼身：整把弩橫著掃出去
    load = S.pose((0, -0.09, -0.05), (6, -24, 0), (4, -34, 0), (-6, 44, 0), hold((-0.27, 0.72, 0.04), (-0.62, 0.25, 0.74), (-0.42, 0.75, -0.3), (0.2, 0.6, 0.35)))
    bash = S.pose((0, -0.1, 0.06), (10, 16, 0), (10, 30, 0), (-12, -34, 0), hold((-0.02, 0.72, 0.33), (0.85, 0.05, 0.52), (-0.35, 0.65, 0.2), (0.45, 0.6, 0.1)))
    ouch = S.pose((0, -0.05, -0.08), (-8, 6, 4), (-12, 8, 6), (-6, -8, 8), hold((-0.15, 0.68, 0.12), (0.4, 0.3, 0.86)))
    sag = S.pose((0, -0.2, -0.03), (14, 0, 0), (16, 0, 0), (10, 0, 0), hold((-0.12, 0.42, 0.2), (0.4, -0.1, 0.9)), **KNEES)
    # 倒下：把弩抱在懷裡
    hug = S.pose((0, -0.26, -0.06), (22, 0, 0), (28, 0, 0), (24, 6, 6), hold((-0.12, 0.33, 0.19), (0.75, 0.16, 0.64)), **KNEES)
    return still, [
        Clip("Idle", (0, still), (1.2, shift), (1.7, shift), (3.0, still)),
        raising("Windup", still, aim),
        Clip("Strike", (0, aim), (0.255, aim), (0.31, kick), (0.44, aim), (0.667, still)),
        raising("WindupButt", still, load),
        striking("StrikeButt", load, bash, still),
        walking("Walk", still, Stride(1.0, 0.5, 0.48, 0.07, 0.018, 0.02, 24), 7, 5),
        *basics(still, ouch, (0.65, sag), (1.05, hug), (1.5, hug)),
    ]


def chief():
    """鏈主：右手控鏈頭，左手收著鏈子。每一下都用整個身體甩，不是用手"""
    out_r, out_l = (-0.8, 1.1, 0.0), (0.7, 0.85, 0.1)
    grip = lambda r, rway, l, lway=(0.3, 0.1, 0.95), er=None, el=None: B.each(r, rway, l, lway, er, el)
    still = B.pose((0, -0.05, 0), (3, -4, 0), (6, -6, 0), (-6, 10, 0), grip((-0.45, 0.66, 0.2), (0.0, -0.35, 0.94), (0.3, 0.74, 0.32), (-0.6, 0.0, 0.8)))
    heave = B.pose((-0.012, -0.065, 0.01), (5, -2, 1), (8, -3, 1), (-8, -10, -2), grip((-0.45, 0.64, 0.21), (0.0, -0.38, 0.92), (0.3, 0.71, 0.33), (-0.6, 0.0, 0.8)))
    # 半血以後：身子壓低，兩手都繃著鏈子
    wild = B.pose((0, -0.1, 0.02), (9, -8, 0), (13, -10, 0), (-20, 16, 0), grip((-0.48, 0.74, 0.18), (0.0, -0.1, 0.99), (0.36, 0.82, 0.3), (-0.6, 0.1, 0.8)))
    pant = B.pose((0.01, -0.13, 0.03), (12, -6, 1), (17, -8, 1), (-24, 13, -2), grip((-0.48, 0.71, 0.2), (0.0, -0.15, 0.98), (0.36, 0.78, 0.32), (-0.6, 0.1, 0.8)))
    # 砸：兩手把鏈頭掄過頭頂，整個人壓下去
    lift = B.pose((0, -0.04, -0.07), (-7, -6, 0), (-13, -8, 0), (4, 10, 0), grip((-0.17, 1.44, 0.0), (0.05, 0.75, -0.66), (0.1, 1.32, 0.12), (-0.4, 0.6, -0.5), (-0.7, 1.25, 0.0), (0.65, 1.2, 0.05)))
    crash = B.pose((0, -0.18, 0.11), (18, 4, 0), (24, 6, 0), (-28, -6, 0), grip((-0.13, 0.58, 0.5), (0.05, -0.5, 0.86), (0.12, 0.66, 0.42), (-0.3, -0.3, 0.9), (-0.6, 0.65, 0.2), (0.6, 0.7, 0.2)), Left=((0.23, 0.12, 0.2), (0.25, 0, 1), (0, 10, 0)))
    # 甩：鏈頭繞著他轉，身子往反方向靠
    wind = B.pose((-0.03, -0.1, -0.02), (4, -26, 3), (2, -38, 4), (-4, 50, -4), grip((-0.5, 1.12, -0.18), (-0.7, 0.3, -0.6), (0.18, 0.9, 0.36), (-0.7, 0.1, 0.7), out_r, out_l))
    sweep = B.pose((0.03, -0.14, 0.03), (8, 22, -3), (8, 38, -4), (-8, -46, 4), grip((0.02, 0.98, 0.52), (0.75, -0.05, 0.66), (0.42, 0.85, 0.1), (-0.3, 0.1, 0.95), (-0.5, 1.0, 0.45), out_l))
    past = B.pose((0.04, -0.13, 0.0), (6, 34, -3), (6, 50, -4), (-6, -60, 4), grip((0.26, 1.02, 0.42), (0.95, 0.05, -0.1), (0.46, 0.8, -0.05), (0.0, 0.1, 0.99), (-0.3, 0.95, 0.5), (0.7, 0.8, -0.3)))
    # 拖：側身甩出去，扣住之後往後坐
    cast = B.pose((-0.03, -0.09, -0.08), (-2, -30, 2), (-6, -40, 3), (0, 58, 0), grip((-0.54, 1.12, -0.2), (-0.5, 0.35, -0.75), (0.28, 0.98, 0.36), (-0.5, 0.1, 0.85), out_r, out_l))
    throw = B.pose((0.02, -0.12, 0.1), (12, 14, 0), (12, 26, 0), (-14, -34, 0), grip((-0.08, 1.02, 0.55), (0.05, 0.05, 1.0), (0.32, 0.72, 0.2), (-0.4, 0.0, 0.9), (-0.55, 0.95, 0.3), out_l))
    drag = B.pose((0.0, -0.2, -0.16), (-12, -8, 0), (-16, -14, 0), (12, 18, 0), grip((-0.34, 0.8, 0.26), (0.08, 0.05, 1.0), (0.0, 0.84, 0.42), (0.0, 0.05, 1.0), (-0.65, 0.75, -0.2), (0.5, 0.7, 0.1)), Left=((0.23, 0.12, 0.2), (0.25, 0, 1), (-12, 10, 0)))
    ouch = B.pose((0.02, -0.07, -0.1), (-6, 8, 3), (-9, 12, 5), (-4, -14, 6), grip((-0.5, 0.74, 0.08), (-0.1, -0.3, 0.94), (0.44, 0.86, 0.12), (0.1, 0.2, 0.97)))
    # 倒下：先單膝撐著，再慢慢坐下去，手垂著，鏈子鬆開
    legs = dict(Left=((0.22, 0.12, 0.16), (0.25, 0, 1), (0, 12, 0)), Right=((-0.19, 0.15, -0.3), (-0.1, -0.6, 1), (62, -8, 0)))
    kneel = B.pose((0, -0.24, -0.03), (10, 0, 0), (14, 0, 0), (4, 0, 2), grip((-0.38, 0.46, 0.28), (0.1, -0.4, 0.9), (0.3, 0.62, 0.3), (-0.2, -0.3, 0.93)), **legs)
    done = B.pose((0, -0.3, -0.06), (14, 0, 0), (20, 0, 2), (24, 0, 6), grip((-0.38, 0.3, 0.26), (0.1, -0.3, 0.94), (0.3, 0.44, 0.3), (-0.2, -0.4, 0.9)), **legs)
    return still, [
        Clip("Idle", (0, still), (1.4, heave), (2.8, still)),
        Clip("IdleWild", (0, wild), (0.8, pant), (1.6, wild)),
        raising("Windup", still, lift),
        striking("Strike", lift, crash, still),
        raising("WindupWhirl", still, wind),
        Clip("StrikeWhirl", (0, wind), (0.033, wind), (0.267, sweep), (0.42, past), (0.667, past)),
        raising("WindupWhirlOn", past, wind),
        Clip("StrikeWhirlOn", (0, wind), (0.033, wind), (0.267, sweep), (0.42, past), (0.667, still)),
        raising("WindupHaul", still, cast),
        Clip("StrikeHaul", (0, cast), (0.033, cast), (0.267, throw), (0.33, throw), (0.5, drag), (0.667, drag)),
        walking("Walk", still, Stride(1.15, 0.95, 0.6, 0.08, 0.026, 0.045, 24), 8, 5),
        *basics(still, ouch, (0.7, kneel), (1.15, done), (1.5, done)),
    ]


@dataclass(frozen=True)
class Role:
    """一個角色：用哪副身體、帶什麼、怎麼動、疊哪些真人的重心起伏。loose：[(骨頭, 掛在誰底下, 位置)]"""

    file: str
    source: str
    body: Goblin
    gear: tuple
    moves: object
    layers: tuple
    loose: tuple = ()
    #: 兩隻手怎麼握；沒寫的是握拳夾著前後向的柄
    holds: object = None
    #: 手指怎麼彎攏；原始模型的手是攤開的
    fists: tuple = ()
    #: 身體與每件裝備各留幾個三角面，0 是照舊
    keep: tuple = ()

    def build(self, src, out):
        path = str(Path(out) / self.file)
        glb = Glb(str(src / f"{self.source}_v1_single_atlas.glb"))
        Riser(glb, self.body.joints(), self.body.regions(), [*self.fists, GRIME], fitted=True, blend=8).rise(self.file[:-4])
        for bone, up, at in self.loose:
            glb.add_bone(bone, up, at)
        for make in self.gear:
            make(src).hang(glb)
        _, clips = self.moves()
        perform(Rig(glb, (self.holds or self.body.holds)(), bend=64, ease=0.05), clips)
        glb.save(path)
        self.breathe(path)
        thin = Path(__file__).with_name("thin.mjs")
        subprocess.run(["node", str(thin), path, path, ",".join(map(str, self.keep))], check=True)
        print("OK", path)

    def breathe(self, path):
        first = HeroClipRefiner(path)
        clips = {a["name"]: a for a in first.glb.json["animations"]}
        done = {}
        for spec in self.layers:
            clock, hips, turns, _ = first.refine_above(clips[spec.name], spec)
            done[spec.name] = (clock, hips, {first.nodes[i]["name"]: rows for i, rows in turns.items()})
        HeroClipRefiner(path).apply_overrides(done, path)


ROLES = {
    "scrapper": Role(
        "foe_scrapper.glb", "GoblinApprentice", SMALL, (pole, pot), scrapper,
        (idle("Idle", "UAL2:Idle_Lantern_Loop", 0.5), *blow("", CHOP, 0.6), flinch()),
        keep=(16000, 2400, 1800),
    ),
    "bolter": Role(
        "foe_bolter.glb", "GoblinApprentice", SMALL, (crossbow, helmet), bolter,
        (idle("Idle", "UAL1:Sword_Idle", 0.4), *blow("Butt", SLASH, 0.5), flinch()),
        holds=cradled,
        fists=CLOSED,
        keep=(15000, 3600, 3000),
    ),
    "chief": Role(
        "foe_chief.glb", "GoblinSmith", BIG, (weight("stone", "mat_limestone"), weight("irons", "mat_wrought")), chief,
        (idle("Idle", "UAL1:Sword_Idle", 0.5), idle("IdleWild", "UAL2:Zombie_Idle_Loop", 0.4), *blow("", CHOP, 0.6), *blow("Whirl", CLEAVE, 0.4), *blow("Haul", THROW, 0.4), flinch("UAL1:Hit_Head", 0.43)),
        loose=(("Weight", "Hips", WEIGHT),),
        keep=(24000, 0, 0),
    ),
}

if __name__ == "__main__":
    src, out, *names = sys.argv[1:]
    for name in names or ROLES:
        ROLES[name].build(Path(src), out)
