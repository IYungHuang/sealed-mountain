"""一圈一圈放樣出來的零件：袍子、領子、手臂、門閂。形狀由子類別給，貼圖空間、法線與接縫在這裡處理。"""
from abc import abstractmethod

import numpy as np

from hands import Donor
from steps import Step


def weld_normals(pos, tris):
    """位置相同的點共用法線，貼圖接縫才不會有一條線"""
    _, same = np.unique(pos.round(5), axis=0, return_inverse=True)
    same = same.ravel()
    p = pos[tris]
    face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    total = np.zeros((same.max() + 1, 3))
    for c in range(3):
        np.add.at(total, same[tris[:, c]], face)
    n = total[same]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def plot(body, name, w, h, cell=32):
    """跟貼圖要一塊 w×h 的空地，記下名字，之後用 area(name) 上色。回傳把 0～1 座標換成貼圖座標的函式"""
    size = body.color.shape[0]
    w, h = w * size // 2048, h * size // 2048
    booked = getattr(body, "booked", {})
    y, x = booked.pop(name) if name in booked else spare(body, w, h, cell)
    spot = np.s_[y : y + h, x : x + w]
    body.kept[spot] = True
    body.bump[spot], body.flare[spot] = (0.5, 0.5, 1), 0
    body.areas = getattr(body, "areas", {})
    body.areas[name] = np.zeros(body.kept.shape, bool)
    body.areas[name][spot] = True
    inset = 2
    return lambda u, v: np.stack([(x + inset + u * (w - 2 * inset)) / size, (y + inset + v * (h - 2 * inset)) / size], -1)


def spare(body, w, h, cell=32):
    size = body.color.shape[0]
    n = size // cell
    busy = ((body.bone >= 0) | body.kept)[: n * cell, : n * cell].reshape(n, cell, n, cell).any((1, 3))
    y, x = Donor.room(busy, -(-h // cell), -(-w // cell))
    return y * cell, x * cell


class Book(Step):
    """先替大塊的零件留好貼圖空地，免得被零碎的佔掉。由大到小排"""

    def __init__(self, *parts):
        self.parts = sorted(parts, key=lambda p: -p.page[1])

    def apply(self, body):
        body.booked, size = {}, body.color.shape[0]
        for p in self.parts:
            w, h = (k * size // 2048 for k in p.page)
            y, x = body.booked[p.name] = spare(body, w, h)
            body.kept[y : y + h, x : x + w] = True


def area(*names):
    """上色用的遮罩：這幾塊空地裡真的有網格的像素"""
    return lambda b: np.any([b.areas[n] for n in names], 0) & (b.bone >= 0)


class Loft(Step):
    """name：貼圖空地的名字；page：空地大小；grid：（列數, 每圈點數）；closed：一圈要不要接回起點"""

    closed = True

    def __init__(self, name, page, grid):
        self.name, self.page, self.grid = name, page, grid

    @abstractmethod
    def point(self, u, v):
        """u：繞一圈 0～1；v：從第一列到最後一列 0～1。回傳位置"""

    @abstractmethod
    def skin(self, body, pos, v):
        """每點跟著哪些骨頭：{骨頭名: 權重}"""

    def core(self, middle, pos):
        """哪裡算裡面：預設是每一圈的中心；環狀的零件要改成管子的中心"""
        return middle

    def rows(self):
        return np.linspace(0, 1, self.grid[0])

    def apply(self, body):
        n = self.grid[1]
        v, u = np.meshgrid(self.rows(), np.linspace(0, 1, n + 1), indexing="ij")
        u, v = u.ravel(), v.ravel()
        pos = self.point(u % 1 if self.closed else u, v)
        k = np.arange((len(self.rows()) - 1) * (n + 1)).reshape(-1, n + 1)[:, :-1].ravel()
        tris = np.concatenate([np.stack([k, k + 1, k + n + 2], 1), np.stack([k, k + n + 2, k + n + 1], 1)])
        p = pos[tris]
        face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        # 朝外：離自己那一圈的中心越來越遠的方向
        middle = pos.reshape(-1, n + 1, 3).mean(1).repeat(n + 1, 0)
        if (face * (pos - self.core(middle, pos))[tris[:, 0]]).sum() < 0:
            tris = tris[:, ::-1]
        tris = tris[np.linalg.norm(face, axis=1) > 1e-10]
        at = plot(body, self.name, *self.page)
        body.grow(pos, weld_normals(pos, tris), at(u, v), tris, skin=weigh(body, self.skin(body, pos, v), len(pos)))


class Ring(Loft):
    """一條管子圍成的圈：v 繞著管子走"""

    def core(self, middle, pos):
        return np.tile(pos.reshape(self.grid[0], -1, 3)[:-1].mean(0), (self.grid[0], 1))


def weigh(body, share, n):
    """{骨頭名: 權重} 換成每點四根骨頭"""
    names = list(share)
    w = np.stack([np.broadcast_to(np.asarray(share[k], "f8"), n) for k in names], 1).clip(0)
    top = np.argsort(-w, 1)[:, :4]
    if top.shape[1] < 4:
        w = np.pad(w, ((0, 0), (0, 4 - w.shape[1])))
        top = np.argsort(-w, 1)[:, :4]
    ids = np.array([body.bones.index(k) for k in names] + [0] * 4)
    w = np.take_along_axis(w, top, 1)
    return ids[top], w / w.sum(1, keepdims=True)
