"""改裝的步驟。每一種改法是一個 Step；換一位英雄只要另寫一份步驟清單。"""
from abc import ABC, abstractmethod

import numpy as np


def rgb(code):
    return np.array([int(code[i : i + 2], 16) / 255 for i in (1, 3, 5)], "f4")


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(p, scale, seed=0):
    """平滑的三維雜訊，0～1"""
    q = np.asarray(p, "f8") * scale + 100
    i = np.floor(q).astype("i8")
    f = q - i
    f = f * f * (3 - 2 * f)
    total = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[..., 0] + dx) * 374761393 + (i[..., 1] + dy) * 668265263 + (i[..., 2] + dz) * 2147483647 + seed * 144665) & 0xFFFFFFFF
                h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
                v = ((h ^ (h >> 16)) & 0xFFFF) / 65535
                wx = f[..., 0] if dx else 1 - f[..., 0]
                wy = f[..., 1] if dy else 1 - f[..., 1]
                wz = f[..., 2] if dz else 1 - f[..., 2]
                total = total + v * wx * wy * wz
    return total


class Step(ABC):
    @abstractmethod
    def apply(self, body):
        """直接改 body"""


class CutAway(Step):
    """切掉長在圓頂上的東西，補起破洞。horn(pos) 回傳哪些點要切；dome：補面往外鼓的中心與半徑"""

    def __init__(self, bone, horn, center, radii, patch):
        self.bone, self.horn, self.center, self.radii, self.patch = bone, horn, np.array(center), np.array(radii), patch

    def apply(self, body):
        gone = body.on(self.bone) & self.horn(body.pos)
        drop = gone[body.tris].any(1)
        keys, weld = np.unique((body.pos * 2e4).round().astype("i8"), axis=0, return_inverse=True)
        weld = weld.ravel()
        cut, kept = weld[body.tris[drop]], weld[body.tris[~drop]]
        edges = lambda t: {(a, b) for tri in t for a, b in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0]))}
        # 只留切口：被切掉的邊，另一側還在
        still = edges(kept)
        rim = {a: b for a, b in edges(cut) if (b, a) in still}
        first = {}
        for i, w in enumerate(weld):
            first.setdefault(w, i)
        body.tris = body.tris[~drop]
        # 切口的邊壓回圓頂上，不留一圈毛邊
        lip = np.isin(weld, list(rim.keys()))
        body.pos[lip] = self.seat(body.pos[lip])
        while rim:
            start, b = rim.popitem()
            loop = [start]
            while b != start and b in rim:
                loop.append(b)
                b = rim.pop(b)
            if len(loop) < 3:
                continue
            ring = body.pos[[first[w] for w in loop]]
            self.close(body, ring)

    def close(self, body, ring):
        rows, mid = [ring], ring.mean(0)
        for k in (0.66, 0.33):
            rows.append(self.bulge(mid + (ring - mid) * k, 1 - k))
        rows.append(self.bulge(mid[None], 1))
        pos = np.concatenate(rows)
        n = (pos - self.center) / self.radii**2
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        m, tris = len(ring), []
        for r in range(2):
            for i in range(m):
                a, b = r * m + i, r * m + (i + 1) % m
                tris += [(a, b, b + m), (a, b + m, a + m)]
        tris += [(2 * m + i, 2 * m + (i + 1) % m, 3 * m) for i in range(m)]
        # 貼圖上借一塊沒人用的地方
        flat = pos[:, [2, 1]] - pos[:, [2, 1]].mean(0)
        uv = np.array(self.patch) + flat * 0.4
        body.grow(pos, n, uv, tris, self.bone)

    def seat(self, p):
        d = p - self.center
        return self.center + d / np.linalg.norm(d / self.radii, axis=1, keepdims=True)

    def bulge(self, p, k):
        return p + (self.seat(p) - p) * smooth(0, 1, k)


class CalmHem(Step):
    """破口收淺：低於 line 的下襬往 line 收回一部分"""

    def __init__(self, bones, line, keep):
        self.bones, self.line, self.keep = bones, line, keep

    def apply(self, body):
        m = body.on(self.bones) & (body.pos[:, 1] < self.line)
        body.pos[m, 1] = self.line + (body.pos[m, 1] - self.line) * self.keep


class Paint(Step):
    """依身體上的位置重新上色。look(body, at, facing, old) 回傳顏色、粗糙、金屬"""

    def __init__(self, where, look):
        self.where, self.look = where, look

    def apply(self, body):
        m = self.where(body)
        color, rough, metal = self.look(body.at[m], body.facing[m], body.color[m])
        body.color[m] = color
        body.orm[m, 1], body.orm[m, 2] = rough, metal


class Blank(Step):
    """沒有三角形用到的區域塗成單色，給補面與掛件取色"""

    def __init__(self, center, radius, color, rough, metal):
        self.center, self.radius, self.color, self.rough, self.metal = center, radius, rgb(color), rough, metal

    def apply(self, body):
        size = body.color.shape[0]
        y, x = np.mgrid[0:size, 0:size] / size
        m = np.hypot(x - self.center[0], y - self.center[1]) < self.radius
        if (body.bone[m] >= 0).any():
            raise ValueError("這塊貼圖有人在用")
        body.color[m], body.orm[m, 1], body.orm[m, 2] = self.color, self.rough, self.metal


class Badge(Step):
    """拆掉徽記留下的印子：沒褪色的布，加一圈針孔。shape(x, y) 回傳到邊線的距離，內負外正，可以有好幾條線"""

    def __init__(self, where, center, shapes, cloth, thread, pitch=0.017, dot=0.0042):
        self.where, self.center, self.shapes = where, center, shapes
        self.cloth, self.thread, self.pitch, self.dot = rgb(cloth), rgb(thread), pitch, dot

    def apply(self, body):
        m = self.where(body) & (body.facing[..., 2] < -0.25)
        p = body.at[m]
        x, y = p[:, 0] - self.center[0], p[:, 1] - self.center[1]
        color, flare = body.color[m], body.flare[m]
        for i, shape in enumerate(self.shapes):
            d = shape(x, y)
            if i == 0:
                worn = 0.8 + 0.2 * noise(p, 60, 3)
                inside = smooth(0.004, -0.004, d)[:, None]
                color = color + (self.cloth * worn[:, None] - color) * inside * 0.92
                flare[:, 0] = np.maximum(flare[:, 0], inside[:, 0] * 0.1)
            holes = self.holes(shape)
            away = np.hypot(x[:, None] - holes[None, :, 0], y[:, None] - holes[None, :, 1])
            # 線是硬拆的：有的洞被扯大，有的還卡著線頭，有的幾乎合起來了
            pull = (0.35 + 0.65 * np.random.default_rng(7 + i).random(len(holes)))[away.argmin(1)]
            hole = smooth(self.dot * (0.6 + 0.4 * pull), self.dot * 0.4, away.min(1)) * pull
            color = color + (self.thread - color) * hole[:, None] * 0.85
            line = smooth(0.006, 0.001, np.abs(d))
            flare[:, 0] = np.maximum(flare[:, 0], np.maximum(hole, line * 0.55))
        body.color[m], body.flare[m] = color, flare

    def holes(self, shape):
        """沿著邊線每隔 pitch 打一個洞"""
        g = np.arange(-0.25, 0.25, 0.0015)
        gx, gy = np.meshgrid(g, g)
        on = np.abs(shape(gx.ravel(), gy.ravel())) < 0.0012
        pts = np.c_[gx.ravel(), gy.ravel()][on]
        out = []
        while len(pts):
            out.append(pts[0] if not out else pts[np.argmin(np.hypot(*(pts - out[-1]).T))])
            pts = pts[np.hypot(*(pts - out[-1]).T) > self.pitch]
        return np.array(out)


class Lining(Step):
    """披風朝身體的那一面：平時低調，出招才亮"""

    def __init__(self, bones, color):
        self.bones, self.color = bones, rgb(color)

    def apply(self, body):
        m = body.texels(self.bones) & (body.facing[..., 2] > 0.25)
        p = body.at[m]
        body.color[m] = self.color * (0.9 + 0.16 * noise(p * [1, 0.25, 1], 40))[:, None]
        body.orm[m, 1], body.orm[m, 2] = 0.6, 0
        body.flare[m, 1] = 0.55 + 0.45 * noise(p * [1, 0.2, 1], 26, 5)


class Drip(Step):
    """滴在表面的一團：封蠟。往 -normal 方向找到表面再貼上去"""

    def __init__(self, bone, at, normal, radius, patch, seed=2):
        self.bone, self.at, self.normal = bone, np.array(at), np.array(normal) / np.linalg.norm(normal)
        self.radius, self.patch, self.seed = radius, patch, seed

    def apply(self, body):
        up = np.array([0.0, 1, 0])
        side = np.cross(up, self.normal)
        side /= np.linalg.norm(side)
        up = np.cross(self.normal, side)
        rings, seg, pos, uv = 5, 22, [], []
        for r in range(rings + 1):
            for s in range(seg):
                a = s / seg * np.pi * 2
                wob = 1 + 0.16 * np.sin(a * 3 + self.seed) + 0.09 * np.sin(a * 5 + self.seed * 2)
                k = r / rings
                # 中間被印章壓下去，邊上鼓起一圈
                h = 0.3 + 0.5 * np.exp(-(((k - 0.72) / 0.17) ** 2)) if k < 0.97 else -0.5
                pos.append((side * np.cos(a) + up * np.sin(a)) * k * wob * self.radius + self.normal * h * self.radius * 0.55)
                uv.append(np.array(self.patch) + np.array([np.cos(a), np.sin(a)]) * k * 0.02)
        pos = np.array(pos) + self.hit(body)
        tris = []
        for r in range(rings):
            for s in range(seg):
                a, b = r * seg + s, r * seg + (s + 1) % seg
                tris += [(a, a + seg, b + seg), (a, b + seg, b)]
        tris = np.array(tris)
        n = np.zeros_like(pos)
        face = np.cross(pos[tris[:, 1]] - pos[tris[:, 0]], pos[tris[:, 2]] - pos[tris[:, 0]])
        for k in range(3):
            np.add.at(n, tris[:, k], face)
        n[:seg] = self.normal
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
        body.grow(pos, n, uv, tris, self.bone)

    def hit(self, body):
        a, b, c = (body.pos[body.tris[:, k]] for k in range(3))
        d = -self.normal
        e1, e2 = b - a, c - a
        h = np.cross(d, e2)
        det = (e1 * h).sum(1)
        with np.errstate(all="ignore"):
            s = self.at - a
            u = (s * h).sum(1) / det
            q = np.cross(s, e1)
            v = (d * q).sum(1) / det
            t = (e2 * q).sum(1) / det
        ok = (np.abs(det) > 1e-12) & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0)
        if not ok.any():
            raise ValueError("封蠟沒有碰到身體")
        return self.at + d * t[ok].min()
