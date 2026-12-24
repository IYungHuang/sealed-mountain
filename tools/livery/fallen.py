"""倒在火門上的巨型石衛：背抵著門、往前垮，下巴壓在赫蘭肩上，頭歪著，整張臉朝外。
擺好姿勢後身體是一整塊石頭；頭自己一根骨頭，遊戲裡會越垂越歪，臉也一塊塊崩掉，露出裡面的碎石。
blender -b -P tools/livery/fallen.py -- 石像模型 輸出"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import numpy as np

from body import Body
from breakage import Break, Chunk
from crust import Crust, Growth, Rays
from herlan import Fresh, masonry, rock, veins, wrought
from loft import Loft, area, weigh
from masonry import Masonry, egg, melt
from petrified import Petrify
from stance import turn
from steps import Drop, Paint, Step, noise, smooth

# 往前傾的是整座石像（遊戲裡轉），這裡只擺脖子與肩膀
BEND = {"Chest": (-6, 0, 0), "Head": (-50, -16, -22), "LeftUpperArm": (-14, 0, -6), "LeftLowerArm": (-26, 0, 0), "LeftUpperLeg": (10, 0, 0), "RightUpperLeg": (22, 0, 0)}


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
        self.head = body.share("Head")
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


class Neck(Step):
    """頭從身體分出來：轉軸在赫蘭托著的下巴，頭垂下去時他的手不會離開。jaw(body)：轉軸的位置"""

    def __init__(self, settle, jaw):
        self.settle, self.jaw = settle, jaw

    def apply(self, body):
        body.add_bone("Skull", "Hips", self.jaw(body))
        w = self.settle.head
        body.joints[:, 1] = body.bones.index("Skull")
        body.weights[:, 0], body.weights[:, 1] = 1 - w, w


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
    return base * (1.35 * (shade + (0.85 - shade) * odd))[:, None], rough, metal


def innards(at, facing, old):
    """石頭裡面沒曬過也沒積灰：暗，縫裡是熱的"""
    base, rough, metal = rock(at * 1.4, facing)
    return base * 0.3, rough, metal


class Region(Step):
    """石像現有的表面取個名字，風化層才知道要長在誰身上"""

    def __init__(self, name):
        self.name = name

    def apply(self, body):
        if not hasattr(body, "areas"):
            body.areas = {}
        body.areas[self.name] = body.bone >= 0


class Rind(Growth):
    """風化的表層：一圈大塊的石皮，中間厚、邊緣薄。spots：(中心, 半徑)…；free：這些地方要留白 (中心, 半徑)…"""

    def __init__(self, spots, free=(), size=0.085, deep=0.03, on="Hips"):
        self.spots, self.free, self.size, self.deep, self.on = spots, free, size, deep, on

    def grain(self, p):
        return self.size * (0.6 + 0.8 * noise(p, 7, 51))

    def thick(self, p):
        return np.full(p.shape[:-1], self.deep)

    def healed(self):
        return 0.45

    def cover(self, p):
        far = lambda spot: np.linalg.norm(p - spot[0], axis=-1) - spot[1]
        d = -np.min([far(s) for s in self.spots], 0)
        for spot in self.free:
            d = np.minimum(d, far(spot))
        return d + (noise(p, 9, 52) - 0.5) * 0.06

    def bone(self, p):
        return self.on


class Hollow(Step):
    """眼睛熄了：只剩兩個黑洞。原本發青光的地方就是眼睛"""

    def __init__(self, middle, reach):
        self.middle, self.reach = np.array(middle), reach

    def apply(self, body):
        old = body.origin
        m = (body.bone >= 0) & (np.linalg.norm(body.at - self.middle, axis=-1) < self.reach)
        k = smooth(0.12, 0.35, old[..., 2] - old[..., 0]) * m
        body.color[:] = body.color * (1 - 0.96 * k)[..., None]
        body.flare[..., 0] = np.maximum(body.flare[..., 0] * (1 - k), 0)


class Split(Step):
    """被頂了二十年的裂紋：從臉往身體裂，受熱才亮"""

    def __init__(self, heart, walls):
        self.heart, self.walls = np.array(heart), walls

    def apply(self, body):
        m = (body.bone >= 0) & ~np.any([body.areas[n] for n in body.areas if n.startswith("staple")], 0)
        at = body.at[m]
        near = smooth(1.3, 0.2, np.linalg.norm(at - self.heart, axis=1))
        v = smooth(0.0055, 0.0015, veins(at, 9, 71)) * smooth(0.7 - 0.3 * near, 0.85 - 0.3 * near, noise(at, 4, 72))
        body.flare[m, 0] = np.maximum(body.flare[m, 0], v)
        body.color[m] *= (1 - 0.45 * v)[:, None]
        for wall in self.walls:
            m = area(wall.name)(body)
            if wall.name == "core":
                # 內芯自己在燒，不等赫蘭動怒；亮多少由遊戲照崩壞程度給
                body.flare[m, 2] = np.maximum(body.flare[m, 2], 0.12 + 0.88 * smooth(0.02, 0.004, wall.gap(body.at[m])))
            else:
                body.flare[m, 0] = np.maximum(body.flare[m, 0], 0.6 * smooth(0.003, 0.0008, wall.gap(body.at[m])))


if __name__ == "__main__":
    source, out = sys.argv[-2:]
    body = Body(source)
    frame = Frame(body.glb, BEND)
    face = lambda x, y, z: frame.put("Head", [x, y, z])
    # 頭頂與外側的臉頰先崩，再來是肩膀；眼、鼻、嘴與靠赫蘭的那一側一直看得見
    spare = [(face(0, 1.83, 0.42), 0.17), (face(-0.02, 1.7, 0.42), 0.17), (face(-0.2, 1.7, 0.25), 0.16)]
    SKULL = Crust("skull", (640, 384), ["stone"], Rays(face(0, 1.85, 0.2), 0.42), Rind([(face(0.02, 2.06, 0.18), 0.21), (face(0.2, 1.84, 0.2), 0.15)], spare, on="Skull"), 9, 0, level=5)
    top = frame.put("Chest", (0.42, 1.8, -0.05))
    RUBBLE = Crust("rubble", (512, 320), ["stone"], Rays(frame.put("Chest", (0.4, 1.55, -0.05)), 0.6), Rind([(top, 0.34)], size=0.12, deep=0.045), 8, 10, level=4)
    # 右臂斷了，只剩一團碎石堵在肩上
    stump = lambda p: melt(egg(p, [-0.44, 1.62, -0.08], [0.19, 0.27, 0.3]), egg(p, [-0.5, 1.42, 0.02], [0.13, 0.2, 0.18]), 0.06)
    STUMP = Masonry("stump", (512, 256), stump, (-0.42, 1.58, -0.06), 11, lambda s: s[0] < -0.4, lambda s: "Hips", level=4, seed=9, first=20)
    # 頭殼底下的碎石芯，臉崩了才看得到
    CORE = Masonry("core", (384, 224), lambda p: egg(frame.back("Head", p), [0.0, 1.81, 0.22], [0.108, 0.15, 0.17]), face(0.0, 1.81, 0.22), 13, lambda s: True, lambda s: "Skull", level=4, seed=5, first=60)
    spot = lambda x, y, z, reach=0.0: Chunk(face(x, y, z), reach)
    # 從外側的眉角開始崩，往嘴與鼻樑走；靠赫蘭那一側的眼睛與臉頰撐到最後
    BROKEN = Break(
        "Skull",
        [spot(0.17, 1.95, 0.4), spot(0.18, 1.78, 0.38), spot(0.13, 1.63, 0.42), spot(0.05, 1.98, 0.46), spot(0.02, 1.76, 0.55), spot(-0.01, 1.6, 0.48)],
        [spot(-0.1, 1.86, 0.48, 0.02), spot(-0.15, 1.7, 0.4, 0.02), spot(-0.12, 2.0, 0.34), spot(0, 1.85, -0.05, 0.08), spot(0.2, 1.75, 0.1), spot(0.12, 2.05, 0.12)],
        40,
    )
    jaw = frame.put("Head", (-0.13, 1.64, 0.36))
    press = lambda b: b.hit(jaw + [-0.25, -0.45, 0.25], [0.25, 0.45, -0.25])
    settle = Settle(frame)
    ahead = frame.moves["Head"][0] @ [0, 0, 1.0]
    chest = frame.moves["Chest"][0] @ [0, 0, 1.0]
    staples = [
        ("Head", (-0.1, 1.93, 0.52), (0.04, 1.95, 0.52)), ("Head", (-0.16, 1.66, 0.5), (-0.15, 1.78, 0.5)),
        ("Chest", (-0.13, 1.42, 0.33), (0.12, 1.45, 0.33)), ("Chest", (-0.2, 1.27, 0.31), (-0.17, 1.12, 0.3)),
    ]
    todo = [Drop(["RightUpperArm", "RightLowerArm", "RightHand", "LeftFoot", "RightFoot", "LeftLowerLeg", "RightLowerLeg"], lambda p: p[:, 1] > -1), settle, Neck(settle, press), Condense(0.78), Region("stone"), SKULL, RUBBLE, STUMP]
    for step in todo:
        step.apply(body)
    for i, (bone, a, b) in enumerate(staples):
        way = ahead if bone == "Head" else chest
        land = lambda p: body.hit(frame.put(bone, p) + way * 0.5, -way)
        Staple(f"staple{i}", land(a), land(b), way, "Skull" if bone == "Head" else "Hips").apply(body)
    names = [f"staple{i}" for i in range(len(staples))]
    # 赫蘭的手托在哪：下巴靠他那一側。碎屑從哪裡掉：下巴、眉骨、鼻子，都在臉的正面才看得到
    body.add_bone("Press", "Hips", press(body))
    face_drops = [(0.02, 1.62, 0.5), (-0.14, 1.66, 0.44), (-0.08, 1.9, 0.54), (0.1, 1.92, 0.53), (0, 1.78, 0.56)]
    for i, p in enumerate(face_drops):
        body.add_bone(f"Crumb{i}", "Skull", frame.put("Head", p))
    BROKEN.apply(body)
    CORE.apply(body)
    for step in [
        Fresh(),
        Paint(lambda b: (b.bone >= 0) & ~b.kept, quarried),
        Petrify(SKULL, 0.4, 0.62),
        Petrify(RUBBLE, 0.4, 0.5),
        Hollow(face(0, 1.82, 0.42), 0.3),
        Paint(area("stump"), masonry(STUMP)),
        Paint(area("core"), innards),
        Paint(area(*names), wrought),
        Split(jaw, (SKULL, RUBBLE, CORE)),
    ]:
        step.apply(body)
    body.save(out)
    print("破口中心", face(0.12, 1.78, 0.35).round(2), "寫出", out, len(body.tris), "面")
