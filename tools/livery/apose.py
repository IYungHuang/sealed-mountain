"""雙手微張、站直的人形：骨頭表、分區與握法都從一份尺寸算出來。
新的人形＝一份 APose；衣服多出來的部分（大衣下襬、斗篷）用 extra 補在後面。座標給左手邊，右邊鏡射。"""
from dataclasses import dataclass

import numpy as np

from riser import Chain, Joint
from stance import Hold
from steps import smooth
from swell import Curl

X, Y, Z = (lambda p, i=i: p[:, i] for i in range(3))
DOWN = lambda p: -p[:, 1]
SIDES = (("Left", 1), ("Right", -1))


@dataclass(frozen=True)
class APose:
    #: 臀、腰、胸、頸、頭：(高度, 前後)
    trunk: tuple
    #: 肩、肘、腕、大腿根、膝、踝
    shoulder: tuple
    elbow: tuple
    wrist: tuple
    thigh: tuple
    knee: tuple
    ankle: tuple
    #: 手心：柄從這裡前後穿過
    grip: tuple
    #: 手臂的內緣：高度 → 離中線多遠算手臂
    armpit: tuple
    #: 換骨頭的地方要多軟：腰、膝、肘
    soft: tuple = (0.07, 0.07, 0.05)
    #: 腿從多高開始完全跟著大腿走
    crotch: tuple = (1.02, 0.84)
    FORE = (0, 0, 1)

    def mirror(self, p, s):
        return (s * p[0], p[1], p[2])

    def joints(self):
        names = ("Hips", "Spine", "Chest", "Neck", "Head")
        out = {n: Joint((0, y, z), names[i - 1] if i else None) for i, (n, (y, z)) in enumerate(zip(names, self.trunk))}
        for side, s in SIDES:
            at = lambda p: self.mirror(p, s)
            x, y, z = self.shoulder
            out |= {
                f"{side}Shoulder": Joint(at((x * 0.35, y + 0.01, z)), "Chest"),
                f"{side}UpperArm": Joint(at(self.shoulder), f"{side}Shoulder"),
                f"{side}LowerArm": Joint(at(self.elbow), f"{side}UpperArm"),
                f"Hand{side[0]}": Joint(at(self.wrist), f"{side}LowerArm"),
                f"{side}UpperLeg": Joint(at(self.thigh), "Hips"),
                f"{side}LowerLeg": Joint(at(self.knee), f"{side}UpperLeg"),
                f"{side}Foot": Joint(at(self.ankle), f"{side}LowerLeg"),
            }
        return out

    def arm(self, s):
        """手臂 0～1"""
        ys, xs = zip(*self.armpit)

        def where(p):
            edge = np.interp(Y(p), ys, xs)
            return smooth(edge - 0.028, edge + 0.028, s * X(p))

        return where

    def arms(self, p):
        return np.maximum(self.arm(1)(p), self.arm(-1)(p))

    def regions(self):
        waist, knee, elbow = self.soft
        ys = [y for y, _ in self.trunk]
        out = [Chain(["Hips", "Spine", "Chest", "Neck", "Head"], [(ys[1], waist), (ys[2], waist), (ys[3], 0.03), (ys[4], 0.025)], Y)]
        for side, s in SIDES:
            arm = self.arm(s)
            leg = lambda p, s=s, arm=arm: smooth(0.0, 0.03, s * X(p)) * smooth(*self.crotch, Y(p)) * (1 - arm(p))
            out.append(Chain([f"{side}{n}" for n in ("UpperLeg", "LowerLeg", "Foot")], [(-self.knee[1], knee), (-self.ankle[1], 0.03)], DOWN, leg))
            out.append(self.limb(side, s, elbow, arm))
        return out

    def limb(self, side, s, elbow, arm):
        return Chain([f"{side}UpperArm", f"{side}LowerArm", f"Hand{side[0]}"], [(-self.elbow[1], elbow), (-self.wrist[1], 0.025)], DOWN, arm)

    def fist(self, below, beyond, at, angle):
        """手指握攏。below：這個高度以下是手指；beyond：離中線多遠以外；at：指節 (x, y)"""
        return [
            Curl(lambda p, s=s: smooth(below + 0.018, below - 0.018, Y(p)) * smooth(beyond - 0.008, beyond + 0.008, s * X(p)), (s * at[0], at[1], self.grip[2]), (0, 0, 1), -s * angle)
            for _, s in SIDES
        ]

    def holds(self, roll=130):
        return {side: Hold(f"Hand{side[0]}", self.mirror(self.grip, s), self.FORE, roll) for side, s in SIDES}


class Spread(APose):
    """手臂斜斜張開的人形：手肘與手腕要沿著手臂切，不能照高度切"""

    def limb(self, side, s, elbow, arm):
        at = [np.array(self.mirror(p, s), "f8") for p in (self.shoulder, self.elbow, self.wrist)]
        long = [np.linalg.norm(b - a) for a, b in zip(at, at[1:])]

        def along(p):
            """從肩膀往手走了多遠；手肘前後各照自己那一節量"""
            upper, fore = ((p - a) @ (b - a) / n for a, b, n in zip(at, at[1:], long))
            return np.where(fore > 0, long[0] + fore, np.minimum(upper, long[0]))

        return Chain([f"{side}UpperArm", f"{side}LowerArm", f"Hand{side[0]}"], [(long[0], elbow), (sum(long), 0.025)], along, arm)
