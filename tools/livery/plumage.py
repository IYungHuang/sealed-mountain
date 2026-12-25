"""羽毛：依身體部位一根一根種上去，寫進顏色、粗糙度與法線貼圖。
一個羽區（Tract）只說兩件事：蓋哪裡、羽毛往哪個方向長；長相由兩種羽毛（Scale 鱗狀覆羽、Vane 長飛羽）決定。
新的鳥獸＝換一組羽區。"""
import io
from abc import ABC, abstractmethod

import numpy as np
from PIL import Image

from steps import noise, smooth
from swell import Bend


def chance(a, b, seed):
    """每一根羽毛自己的亂數 0～1"""
    h = (a.astype("i8") * 374761393 + b.astype("i8") * 668265263 + seed * 144665) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535


def tip(x, row, col, luck):
    """羽尖的輪廓：圓的，長短不一，羽枝分岔成毛邊"""
    split = np.abs(np.sin((x * (9 + 5 * luck) + luck * 7) * np.pi)) ** 6
    return 1 - 0.40 * np.abs(2 * x) ** 2.1 - 0.16 * luck - 0.05 * split


def barbs(x, y, fine):
    """羽枝：從羽軸往兩側斜斜長出去的細紋，-1～1"""
    return np.sin((np.abs(x) * 1.1 - y * 1.9) * fine * 2 * np.pi)


class Feather(ABC):
    @abstractmethod
    def grow(self, u, v, seed):
        """u：往羽尖第幾排；v：橫向第幾根 → dict(on 有沒有蓋到, high 高低, shade 被上一根壓住的暗, fringe 羽緣, shaft 羽軸, luck 每根的亂數)"""


class Scale(Feather):
    """一片疊一片的覆羽：靠頭的壓在上面，羽尖是圓的。rows：最多長到第幾排"""

    LONG = 1.95

    def __init__(self, rows=1e9):
        self.rows = rows

    def grow(self, u, v, seed):
        n = len(u)
        out = {k: np.zeros(n) for k in ("on", "high", "shade", "fringe", "shaft", "luck")}
        over = np.full(n, 9.0)
        for k in (0, 1):
            row = np.floor(u) - k
            y = (u - row) / self.LONG
            side = v + 0.5 * (row % 2)
            col = np.floor(side)
            x = side - col - 0.5
            luck = chance(row, col, seed)
            left = tip(x, row, col, luck) - y
            on = (left > 0) & (row < self.rows) & (row >= 0)
            fresh = {
                "on": np.ones(n),
                "high": 0.62 * y + 0.22 * (1 - (2 * x) ** 2) + 0.05 * barbs(x, y, 7),
                "shade": 0.94 + 0.12 * barbs(x, y, 7),
                "fringe": smooth(0.16, 0.0, left) * (0.35 + 0.65 * luck),
                "shaft": smooth(0.05, 0.012, np.abs(x)) * smooth(0.02, 0.2, left),
                "luck": luck,
            }
            # 被上面那片蓋住的邊緣有陰影
            if k == 1:
                out["shade"] = np.where(out["on"] > 0, smooth(0.0, 0.2, over_gap(u, v, self.LONG, seed)), 1)
            for name, val in fresh.items():
                out[name] = np.where(on, val, out[name])
        return out


def over_gap(u, v, long, seed):
    """離上一排那片羽毛的尖端還有多遠；剛露出來的地方是 0"""
    row = np.floor(u) - 1
    side = v + 0.5 * (row % 2)
    col = np.floor(side)
    x = side - col - 0.5
    return (u - row) / long - tip(x, row, col, chance(row, col, seed))


class Vane(Feather):
    """長飛羽：一根根並排，一側壓著隔壁；羽軸偏前緣，羽枝斜斜往外"""

    def grow(self, u, v, seed):
        col = np.floor(v)
        x = v - col
        return {
            "on": np.ones(len(u)),
            "high": 0.9 * x + 0.12 * np.sin((x * 3.2 + u * 9) * 6.28) * 0.35,
            "shade": smooth(0.0, 0.3, x),
            "fringe": smooth(0.84, 0.97, x),
            "shaft": smooth(0.045, 0.012, np.abs(x - 0.42)),
            "luck": chance(col, col * 0, seed),
        }


class Tract:
    """where(p)：0～1；lay(p) → (u, v)；deep：羽毛疊起來多厚；tone：底色"""

    def __init__(self, where, lay, feather, tone, deep=0.012, seed=1):
        self.where, self.lay, self.feather, self.tone, self.deep, self.seed = where, lay, feather, np.asarray(tone), deep, seed


class Plumage(Bend):
    """tracts：由下往上疊；fringe：羽緣的顏色；sheen：羽面偏的冷光；bare(p)：不長羽毛的地方"""

    def __init__(self, tracts, fringe, sheen, bare, rough=0.8, pale=0.34):
        self.tracts, self.fringe, self.sheen, self.bare, self.rough, self.pale = tracts, np.asarray(fringe), np.asarray(sheen), bare, rough, pale

    def apply(self, riser):
        glb, mat = riser.glb, riser.glb.json["materials"][0]
        pbr, textures = mat["pbrMetallicRoughness"], riser.glb.json["textures"]
        slot = lambda t: textures[t["index"]]["source"]
        color, orm, bump = slot(pbr["baseColorTexture"]), slot(pbr["metallicRoughnessTexture"]), slot(mat["normalTexture"])
        page = np.asarray(Image.open(io.BytesIO(glb.image(color))).convert("RGB")).astype("f4") / 255
        size = page.shape[0]
        at, used = riser.origin(size)
        tint = page[used].astype("f8")
        high, dull = np.zeros(len(at)), np.full(len(at), 0.9)
        clear = 1 - np.asarray(self.bare(at), "f8")
        for t in self.tracts:
            u, v = t.lay(at)
            f = t.feather.grow(u, v, t.seed)
            k = np.asarray(t.where(at), "f8") * f["on"] * clear
            tone = t.tone * (0.72 + 0.56 * f["luck"])[:, None]
            tone = tone * (1 - 0.35 * f["high"][:, None].clip(0, 1)) + self.sheen * (0.35 * f["high"] * f["luck"])[:, None]
            tone = tone * (0.28 + 0.72 * f["shade"])[:, None]
            worn = 0.45 + 0.75 * noise(at, 6, t.seed + 3)
            tone = tone + self.fringe * ((self.pale * f["fringe"] + 0.26 * f["shaft"]) * worn * f["shade"])[:, None]
            tint = tint * (1 - k[:, None]) + tone * k[:, None]
            high = high * (1 - k) + (f["high"] * t.deep) * k
            dull = dull * (1 - k) + (self.rough + 0.16 * (1 - f["high"])) * k
        self.write(glb, color, page, used, tint)
        shine = np.asarray(Image.open(io.BytesIO(glb.image(orm))).convert("RGB")).astype("f4") / 255
        there = np.asarray(Image.fromarray(used).resize(shine.shape[1::-1], Image.NEAREST))
        rough = np.zeros((size, size))
        rough[used] = dull
        rough = np.asarray(Image.fromarray(rough.astype("f4")).resize(shine.shape[1::-1]))
        shine = shine.copy()
        shine[there, 1] = rough[there]
        shine[there, 2] = 0
        self.write(glb, orm, shine)
        self.emboss(glb, bump, used, at, high)

    def emboss(self, glb, index, used, at, high):
        """高低 → 切線空間法線。每個方向各量自己跨了多遠，貼圖拉伸也不會變形"""
        size = used.shape[0]
        h, p = np.zeros((size, size)), np.zeros((size, size, 3))
        h[used], p[used] = high, at
        slope = []
        for axis in (1, 0):
            dh, dp = np.roll(h, -1, axis) - np.roll(h, 1, axis), np.linalg.norm(np.roll(p, -1, axis) - np.roll(p, 1, axis), axis=-1)
            ok = np.roll(used, -1, axis) & np.roll(used, 1, axis) & used & (dp < 0.03)
            slope.append(np.where(ok, dh / np.maximum(dp, 1e-5), 0).clip(-1.6, 1.6))
        n = np.stack([-slope[0], slope[1], np.ones_like(h)], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        self.write(glb, index, n * 0.5 + 0.5)

    @staticmethod
    def write(glb, index, page, used=None, values=None):
        page = page.copy()
        if used is not None:
            page[used] = values
        data = io.BytesIO()
        Image.fromarray((page.clip(0, 1) * 255).astype("u1")).save(data, "JPEG", quality=93)
        glb.set_image(index, data.getvalue())
