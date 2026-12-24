"""石化：從身上任何一塊表面往外長出薄薄一層石粒，貼著底下的形狀。
一粒粒的大小由 Growth.grain 決定、厚薄由 Growth.thick 決定；幾粒合成一塊，掛在同一根 Shell 骨頭上，遊戲裡才能一塊塊剝落。"""
from abc import ABC, abstractmethod

import numpy as np
from mathutils.bvhtree import BVHTree

from masonry import Masonry, ball, split
from steps import Step, noise, smooth


class Growth(ABC):
    """長在哪裡、長多厚。p 都是模型座標"""

    @abstractmethod
    def grain(self, p):
        """這裡一粒多大"""

    @abstractmethod
    def thick(self, p):
        """這裡多厚"""

    @abstractmethod
    def cover(self, p):
        """這裡要不要長：大於 0 就長"""

    def healed(self):
        """粒與粒之間有幾成的縫癒合了：越多越像一整片岩面，越少越像卵石"""
        return 0.3

    def bone(self, p):
        """這一塊跟著哪根骨頭"""
        return "Chest"

    def bare(self, p):
        """到要露出來的地方（眼睛）的距離，內負外正；不留洞就不用寫"""
        return None


class Rays:
    """從哪裡往外看。預設是一個點往四面八方。reach：看多遠，再過去就是別的部位了"""

    def __init__(self, center, reach=1.2):
        self.center, self.reach = np.array(center, "f8"), reach

    def cast(self, way):
        return np.tile(self.center, (len(way), 1)), way


class Along(Rays):
    """沿著一根軸往旁邊看：手臂、腿這類長條"""

    def __init__(self, a, b, reach=0.24):
        super().__init__((np.array(a) + b) / 2, reach)
        self.half = (np.array(b) - a) / 2
        self.axis = self.half / np.linalg.norm(self.half)

    def cast(self, way):
        t = way @ self.axis
        side = way - t[:, None] * self.axis
        return self.center + t[:, None] * self.half, side / np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6)


def nearest(p, seeds, k=2, step=20000):
    """離每個點最近的 k 顆種子：距離與編號"""
    far, who = np.empty((len(p), k), "f4"), np.empty((len(p), k), "i4")
    s = seeds.astype("f4")
    for i in range(0, len(p), step):
        q = p[i : i + step].astype("f4")
        d = (q * q).sum(1)[:, None] - 2 * q @ s.T + (s * s).sum(1)
        w = np.argpartition(d, k - 1, 1)[:, :k]
        d = np.take_along_axis(d, w, 1)
        o = np.argsort(d, 1)
        who[i : i + step] = np.take_along_axis(w, o, 1)
        far[i : i + step] = np.sqrt(np.take_along_axis(d, o, 1).clip(0))
    return far, who


class Crust(Masonry):
    """on：長在哪幾塊零件上（貼圖空地的名字）；rays：從哪裡往外看；chunks：大概分成幾塊剝落；fine(p)：哪裡的網格要切細"""

    def __init__(self, name, page, on, rays, growth, chunks, first, level=5, fine=None, seed=3, axes=None):
        super().__init__(name, page, None, rays.center, chunks, None, growth.bone, 0.01, None, level, seed, first, axes, solid=True)
        self.over, self.rays, self.growth, self.fine = on, rays, growth, fine
        self.holes = None if growth.bare(np.zeros((1, 3))) is None else growth.bare

    def outward(self, way):
        return self.rays.cast(way)[1]

    def surface(self, way):
        """底下那層最外面的位置。旁邊也看幾眼取最遠的，才不會有鼻尖或鬍子戳出來"""
        start, out = self.rays.cast(way)
        side = np.cross(out, [0.31, 0.9, 0.3])
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        up = np.cross(side, out)
        best, far = np.zeros(len(way)), self.rays.reach
        for a in (None, 0, 1, 2, 3, 4, 5):
            d = out if a is None else out + (side * np.cos(a * np.pi / 3) + up * np.sin(a * np.pi / 3)) * 0.022
            d = d / np.linalg.norm(d, axis=1, keepdims=True)
            for i in range(len(way)):
                hit = self.tree.ray_cast((start[i] + d[i] * far).tolist(), (-d[i]).tolist(), far)
                if hit[0] is not None and far - hit[3] > best[i]:
                    best[i] = far - hit[3]
        return start + out * best[:, None]

    def sow(self, p):
        """撒石粒：越要細的地方撒越密"""
        rnd = np.random.default_rng(self.seed)
        p = p[self.growth.cover(p) > -0.05]
        p = p[rnd.permutation(len(p))]
        size, kept = self.growth.grain(p) * rnd.choice([0.75, 1.0, 1.7], len(p), p=[0.3, 0.4, 0.3]), np.empty((0, 3))
        room = np.empty(0)
        for q, s in zip(p, size):
            if not len(kept) or (((kept - q) ** 2).sum(1) > (np.minimum(room, s) * 0.8) ** 2).all():
                kept, room = np.append(kept, q[None], 0), np.append(room, s)
        self.grains, self.sizes = kept, room
        self.tall = rnd.uniform(0.75, 1.0, len(kept))
        self.lean = rnd.normal(0, 0.08, (len(kept), 3))
        self.shade = rnd.uniform(0, 1, len(kept))

    def shaken(self, p):
        big, small = (np.stack([noise(p, s, k) for k in (81, 82, 83)], -1) - 0.5 for s in (38, 120))
        return p + big * 0.014 + small * 0.005

    def cells(self, p):
        """→ 到粒縫多遠、到塊縫多遠、哪一粒"""
        far, who = nearest(self.shaken(p), self.grains, 3)
        gap = (far[:, 1] - far[:, 0]) / 2
        chunk = self.chunk[who]
        seam = np.where(chunk[:, 0] != chunk[:, 1], gap, np.where(chunk[:, 0] != chunk[:, 2], (far[:, 2] - far[:, 0]) / 2, 1.0))
        a, b = np.sort(who[:, :2], 1).T
        whole = np.modf(np.abs(np.sin(a * 12.9898 + b * 78.233) * 43758.5453))[0] < self.growth.healed()
        whole &= chunk[:, 0] == chunk[:, 1]
        return np.where(whole, gap + self.sizes[who[:, 0]] * 0.2, gap), seam, who[:, 0]

    def gap(self, p):
        return self.cells(p)[1]

    def rise(self, p):
        """石粒的高低：平頂、縫裡低，每粒微微歪向一邊，表面有細麻點"""
        gap, _, who = self.cells(p)
        size = self.sizes[who]
        top = smooth(0, 0.17, gap / size) * self.tall[who]
        tilt = ((p - self.grains[who]) * self.lean[who]).sum(1)
        pits = noise(p, 150, 85) * 0.6 + noise(p, 330, 86) * 0.4
        return self.growth.thick(p) * (0.45 + 0.55 * top) + tilt + (pits - 0.5) * 0.0016

    def settle(self):
        way, tris = ball(4)
        p = self.surface(way)
        self.sow(self.surface(ball(5)[0]))
        rnd = np.random.default_rng(self.seed + 5)
        if np.isscalar(self.count):
            p = self.grains
            seeds = p[rnd.choice(len(p), self.count, replace=False)]
            for _ in range(8):
                near = nearest(p, seeds, 1)[1][:, 0]
                seeds = np.array([p[near == i].mean(0) if (near == i).any() else s for i, s in enumerate(seeds)])
        else:
            seeds = np.array(self.count, "f8")
        # 一粒整個歸某一塊，塊的邊緣才會沿著石粒走
        self.chunk = nearest(self.grains, seeds, 1)[1][:, 0]
        return seeds

    def apply(self, body):
        size = body.color.shape[0]
        x, y = np.clip((body.uv * size).astype(int), 0, size - 1).T
        mine = np.any([body.areas[n] for n in self.over], 0)[y, x]
        self.below = body.tris[mine[body.tris].all(1)]
        self.tree = BVHTree.FromPolygons(body.pos.astype("f8").tolist(), self.below.tolist())
        super().apply(body)

    def mesh(self):
        way, tris = ball(self.level)
        if self.fine is not None:
            way, tris = split(way, tris, lambda a, b, p=self.surface(way): np.where(self.fine(p[a]) & self.fine(p[b]), 0.5, np.nan))
        return way, tris

    def owners(self, middle):
        who = self.cells(middle)[2]
        # 離石粒太遠的面是射線打空或打到別處
        near = np.linalg.norm(middle - self.grains[who], axis=1) < self.sizes[who] * 2
        near &= self.growth.cover(middle) > -0.03
        return np.where((self.growth.cover(self.grains[who]) > 0) & near, self.chunk[who], -1)

    def torn(self, corners):
        # 相鄰兩條射線打到胸口與手臂各一點，中間會拉出一根尖刺
        long = np.linalg.norm(corners - np.roll(corners, 1, 1), axis=2).max(1)
        return long > np.median(long) * 5

    def heights(self, base):
        # 網格刻不出來的小石粒交給法線貼圖，免得邊緣成鋸齒
        k = smooth(0.012, 0.03, self.growth.grain(base))
        # 往邊緣漸漸變薄，貼著底下那層收尾
        edge = 0.3 + 0.7 * smooth(0.0, 0.045, self.growth.cover(base))
        return (self.rise(base) * k + self.growth.thick(base) * 0.85 * (1 - k)) * edge

    def lay(self, base, seed, rnd):
        return rnd.uniform(0, 0.25) * self.growth.thick(base)


class Emboss(Step):
    """把算出來的高低刻進法線貼圖。height(p)：模型單位的高度；force：刻多深"""

    def __init__(self, where, height, force=1.0):
        self.where, self.height, self.force = where, height, force

    def apply(self, body):
        m = self.where(body)
        h = np.zeros(m.shape, "f4")
        h[m] = self.height(body.at[m])
        slope = []
        for axis in (1, 0):
            on = m & np.roll(m, 1, axis) & np.roll(m, -1, axis)
            run = np.linalg.norm(np.roll(body.at, -1, axis) - np.roll(body.at, 1, axis), axis=-1)
            rise = np.roll(h, -1, axis) - np.roll(h, 1, axis)
            # 跨到別塊零件或縫隙牆面的地方不算
            slope.append(np.where(on & (run > 1e-6) & (run < 0.02), rise / np.maximum(run, 1e-6), 0).clip(-2, 2) * self.force)
        n = np.stack([-slope[0], slope[1], np.ones_like(h)], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        body.bump[m] = n[m] * 0.5 + 0.5
