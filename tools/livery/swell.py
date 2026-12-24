"""改體型：把某一塊放大、加長，或讓石頭從鎧甲上長出來。每一種改法是一個 Bend；要在權重算好之後才套，骨頭與分區照原來的座標寫。"""
import io
from abc import ABC, abstractmethod

import numpy as np
from PIL import Image

from steps import noise, smooth


class Bend(ABC):
    @abstractmethod
    def apply(self, riser):
        """直接改 riser 的點或貼圖"""


class Swell(Bend):
    """以 center 為中心放大 scale 倍（可以三軸不同）。where(p)：0～1，邊緣要漸變才不會裂開；axis：只沿這個方向，其餘不動"""

    def __init__(self, where, center, scale, axis=None):
        self.where, self.center, self.scale, self.axis = where, np.array(center), scale, axis

    def apply(self, riser):
        k, d = np.asarray(self.where(riser.rest), "f8")[:, None], riser.pos - self.center
        if self.axis is not None:
            way = np.asarray(self.axis) / np.linalg.norm(self.axis)
            d = (d @ way)[:, None] * way
        riser.pos = riser.pos + d * (np.asarray(self.scale) - 1) * k


class Rind(Bend):
    """石頭從鎧甲長出來：表面鼓起一粒粒的岩塊，顏色換成石頭。where(p)：0～1，越大越密；thick：最厚多少；grain：每單位長度幾粒"""

    def __init__(self, where, thick, grain, stone, lime, seed=5):
        self.where, self.thick, self.grain, self.stone, self.lime, self.seed = where, thick, grain, stone, lime, seed

    def cover(self, p):
        """石頭從哪裡開始蓋住金屬：邊緣是一塊塊的，不是一條線"""
        edge = 0.65 * noise(p, self.grain * 0.6, self.seed) + 0.35 * noise(p, self.grain * 1.7, self.seed + 1)
        return smooth(0.0, 0.12, self.where(p) - edge)

    def lumps(self, p):
        return 0.6 * noise(p, self.grain, self.seed + 2) + 0.4 * noise(p, self.grain * 2.2, self.seed + 3)

    def apply(self, riser):
        rest = riser.rest
        # 同一個位置的點要往同一個方向長，接縫才不會裂
        key, weld = np.unique((rest * 2e4).round().astype("i8"), axis=0, return_inverse=True)
        out = np.zeros((len(key), 3))
        np.add.at(out, weld.ravel(), riser.nrm)
        out = (out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6))[weld.ravel()]
        k = self.cover(rest)[:, None]
        riser.pos = riser.pos + out * k * self.thick * (0.35 + self.lumps(rest))[:, None]
        # 長出石頭的地方法線照新的形狀重算，稜角才接得到光
        a, b, c = (riser.pos[riser.tris[:, i]] for i in range(3))
        flat, fresh = np.cross(b - a, c - a), np.zeros((len(key), 3))
        for i in range(3):
            np.add.at(fresh, weld.ravel()[riser.tris[:, i]], flat)
        fresh = (fresh / np.maximum(np.linalg.norm(fresh, axis=1, keepdims=True), 1e-9))[weld.ravel()]
        riser.nrm = riser.nrm * (1 - k) + fresh * k
        riser.nrm /= np.maximum(np.linalg.norm(riser.nrm, axis=1, keepdims=True), 1e-6)
        self.paint(riser)

    def paint(self, riser):
        glb, mat = riser.glb, riser.glb.json["materials"][0]
        pbr, textures = mat["pbrMetallicRoughness"], riser.glb.json["textures"]
        for slot, look in ((pbr["baseColorTexture"], self.tint), (pbr["metallicRoughnessTexture"], self.dull)):
            index = textures[slot["index"]]["source"]
            page = np.asarray(Image.open(io.BytesIO(glb.image(index))).convert("RGB")).astype("f4") / 255
            at, used = riser.origin(page.shape[0])
            k = np.zeros(len(at))
            k[:] = self.cover(at)
            page = page.copy()
            page[used] = page[used] * (1 - k[:, None]) + look(at, page[used]) * k[:, None]
            data = io.BytesIO()
            Image.fromarray((page.clip(0, 1) * 255).astype("u1")).save(data, "JPEG", quality=92)
            glb.set_image(index, data.getvalue())

    def tint(self, p, old):
        rise = self.lumps(p)[:, None]
        fleck = noise(p, self.grain * 7, self.seed + 4)[:, None]
        under = old.mean(1, keepdims=True)
        base = np.asarray(self.stone) * (0.55 + 0.75 * rise) * (0.85 + 0.3 * fleck)
        return base + np.asarray(self.lime) * smooth(0.62, 0.78, rise) * 0.25 + (under - 0.3) * 0.12

    def dull(self, p, old):
        return np.stack([old[:, 0], np.full(len(p), 0.92), np.zeros(len(p))], 1)
