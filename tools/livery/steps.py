"""改裝的步驟。每一種改法是一個 Step；換一位英雄只要另寫一份步驟清單。"""
from abc import ABC, abstractmethod

import numpy as np

from glb import KIND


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
        body.kept |= m


class Reseat(Step):
    """補面的三角形整片只取一個像素的顏色，常取錯；範圍內的改去取指定的那一點"""

    def __init__(self, low, high, uv):
        self.low, self.high, self.uv = np.array(low), np.array(high), uv

    def apply(self, body):
        uv, pos = body.uv[body.tris], body.pos[body.tris]
        flat = (np.ptp(uv, axis=1) < 1e-5).all(1)
        inside = ((pos > self.low) & (pos < self.high)).all((1, 2))
        body.uv[body.tris[flat & inside]] = self.uv


class Badge(Step):
    """拆掉徽記留下的印子：沒褪色的布，加一圈針孔。shape(x, y) 回傳到邊線的距離，內負外正，可以有好幾條線"""

    def __init__(self, where, center, shapes, cloth, thread, normal=(0, 0, -1), pitch=0.017, dot=0.0042):
        self.where, self.center, self.shapes = where, np.array(center, "f8"), shapes
        self.cloth, self.thread, self.pitch, self.dot = rgb(cloth), rgb(thread), pitch, dot
        self.normal = np.array(normal, "f8") / np.linalg.norm(normal)

    def apply(self, body):
        m = self.where(body) & (body.facing @ self.normal > 0.25)
        p = body.at[m]
        side = np.cross([0, 1, 0], self.normal)
        side /= np.linalg.norm(side)
        x, y = (p - self.center) @ side, (p - self.center) @ np.cross(self.normal, side)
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
    """布朝身體的那一面：平時低調，出招才亮"""

    def __init__(self, where, color):
        self.where, self.color = where, rgb(color)

    def apply(self, body):
        m = self.where(body)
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
        pos = np.array(pos) + body.hit(self.at, -self.normal)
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


def shell(rows, close=True):
    """一排排的環接成皮；每排點數相同"""
    n, tris = len(rows[0]), []
    for r in range(len(rows) - 1):
        for i in range(n if close else n - 1):
            a, b = r * n + i, r * n + (i + 1) % n
            tris += [(a, a + n, b + n), (a, b + n, b)]
    return np.concatenate(rows), np.array(tris)


def normals(pos, tris):
    n = np.zeros_like(pos)
    face = np.cross(pos[tris[:, 1]] - pos[tris[:, 0]], pos[tris[:, 2]] - pos[tris[:, 0]])
    for k in range(3):
        np.add.at(n, tris[:, k], face)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)


class PiercedTag(Step):
    """掛在身前的鉛牌，中間被箭射穿：洞邊往外翻。hang：繩子從哪幾點繞下來"""

    def __init__(self, bone, at, size, hang, lead, cord):
        self.bone, self.at, self.size, self.hang, self.lead, self.cord = bone, np.array(at, "f8"), size, hang, lead, cord

    def apply(self, body):
        front = np.array([0, 0, -1.0])
        top = body.hit([self.at[0], self.at[1] + self.size[1], 1], front)
        low = body.hit([self.at[0], self.at[1] - self.size[1], 1], front)
        up = (top - low) / np.linalg.norm(top - low)
        side = np.array([1.0, 0, 0])
        out = np.cross(side, up)
        mid = (top + low) / 2 + out * 0.012
        a = np.linspace(0, np.pi * 2, 28, endpoint=False)
        # 圓角方牌；洞歪一點，邊緣參差
        edge = np.c_[np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.45, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.45] * self.size
        rag = 1 + 0.25 * np.sin(a * 5 + 1) + 0.15 * np.sin(a * 8)
        hole = np.c_[np.cos(a), np.sin(a)] * (0.0085 * rag)[:, None] + [0.004, -0.006]
        thick = 0.0035
        ring = lambda flat, z: mid + flat[:, :1] * side + flat[:, 1:] * up + out * np.reshape(z, (-1, 1))
        rows = [
            ring(hole * 0.95, -thick),
            ring(edge, -thick),
            ring(edge, 0),
            ring(edge * 0.94, thick),
            ring(hole * 1.7, thick),
            ring(hole * 1.25, thick + 0.006 * rag),
            ring(hole, thick * 0.6),
            ring(hole * 0.95, -thick),
        ]
        pos, tris = shell(rows)
        tris = self.outward(pos, tris, mid)
        uv = np.array(self.lead) + np.concatenate([np.c_[np.cos(a), np.sin(a)] * k * 0.012 for k in (0.2, 1, 1, 0.9, 0.4, 0.3, 0.1, 0.1)])
        body.grow(pos, normals(pos, tris), uv, tris, self.bone)
        for s in (-1, 1):
            path = [mid + up * self.size[1] * 0.86 + side * s * 0.004 + out * 0.004]
            for x, y in self.hang:
                path.append(body.hit([self.at[0] + s * x, y, 1], front) + [0, 0, 0.003])
            self.string(body, np.array(path))

    def string(self, body, path, r=0.0028):
        t = np.linspace(0, len(path) - 1, 14)
        line = np.c_[[np.interp(t, np.arange(len(path)), path[:, k]) for k in range(3)]].T
        rows = []
        for i, p in enumerate(line):
            d = line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]
            d /= np.linalg.norm(d)
            u = np.cross(d, [0, 0, 1.0])
            u /= np.linalg.norm(u)
            v = np.cross(d, u)
            a = np.linspace(0, np.pi * 2, 6, endpoint=False)[:, None]
            rows.append(p + (np.cos(a) * u + np.sin(a) * v) * r)
        pos, tris = shell(rows)
        n = normals(pos, tris)
        if ((pos - np.repeat(line, 6, 0)) * n).sum() < 0:
            tris, n = tris[:, ::-1], -n
        uv = np.array(self.cord) + np.tile(np.c_[np.cos(np.arange(6)), np.sin(np.arange(6))] * 0.004, (len(line), 1))
        body.grow(pos, n, uv, tris, self.bone)

    @staticmethod
    def outward(pos, tris, mid):
        n = normals(pos, tris)
        return tris if ((pos - mid) * n).sum() > 0 else tris[:, ::-1]


class Dye(Step):
    """用頂點色上色的零件。look(顏色) 回傳新顏色"""

    def __init__(self, material, look):
        self.material, self.look = material, look

    def apply(self, body):
        g = body.glb
        for prim in g.json["meshes"][0]["primitives"]:
            if g.json["materials"][prim["material"]]["name"] != self.material:
                continue
            old = g.read(prim["attributes"]["COLOR_0"])
            new = old.copy()
            new[:, :3] = self.look(old[:, :3])
            prim["attributes"]["COLOR_0"] = g.add(new.astype(old.dtype), KIND[old.shape[1]])
