"""石殼：把一個外形裂成一塊塊互相咬合的石頭，每塊有自己的骨頭，遊戲裡才能一塊塊剝落。"""
import bmesh
import numpy as np

from loft import plot, weigh, weld_normals
from steps import Step, noise, smooth


def ball(level):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1)
    bm.verts.ensure_lookup_table()
    pos = np.array([v.co[:] for v in bm.verts])
    tris = np.array([[v.index for v in f.verts] for f in bm.faces])
    bm.free()
    return pos / np.linalg.norm(pos, axis=1, keepdims=True), tris


def melt(a, b, k):
    """兩個外形黏在一起，交界圓滑"""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def egg(p, center, radii):
    q = (p - center) / radii
    k = np.linalg.norm(q, axis=-1)
    return (k - 1) * np.min(radii)


def split(way, tris, where):
    """在邊上加點，把三角形切開；相鄰的三角形共用同一個新點，不會裂開。where(a, b)：每條邊切在哪裡（0–1），不切的回傳 nan"""
    ends = np.sort(np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]), 1)
    edges, back = np.unique(ends, axis=0, return_inverse=True)
    t = where(edges[:, 0], edges[:, 1])
    cut = ~np.isnan(t)
    fresh = np.full(len(edges), -1)
    fresh[cut] = len(way) + np.arange(cut.sum())
    a, b = way[edges[cut, 0]], way[edges[cut, 1]]
    new = a + (b - a) * t[cut, None]
    way = np.concatenate([way, new / np.linalg.norm(new, axis=1, keepdims=True)])
    out = []
    for tri, mid in zip(tris, fresh[back.reshape(3, -1).T]):
        marks = (mid >= 0).sum()
        if marks == 0:
            out.append(tri)
            continue
        # 轉到固定的樣子再切：一刀時切在第一邊，兩刀時沒切的是第三邊
        k = {1: int(mid.argmax()), 2: int(mid.argmin() + 1) % 3, 3: 0}[int(marks)]
        (a, b, c), (m, n, o) = np.roll(tri, -k), np.roll(mid, -k)
        out += {1: [(a, m, c), (m, b, c)], 2: [(m, b, n), (a, m, n), (a, n, c)], 3: [(a, m, o), (m, b, n), (o, n, c), (m, n, o)]}[int(marks)]
    return way, np.array(out)


class Masonry(Step):
    """hull(p)：到外形的距離，內負外正，從 center 看出去不能有重疊；count：大概幾塊，或直接給一串石塊中心；keep(石塊中心)：哪些塊要留；
    parent(石塊中心)：掛在哪根骨頭下；holes(p)：到要挖空的地方（眼縫）的距離，內負外正；first：石塊骨頭從幾號開始編；
    axes：貼圖繞著哪根軸攤開（第二欄是軸），石塊朝上仰時要跟著轉；
    solid：整塊實心，切面封起來（不然是貼在身上的薄殼，翻過來是空的）"""

    def __init__(self, name, page, hull, center, count, keep, parent, thick=0.035, holes=None, level=5, seed=3, first=0, axes=None, solid=False):
        self.name, self.page, self.hull, self.center = name, page, hull, np.array(center)
        self.count, self.keep, self.parent, self.thick = count, keep, parent, thick
        self.holes, self.level, self.seed, self.first = holes, level, seed, first
        self.axes, self.solid = np.eye(3) if axes is None else axes, solid
        self.blocks = []

    def surface(self, way):
        far, near = np.full(len(way), 1.2), np.zeros(len(way))
        for _ in range(26):
            mid = (far + near) / 2
            out = self.hull(self.center + way * mid[:, None]) > 0
            far, near = np.where(out, mid, far), np.where(out, near, mid)
        return self.center + way * far[:, None]

    def settle(self):
        """石塊中心：先撒點，再往各自範圍的中央推幾次，大小才平均"""
        way, _ = ball(4)
        p = self.surface(way)
        if not np.isscalar(self.count):
            return self.surface((np.array(self.count) - self.center) / np.linalg.norm(np.array(self.count) - self.center, axis=1, keepdims=True))
        rnd = np.random.default_rng(self.seed)
        seeds = p[rnd.choice(len(p), self.count, replace=False)]
        for _ in range(6):
            near = self.to(p, seeds).argmin(1)
            seeds = np.array([p[near == i].mean(0) if (near == i).any() else s for i, s in enumerate(seeds)])
        return seeds

    @staticmethod
    def to(p, seeds):
        # 橫長的石塊：上下的距離算重一點；邊界抖一下才不會筆直
        shake = np.stack([noise(p, 14, k) for k in (31, 32, 33)], -1) - 0.5
        d = (p + shake * 0.03)[..., None, :] - seeds
        return np.sqrt((d * d * [1, 1.7, 1]).sum(-1))

    def gap(self, p):
        """到最近那條石縫多遠"""
        d = np.sort(self.to(p, self.seeds), -1)
        return (d[..., 1] - d[..., 0]) / 2

    def pierce(self, way, tris):
        """洞的附近先切細，再沿著洞的邊線切一刀，邊緣才乾淨"""
        for reach in (0.03, 0.015):
            far = self.holes(self.surface(way))
            way, tris = split(way, tris, lambda a, b: np.where(np.minimum(np.abs(far[a]), np.abs(far[b])) < reach, 0.5, np.nan))
        far = self.holes(self.surface(way))
        far = np.where(np.abs(far) < 1e-5, 1e-5, far)
        # 洞的距離只在正面有意義，跨到背面的邊不算
        real = lambda a, b: (far[a] * far[b] < 0) & (np.maximum(far[a], far[b]) < 0.5)
        return split(way, tris, lambda a, b: np.where(real(a, b), far[a] / np.where(real(a, b), far[a] - far[b], 1), np.nan))

    def mesh(self):
        return ball(self.level)

    def outward(self, way):
        return way

    def owners(self, middle):
        """每片三角形歸哪一塊；-1 是不要"""
        return self.to(middle, self.seeds).argmin(1)

    def torn(self, corners):
        """哪些面橫跨了兩塊不相連的表面，不要"""
        return np.zeros(len(corners), bool)

    def heights(self, base):
        """石頭表面：邊角磨圓，面上有鑿痕"""
        return smooth(0, 0.016, self.gap(base)) * self.thick * 0.55 + (noise(base, 9, 5) - 0.5) * 0.04 + (np.abs(noise(base, 26, 6) - 0.5) - 0.15) * 0.016

    def lay(self, base, seed, rnd):
        """每塊的高低與傾斜都不同，才像砌上去的"""
        tilt = (base - seed) @ rnd.normal(0, 0.16, 3)
        return rnd.uniform(-0.5, 1.3) * self.thick * 0.5 + tilt * smooth(0, 0.03, self.gap(base))

    @staticmethod
    def lid(pos, faces, rim, out):
        """每一圈切口往它自己的中央封成一面。pos 前半是外面、後半是裡面"""
        n = len(out)
        ring = np.arange(n)
        for _ in range(n):
            low = np.minimum(ring[rim[:, 0]], ring[rim[:, 1]])
            new = ring.copy()
            np.minimum.at(new, rim[:, 0], low)
            np.minimum.at(new, rim[:, 1], low)
            if (new == ring).all():
                break
            ring = new
        ways = [out, out]
        for k in np.unique(ring[rim[:, 0]]):
            mine = rim[ring[rim[:, 0]] == k]
            pos = np.concatenate([pos, pos[mine[:, 0] + n].mean(0)[None]])
            ways.append(out[mine[:, 0]].mean(0)[None])
            tip = np.full(len(mine), len(pos) - 1)
            faces = np.concatenate([faces, np.stack([mine[:, 1] + n, mine[:, 0] + n, tip], 1)])
        way = np.concatenate(ways)
        return pos, faces, way / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)

    def apply(self, body):
        self.seeds = self.settle()
        way, tris = self.mesh()
        if self.holes is not None:
            way, tris = self.pierce(way, tris)
        base = self.surface(way)
        whose = np.where(self.torn(base[tris]), -1, self.owners(base[tris].mean(1)))
        at = plot(body, self.name, *self.page)
        rnd = np.random.default_rng(self.seed + 1)
        rise = self.heights(base)
        aim = self.outward(way)
        chosen = [i for i, s in enumerate(self.seeds) if self.keep is None or self.keep(s)]
        for i in chosen:
            mine = tris[whose == i]
            if self.holes is not None:
                mine = mine[self.holes(base[mine].mean(1)) > 0]
            if not len(mine):
                continue
            seed = self.seeds[i]
            used, local = np.unique(mine, return_inverse=True)
            local = local.reshape(-1, 3)
            look, out = way[used], aim[used]
            height = rise[used] + self.lay(base[used], seed, rnd)
            pairs = np.concatenate([local[:, [0, 1]], local[:, [1, 2]], local[:, [2, 0]]])
            back = {(b, a) for a, b in pairs}
            rim = np.array([e for e in map(tuple, pairs) if e not in back])
            n = len(used)
            # 邊緣照三角形切會是鋸齒，沿著邊線拉順
            flat, h = base[used].copy(), height.copy()
            after, before = np.full(n, -1), np.full(n, -1)
            after[rim[:, 0]], before[rim[:, 1]] = rim[:, 1], rim[:, 0]
            deep = np.full(n, self.thick)
            on = (after >= 0) & (before >= 0)
            if self.holes is not None:
                # 眼縫不能被拉順填掉；那裡的石頭也要薄，斜著看才看得進去
                far = self.holes(flat)
                on &= far > 0.003
                # 洞口的點推到眼縫的邊線上
                lip = ((after >= 0) | (before >= 0)) & (np.abs(far) < 0.003)
                e = 1e-4
                slope = np.stack([(self.holes(flat + d) - far) / e for d in np.eye(3) * e], -1)
                flat[lip] -= slope[lip] * far[lip, None]
                deep *= 0.25 + 0.75 * smooth(0.005, 0.05, far)
                h *= 0.35 + 0.65 * smooth(0.0, 0.03, far)
            on = np.flatnonzero(on)
            for _ in range(5):
                flat[on] = (flat[on] * 2 + flat[after[on]] + flat[before[on]]) / 4
                h[on] = (h[on] * 2 + h[after[on]] + h[before[on]]) / 4
            top, low = flat + out * h[:, None], flat - out * deep[:, None]
            wall = np.concatenate([np.stack([rim[:, 1], rim[:, 0], rim[:, 0] + n], 1), np.stack([rim[:, 1], rim[:, 0] + n, rim[:, 1] + n], 1)])
            pos = np.concatenate([top, low])
            faces = np.concatenate([local, wall, local[:, ::-1] + n])
            if self.solid:
                # 封口排在前面：貼圖上重疊的地方以石頭正面為準
                pos, faces, look = self.lid(pos, wall, rim, look)
                faces = np.concatenate([faces, local])
            turn = lambda d: np.arctan2(d @ self.axes[:, 0], d @ self.axes[:, 2]) / (2 * np.pi)
            middle = turn((seed - self.center) / np.linalg.norm(seed - self.center))
            u = middle + (turn(look) - middle + 0.5) % 1 - 0.5
            v = np.arccos(np.clip(look @ self.axes[:, 1], -1, 1)) / np.pi
            uv = at((u + 0.75) / 1.5, v)
            bone = f"Shell{self.first + len(self.blocks):02d}"
            body.add_bone(bone, self.parent(seed), seed)
            body.grow(pos, weld_normals(pos, faces), uv if self.solid else np.concatenate([uv, uv]), faces, skin=weigh(body, {bone: 1}, len(pos)))
            self.blocks.append((bone, seed))
