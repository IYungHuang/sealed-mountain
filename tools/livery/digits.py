"""有手指的手：每根手指兩節骨頭，能各自彎。Digit 說一根手指在哪、往哪邊彎；Hand 把收好的手模型擺到手腕上；
Mitt 把它穿到身上。要會動的手叫 bones()，握著東西不動的手用 grip 直接彎好。座標先用手模型自己的：指尖朝 +Y、手心朝 +Z、拇指朝 +X（右手）。"""
from dataclasses import dataclass

import numpy as np

from garment import Garment, Part
from gear import bone_index
from stance import UNIT
from steps import smooth


@dataclass(frozen=True)
class Digit:
    """root：指根關節；mid：中間關節；tip：指尖；close：握起來時指腹往哪邊去"""

    name: str
    root: tuple
    mid: tuple
    tip: tuple
    close: tuple = (0, 0, 1)

    def axis(self):
        return UNIT(np.cross(UNIT(np.subtract(self.tip, self.root)), self.close))


def about(axis, degrees):
    """繞一條軸轉的矩陣"""
    x, y, z = UNIT(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    a = np.radians(degrees)
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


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
        """→ 點 × 手指 × 2（第一節、第二節各跟多少）；剩下的跟手掌"""
        gap, near, far = [], [], []
        for d in self.digits:
            a, b, c = (np.asarray(v, "f8") for v in (d.root, d.mid, d.tip))
            long = []
            for p, q in ((a, b), (b, c)):
                t = np.clip((pos - p) @ (q - p) / ((q - p) @ (q - p)), 0, 1)
                long.append(np.linalg.norm(pos - p - t[:, None] * (q - p), axis=1))
            gap.append(np.minimum(*long))
            near.append(smooth(-0.009, 0.010, (pos - a) @ UNIT(b - a)))
            far.append(smooth(-0.006, 0.006, (pos - b) @ UNIT(c - a)))
        gap = np.stack(gap, 1)
        own = np.exp(-((gap / 0.0045) ** 2 - (gap.min(1, keepdims=True) / 0.0045) ** 2))
        own /= own.sum(1, keepdims=True)
        near, far = np.stack(near, 1) * own, np.stack(far, 1)
        return np.stack([near * (1 - far), near * far], 2)

    def curl(self, pos, nrm, grip):
        """直接彎好。grip：手指名 → (第一節, 第二節) 度"""
        w = self.share(pos)
        out, way = pos * (1 - w.sum((1, 2)))[:, None], nrm * (1 - w.sum((1, 2)))[:, None]
        for i, d in enumerate(self.digits):
            one, two = (about(d.axis(), a) for a in grip[d.name])
            root, mid = np.asarray(d.root), np.asarray(d.mid)
            first = lambda p: (p - root) @ one.T + root
            second = lambda p: first((p - mid) @ two.T + mid)
            out += w[:, i, :1] * first(pos) + w[:, i, 1:] * second(pos)
            way += w[:, i, :1] * (nrm @ one.T) + w[:, i, 1:] * (nrm @ (one @ two).T)
        return out, way / np.linalg.norm(way, axis=1, keepdims=True)

    def names(self, digit):
        end = "L" if self.side > 0 else "R"
        return f"{digit.name}1{end}", f"{digit.name}2{end}"

    def bones(self, glb):
        for d in self.digits:
            one, two = self.names(d)
            glb.add_bone(one, "HandL" if self.side > 0 else "HandR", at=self.spot(d.root))
            glb.add_bone(two, one, at=self.spot(d.mid))

    def bend(self, grip):
        """→ Pose.small：每根指骨轉多少。鏡射過的手，轉的方向相反"""
        out = {}
        for d in self.digits:
            for bone, a in zip(self.names(d), grip[d.name]):
                out[bone] = self.turn @ about(d.axis(), a) @ self.turn.T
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
