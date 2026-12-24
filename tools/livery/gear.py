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


class Gear(ABC):
    """bone：跟著哪根骨頭"""

    def __init__(self, name, bone):
        self.name, self.bone = name, bone

    @abstractmethod
    def build(self, glb):
        """→ (位置, 法線, uv, 三角形, 材質)；位置以身體靜置時的座標寫"""

    def hang(self, glb):
        """掛到已經站起來的模型上"""
        g = glb.json
        pos, nrm, uv, tris, mat = self.build(glb)
        joints = g["skins"][0]["joints"]
        lone = next(i for i, k in enumerate(joints) if g["nodes"][k]["name"] == self.bone)
        n = len(pos)
        g["materials"].append({"name": self.name, **mat})
        prim = {
            "attributes": {
                "POSITION": glb.add(pos.astype("f4"), "VEC3", True),
                "NORMAL": glb.add(nrm.astype("f4"), "VEC3"),
                "TEXCOORD_0": glb.add(uv.astype("f4"), "VEC2"),
                "JOINTS_0": glb.add(np.tile(np.array([lone, 0, 0, 0], "u2"), (n, 1)), "VEC4"),
                "WEIGHTS_0": glb.add(np.tile(np.array([1, 0, 0, 0], "f4"), (n, 1)), "VEC4"),
            },
            "indices": glb.add(np.asarray(tris).astype("u4").reshape(-1, 1), "SCALAR"),
            "material": len(g["materials"]) - 1,
        }
        g["meshes"].append({"name": self.name, "primitives": [prim]})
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

    def build(self, glb):
        src = Glb(self.path)
        g, own = src.json, glb.json
        prim = g["meshes"][0]["primitives"][0]
        at = prim["attributes"]
        pos = self.shape(stood(src.read(at["POSITION"]).astype("f8")))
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
