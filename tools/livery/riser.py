"""讓一整塊沒有骨架的模型站起來：Skeleton 說骨頭在哪，Region 說哪些點歸哪根骨頭管，Riser 把兩者寫進檔案。
新角色只要寫一份骨頭表和一串 Region；座標都是「高 2、腳踩 0、面向 +Z、+X 是牠的左手」。"""
from abc import ABC, abstractmethod
from dataclasses import dataclass

import numpy as np

from glb import swing
from stance import matrix
from steps import smooth


@dataclass(frozen=True)
class Joint:
    """at：關節位置；parent：掛在誰底下；way：骨頭的 +Y 朝哪（布料的骨鏈用）"""

    at: tuple
    parent: str = None
    way: tuple = None


class Region(ABC):
    """一塊地方。依序套用，後面的蓋過前面的"""

    @abstractmethod
    def claim(self, pos):
        """→ (蓋過去多少 0～1, {骨頭名: 權重})"""


class Chain(Region):
    """沿著一條線一節一節換骨頭。bones：[骨頭]；cuts：[(在哪裡換, 過渡多寬)]；along(pos)：沿線的座標；where(pos)：0～1"""

    def __init__(self, bones, cuts, along, where=None):
        self.bones, self.cuts, self.along, self.where = bones, cuts, along, where

    def claim(self, pos):
        s, left, out = self.along(pos), np.ones(len(pos)), {}
        for bone, (at, wide) in zip(self.bones, self.cuts):
            past = smooth(at - wide, at + wide, s)
            out[bone] = left * (1 - past)
            left = left * past
        out[self.bones[-1]] = out.get(self.bones[-1], 0) + left
        return (np.ones(len(pos)) if self.where is None else self.where(pos)), out


class Drape(Region):
    """披風：橫向分幾條、縱向分幾節的骨鏈。columns：[(條名, x)]；rows：每一節開始的高度，由上往下"""

    def __init__(self, columns, rows, where, root="Chest"):
        self.columns, self.rows, self.where, self.root = columns, rows, where, root

    def claim(self, pos):
        x, y, out = pos[:, 0], pos[:, 1], {}
        names, xs = zip(*self.columns)
        side = np.clip(np.interp(x, xs, range(len(xs))), 0, len(xs) - 1)
        # 第 k 節管 rows[k] 到 rows[k+1]，在關節上下各過渡一段
        depth = np.interp(-y, [-self.rows[0] - 0.08, -self.rows[0] + 0.08], [0, 1])
        for r in self.rows[1:]:
            depth = depth + smooth(-r - 0.12, -r + 0.12, -y)
        for k in range(len(self.rows) + 1):
            w = np.clip(1 - abs(depth - k), 0, 1)
            if k == 0:
                out[self.root] = w
                continue
            for i, name in enumerate(names):
                out[f"{name}{k}"] = w * np.clip(1 - abs(side - i), 0, 1)
        return self.where(pos), out


class Solid(Region):
    """一整塊硬的東西只跟一根骨頭：盾、劍、頭盔"""

    def __init__(self, bone, where):
        self.bone, self.where = bone, where

    def claim(self, pos):
        return self.where(pos), {self.bone: np.ones(len(pos))}


def rod(pos, a, b, r, soft=0.02):
    """離線段 a→b 多近：半徑 r 以內是 1"""
    a, b = np.asarray(a, "f8"), np.asarray(b, "f8")
    t = np.clip((pos - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
    d = np.linalg.norm(pos - a - t[:, None] * (b - a), axis=1)
    return 1 - smooth(r - soft, r + soft, d)


def cut(pos, tris, gone):
    """切掉 gone 的點，切口補平。→ (要多加的三角形, 留下的三角形)"""
    keys, weld = np.unique((pos * 2e4).round().astype("i8"), axis=0, return_inverse=True)
    weld = weld.ravel()
    drop = gone[tris].any(1)
    first = {}
    for i, w in enumerate(weld):
        first.setdefault(w, i)
    edges = lambda t: {(a, b) for tri in t for a, b in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0]))}
    still = edges(weld[tris[~drop]])
    rim = {a: b for a, b in edges(weld[tris[drop]]) if (b, a) in still}
    caps = []
    while rim:
        start, b = rim.popitem()
        loop = [start]
        while b != start and b in rim:
            loop.append(b)
            b = rim.pop(b)
        caps += [(first[loop[0]], first[loop[i]], first[loop[i + 1]]) for i in range(1, len(loop) - 1)]
    return np.array(caps, tris.dtype).reshape(-1, 3), tris[~drop]


class Riser:
    """bends：改體型的步驟（見 swell.py），權重照原來的身體算完才套；
    fitted：模型已經照骨頭表的座標擺好（頭是另外接上的，不能用總高來縮放）；
    blend：權重沿著表面抹開幾次。手要舉過頭的角色需要，腋下才不會扯出尖角"""

    def __init__(self, glb, joints, regions, bends=(), fitted=False, blend=0):
        self.glb, self.joints, self.regions, self.bends, self.blend = glb, joints, regions, bends, blend
        #: 貼圖大小 → 每個像素在身體哪裡；照靜置的形狀算，改幾次體型都一樣
        self.origins = {}
        self.prim = glb.json["meshes"][0]["primitives"][0]
        at = self.prim["attributes"]
        self.pos, self.nrm = (glb.read(at[k]).astype("f8") for k in ("POSITION", "NORMAL"))
        self.tris = glb.read(self.prim["indices"]).reshape(-1, 3).astype("u4")
        if fitted:
            return
        lo, hi = self.pos.min(0), self.pos.max(0)
        mid = (lo + hi) / 2
        self.pos = (self.pos - [mid[0], lo[1], mid[2]]) * (2 / (hi[1] - lo[1]))

    def origin(self, size):
        """貼圖上每個有用到的像素落在身體哪裡 → (位置 N×3, 遮罩 size×size)。往外多抹兩像素，接縫才不會透出舊顏色"""
        if size in self.origins:
            return self.origins[size]
        uv = self.glb.read(self.prim["attributes"]["TEXCOORD_0"]).astype("f8") * size - 0.5
        at, used = np.zeros((size, size, 3)), np.zeros((size, size), bool)
        for tri in self.tris:
            a, b, c = uv[tri]
            lo, hi = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 2, np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 3
            lo, hi = lo.clip(0, size), hi.clip(0, size)
            area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(area) < 1e-9 or (hi <= lo).any():
                continue
            x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
            v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
            w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
            k = np.stack([1 - v - w, v, w], -1)
            inside = (k > -1e-6).all(-1)
            long = max(np.hypot(*(b - a)), np.hypot(*(c - a)), np.hypot(*(c - b)))
            halo = (k > -2 * long / abs(area)).all(-1) & ~used[y, x]
            for hit in (halo, inside):
                at[y[hit], x[hit]] = k[hit] @ self.rest[tri]
            used[y[inside | halo], x[inside | halo]] = True
        self.origins[size] = at[used], used
        return self.origins[size]

    def weights(self):
        names = list(self.joints)
        w = np.zeros((len(self.pos), len(names)))
        for region in self.regions:
            k, share = region.claim(self.pos)
            w *= 1 - np.asarray(k)[:, None]
            for bone, v in share.items():
                w[:, names.index(bone)] += k * v
        if self.blend:
            w = self.spread(w)
        # 只留最重的四根
        order = np.argsort(-w, axis=1)[:, :4]
        top = np.take_along_axis(w, order, 1)
        return order.astype("u2"), (top / top.sum(1, keepdims=True)).astype("f4")

    def spread(self, w):
        """每個點往相鄰的點靠；同一個位置的點先合成一個，接縫兩側才會一樣"""
        _, weld = np.unique((self.pos * 2e4).round().astype("i8"), axis=0, return_inverse=True)
        weld = weld.ravel()
        n = weld.max() + 1
        some = np.bincount(weld, minlength=n)[:, None]
        w = np.stack([np.bincount(weld, c, n) for c in w.T], 1) / some
        t = weld[self.tris]
        a = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        a = np.unique(np.concatenate([a, a[:, ::-1]]), axis=0)
        near = np.maximum(np.bincount(a[:, 0], minlength=n), 1)[:, None]
        for _ in range(self.blend):
            w = 0.5 * w + 0.5 * np.stack([np.bincount(a[:, 0], c[a[:, 1]], n) for c in w.T], 1) / near
        return w[weld]

    def rise(self, name):
        glb, g, at = self.glb, self.glb.json, self.prim["attributes"]
        lone, share = self.weights()
        self.rest = self.pos.copy()
        for bend in self.bends:
            bend.apply(self)
        at.update(
            POSITION=glb.add(self.pos.astype("f4"), "VEC3", True),
            NORMAL=glb.add(self.nrm.astype("f4"), "VEC3"),
            JOINTS_0=glb.add(lone, "VEC4"),
            WEIGHTS_0=glb.add(share, "VEC4"),
        )
        self.prim["indices"] = glb.add(self.tris.reshape(-1, 1), "SCALAR")
        nodes = g["nodes"] = [{"name": name, "mesh": 0, "skin": 0}, {"name": name + "_Armature", "children": []}]
        world, index, bind = {}, {}, []
        for bone, j in self.joints.items():
            m = np.eye(4)
            if j.way:
                m[:3, :3] = matrix(swing(j.way))
            m[:3, 3] = j.at
            world[bone], index[bone] = m, len(nodes)
            local = np.linalg.inv(world[j.parent]) @ m if j.parent else m
            node = {"name": bone, "translation": local[:3, 3].tolist()}
            if j.way or (j.parent and self.joints[j.parent].way):
                node["rotation"] = quat_of(local[:3, :3])
            nodes[index[j.parent] if j.parent else 1].setdefault("children", []).append(len(nodes))
            nodes.append(node)
            bind.append(np.linalg.inv(m).T.reshape(16))
        g["skins"] = [{"inverseBindMatrices": glb.add(np.array(bind, "f4"), "MAT4"), "joints": list(index.values())}]
        g["scenes"], g["scene"], g["animations"] = [{"nodes": [0, 1]}], 0, []


def quat_of(m):
    from stance import quat

    return quat(m).tolist()
