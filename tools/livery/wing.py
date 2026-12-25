"""有翅膀的身體：骨架跟四足一樣從臀部往前累加，兩翼從胸口往左右展開，每翼至少肩、肘、腕、翼尖四節，另加翼膜骨頭。
新的飛獸：照自己的模型寫一份 joints()，動作用 Pose，翅膀的名字是 Left / Right（WingBend），腿也是 Left / Right。"""
from dataclasses import dataclass, field

import numpy as np

from riser import Chain, Joint
from stance import Pose, Rig, Stand, quat, turn
from steps import smooth

SIDES = ("Left", "Right")
WING_PARTS = ("WingShoulder", "WingElbow", "WingWrist", "WingTip", "WingMembrane")
LEG_PARTS = ("UpperLeg", "LowerLeg", "Foot", "Talon")


def _mirror(ang):
    """鏡像左右翼的角度：(pitch, yaw, roll) → (pitch, -yaw, -roll)"""
    p, y, r = ang
    return (p, -y, -r)


@dataclass(frozen=True)
class WingBend:
    """一隻翅膀各節的局部旋轉角度（度，pitch/yaw/roll）：肩 → 肘 → 腕 → 翼尖，以及掛在肘下的翼膜／後緣飛羽。"""

    shoulder: tuple = (0, 0, 0)
    elbow: tuple = (0, 0, 0)
    wrist: tuple = (0, 0, 0)
    tip: tuple = (0, 0, 0)
    membrane: tuple = (0, 0, 0)

    def mirrored(self):
        return WingBend(
            _mirror(self.shoulder),
            _mirror(self.elbow),
            _mirror(self.wrist),
            _mirror(self.tip),
            _mirror(self.membrane),
        )


def wing_pair(shoulder=(0, 0, 0), elbow=(0, 0, 0), wrist=(0, 0, 0), tip=(0, 0, 0), membrane=(0, 0, 0)):
    """給左翼的角度，自動左右對稱產生兩翼的 WingBend。"""
    left = WingBend(shoulder, elbow, wrist, tip, membrane)
    return {"Left": left, "Right": left.mirrored()}


@dataclass(frozen=True)
class TalonStand(Stand):
    """帶爪子張合角度的腳部站姿：talon 是 (pitch, yaw, roll) 度。"""

    talon: tuple = (0, 0, 0)


def flap(shoulder=(0, 0, 0), elbow=(0, 0, 0), wrist=(0, 0, 0), tip=(0, 0, 0), membrane=(0, 0, 0)):
    """以直覺方向指定雙翼：(前緣俯仰 pitch, 向後收 back, 向上抬 up)。
    stance.turn 中左翼(+X)：yaw>0 是往後(-Z)收、roll>0 是往上(+Y)抬。"""
    return wing_pair(shoulder, elbow, wrist, tip, membrane)


def pose_pitched(
    talons,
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
    """帶整體俯仰/偏航/滾轉（寫在 Hips）的飛獸姿勢。tail：(tail1 pitch, tail2 pitch)。"""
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
        legs=legs if legs is not None else talons.legs(),
    )


class WingRig(Rig):
    """翼獸骨架：脊椎含頭頸尾（子類別可覆寫 SPINE），兩翼由 Chest 分出，兩腿用兩節 IK 解算並可額外彎爪子。"""

    SPINE = ("Hips", "Spine", "Chest", "Neck", "Head", "Tail1", "Tail2")

    def solve(self, pose, label=""):
        """→ (骨頭名 → 本地四元數, Hips 的本地位置)"""
        spin, where = {}, {}
        for name in self.SPINE:
            if name not in self.node:
                continue
            above = self.up[name] if self.up[name] in spin else None
            base = spin[above] if above else np.eye(3)
            spin[name] = base @ turn(*pose.trunk.get(name, (0, 0, 0)))
            where[name] = (
                self.spot(name) + pose.hips
                if above is None
                else where[above] + base @ (self.spot(name) - self.spot(above))
            )
        for side in SIDES:
            bend = pose.arms.get(side)
            if bend is None:
                bend = WingBend()
            self.wing(side, bend, spin)
        for side, stand in pose.legs.items():
            self.leg(side, stand, spin, where)
            talon_bone = f"{side}Talon"
            if talon_bone in self.node:
                ang = stand.talon if isinstance(stand, TalonStand) else pose.trunk.get(talon_bone, (0, 0, 0))
                spin[talon_bone] = spin[f"{side}Foot"] @ turn(*ang)
        out = {}
        for name, d in spin.items():
            above = self.up[name]
            world = (
                lambda n: spin[n] @ self.rest[n][:3, :3]
                if n in spin
                else self.rest[n][:3, :3]
                if n in self.rest
                else np.eye(3)
            )
            out[name] = quat(world(above).T @ world(name))
        return out, where["Hips"]

    def wing(self, side, bend, spin):
        """沿著 肩 → 肘 → 腕 → 翼尖 累加旋轉；若有翼膜骨頭，從肘分出。"""
        chain = [
            ("WingShoulder", bend.shoulder, "Chest"),
            ("WingElbow", bend.elbow, f"{side}WingShoulder"),
            ("WingWrist", bend.wrist, f"{side}WingElbow"),
            ("WingTip", bend.tip, f"{side}WingWrist"),
            ("WingMembrane", bend.membrane, f"{side}WingElbow"),
        ]
        for part, ang, parent in chain:
            bone = f"{side}{part}"
            if bone not in self.node:
                continue
            spin[bone] = spin[parent] @ turn(*ang)


def wing_joints(root, shoulder, elbow, wrist, tip, membrane=None):
    """左右對稱的翅膀骨頭；座標給左邊（+X）。membrane：後緣翼膜／飛羽骨頭，掛在肘下。"""
    out = {}
    for side, s in (("Left", 1), ("Right", -1)):
        pt = lambda p: (s * p[0], p[1], p[2])
        out[f"{side}WingShoulder"] = Joint(pt(shoulder), root)
        out[f"{side}WingElbow"] = Joint(pt(elbow), f"{side}WingShoulder")
        out[f"{side}WingWrist"] = Joint(pt(wrist), f"{side}WingElbow")
        out[f"{side}WingTip"] = Joint(pt(tip), f"{side}WingWrist")
        if membrane is not None:
            out[f"{side}WingMembrane"] = Joint(pt(membrane), f"{side}WingElbow")
    return out


def leg_joints(root, upper, lower, foot, talon=None):
    """左右對稱的腿與爪骨頭；座標給左邊（+X）。"""
    out = {}
    for side, s in (("Left", 1), ("Right", -1)):
        pt = lambda p: (s * p[0], p[1], p[2])
        out[f"{side}UpperLeg"] = Joint(pt(upper), root)
        out[f"{side}LowerLeg"] = Joint(pt(lower), f"{side}UpperLeg")
        out[f"{side}Foot"] = Joint(pt(foot), f"{side}LowerLeg")
        if talon is not None:
            out[f"{side}Talon"] = Joint(pt(talon), f"{side}Foot")
    return out


def wing_region(side, joints, where, soft=(0.12, 0.14, 0.1), membrane_where=None):
    """一隻翅膀的權重分區（假設原模型雙翼沿 ±X 展開）：沿著 |X| 在肘、腕、翼尖之間平滑切換；若有 membrane_where 則額外疊加翼膜區。"""
    elbow_x = abs(joints[f"{side}WingElbow"].at[0])
    wrist_x = abs(joints[f"{side}WingWrist"].at[0])
    tip_x = abs(joints[f"{side}WingTip"].at[0])
    bones = [f"{side}{p}" for p in ("WingShoulder", "WingElbow", "WingWrist", "WingTip")]
    cuts = [(elbow_x, soft[0]), (wrist_x, soft[1]), (tip_x * 0.88, soft[2])]
    regions = [Chain(bones, cuts, lambda p: np.abs(p[:, 0]), where)]
    mem_bone = f"{side}WingMembrane"
    if membrane_where is not None and mem_bone in joints:
        regions.append(Chain([mem_bone], [], lambda p: np.abs(p[:, 0]), membrane_where))
    return regions


def leg_region(side, joints, where, soft=(0.06, 0.04, 0.025)):
    """一條腿的權重分區：在膝蓋、腳踝、（以及爪尖）平滑換骨頭。"""
    knee = joints[f"{side}LowerLeg"].at[1]
    foot = joints[f"{side}Foot"].at[1]
    talon_name = f"{side}Talon"
    if talon_name in joints:
        talon = joints[talon_name].at[1]
        bones = [f"{side}{n}" for n in ("UpperLeg", "LowerLeg", "Foot", "Talon")]
        cuts = [(-knee, soft[0]), (-foot, soft[1]), (-talon, soft[2])]
    else:
        bones = [f"{side}{n}" for n in ("UpperLeg", "LowerLeg", "Foot")]
        cuts = [(-knee, soft[0]), (-foot, soft[1])]
    return Chain(bones, cuts, lambda p: -p[:, 1], where)


class Talons:
    """雙腳的靜置位置與爪子張合輔助；要改哪一隻就說往哪移、轉幾度、爪子扣幾度。"""

    def __init__(self, joints):
        self.home = {side: joints[f"{side}Foot"].at for side in SIDES}

    def stand(self, side, move=(0, 0, 0), turn=(0, 0, 0), talon=(0, 0, 0)):
        x, y, z = (a + b for a, b in zip(self.home[side], move))
        return TalonStand((x, y, z), (0, 0, 1), turn, talon)

    def legs(self, **moves):
        """moves：Left / Right → (移動, 腳掌轉向, 爪子角度)；沒寫的留在原地。"""
        return {side: self.stand(side, *moves.get(side, ())) for side in self.home}


def side_of(side):
    """左右遮罩：Left 為 +X，Right 為 -X。"""
    s = 1 if side == "Left" else -1
    return lambda p: smooth(0.0, 0.06, s * p[:, 0])
