"""倒在火門上的巨型石衛：腰抵著門、往前傾，臉被赫蘭撐著。擺好姿勢後就是一整塊石頭，只有臉上的門楣石還能掉。
blender -b -P tools/livery/fallen.py -- 石像模型 輸出"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import numpy as np

from body import Body
from herlan import LIME, STONE, Fresh, masonry, rock, slab, veins, wrought
from loft import Loft, area, weigh
from masonry import Masonry, egg, melt
from stance import turn
from steps import Drop, Paint, Step, noise, smooth

# 往前傾的是整座石像（遊戲裡轉），這裡只擺脖子與肩膀
BEND = {"Chest": (6, 0, 0), "Head": (-46, -10, 6), "LeftUpperArm": (-14, 0, -6), "LeftLowerArm": (-26, 0, 0), "LeftUpperLeg": (18, 0, 0), "RightUpperLeg": (-10, 0, 0)}


class Frame:
    """石像各塊擺好後的位置"""

    def __init__(self, glb, bend):
        nodes, skin = glb.json["nodes"], glb.json["skins"][0]
        bind = glb.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype("f8")
        rest = {nodes[k]["name"]: np.linalg.inv(m)[:3, 3] for k, m in zip(skin["joints"], bind)}
        up = {nodes[c].get("name"): n.get("name") for n in nodes for c in n.get("children", [])}
        self.moves = {}

        def settle(name):
            if name not in self.moves:
                spin, shift = settle(up[name]) if up.get(name) in rest else (np.eye(3), np.zeros(3))
                own = spin @ turn(*bend.get(name, (0, 0, 0)))
                self.moves[name] = own, spin @ rest[name] + shift - own @ rest[name]
            return self.moves[name]

        for name in rest:
            settle(name)

    def put(self, bone, p):
        spin, shift = self.moves[bone]
        return np.asarray(p) @ spin.T + shift

    def back(self, bone, p):
        spin, shift = self.moves[bone]
        return (np.asarray(p) - shift) @ spin


class Settle(Step):
    """照著骨頭擺好姿勢，然後凝固：之後整塊跟著 Hips"""

    def __init__(self, frame):
        self.frame = frame

    def apply(self, body):
        pos, nrm = np.zeros(body.pos.shape), np.zeros(body.nrm.shape)
        for i, name in enumerate(body.bones):
            w = (body.weights * (body.joints == i)).sum(1)[:, None]
            pos += w * self.frame.put(name, body.pos)
            nrm += w * (body.nrm @ self.frame.moves[name][0].T)
        body.pos[:], body.nrm[:] = pos, nrm / np.linalg.norm(nrm, axis=1, keepdims=True)
        body.joints[:], body.weights[:] = 0, [1, 0, 0, 0]
        body.joints[:, 0] = body.bones.index("Hips")
        body.glb.json["animations"] = []
        body.map()


class Condense(Step):
    """原本的貼圖縮到左上角，右邊與下面空出來放新零件"""

    def __init__(self, share):
        self.share = share

    def apply(self, body):
        size = body.color.shape[0]
        n = int(size * self.share) // 32 * 32
        at = (np.arange(n) + 0.5) * size / n - 0.5
        lo = np.clip(np.floor(at).astype(int), 0, size - 2)
        k = (at - lo).clip(0, 1)
        for name in ("color", "orm", "bump", "origin", "flare"):
            px = getattr(body, name)
            rows = px[lo] * (1 - k)[:, None, None] + px[lo + 1] * k[:, None, None]
            out = np.zeros_like(px) + px.mean((0, 1))
            out[:n, :n] = rows[:, lo] * (1 - k)[None, :, None] + rows[:, lo + 1] * k[None, :, None]
            setattr(body, name, out)
        body.uv *= n / size
        body.kept[:] = False
        body.map()


class Staple(Loft):
    """鐵扒釘：一根扁鐵橫過石縫，兩端彎進石頭裡"""

    def __init__(self, name, a, b, out, bone, thick=0.011):
        super().__init__(name, (96, 32), (12, 8))
        self.bone = bone
        self.a, self.b, self.out, self.thick = np.array(a), np.array(b), np.array(out) / np.linalg.norm(out), thick

    def point(self, u, v):
        way = self.b - self.a
        way = way / np.linalg.norm(way)
        side = np.cross(way, self.out)
        lift = np.interp(v, [0, 0.12, 0.2, 0.8, 0.88, 1], [-0.05, 0.0, 0.014, 0.014, 0.0, -0.05])
        mid = self.a + (self.b - self.a) * np.interp(v, [0, 0.12, 0.88, 1], [0, 0, 1, 1])[:, None]
        t = u * 2 * np.pi
        # 兩端收尖，封住開口
        r = self.thick * np.interp(v, [0, 0.05, 0.95, 1], [0.05, 1, 1, 0.05])
        flat = lambda x: np.sign(x) * np.abs(x) ** 0.5
        return mid + self.out * (lift + flat(np.sin(t)) * r * 0.7)[:, None] + side * (flat(np.cos(t)) * r * 1.5)[:, None]

    def skin(self, body, pos, v):
        return {self.bone: np.ones(len(pos))}


def quarried(at, facing, old):
    """石像原來的明暗留著，青苔與符文洗掉，高處積石灰"""
    base, rough, metal = rock(at * 0.5, facing)
    red, green, blue = old.T
    odd = np.maximum(smooth(0.03, 0.1, green - red), smooth(0.1, 0.25, blue - red))
    shade = np.clip(old.mean(1) / 0.45, 0.4, 1.25)
    return base * (shade + (0.85 - shade) * odd)[:, None], rough, metal


class Split(Step):
    """被頂了二十年的裂紋：從臉往身體裂，受熱才亮"""

    def __init__(self, heart, wall):
        self.heart, self.wall = np.array(heart), wall

    def apply(self, body):
        m = (body.bone >= 0) & ~np.any([body.areas[n] for n in body.areas if n.startswith("staple")], 0)
        at = body.at[m]
        near = smooth(1.3, 0.2, np.linalg.norm(at - self.heart, axis=1))
        v = smooth(0.0055, 0.0015, veins(at, 9, 71)) * smooth(0.7 - 0.3 * near, 0.85 - 0.3 * near, noise(at, 4, 72))
        body.flare[m, 0] = np.maximum(body.flare[m, 0], v)
        body.color[m] *= (1 - 0.45 * v)[:, None]
        m = area(self.wall.name)(body)
        body.flare[m, 0] = np.maximum(body.flare[m, 0], smooth(0.004, 0.001, self.wall.gap(body.at[m])))


if __name__ == "__main__":
    source, out = sys.argv[-2:]
    body = Body(source)
    frame = Frame(body.glb, BEND)
    face = lambda x, y, z: frame.put("Head", [x, y, z])
    lintel = lambda p: slab(frame.back("Head", p), np.array([0.0, 1.86, 0.36]), [0.265, 0.095, 0.15], 0.07)
    LINTEL = Masonry("lintel", (832, 416), lintel, face(0, 1.86, 0.3), [face(-0.16, 1.85, 0.5), face(0.04, 1.88, 0.5), face(0.19, 1.83, 0.5)], lambda s: True, lambda s: "Hips", thick=0.03, seed=5, axes=frame.moves["Head"][0], solid=True)
    # 右臂斷了，只剩一團碎石堵在肩上
    stump = lambda p: melt(egg(p, [-0.44, 1.62, -0.08], [0.19, 0.27, 0.3]), egg(p, [-0.5, 1.42, 0.02], [0.13, 0.2, 0.18]), 0.06)
    STUMP = Masonry("stump", (512, 256), stump, (-0.42, 1.58, -0.06), 11, lambda s: s[0] < -0.4, lambda s: "Hips", level=4, seed=9, first=20)
    ahead = frame.moves["Head"][0] @ [0, 0, 1.0]
    chest = frame.moves["Chest"][0] @ [0, 0, 1.0]
    staples = [
        ("Head", (-0.14, 1.9, 0.52), (0.0, 1.89, 0.52)), ("Head", (0.05, 1.84, 0.525), (0.19, 1.86, 0.525)),
        ("Chest", (-0.13, 1.42, 0.33), (0.12, 1.45, 0.33)), ("Chest", (-0.2, 1.27, 0.31), (-0.17, 1.12, 0.3)),
    ]
    todo = [Drop(["RightUpperArm", "RightLowerArm", "RightHand", "LeftFoot", "RightFoot", "LeftLowerLeg", "RightLowerLeg"], lambda p: p[:, 1] > -1), Settle(frame), Condense(0.78), LINTEL, STUMP]
    for step in todo:
        step.apply(body)
    # 門楣石上的兩根釘在石塊上，石塊掉了跟著掉
    holds = ["Shell01", "Shell02", "Hips", "Hips"]
    for i, (bone, a, b) in enumerate(staples):
        way = ahead if bone == "Head" else chest
        land = lambda p: body.hit(frame.put(bone, p) + way * 0.5, -way)
        Staple(f"staple{i}", land(a), land(b), way, holds[i]).apply(body)
    names = [f"staple{i}" for i in range(len(staples))]
    # 赫蘭的手掌按在哪：門楣石還在時、掉了之後
    spot = frame.put("Head", (-0.13, 1.8, 0.4))
    shells = body.joints[body.tris[:, 0], 0] >= body.bones.index("Shell00")  # 門楣石與斷臂
    body.add_bone("Press", "Hips", body.hit(spot + ahead * 0.6, -ahead))
    body.add_bone("PressBare", "Hips", body.hit(spot + ahead * 0.6, -ahead, ~shells))
    for step in [
        Fresh(),
        Paint(lambda b: (b.bone >= 0) & ~b.kept, quarried),
        Paint(area("lintel"), masonry(LINTEL)),
        Paint(area("stump"), masonry(STUMP)),
        Paint(area(*names), wrought),
        Split(spot, LINTEL),
    ]:
        step.apply(body)
    body.save(out)
    print("寫出", out, len(body.tris), "面")
