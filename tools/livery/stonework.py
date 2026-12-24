"""山裡石像共用的做法：洗掉青苔與符文、鐵扒釘、灰漿、會變色的裂紋。倒在門上的那尊與站著打的都用這一份。"""
import numpy as np

from herlan import LIME, rock, veins
from loft import Loft
from steps import Step, noise, smooth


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


class Region(Step):
    """石像現有的表面取個名字，風化層才知道要長在誰身上"""

    def __init__(self, name):
        self.name = name

    def apply(self, body):
        if not hasattr(body, "areas"):
            body.areas = {}
        body.areas[self.name] = body.bone >= 0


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


def mean_around(px, reach):
    """每個像素周圍 reach 格內的平均"""
    for axis in (0, 1):
        n = px.shape[axis]
        total = np.concatenate([np.zeros_like(px.take([0], axis)), px.cumsum(axis, dtype="f8")], axis)
        lo, hi = np.clip(np.arange(n) - reach, 0, n), np.clip(np.arange(n) + reach + 1, 0, n)
        px = (total.take(hi, axis) - total.take(lo, axis)) / (hi - lo).reshape((-1, 1) if axis == 0 else (1, -1))
    return px


class Scour(Step):
    """青苔與符文整塊刮掉，用四周的石面補上，不留印子。spare：(中心, 半徑) 裡面先別動（眼睛）"""

    def __init__(self, spare, reach=40):
        self.spare, self.reach = spare, reach

    def apply(self, body):
        old = body.origin
        red, green, blue = np.moveaxis(old, -1, 0)
        m = body.bone >= 0
        odd = np.maximum(smooth(0.015, 0.06, green - red), smooth(0.06, 0.15, blue - red))
        odd = np.clip(mean_around(odd, 5) * 2.5, 0, 1) * (np.linalg.norm(body.at - np.array(self.spare[0]), axis=-1) > self.spare[1])
        clean = m * (1 - odd)
        around, weight = np.zeros_like(old), np.zeros(m.shape)
        # 先用近的補，近處也髒就看遠一點
        for reach in (self.reach, self.reach * 4):
            w = mean_around(clean, reach)
            for k in range(3):
                around[..., k] += mean_around(old[..., k] * clean, reach) * (weight < 0.15)
            weight += w * (weight < 0.15)
        fill = around / np.maximum(weight, 1e-4)[..., None]
        fill *= (0.8 + 0.4 * noise(body.at.reshape(-1, 3), 30, 77).reshape(m.shape))[..., None]
        k = (odd * m)[..., None]
        body.origin[:] = old + (fill - old) * k
        body.color[:] = body.color + (fill - body.color) * k


class Mortar(Step):
    """石塊之間填石灰漿：原本貼圖上比周圍暗的細線就是石縫。amount：填多滿；reach：看周圍幾格"""

    def __init__(self, amount=1.0, reach=22):
        self.amount, self.reach = amount, reach

    def apply(self, body):
        m = body.bone >= 0
        old = body.origin
        lum = np.where(m, old.mean(-1), old[m].mean())
        # 青苔也比較暗，但那是一大片綠的
        moss = smooth(0.03, 0.1, old[..., 1] - old[..., 0])
        seam = smooth(0.028, 0.065, mean_around(lum, self.reach) - lum) * (1 - moss)
        at = body.at[m]
        fill = seam[m] * smooth(0.3, 0.55, noise(at, 7, 35)) * self.amount
        body.color[m] += (LIME * (0.95 + 0.3 * noise(at, 60, 36))[:, None] - body.color[m]) * fill[:, None]
        body.orm[m, 1] = np.maximum(body.orm[m, 1], 0.9 * fill)


class Eyes(Step):
    """眼睛：原本發青光的地方改成一直亮著的眼，顏色由遊戲給"""

    def __init__(self, middle, reach):
        self.middle, self.reach = np.array(middle), reach

    def apply(self, body):
        old = body.origin
        m = (body.bone >= 0) & (np.linalg.norm(body.at - self.middle, axis=-1) < self.reach)
        k = smooth(0.12, 0.35, old[..., 2] - old[..., 0]) * m
        body.color[:] = body.color * (1 - 0.8 * k)[..., None]
        body.flare[..., 1] = np.maximum(body.flare[..., 1], k)


class Cracks(Step):
    """全身的裂紋：平常只是暗線，發怒時從 heart 往外亮。share：多少地方有；spare：(中心, 半徑) 裡面不裂（臉）"""

    def __init__(self, spare, scale=5, share=0.4, wide=0.0042, seed=81):
        self.spare, self.scale, self.share, self.wide, self.seed = spare, scale, share, wide, seed

    def apply(self, body):
        m = (body.bone >= 0) & ~body.kept
        at = body.at[m]
        here = smooth(1 - self.share - 0.08, 1 - self.share + 0.08, noise(at, 3.5, self.seed + 1))
        here = here * smooth(self.spare[1], self.spare[1] + 0.05, np.linalg.norm(at - np.array(self.spare[0]), axis=1))
        v = smooth(self.wide, self.wide * 0.25, veins(at, self.scale, self.seed)) * here
        body.flare[m, 0] = np.maximum(body.flare[m, 0], v * 0.4)
        body.color[m] *= (1 - 0.4 * v)[:, None]
