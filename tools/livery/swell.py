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


class Skin(Bend):
    """在表面蓋上一層別的東西：鼓起來、換顏色、換粗糙度。新的一種只要說蓋哪裡、多厚、什麼顏色"""

    @abstractmethod
    def cover(self, p):
        """蓋住多少 0～1"""

    @abstractmethod
    def rise(self, p):
        """往外鼓多少"""

    @abstractmethod
    def tint(self, p, old):
        """顏色"""

    @abstractmethod
    def dull(self, p, old):
        """貼圖的 (遮蔽, 粗糙, 金屬)"""

    def apply(self, riser):
        rest = riser.rest
        # 同一個位置的點要往同一個方向長，接縫才不會裂
        key, weld = np.unique((rest * 2e4).round().astype("i8"), axis=0, return_inverse=True)
        out = np.zeros((len(key), 3))
        np.add.at(out, weld.ravel(), riser.nrm)
        out = (out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6))[weld.ravel()]
        k = self.cover(rest)[:, None]
        riser.pos = riser.pos + out * k * self.rise(rest)[:, None]
        # 鼓起來的地方法線照新的形狀重算，稜角才接得到光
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


class Strap(Skin):
    """皮帶、頸圈、皮罩：貼著身體的一層皮革，邊緣縫了一道線。where(p)：0～1，邊緣要陡"""

    def __init__(self, where, thick, hide, seed=9):
        self.where, self.thick, self.hide, self.seed = where, thick, hide, seed

    def cover(self, p):
        return self.where(p)

    def rise(self, p):
        return np.full(len(p), self.thick)

    def tint(self, p, old):
        k = self.where(p)[:, None]
        worn = noise(p, 9, self.seed)[:, None] * 0.5 + noise(p, 34, self.seed + 1)[:, None] * 0.5
        return np.asarray(self.hide) * (0.6 + 0.8 * worn) * (0.55 + 0.45 * smooth(0.6, 1, k))

    def dull(self, p, old):
        return np.stack([old[:, 0], 0.62 + 0.25 * noise(p, 20, self.seed + 2), np.zeros(len(p))], 1)


class Press(Bend):
    """把凸出來的地方壓到以 center 為軸、半徑 r 的直筒上：布蒙住的臉看不出鼻子和嘴"""

    def __init__(self, where, center, r):
        self.where, self.center, self.r = where, np.asarray(center, "f8"), r

    def apply(self, riser):
        k = np.asarray(self.where(riser.rest), "f8")
        d = riser.pos - self.center
        far = np.hypot(d[:, 0], d[:, 2])
        to = np.where(d[:, 2] > 0, self.r, far)
        s = 1 + (to / np.maximum(far, 1e-6) - 1) * k * (far > 0.03)
        riser.pos = self.center + d * np.stack([s, np.ones(len(s)), s], 1)


class Swathe(Strap):
    """纏上去的布：一道道橫的折，中間往下墜。folds：每單位高度幾道；sag：正面垂多少"""

    def __init__(self, where, thick, hide, seed=9, folds=55, sag=0.6):
        super().__init__(where, thick, hide, seed)
        self.folds, self.sag = folds, sag

    def crease(self, p):
        """0 是折縫，1 是鼓起來的地方"""
        front = np.maximum(0, p[:, 2]) ** 2
        y = p[:, 1] + self.sag * front + 0.35 * p[:, 0] * np.sin(self.seed) + 0.02 * noise(p, 14, self.seed + 5)
        return np.abs(np.sin(y * self.folds + self.seed)) ** 0.7

    def rise(self, p):
        return self.thick * (0.35 + 0.95 * self.crease(p))

    def tint(self, p, old):
        weave = noise(p, 60, self.seed + 6)[:, None]
        grime = noise(p, 7, self.seed + 7)[:, None]
        return np.asarray(self.hide) * (0.35 + 0.75 * self.crease(p)[:, None]) * (0.75 + 0.3 * weave) * (0.7 + 0.5 * grime)


class Dye(Skin):
    """整塊重新上色，留住原本的明暗。to：新的顏色；keep：原本的顏色留幾成；rough：粗糙度；dust：(顏色, 多密) 落在朝上與凹處的灰"""

    def __init__(self, where, to, keep=0.15, rough=0.9, gain=1.0, dust=None, seed=3):
        self.where, self.to, self.keep, self.rough, self.gain, self.dust, self.seed = where, np.asarray(to), keep, rough, gain, dust, seed

    def cover(self, p):
        return np.asarray(self.where(p), "f8")

    def rise(self, p):
        return np.zeros(len(p))

    def tint(self, p, old):
        light = old @ [0.3, 0.59, 0.11]
        light = (light / max(light.mean(), 1e-3))[:, None].clip(0.35, 1.9)
        out = (self.to * light * self.gain) * (1 - self.keep) + old * self.keep
        if self.dust:
            tone, much = self.dust
            k = smooth(1 - much, 1.15 - much * 0.6, 0.6 * noise(p, 5, self.seed) + 0.4 * noise(p, 17, self.seed + 1))[:, None]
            out = out * (1 - k * 0.7) + np.asarray(tone) * k * 0.7
        return out

    def dull(self, p, old):
        return np.stack([old[:, 0], np.full(len(p), self.rough), np.zeros(len(p))], 1)


class Fade(Skin):
    """整身褪色：留住原本的明暗與花樣。keep：原本的鮮豔留幾成；tone：整體乘上的顏色；
    swaps：[(select(舊顏色) → 0～1, 新顏色)]，把某種顏色的地方換掉（紅鬍子變灰）"""

    def __init__(self, where, keep, tone, swaps=(), rough=0.85):
        self.where, self.keep, self.tone, self.swaps, self.rough = where, keep, np.asarray(tone), swaps, rough

    def cover(self, p):
        return np.asarray(self.where(p), "f8")

    def rise(self, p):
        return np.zeros(len(p))

    def tint(self, p, old):
        light = (old @ [0.3, 0.59, 0.11])[:, None]
        out = (light * (1 - self.keep) + old * self.keep) * self.tone
        for select, color in self.swaps:
            k = np.asarray(select(old))[:, None]
            out = out * (1 - k) + np.asarray(color) * (0.35 + 1.5 * light) * k
        return out

    def dull(self, p, old):
        return np.stack([old[:, 0], np.maximum(old[:, 1], self.rough), old[:, 2] * 0.3], 1)


class Curl(Bend):
    """把 where 的地方繞著一條軸轉過去：手指握攏。angle：度"""

    def __init__(self, where, at, axis, angle):
        self.where, self.at, self.angle = where, np.asarray(at, "f8"), np.radians(angle)
        self.axis = np.asarray(axis, "f8") / np.linalg.norm(axis)

    def apply(self, riser):
        a = (np.asarray(self.where(riser.rest), "f8") * self.angle)[:, None]
        spin = lambda d: d * np.cos(a) + np.cross(self.axis, d) * np.sin(a) + self.axis * (d @ self.axis)[:, None] * (1 - np.cos(a))
        riser.pos = self.at + spin(riser.pos - self.at)
        riser.nrm = spin(riser.nrm)


class Rind(Skin):
    """石頭從鎧甲長出來：表面鼓起一粒粒的岩塊，顏色換成石頭。where(p)：0～1，越大越密；thick：最厚多少；grain：每單位長度幾粒"""

    def __init__(self, where, thick, grain, stone, lime, seed=5):
        self.where, self.thick, self.grain, self.stone, self.lime, self.seed = where, thick, grain, stone, lime, seed

    def cover(self, p):
        """石頭從哪裡開始蓋住金屬：邊緣是一塊塊的，不是一條線"""
        edge = 0.65 * noise(p, self.grain * 0.6, self.seed) + 0.35 * noise(p, self.grain * 1.7, self.seed + 1)
        return smooth(0.0, 0.12, self.where(p) - edge)

    def lumps(self, p):
        return 0.6 * noise(p, self.grain, self.seed + 2) + 0.4 * noise(p, self.grain * 2.2, self.seed + 3)

    def rise(self, p):
        return self.thick * (0.35 + self.lumps(p))

    def tint(self, p, old):
        rise = self.lumps(p)[:, None]
        fleck = noise(p, self.grain * 7, self.seed + 4)[:, None]
        under = old.mean(1, keepdims=True)
        base = np.asarray(self.stone) * (0.55 + 0.75 * rise) * (0.85 + 0.3 * fleck)
        return base + np.asarray(self.lime) * smooth(0.62, 0.78, rise) * 0.25 + (under - 0.3) * 0.12

    def dull(self, p, old):
        return np.stack([old[:, 0], np.full(len(p), 0.92), np.zeros(len(p))], 1)
