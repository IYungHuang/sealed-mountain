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


class Hop(Motion):
    """跳開的片段：動作留在原點，位移交給前端（core.js 的 StandingStaging）

    air：雙腳都離地的起迄格。位移只在這段時間交接，著地的腳才不會滑。
    step：想要的位移（動捕座標的公尺）；onto：落地時雙腳要對上的 (片段, 格)。
    """

    def __init__(self, name, air, step, onto):
        super().__init__(name)
        self.air, self.step = air, step
        self.home = {n: V(self.rows[0]["at"][n]) for n in ("Hips", "LeftFoot", "RightFoot")}
        self.gone = {n: V(self.rows[-1]["at"][n]) - p for n, p in self.home.items()}
        self.land = {n: onto[0].at(onto[1], n) for n in self.home}

    def at(self, i, joint):
        p = super().at(i, joint)
        side = next((s for _, s in SIDES if joint in (s + "Foot", s + "ToeBase")), None)
        k = side + "Foot" if side else "Hips"
        went = super().at(i, k) - self.home[k]
        done = max(0, min(1, went.y / self.gone[k].y))
        a, b = self.air
        # 每個關節各自換算：走完多少比例，就前進到新落點的多少比例
        to = (self.land[k] - self.home[k]) * done
        out = max(0, min(1, (i - a) / (b - a)))
        return V((p.x - went.x + to.x, p.y - went.y + to.y + self.step * (done - out), p.z))


def degrees(m):
    """rig_knight.rot 的反函數：Rz·Rx·Ry → 角度"""
    x = math.asin(max(-1, min(1, m[2][1])))
    y = math.atan2(-m[2][0], m[2][2])
    z = math.atan2(-m[0][1], m[1][1])
    return tuple(math.degrees(a) for a in (x, y, z))


class CapturedClip(ABC):
    """軀幹、腳照動捕；手怎麼拿東西由子類別決定"""

    def __init__(self, rig, cut):
        """cut：[(片段名或 Motion, 起格, 迄格[, 每隔幾格取一格])]，依序接起來；格數從 0 算"""
        self.rig = rig
        self.track = [(m, i) for src, a, b, *step in cut for m in [src if isinstance(src, Motion) else Motion(src)] for i in range(a, b + 1, *step)]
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


class StaffClip(CapturedClip):
    """法杖握在右手、左手張開。動捕是空手演的，手腕會亂轉，所以杖往哪指由 aim 指定"""

    def __init__(self, rig, cut, aim):
        """aim：[(格, 杖頭方向)]，格與格之間平滑過去"""
        super().__init__(rig, cut)
        self.aim = [(f, V(d).normalized()) for f, d in aim]

    def staff(self, frame):
        """杖頭方向與杖背方向：從直立轉過去，杖不會自己打轉"""
        a = next((k for k in reversed(self.aim) if k[0] <= frame), self.aim[0])
        b = next((k for k in self.aim if k[0] >= frame), self.aim[-1])
        t = 0 if a[0] == b[0] else (frame - a[0]) / (b[0] - a[0])
        d = a[1].lerp(b[1], t * t * (3 - 2 * t)).normalized()
        return d, V((0, 0, 1)).rotation_difference(d) @ V((0, 1, 0))

    def hands(self, p, m, i, frame):
        # 左手的動捕靜置是 T 字：指尖朝外、掌心朝下
        open_hand = [m.turn(i, "LeftHand") @ v for v in (V((1, 0, 0)), V((0, 0, 1)))]
        for k, (d, b) in (("L", open_hand), ("R", self.staff(frame))):
            p["dir" + k], p["back" + k] = tuple(d), tuple(b)
        for _ in range(4):
            for k, n in SIDES:
                p["pole" + k] = self.pole(p, m, i, n)
                p["hand" + k] = tuple(self.grip(k, n, self.wrist(p, m, i, n), V(p["dir" + k]), V(p["back" + k])))
        return p


def join(a, b, over):
    """兩段姿勢接起來，重疊 over 格慢慢換手。腳沿用前一段（落點要先對好），換手時才不會滑"""
    out = a[: len(a) - over]
    for j in range(over):
        p, q = a[len(a) - over + j], b[j]
        k = (j + 1) / (over + 1)
        k = k * k * (3 - 2 * k)
        out.append({n: p[n] if n.startswith("foot") and n in p else blend(p.get(n, q[n]), q[n], k) for n in q})
    return out + b[over:]


def blend(x, y, k):
    if isinstance(x, (int, float)):
        return x + (y - x) * k
    return tuple(i + (j - i) * k for i, j in zip(x, y))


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


def riposte(r):
    """後躍讓開，落地同時搭箭拉滿，放一箭。第 7～17 格在空中，第 35 格離手"""
    hop = Hop("dodge_back", (11, 21), 0.95, (Motion(DRAW), 18))
    away = BowClip(r, [(hop, 4, 26)], 999, 999).poses()
    for p in away:
        p["arrow"] = 1  # 箭已經捏在手上
    return join(away, BowClip(r, [(DRAW, 18, 31), (LOOSE, 1, 21)], 0, 19).poses(), 7)


def sink(p, k):
    """重心壓低、往前沉；腳不動"""
    x, y, z = p["hips"]
    a, b, c = p["hrot"]
    return P(p, hips=(x, y - 0.05 * k, z - 0.13 * k), hrot=(a + 5 * k, b, c), cape=(6 * k, 0))


def volley(r):
    """沉身連抽三箭：第一箭拉滿，後兩箭半弓速射。第 19、26、34 格離手"""
    def again(last):
        return BowClip(r, [(DRAW, 19, 28, 3), (LOOSE, 5, last)], 0, 5).poses()

    first = BowClip(r, [(DRAW, 18, 31), (LOOSE, 1, 9)], 0, 19).poses()
    seq = join(join(first, again(10), 2), again(21), 2)
    return [sink(p, min(1, i / 12) * min(1, (len(seq) - 1 - i) / 12)) for i, p in enumerate(seq)]


def repel(r):
    """雙手舉杖過頂，跨步推出去。第 35 格推到底，停住再收"""
    up, high, out = (0, -0.1, 1), (-0.15, 0.45, 0.85), (0.22, -0.9, 0.36)
    return StaffClip(r, [("magic2h", 1, 70)], [(0, up), (12, (-0.1, -0.35, 1)), (24, high), (29, high), (35, out), (48, out), (64, up)]).poses()


CLIPS = {
    "archer": {
        # 搭著箭的架勢 → 拉滿（第 13 格）→ 多拉一點（18）→ 離手（19）→ 收勢，尾端停住讓前端淡出
        "Shoot": lambda r: BowClip(r, [(DRAW, 18, 31), (LOOSE, 1, 21)], 0, 19).poses(),
        "ReadyShoot": lambda r: breathe(BowClip(r, [(DRAW, 18, 18)], 0, 1).poses()[0]),
        "Riposte": riposte,
        "Volley": volley,
    },
    "mage": {"Repel": repel},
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
        print("POSES", n, len(seq), "draw", [round(p.get("draw", 0), 2) for p in seq][::3])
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
