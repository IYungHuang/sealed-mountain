"""把動捕片段套到我們的角色上，烘成新動作併進遊戲模型。

用法：blender -b -P tools/rigging/captured.py -- <英雄> <重建來源.glb> <遊戲用.glb> <動作,動作> [預覽資料夾]
資料來自 extract_motion.py。新增一支動作：在 CLIPS 登記；新增一種武器：繼承 CapturedClip，覆寫 hands()。
空手丟或推用 FreeHandClip；兩手都握著東西的人把瓶子掛在武器上甩，用 SlingClip；左撇子的動作先過 Mirror。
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


class Mirror(Motion):
    """左右對調：右手做的換左手做"""

    @staticmethod
    def other(joint):
        return joint.replace("Left", "#").replace("Right", "Left").replace("#", "Right")

    def at(self, i, joint):
        p = super().at(i, self.other(joint))
        return V((-p.x, p.y, p.z))

    def turn(self, i, joint):
        w, x, y, z = self.rows[i]["turn"][self.other(joint)]
        return Quaternion((w, x, -y, -z)).to_matrix()


def short_step(motion, keep):
    """跨步縮短成 keep 倍。站位邊緣沒有空間讓人往前跨整步；著地的腳仍然不滑"""
    class Short(type(motion)):
        def at(self, i, joint):
            p = super().at(i, joint)
            side = next((s for _, s in SIDES if joint in (s + "Foot", s + "ToeBase")), None)
            k = side + "Foot" if side else "Hips"
            went = super().at(i, k).y - super().at(0, k).y
            return V((p.x, p.y - went * (1 - keep), p.z))

    out = object.__new__(Short)
    out.rows = motion.rows
    return out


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


def track(keys, frame):
    """[(格, 方向)] 之間平滑轉過去"""
    a = next((k for k in reversed(keys) if k[0] <= frame), keys[0])
    b = next((k for k in keys if k[0] >= frame), keys[-1])
    t = 0 if a[0] == b[0] else (frame - a[0]) / (b[0] - a[0])
    return a[1].slerp(b[1], t * t * (3 - 2 * t))


class FreeHandClip(CapturedClip):
    """一手空著做動作，另一手照平常的樣子拿武器，只跟著上半身帶一點"""

    FOLLOW = 0.6

    def __init__(self, rig, cut, free, hold):
        """free：空著的手 "L" 或 "R"；hold：run_clip.CARRY 那種持握姿勢"""
        super().__init__(rig, cut)
        self.free, self.hold = free, hold

    def hands(self, p, m, i, frame):
        for k, n in SIDES:
            if k == self.free:
                # 動捕靜置是 T 字：指尖朝外、掌心朝下
                out = V((1 if k == "L" else -1, 0, 0))
                p["dir" + k], p["back" + k] = (tuple(m.turn(i, n + "Hand") @ v) for v in (out, V((0, 0, -1))))
                for _ in range(4):
                    p["pole" + k] = self.pole(p, m, i, n)
                    p["hand" + k] = tuple(self.grip(k, n, self.wrist(p, m, i, n), V(p["dir" + k]), V(p["back" + k])))
                continue
            chest = self.rig.solve(p)[0]["Chest"]
            turn = Quaternion().slerp(chest.to_quaternion(), self.FOLLOW)
            pivot = self.rig.B("Chest")
            p["hand" + k] = tuple(chest @ pivot + turn @ (V(self.hold["hand" + k]) - pivot))
            for v in ("dir", "back"):
                p[v + k] = tuple(turn @ V(self.hold[v + k]))
        for k in ("lock", "draw", "arrow"):
            if k in self.hold:
                p[k] = self.hold[k]
        return p


class SlingClip(CapturedClip):
    """空不出手的人：瓶罐掛在武器尾端甩出去。手的位置照動捕，武器往哪指由 aim 指定"""

    def __init__(self, rig, cut, aim, hold):
        """aim：[(格, 武器尾端方向)]；頭尾會接回 hold 的方向"""
        super().__init__(rig, cut)
        self.hold = hold
        self.aim = [(f, V((0, 0, 1)).rotation_difference(V(d).normalized())) for f, d in aim]

    def weapon(self, frame):
        q = track(self.aim, frame)
        return q @ V((0, 0, 1)), q @ V((0, 1, 0))


class HammerSling(SlingClip):
    def hands(self, p, m, i, frame):
        d, b = self.weapon(frame)
        p["dirR"], p["backR"] = tuple(d), tuple(b)
        for _ in range(4):
            p["poleR"] = self.pole(p, m, i, "Right")
            p["handR"] = tuple(self.grip("R", "Right", self.wrist(p, m, i, "Right"), d, b))
        # 盾留在身前，跟著上半身轉一半
        chest = self.rig.solve(p)[0]["Chest"]
        turn, pivot = Quaternion().slerp(chest.to_quaternion(), 0.5), self.rig.B("Chest")
        p["handL"] = tuple(chest @ pivot + turn @ (V(self.hold["handL"]) - pivot))
        p["dirL"], p["backL"] = (tuple(turn @ V(self.hold[v])) for v in ("dirL", "backL"))
        return p


class SwordSling(SlingClip):
    """雙手共握：劍柄跟著慣用手，再往另一隻手那邊讓一點"""

    def hands(self, p, m, i, frame):
        d, b = self.weapon(frame)
        p["blade"], p["back"] = tuple(d), tuple(b)
        r = self.wrist(p, m, i, "Right")
        mid = self.shoulder(p, "Left").lerp(self.shoulder(p, "Right"), 0.5)
        p["hand"] = (r.x + (mid.x - r.x) * 0.45, r.y, r.z)
        return p


class KnightRig:
    """rig_knight 是一組函式；包成跟 rig_party.Rig 一樣的介面"""

    hero = "knight"

    def __init__(self):
        import rig_knight  # noqa: PLC0415

        self.mod, self.BONES = rig_knight, rig_knight.BONES

    def B(self, n, i=0):
        return self.mod.B(n, i)

    def build(self, src):
        return self.mod.build(src)

    def solve(self, p):
        return self.mod.solve({**self.mod.REST, **p})

    def set_pose(self, arm, p):
        return self.mod.set_pose(arm, p)

    def bake(self, mesh, arm, out, made):
        import knight_moves  # noqa: PLC0415

        for n, seq in made.items():
            knight_moves.CLIPS[n] = [(i / 30, "lin", p) for i, p in enumerate(seq)]
        knight_moves.bake_all(self.mod, mesh, arm, [None, out, None, ",".join(made)])


def party_rig(hero):
    import party_moves  # noqa: PLC0415
    import rig_party  # noqa: PLC0415

    class PartyRig(rig_party.Rig):
        def bake(self, mesh, arm, out, made):
            for n, seq in made.items():
                party_moves.SETS[self.hero][n] = [(i / 30, "lin", p) for i, p in enumerate(seq)]
            party_moves.bake(self, mesh, arm, out, None, list(made))

    return PartyRig(hero)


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


# 從腰間摸到瓶子、收臂、甩出去、收回。第 15 格離手（core.js 的 MOVES.throw）
def lob(motion):
    m = short_step(motion, 0.4)
    return [(m, 50, 62, 2), (m, 63, 84), (m, 87, 132, 3)]


# 收掌、推出去。第 16 格離手（core.js 的 MOVES.invoke）
def push(motion):
    return [(motion, 6, 14, 2), (motion, 15, 45), (motion, 47, 66, 2)]


def carry(hero):
    from run_clip import CARRY  # noqa: PLC0415

    return CARRY[hero][0]


def sling(cls, hero, low, back):
    """武器尾端先垂到腰邊鉤起瓶罐，繞到背後，再從頭上甩向前"""
    aim = [(0, low), (3, low), (10, back), (15, (-0.05, -0.62, 0.78)), (18, (0.1, -0.98, 0.05)), (24, (0.25, -0.85, -0.5)), (32, (0.1, -0.8, -0.6)), (44, low)]
    return lambda r: cls(r, lob(Motion("throw")), aim, carry(hero)).poses()


CLIPS = {
    "knight": {"Throw": sling(SwordSling, "knight", (-0.5, 0.1, -0.86), (-0.2, 0.75, 0.62))},
    "paladin": {"Throw": sling(HammerSling, "paladin", (-0.5, 0.0, -0.86), (-0.15, 0.7, 0.7))},
    "archer": {
        "Throw": lambda r: FreeHandClip(r, lob(Motion("throw")), "R", carry("archer")).poses(),
        # 搭著箭的架勢 → 拉滿（第 13 格）→ 多拉一點（18）→ 離手（19）→ 收勢，尾端停住讓前端淡出
        "Shoot": lambda r: BowClip(r, [(DRAW, 18, 31), (LOOSE, 1, 21)], 0, 19).poses(),
        "ReadyShoot": lambda r: breathe(BowClip(r, [(DRAW, 18, 18)], 0, 1).poses()[0]),
        "Riposte": riposte,
        "Volley": volley,
    },
    "mage": {
        "Repel": repel,
        "Throw": lambda r: FreeHandClip(r, lob(Mirror("throw")), "L", carry("mage")).poses(),
        "Invoke": lambda r: FreeHandClip(r, push(Mirror("magic1h")), "L", carry("mage")).poses(),
    },
}


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    hero, src, dst, names = a[0], a[1], a[2], a[3].split(",")
    prev = a[4] if len(a) > 4 else None
    from rig_knight import shoot, studio  # noqa: PLC0415
    from run_clip import merge  # noqa: PLC0415

    R = KnightRig() if hero == "knight" else party_rig(hero)
    mesh, arm = R.build(src)
    made = {n: CLIPS[hero][n](R) for n in names}
    for n, seq in made.items():
        print("POSES", n, len(seq), "draw", [round(p.get("draw", 0), 2) for p in seq][::3])
    tmp = os.path.join(bpy.app.tempdir, f"{hero}_captured.glb")
    R.bake(mesh, arm, tmp, made)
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
