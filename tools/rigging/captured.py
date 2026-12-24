"""把動捕片段套到我們的角色上，烘成新動作併進遊戲模型。

用法：blender -b -P tools/rigging/captured.py -- <英雄> <重建來源.glb> <遊戲用.glb> <動作,動作> [預覽資料夾]
資料來自 extract_motion.py。新增一支動作：在 CLIPS 登記；新增一種武器：繼承 CapturedClip，覆寫 hands()。
重建來源是還沒綁骨的 CC0 模型，不在版控內。遊戲用模型不可已有同名動作。
"""
import json
import math
import os
import sys
from abc import ABC, abstractmethod

import bpy
from mathutils import Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from knight_moves import P  # noqa: E402

V = Vector
SIDES = (("L", "Left"), ("R", "Right"))


class Motion:
    """一支動捕片段，逐格的關節位置與轉動"""

    def __init__(self, name):
        self.rows = json.load(open(os.path.join(HERE, "mocap", name + ".json")))["frames"]

    def at(self, i, joint):
        return V(self.rows[i]["at"][joint])

    def turn(self, i, joint):
        return Quaternion(self.rows[i]["turn"][joint]).to_matrix()


def degrees(m):
    """rig_knight.rot 的反函數：Rz·Rx·Ry → 角度"""
    x = math.asin(max(-1, min(1, m[2][1])))
    y = math.atan2(-m[2][0], m[2][2])
    z = math.atan2(-m[0][1], m[1][1])
    return tuple(math.degrees(a) for a in (x, y, z))


class CapturedClip(ABC):
    """軀幹、腳照動捕；手怎麼拿東西由子類別決定"""

    def __init__(self, rig, cut):
        """cut：[(片段名, 起格, 迄格)]，依序接起來；格數從 0 算"""
        self.rig = rig
        self.track = [(m, i) for name, a, b in cut for m in [Motion(name)] for i in range(a, b + 1)]
        m, i = self.track[0]
        B = rig.B
        self.leg = self.span(*(B("Left" + n) for n in ("UpperLeg", "LowerLeg", "Foot"))) / self.span(*(m.at(i, "Left" + n) for n in ("UpLeg", "Leg", "Foot")))
        self.arm = self.span(B("LeftUpperArm"), B("LeftLowerArm"), B("LeftLowerArm", 1)) / self.span(*(m.at(i, "Left" + n) for n in ("Arm", "ForeArm", "Hand")))
        self.sole = min(m.at(i, n + "Foot").z for _, n in SIDES)

    @staticmethod
    def span(a, b, c):
        return (b - a).length + (c - b).length

    def body(self, m, i):
        """骨盆、脊椎、頭與雙腳"""
        B = self.rig.B
        hips, chest, head = (m.turn(i, n) for n in ("Hips", "Spine2", "Head"))
        bend = (hips.inverted() @ chest).to_quaternion()
        half = Quaternion().slerp(bend, 0.5).to_matrix()
        p = P(hrot=degrees(hips), spine=degrees(half), chest=degrees(half), head=degrees(chest.inverted() @ head))
        ankle = (B("LeftFoot").z + B("RightFoot").z) / 2
        mid = (m.at(i, "LeftUpLeg") + m.at(i, "RightUpLeg")) / 2 * self.leg
        ours = about_point(hips, B("Hips"), (B("LeftUpperLeg") + B("RightUpperLeg")) / 2)
        p["hips"] = (mid.x - ours.x, mid.y - ours.y, mid.z - self.sole * self.leg + ankle - ours.z)
        for k, n in SIDES:
            f, toe = m.at(i, n + "Foot"), m.at(i, n + "ToeBase") - m.at(i, n + "Foot")
            rest, rtoe = B(n + "Foot"), B(n + "Foot", 1) - B(n + "Foot")
            yaw = math.degrees(math.atan2(toe.x, -toe.y) - math.atan2(rtoe.x, -rtoe.y))
            p["foot" + k] = (f.x * self.leg - rest.x, f.y * self.leg - rest.y, max(0, (f.z - self.sole) * self.leg), (yaw + 180) % 360 - 180)
        return p

    def shoulder(self, p, n):
        return self.rig.solve(p)[0][n + "Shoulder"] @ self.rig.B(n + "UpperArm")

    def pole(self, p, m, i, n):
        """手肘朝哪彎，換成胸口座標"""
        chest = self.rig.solve(p)[0]["Chest"].to_3x3()
        return tuple(chest.inverted() @ (m.at(i, n + "ForeArm") - m.at(i, n + "Arm")).normalized())

    def wrist(self, p, m, i, n):
        return self.shoulder(p, n) + (m.at(i, n + "Hand") - m.at(i, n + "Arm")) * self.arm

    def grip(self, k, n, wrist, d, b):
        """手腕在 wrist、握持方向 d／b 時，握點在哪"""
        return wrist + self.rig.frame(k, d, b).to_3x3() @ (self.rig.B("Hand" + k) - self.rig.B(n + "LowerArm", 1))

    @abstractmethod
    def hands(self, p, m, i, frame):
        """補上 hand／dir／back／pole 與武器狀態，回傳新姿勢"""

    def poses(self):
        return [self.hands(self.body(m, i), m, i, f) for f, (m, i) in enumerate(self.track)]


def about_point(turn, pivot, p):
    return pivot + turn @ (p - pivot)


class BowClip(CapturedClip):
    """弓：以滿弦那一格校準握法，其餘格數跟著手骨轉"""

    CANT = 0.12  # 弓的上端往扣弦手那側倒一點

    def __init__(self, rig, cut, nocked, loose, full=("draw_arrow", 31)):
        """nocked..loose-1 這些格扣著弦，loose 是離手的那一格"""
        super().__init__(rig, cut)
        self.nocked, self.loose = nocked, loose
        m, i = Motion(full[0]), full[1]
        line = (m.at(i, "LeftHand") - m.at(i, "RightHand")).normalized()
        up = V((-self.CANT, 0, 1))
        self.local = {n: [m.turn(i, n + "Hand").inverted() @ v for v in (line, up)] for _, n in SIDES}

    def hands(self, p, m, i, frame):
        from rig_party import BRACE  # noqa: PLC0415

        held = self.nocked <= frame < self.loose
        for k, n in SIDES:
            d, b = (m.turn(i, n + "Hand") @ v for v in self.local[n])
            p["dir" + k], p["back" + k] = tuple(d), tuple(b)
        p.update(lock=0, draw=0, arrow=0)
        for _ in range(4):  # 肩膀高度會隨手的高度變，解幾次就穩
            for k, n in SIDES:
                p["pole" + k] = self.pole(p, m, i, n)
                p["hand" + k] = tuple(self.grip(k, n, self.wrist(p, m, i, n), V(p["dir" + k]), V(p["back" + k])))
            if held:
                line = V(p["handL"]) - V(p["handR"])
                p["dirL"] = p["dirR"] = tuple(line.normalized())
                p["backR"] = p["backL"]
                gap = line.length - BRACE
        if held:
            p.update(lock=1, arrow=1, draw=max(0, gap))
        return p


def breathe(p, seconds=2, sway=0.012):
    """停在一個姿勢上呼吸：頭尾相同，可以循環"""
    n = round(seconds * 30)
    hx, hy, hz = p["hips"]
    a, b, c = p["chest"]
    x, y, z = p["handL"]
    out = []
    for i in range(n + 1):
        k = (1 - math.cos(2 * math.pi * i / n)) / 2
        out.append(P(p, hips=(hx, hy, hz - sway * k), chest=(a + 90 * sway * k, b, c), handL=(x, y, z - sway * k), cape=(5 * k, 3 * k)))
    return out


DRAW, LOOSE = "draw_arrow", "aim_recoil"
CLIPS = {
    "archer": {
        # 搭著箭的架勢 → 拉滿（第 13 格）→ 多拉一點（18）→ 離手（19）→ 收勢，尾端停住讓前端淡出
        "Shoot": lambda r: BowClip(r, [(DRAW, 18, 31), (LOOSE, 1, 21)], 0, 19).poses(),
        "ReadyShoot": lambda r: breathe(BowClip(r, [(DRAW, 18, 18)], 0, 1).poses()[0]),
    },
}


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    hero, src, dst, names = a[0], a[1], a[2], a[3].split(",")
    prev = a[4] if len(a) > 4 else None
    import party_moves  # noqa: PLC0415
    import rig_party  # noqa: PLC0415
    from rig_knight import shoot, studio  # noqa: PLC0415
    from run_clip import merge  # noqa: PLC0415

    R = rig_party.Rig(hero)
    mesh, arm = R.build(src)
    made = {n: CLIPS[hero][n](R) for n in names}
    for n, seq in made.items():
        party_moves.SETS[hero][n] = [(i / 30, "lin", p) for i, p in enumerate(seq)]
        print("POSES", n, len(seq), "draw", [round(p["draw"], 2) for p in seq][::3])
    tmp = os.path.join(bpy.app.tempdir, f"{hero}_captured.glb")
    party_moves.bake(R, mesh, arm, tmp, None, names)
    if prev:
        cam = studio()
        sc = bpy.context.scene
        sc.render.resolution_x = sc.render.resolution_y = 360
        arm.animation_data.use_nla = False
        for n, seq in made.items():
            for i in range(0, 1 if n.startswith("Ready") else len(seq), 1 if len(seq) < 45 else 3):
                R.set_pose(arm, seq[i])
                for v in ("side", "front"):
                    shoot(cam, f"{prev}/{n}_{v}_{i:02d}.png", v)
    for n in names:
        merge(tmp, dst, n)


if __name__ == "__main__":
    main()
