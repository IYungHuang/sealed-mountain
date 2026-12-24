"""另外做出來、接到身上的零件。"""
import numpy as np

from steps import Step, smooth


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


def tube(line, radius, sides=8):
    """沿著線的管子；radius 可以每點不同。回傳點、法線、面，以及每點屬於線上的第幾點"""
    line = np.asarray(line, "f8")
    radius = np.broadcast_to(radius, len(line))
    a = np.linspace(0, np.pi * 2, sides, endpoint=False)[:, None]
    rows = []
    for i, p in enumerate(line):
        d = line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]
        d = d / np.linalg.norm(d)
        u = np.cross(d, [0, 0, 1.0] if abs(d[2]) < 0.9 else [1.0, 0, 0])
        u /= np.linalg.norm(u)
        rows.append(p + (np.cos(a) * u + np.sin(a) * np.cross(d, u)) * radius[i])
    pos, tris = shell(rows)
    owner = np.repeat(np.arange(len(line)), sides)
    n = normals(pos, tris)
    if ((pos - line[owner]) * n).sum() < 0:
        tris, n = tris[:, ::-1], -n
    return pos, n, tris, owner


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
            t = np.linspace(0, len(path) - 1, 14)
            line = np.array([np.interp(t, np.arange(len(path)), axis) for axis in np.array(path).T]).T
            pos, nrm, tris, _ = tube(line, 0.0028)
            body.grow(pos, nrm, np.tile(self.cord, (len(pos), 1)), tris, self.bone)

    @staticmethod
    def outward(pos, tris, mid):
        n = normals(pos, tris)
        return tris if ((pos - mid) * n).sum() > 0 else tris[:, ::-1]


class SurveyRod(Step):
    """測桿：axis 上從 low 到 high 的直桿，每隔一段一道刻度，中間夾一塊覘板。顏色都用 Swatch 的名字"""

    def __init__(self, bone, axis, low, high, plate, wood, mark, iron, face):
        self.bone, self.axis, self.low, self.high, self.plate = bone, axis, low, high, plate
        self.wood, self.mark, self.iron, self.face = wood, mark, iron, face

    def at(self, y):
        return np.array([self.axis[0], y, self.axis[1]])

    def drum(self, body, low, high, radius, name):
        """一截桿子，上下各收一點邊"""
        soft = min(0.003, (high - low) / 4)
        ys, rs = [low, low, low + soft, high - soft, high, high], [0.001, radius - soft, radius, radius, radius - soft, 0.001]
        a = np.linspace(0, np.pi * 2, 16, endpoint=False)
        rows = [self.at(y) + np.c_[np.cos(a) * r, a * 0, np.sin(a) * r] for y, r in zip(ys, rs)]
        self.put(body, rows, name, self.at((low + high) / 2))

    def put(self, body, rows, name, mid):
        pos, tris = shell(rows)
        n = normals(pos, tris)
        if ((pos - mid) * n).sum() < 0:
            tris, n = tris[:, ::-1], -n
        body.grow(pos, n, np.tile(body.swatch[name], (len(pos), 1)), tris, self.bone)

    def ring(self, body, y, inner, outer, thick, name):
        """面朝前後的圓環"""
        a = np.linspace(0, np.pi * 2, 36, endpoint=False)
        loop = lambda r, z: self.at(y) + np.c_[np.cos(a) * r, np.sin(a) * r, a * 0 + z]
        bevel = 0.0025
        rows = [
            loop(inner, -thick), loop(outer - bevel, -thick), loop(outer, -thick + bevel), loop(outer, thick - bevel),
            loop(outer - bevel, thick), loop(inner, thick), loop(inner, -thick),
        ]
        pos, tris = shell(rows)
        way = np.concatenate([np.c_[np.cos(a) * x, np.sin(a) * x, a * 0 + z] for x, z in ((0, -1), (0, -1), (1, 0), (1, 0), (0, 1), (0, 1), (0, -1))])
        n = normals(pos, tris)
        if (n * way).sum() < 0:
            tris, n = tris[:, ::-1], -n
        body.grow(pos, n, np.tile(body.swatch[name], (len(pos), 1)), tris, self.bone)

    def apply(self, body):
        r = 0.0175
        self.drum(body, self.low, self.high, r, self.wood)
        self.drum(body, self.low - 0.012, self.low + 0.03, r + 0.0045, self.iron)
        self.drum(body, self.high - 0.035, self.high + 0.012, r + 0.003, self.iron)
        y, size = self.plate
        for i, at in enumerate(np.arange(self.low + 0.05, self.high - 0.05, 0.025)):
            if abs(at - y) > size + 0.012:
                tall = 0.0045 if i % 4 == 0 else 0.0018
                self.drum(body, at - tall, at + tall, r + 0.0009, self.mark)
        self.ring(body, y, r * 0.6, size * 0.42, 0.022, self.iron)
        self.ring(body, y, size * 0.42, size * 0.8, 0.0045, self.face)
        self.ring(body, y, size * 0.8, size, 0.008, self.iron)


class KnottedCord(Step):
    """計時結繩：貼著衣服從腰帶垂下來。最後一結是拆掉重打的，換了線，也打得鬆"""

    def __init__(self, x, high, low, knots, cord, again):
        self.x, self.high, self.low, self.knots, self.cord, self.again = x, high, low, knots, cord, again

    def apply(self, body):
        front, ys = np.array([0, 0, -1.0]), np.arange(self.high, self.low, -0.005)
        sway = self.x + 0.006 * np.sin((ys - self.high) * 17)
        line = np.array([body.hit([x, y, 1], front) for x, y in zip(sway, ys)])
        # 繩子不會跟著布料的細摺走
        z = np.convolve(np.pad(line[:, 2], 6, "edge"), np.ones(13) / 13, "valid")
        line[:, 2] = np.maximum(z, line[:, 2]) + 0.007
        joints, weights = body.skin_at(line)
        thick = np.full(len(ys), 0.0045)
        for k in self.knots[:-1]:
            thick += 0.0085 * np.exp(-(((ys - k) / 0.0075) ** 2))
        last = self.knots[-1]
        split = np.abs(ys - (last + 0.03)).argmin()
        thick[split:] = 0.0035 + 0.0125 * np.exp(-(((ys[split:] - last) / 0.011) ** 2))
        for part, name in ((np.s_[: split + 1], self.cord), (np.s_[split:], self.again)):
            pos, nrm, tris, owner = tube(line[part], thick[part])
            uv = np.tile(body.swatch[name], (len(pos), 1))
            body.grow(pos, nrm, uv, tris, skin=(joints[part][owner], weights[part][owner]))


class Coif(Step):
    """包耳布帽：從頭中心往外量，貼著頭皮長一層布。edge(方位) 是帽緣的仰角，0 是正面，單位都是度"""

    def __init__(self, bone, center, edge, cloth, thick=0.011):
        self.bone, self.center, self.edge, self.cloth, self.thick = bone, np.array(center, "f8"), edge, cloth, thick

    def apply(self, body):
        turn, rows = 72, 14
        az = np.linspace(0, 360, turn, endpoint=False)
        low = np.array([self.edge(min(a, 360 - a)) for a in az])
        el = np.radians(90 - (90 - low) * np.linspace(0.02, 1, rows)[:, None])
        a = np.radians(az)[None]
        way = np.stack([np.sin(a) * np.cos(el), np.sin(el), np.cos(a) * np.cos(el)], -1)
        skin = body.on(self.bone)[body.tris].all(1)
        far = np.array([[np.linalg.norm(body.hit(self.center + d * 0.5, -d, skin) - self.center) for d in row] for row in way])
        # 布是繃著的：凹的地方架過去，不陷進髮絲
        for _ in range(4):
            wide = np.pad(np.concatenate([far[:, -2:], far, far[:, :2]], 1), ((1, 1), (0, 0)), "edge")
            mean = sum(wide[1 + dy : 1 + dy + rows, 2 + dx : 2 + dx + turn] for dy in (-1, 0, 1) for dx in (-2, -1, 0, 1, 2)) / 15
            far = np.maximum(far, mean)
        point = lambda i, more: self.center + way[i] * (far[i] + more)[:, None]
        layers = [point(i, self.thick) for i in range(rows - 1)]
        # 帽緣捲一道邊再收進去
        layers += [point(rows - 1, self.thick + 0.004), point(rows - 1, self.thick * 0.2), point(rows - 2, self.thick * 0.2)]
        pos, tris = shell(layers)
        crown = np.arange(turn)
        pos = np.concatenate([pos, [layers[0].mean(0) + [0, 0.001, 0]]])
        tris = np.concatenate([tris, np.c_[crown, np.roll(crown, -1), np.full(turn, len(pos) - 1)]])
        n = normals(pos, tris)
        if ((pos - self.center) * n)[: turn * 8].sum() < 0:
            tris, n = tris[:, ::-1], -n
        body.grow(pos, n, np.tile(body.swatch[self.cloth], (len(pos), 1)), tris, self.bone)
