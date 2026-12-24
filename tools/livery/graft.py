"""從別的模型借整塊：胸像的頭、石像的手臂。"""
import numpy as np

from body import Body, decode
from glb import Glb
from hands import Donor
from loft import weigh
from steps import Step


class Bust:
    """沒有骨架的模型，只讀網格與貼圖"""

    def __init__(self, path):
        glb = Glb(path)
        g = glb.json
        prim = g["meshes"][0]["primitives"][0]
        at, mat = prim["attributes"], g["materials"][prim["material"]]
        self.pos, self.nrm, self.uv = (glb.read(at[k]) for k in ("POSITION", "NORMAL", "TEXCOORD_0"))
        self.tris = glb.read(prim["indices"]).reshape(-1, 3).astype("i8")
        pbr = mat["pbrMetallicRoughness"]
        page = lambda t: decode(glb.image(g["textures"][t["index"]]["source"]))
        self.color, self.orm, self.bump = page(pbr["baseColorTexture"]), page(pbr["metallicRoughnessTexture"]), page(mat["normalTexture"])


class Graft(Step):
    """take(來源) 回傳要哪些點；place(來源, 點) 回傳新位置與新法線；skin(body, 新位置, 來源的點) 回傳權重；fine：貼圖縮小幾成"""

    def __init__(self, name, source, take, place, skin, fine=1.0):
        self.name, self.source, self.take, self.place, self.skin, self.fine = name, source, take, place, skin, fine

    def apply(self, body):
        src = self.source()
        mask = self.take(src)
        tris = src.tris[mask[src.tris].all(1)]
        used, tris = np.unique(tris, return_inverse=True)
        tris = tris.reshape(-1, 3)
        before = body.kept.copy()
        uv = Donor(None, None, None, None, self.fine).copy(src, body, src.uv[used], tris)
        body.areas = getattr(body, "areas", {})
        body.areas[self.name] = body.kept & ~before
        pos, nrm = self.place(src, used)
        body.grow(pos, nrm, uv, tris, skin=weigh(body, self.skin(body, pos, used), len(pos)))


def bust(path):
    return lambda: Bust(path)


def golem(path):
    return lambda: Body(path)
