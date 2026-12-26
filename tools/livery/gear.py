"""身上另外帶的東西：手裡的鎬、脖子上的頸圈。各自一塊網格、一份材質，跟著一根骨頭走。
新的道具＝一個 Gear；掛到誰身上只要換骨頭名與擺放的矩陣。"""
from abc import ABC, abstractmethod

import io

import numpy as np
from PIL import Image

from glb import Glb
from parts import normals, tube


def stood(pos):
    """跟 Riser 一樣的座標：高 2、底在 0、置中"""
    lo, hi = pos.min(0), pos.max(0)
    mid = (lo + hi) / 2
    return (pos - [mid[0], lo[1], mid[2]]) * (2 / (hi[1] - lo[1]))


def bone_index(glb, name):
    """這根骨頭在蒙皮裡的編號"""
    return next(i for i, k in enumerate(glb.json["skins"][0]["joints"]) if glb.json["nodes"][k]["name"] == name)


class Gear(ABC):
    """bone：跟著哪根骨頭"""

    def __init__(self, name, bone):
        self.name, self.bone = name, bone

    @abstractmethod
    def build(self, glb):
        """→ (位置, 法線, uv, 三角形, 材質)；位置以身體靜置時的座標寫"""

    def papers(self):
        """減面的收據（見 fineness.py），跟著網格走"""
        return {}

    def weigh(self, glb, pos):
        """每個點跟哪四根骨頭、各跟多少；硬的東西整件跟著一根"""
        n = len(pos)
        return np.tile([bone_index(glb, self.bone), 0, 0, 0], (n, 1)), np.tile([1.0, 0, 0, 0], (n, 1))

    def hang(self, glb):
        """掛到已經站起來的模型上"""
        g = glb.json
        pos, nrm, uv, tris, mat = self.build(glb)
        lone, share = self.weigh(glb, pos)
        g["materials"].append({"name": self.name, **mat})
        prim = {
            "attributes": {
                "POSITION": glb.add(pos.astype("f4"), "VEC3", True),
                "NORMAL": glb.add(nrm.astype("f4"), "VEC3"),
                "TEXCOORD_0": glb.add(uv.astype("f4"), "VEC2"),
                "JOINTS_0": glb.add(lone.astype("u2"), "VEC4"),
                "WEIGHTS_0": glb.add(share.astype("f4"), "VEC4"),
            },
            "indices": glb.add(np.asarray(tris).astype("u4").reshape(-1, 1), "SCALAR"),
            "material": len(g["materials"]) - 1,
        }
        g["meshes"].append({"name": self.name, "primitives": [prim], **self.papers()})
        g["nodes"].append({"name": self.name, "mesh": len(g["meshes"]) - 1, "skin": 0})
        g["scenes"][0]["nodes"].append(len(g["nodes"]) - 1)


class Borrowed(Gear):
    """從另一個模型借整件。turn：3×3，怎麼轉；scale：縮多少；at：原本的 grip 那一點放到哪；shade：貼圖乘上的顏色"""

    def __init__(self, name, bone, path, grip, at, turn=np.eye(3), scale=1.0, shade=(1, 1, 1)):
        super().__init__(name, bone)
        self.path, self.grip, self.at, self.turn, self.scale, self.shade = path, np.array(grip), np.array(at), np.array(turn, "f8"), scale, shade

    def shape(self, pos):
        """借來之後要不要改形狀；座標還是原來那件的"""
        return pos

    def repaint(self, image):
        """借來之後要不要重畫顏色貼圖；image：高 × 寬 × 3，0～1。回傳 None 是照原樣"""
        return None

    def picture(self, src, source, slot):
        """(檔案內容, 格式)"""
        raw, mime = bytes(src.image(source)), src.json["images"][source]["mimeType"]
        if slot != "baseColorTexture":
            return raw, mime
        done = self.repaint(np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"), "f4") / 255)
        if done is None:
            return raw, mime
        out = io.BytesIO()
        Image.fromarray((np.clip(done, 0, 1) * 255).astype("u1")).save(out, "JPEG", quality=90)
        return out.getvalue(), "image/jpeg"

    def lift(self, src):
        """借檔案裡的哪一件、座標怎麼量 → (那一件, 位置)"""
        prim = src.json["meshes"][0]["primitives"][0]
        return prim, stood(src.read(prim["attributes"]["POSITION"]).astype("f8"))

    def build(self, glb):
        src = Glb(self.path)
        g, own = src.json, glb.json
        prim, pos = self.lift(src)
        at = prim["attributes"]
        pos = self.shape(pos)
        pos = ((pos - self.grip) * self.scale) @ self.turn.T + self.at
        pbr = dict(g["materials"][prim["material"]]["pbrMetallicRoughness"])
        for slot in ("baseColorTexture", "metallicRoughnessTexture"):
            if slot in pbr:
                source = g["textures"][pbr[slot]["index"]]["source"]
                raw, mime = self.picture(src, source, slot)
                own["images"].append({"bufferView": glb.view(raw), "mimeType": mime, "name": f"{self.name}_{slot}"})
                own["textures"].append({"sampler": 0, "source": len(own["images"]) - 1})
                pbr[slot] = {"index": len(own["textures"]) - 1}
        pbr["baseColorFactor"] = [*self.shade, 1]
        return pos, src.read(at["NORMAL"]) @ self.turn.T, src.read(at["TEXCOORD_0"]), src.read(prim["indices"]).reshape(-1, 3), {"pbrMetallicRoughness": pbr}


class Piece(Borrowed):
    """從一件一個節點的套件檔裡拿一件：每件的原點本來就在握住（或貼著身體）的地方，尺寸也是對的"""

    def __init__(self, name, bone, path, at, turn=np.eye(3), scale=1.0, shade=(1, 1, 1), item=None):
        super().__init__(name, bone, path, (0, 0, 0), at, turn, scale, shade)
        self.item = item or name

    def lift(self, src):
        prim = next(m for m in src.json["meshes"] if m["name"] == self.item)["primitives"][0]
        return prim, src.read(prim["attributes"]["POSITION"]).astype("f8")


class Hoop(Gear):
    """套在身上的一圈：頸圈、項圈、鐵環。line：中線上的點（自動接成圈）；thick：每點多粗；squash：截面沿線的法平面壓扁"""

    def __init__(self, name, bone, line, thick, color, rough=0.8, sides=10):
        super().__init__(name, bone)
        self.line, self.thick, self.color, self.rough, self.sides = np.asarray(line, "f8"), thick, color, rough, sides

    def build(self, glb):
        line = np.concatenate([self.line, self.line[:2]])
        thick = np.broadcast_to(self.thick, len(self.line))
        pos, _, tris, owner = tube(line, np.concatenate([thick, thick[:2]]), self.sides)
        uv = np.zeros((len(pos), 2))
        return pos, normals(pos, tris), uv, tris, {"pbrMetallicRoughness": {"baseColorFactor": [*map(float, self.color), 1], "roughnessFactor": self.rough, "metallicFactor": 0}}


class Ribbon(Gear):
    """一條布：沿著 line 走的扁帶子，邊緣磨破、中間有折。wide：多寬；out：布面朝哪"""

    def __init__(self, name, bone, line, wide, color, out=(0, 0, -1), thick=0.008, rough=0.95):
        super().__init__(name, bone)
        self.line, self.wide, self.color, self.out, self.thick, self.rough = np.asarray(line, "f8"), wide, color, np.asarray(out, "f8"), thick, rough

    def build(self, glb):
        t = np.linspace(0, len(self.line) - 1, 9)
        mid = np.stack([np.interp(t, range(len(self.line)), self.line[:, i]) for i in range(3)], 1)
        way = np.gradient(mid, axis=0)
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        side = np.cross(way, self.out)
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        up = np.cross(side, way)
        pos, tris, n = [], [], 10
        for i, (m, s, u) in enumerate(zip(mid, side, up)):
            half = self.wide / 2 * (1 + 0.12 * np.sin(i * 2.3))
            for k in range(n):
                a = 2 * np.pi * k / n
                x, y = np.cos(a), np.sin(a)
                pos.append(m + s * x * half + u * (y * self.thick + 0.006 * np.sin(x * 5 + i)))
        for i in range(len(mid) - 1):
            for k in range(n):
                a, b = i * n + k, i * n + (k + 1) % n
                tris += [(a, b, b + n), (a, b + n, a + n)]
        end = len(pos) - n
        for k in range(1, n - 1):
            tris += [(0, k + 1, k), (end, end + k, end + k + 1)]
        pos, tris = np.array(pos), np.array(tris)
        # 捲繞方向要朝外
        a, b, c = (pos[tris[:, i]] for i in range(3))
        ring = np.repeat(mid, n, 0)
        if ((np.cross(b - a, c - a) * (a - ring[tris[:, 0]])).sum()) < 0:
            tris = tris[:, ::-1]
        return pos, normals(pos, tris), np.zeros((len(pos), 2)), tris, {"pbrMetallicRoughness": {"baseColorFactor": [*map(float, self.color), 1], "roughnessFactor": self.rough, "metallicFactor": 0}}


class Tags(Gear):
    """一圈掛著的小牌子：沿 line 每隔一段一塊，大小與歪斜各不相同"""

    def __init__(self, name, bone, line, size, color, rough=0.6, metal=0.4, seed=4):
        super().__init__(name, bone)
        self.line, self.size, self.color, self.rough, self.metal, self.seed = np.asarray(line, "f8"), size, color, rough, metal, seed

    def build(self, glb):
        rng = np.random.default_rng(self.seed)
        mid = self.line.mean(0)
        pos, tris = [], []
        # 八邊的薄牌：上緣收窄，中間厚一點點
        rim = np.array([(-0.32, 0), (0.32, 0), (0.5, -0.25), (0.5, -0.85), (0.36, -1), (-0.36, -1), (-0.5, -0.85), (-0.5, -0.25)])
        for at in self.line:
            out = at - mid
            out[1] = 0
            out /= np.linalg.norm(out)
            side, k = np.cross([0, 1, 0], out), rng.uniform(0.8, 1.2)
            tilt, drop = rng.uniform(-0.3, 0.3), rng.uniform(0.0, 0.03)
            c, s = np.cos(tilt), np.sin(tilt)
            base = len(pos)
            for z in (0.006, -0.006):
                for x, y in rim:
                    x, y = x * self.size[0] * k, y * self.size[1] * k
                    pos.append(at + side * (x * c - y * s) + np.array([0, x * s + y * c - drop, 0]) + out * (0.012 + z + 0.02 * max(0, -y / self.size[1])))
            n = len(rim)
            for i in range(1, n - 1):
                tris += [(base, base + i + 1, base + i), (base + n, base + n + i, base + n + i + 1)]
            for i in range(n):
                j = (i + 1) % n
                tris += [(base + i, base + j, base + n + j), (base + i, base + n + j, base + n + i)]
        # 每一面各自的頂點，稜角才利
        tris = np.array(tris)
        pos = np.array(pos)[tris.ravel()]
        tris = np.arange(len(pos)).reshape(-1, 3)
        a, b, c = (pos[tris[:, i]] for i in range(3))
        nrm = np.repeat(np.cross(b - a, c - a), 3, 0)
        nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
        return pos, nrm, np.zeros((len(pos), 2)), tris, {"doubleSided": True, "pbrMetallicRoughness": {"baseColorFactor": [*map(float, self.color), 1], "roughnessFactor": self.rough, "metallicFactor": self.metal}}


class Cut(Borrowed):
    """從一件東西身上只留一塊：where(p) → 哪些點要；material：哪一種材質（這時原點與尺寸照原檔），None 是整件"""

    def __init__(self, name, bone, path, material, where, grip, at, turn=np.eye(3), scale=1.0, shade=(1, 1, 1)):
        super().__init__(name, bone, path, grip, at, turn, scale, shade)
        self.material, self.where = material, where

    def lift(self, src):
        if not self.material:
            return super().lift(src)
        prims = [p for m in src.json["meshes"] for p in m["primitives"]]
        prim = next(p for p in prims if src.json["materials"][p["material"]]["name"].startswith(self.material))
        return prim, src.read(prim["attributes"]["POSITION"]).astype("f8")

    def build(self, glb):
        pos, nrm, uv, tris, mat = super().build(glb)
        _, raw = self.lift(Glb(self.path))
        tris = tris[self.where(raw)[tris].all(1)]
        used, tris = np.unique(tris, return_inverse=True)
        return pos[used], nrm[used], uv[used], tris.reshape(-1, 3), mat


class Glazed(Piece):
    """只有頂點色、沒有貼圖的東西：一個面一格，把顏色搬到一張小貼圖上"""

    def build(self, glb):
        src = Glb(self.path)
        prim, raw = self.lift(src)
        at = prim["attributes"]
        tris = src.read(prim["indices"]).reshape(-1, 3)
        color = src.read(at["COLOR_0"]).astype("f8")[:, :3]
        color = color / {np.dtype("u1"): 255, np.dtype("u2"): 65535}.get(src.read(at["COLOR_0"]).dtype, 1)
        tone = np.clip(color[tris].mean(1), 0, 1) ** (1 / 2.2)
        side = int(np.ceil(np.sqrt(len(tris))))
        sheet = np.zeros((side * side, 3))
        sheet[: len(tris)] = tone * self.shade
        out = io.BytesIO()
        Image.fromarray((np.clip(sheet, 0, 1).reshape(side, side, 3) * 255).astype("u1")).save(out, "PNG")
        g = glb.json
        g["images"].append({"bufferView": glb.view(out.getvalue()), "mimeType": "image/png", "name": f"{self.name}_color"})
        g["textures"].append({"sampler": 0, "source": len(g["images"]) - 1})
        cell = np.arange(len(tris))
        uv = np.repeat(np.c_[(cell % side + 0.5) / side, (cell // side + 0.5) / side], 3, 0)
        pos = ((raw - self.grip) * self.scale) @ self.turn.T + self.at
        nrm = src.read(at["NORMAL"]) @ self.turn.T
        order = tris.ravel()
        return pos[order], nrm[order], uv, np.arange(len(order)).reshape(-1, 3), {
            "doubleSided": True,
            "pbrMetallicRoughness": {"baseColorTexture": {"index": len(g["textures"]) - 1}, "metallicFactor": 0, "roughnessFactor": 0.6},
        }
