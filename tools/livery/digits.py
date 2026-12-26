"""有手指的手：每根手指三節骨頭，能各自彎。Digit 說一根手指在哪、往哪邊彎、最多彎幾度；Hand 把收好的手模型擺到手腕上；
Mitt 把它穿到身上；closed() 照柄的粗細算每根手指該彎多少。要會動的手叫 bones()，握著東西不動的手用 grip 直接彎好。
座標先用手模型自己的：指尖朝 +Y、手心朝 +Z、拇指朝 +X（右手），單位公尺，跟真人的手一樣大。

骨頭名照 VRM 1.0（RightIndexProximal…），之後接手部動補只要對名字。角度的依據寫在 docs/hands.md。"""
from dataclasses import dataclass

import numpy as np

from garment import Garment, Part
from gear import bone_index
from stance import UNIT
from steps import smooth

FINGER = ("Proximal", "Intermediate", "Distal")
THUMB = ("Metacarpal", "Proximal", "Distal")
#: 自己彎手指時，指尖那節跟著中間那節彎幾成
COUPLED = 0.7


@dataclass(frozen=True)
class Digit:
    """root：指根關節；mid：中間關節；tip：指尖；close：握起來時指腹往哪邊去；last：最後一節從 mid 到 tip 的幾成開始；
    limits：每個關節最多彎幾度；radius：每一節的半徑；
    lift：整根最多能往手心前面抬幾度（拇指才會）。彎的角度寫成（指根, 中間, 末節[, 抬]）"""

    name: str
    root: tuple
    mid: tuple
    tip: tuple
    close: tuple = (0, 0, 1)
    last: float = 0.55
    limits: tuple = (90, 105, 70)
    radius: tuple = (0.0095, 0.0085, 0.0070)
    parts: tuple = FINGER
    lift: float = 0

    def axis(self):
        return UNIT(np.cross(UNIT(np.subtract(self.tip, self.root)), self.close))

    def points(self):
        """指根、中間、末節三個關節與指尖"""
        a, b, d = (np.asarray(v, "f8") for v in (self.root, self.mid, self.tip))
        return np.stack([a, b, b + (d - b) * self.last, d])

    def turns(self, angles):
        """每一節自己轉多少（相對前一節）；抬算在指根"""
        first, *rest = (about(self.axis(), a) for a in angles[:3])
        if len(angles) > 3:
            first = about(np.cross(UNIT(np.subtract(self.mid, self.root)), (0, 0, 1)), angles[3]) @ first
        return [first, *rest]

    def bent(self, angles):
        """彎了之後那四個點在哪"""
        p, spin, out = self.points(), np.eye(3), []
        at = p[0]
        for i, turn in enumerate(self.turns(angles)):
            out.append(at)
            spin = spin @ turn
            at = at + spin @ (p[i + 1] - p[i])
        return np.stack([*out, at])


def curl(root, mid, end=None):
    """一根手指彎多少度；末節沒說就跟著中間那節"""
    return (root, mid, mid * COUPLED if end is None else end)


def about(axis, degrees):
    """繞一條軸轉的矩陣"""
    x, y, z = UNIT(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    a = np.radians(degrees)
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


@dataclass(frozen=True)
class Haft:
    """手裡的一根柄：at 柄心經過哪一點；way 柄的方向；radius 半徑。別的形狀換一個有 gap() 的類別"""

    at: tuple
    way: tuple
    radius: float

    def gap(self, p):
        """點離表面多遠，裡面是負的"""
        d = np.asarray(p, "f8") - self.at
        w = UNIT(self.way)
        return np.linalg.norm(d - np.outer(d @ w, w), axis=-1) - self.radius


@dataclass(frozen=True)
class Knuckles:
    """已經彎好的別根手指：拇指要壓在外面，不能穿過去"""

    lines: tuple

    def gap(self, p):
        far = []
        for a, b, r in self.lines:
            t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
            far.append(np.linalg.norm(p - a - t[:, None] * (b - a), axis=1) - r)
        return np.min(far, axis=0)


def closed(digits, thing, palm=0.018, pace=(1.0, 1.15, 0.8)):
    """像真人一樣三節一起收：哪一節碰到東西，那一節以前的關節就停，後面的繼續 → 手指名 → 三個角度。
    palm：掌心的高度，指尖不會穿進去；pace：三個關節收得多快。會抬的（拇指）最後收：先抬到讓開，再壓下來"""

    def touching(digit, angles, things):
        """最靠近手掌的、碰到東西的那一節；都沒碰到是 None"""
        p = digit.bent(angles)
        for i in range(3):
            line = p[i] + np.linspace(0.25, 1, 6)[:, None] * (p[i + 1] - p[i])
            over = (line[:, 1] < digit.root[1]) & (line[:, 1] > 0.05)
            if min(o.gap(line).min() for o in things) < digit.radius[i] or (i > 0 and (over & (line[:, 2] < palm + digit.radius[i])).any()):
                return i
        return None

    out, lines = {}, []
    for digit in sorted(digits, key=lambda d: d.lift > 0):
        things = [thing, Knuckles(tuple(lines))] if digit.lift else [thing]
        up = next((a for a in range(0, int(digit.lift), 3) if touching(digit, (0, 0, 0, a), things) is None), digit.lift)
        angles, first = np.zeros(3), 0
        while first < 3:
            ahead = angles.copy()
            ahead[first:] = np.minimum(angles[first:] + pace[first:], digit.limits[first:])
            if (ahead == angles).all():
                break
            hit = touching(digit, (*ahead, up), things)
            if hit is None:
                angles = ahead
            else:
                first = max(hit, first) + 1
        out[digit.name] = (*(float(a) for a in angles), *([float(up)] if digit.lift else []))
        p = digit.bent(out[digit.name])
        lines += list(zip(p[:-1], p[1:], digit.radius))
    return out


class Hand:
    """digits：手指；wrist：手模型裡手腕那一點；palm：握東西時柄在哪；at：手腕放到身體哪裡；
    point：手指朝哪；thumb：拇指朝哪；side：-1 右手、1 左手（鏡射）；scale：放多大"""

    def __init__(self, digits, wrist, palm, at, point, thumb, side, scale):
        self.digits, self.side, self.scale = digits, side, scale
        self.wrist, self.at = np.asarray(wrist, "f8"), np.asarray(at, "f8")
        d = UNIT(point)
        t = UNIT(np.asarray(thumb, "f8") - d * (np.asarray(thumb) @ d))
        # 右手：拇指 × 指尖 ＝ 手心；左手是鏡射，手心在另一邊
        self.point, self.face = d, np.cross(t, d) * -side
        self.turn = np.stack([t, d, self.face], 1)
        self.grip = self.spot(palm)

    def spot(self, p):
        """手模型的座標 → 身體的座標"""
        return (np.asarray(p, "f8") - self.wrist) * self.scale @ self.turn.T + self.at

    def place(self, pos, nrm):
        return self.spot(pos), nrm @ self.turn.T

    def share(self, pos):
        """→ 點 × 手指 × 3（三節各跟多少）；剩下的跟手掌"""
        gap, turned = [], []
        for d in self.digits:
            p = d.points()
            long, past = [], []
            for a, b in zip(p[:-1], p[1:]):
                t = np.clip((pos - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
                long.append(np.linalg.norm(pos - a - t[:, None] * (b - a), axis=1))
            for i, soft in enumerate((0.010, 0.006, 0.005)):
                # 關節的切面平分前後兩節，彎起來兩邊才對稱
                before = UNIT(p[i] - p[i - 1]) if i else UNIT(p[1] - p[0])
                past.append(smooth(-soft, soft, (pos - p[i]) @ UNIT(before + UNIT(p[i + 1] - p[i]))))
            gap.append(np.min(long, axis=0))
            turned.append(np.stack(past, 1))
        gap = np.stack(gap, 1)
        own = np.exp(-((gap / 0.0045) ** 2 - (gap.min(1, keepdims=True) / 0.0045) ** 2))
        own /= own.sum(1, keepdims=True)
        t = np.stack(turned, 1)
        a, b, c = t[..., 0], t[..., 0] * t[..., 1], t[..., 0] * t[..., 1] * t[..., 2]
        return np.stack([a - b, b - c, c], 2) * own[..., None]

    def curl(self, pos, nrm, grip):
        """直接彎好。grip：手指名 → 三個角度"""
        w = self.share(pos)
        rest = (1 - w.sum((1, 2)))[:, None]
        out, way = pos * rest, nrm * rest
        for i, d in enumerate(self.digits):
            home, there, spin = d.points(), d.bent(grip[d.name]), np.eye(3)
            for k, turn in enumerate(d.turns(grip[d.name])):
                spin = spin @ turn
                out += w[:, i, k : k + 1] * ((pos - home[k]) @ spin.T + there[k])
                way += w[:, i, k : k + 1] * (nrm @ spin.T)
        return out, way / np.linalg.norm(way, axis=1, keepdims=True)

    def names(self, digit):
        return tuple(("Left" if self.side > 0 else "Right") + digit.name + p for p in digit.parts)

    def bones(self, glb):
        for d in self.digits:
            up = "HandL" if self.side > 0 else "HandR"
            for name, at in zip(self.names(d), d.points()):
                glb.add_bone(name, up, at=self.spot(at))
                up = name

    def bend(self, grip):
        """→ Pose.small：每根指骨轉多少。鏡射過的手，轉的方向相反"""
        out = {}
        for d in self.digits:
            for bone, turn in zip(self.names(d), d.turns(grip[d.name])):
                out[bone] = self.turn @ turn @ self.turn.T
        return out


class Mitt(Garment):
    """一隻手。grip 有給就直接彎好、整塊跟著手掌；沒給就跟著指骨"""

    def __init__(self, name, hand, path, bends=(), grip=None):
        self.hand, self.grip = hand, grip
        self.raw = None

        def place(pos, nrm):
            self.raw = pos
            return hand.place(*(hand.curl(pos, nrm, grip) if grip else (pos, nrm)))

        part = Part(path, place, bends)
        if hand.side > 0:
            part.riser.tris = part.riser.tris[:, ::-1]
        super().__init__(name, "HandL" if hand.side > 0 else "HandR", part, None)

    def weigh(self, glb, pos):
        n = len(pos)
        if self.grip:
            return np.tile([bone_index(glb, self.bone), 0, 0, 0], (n, 1)), np.tile([1.0, 0, 0, 0], (n, 1))
        w = self.hand.share(self.raw[np.unique(self.part.riser.tris)]).reshape(n, -1)
        ids = [bone_index(glb, b) for d in self.hand.digits for b in self.hand.names(d)]
        w = np.concatenate([1 - w.sum(1, keepdims=True), w], 1)
        ids = np.array([bone_index(glb, self.bone), *ids])
        order = np.argsort(-w, axis=1)[:, :4]
        top = np.take_along_axis(w, order, 1)
        return ids[order], top / top.sum(1, keepdims=True)
