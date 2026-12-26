"""手：拳頭從武器上分出來自己轉，前臂分擔扭轉。

原本的骨架裡拳頭和武器焊成一塊，手腕只能硬折。這裡只加骨頭、改權重：
  Fist*   掛在原本的握持骨底下，原點在握柄的中心；遊戲裡由 client/game/pose/wrist.ts 決定怎麼轉
  Twist*1、Twist*2   掛在前臂底下，越靠近手腕轉得越多
握持骨本身的名稱、位置和動作都不變。
"""
import numpy as np

from parts import normals, shell
from steps import Step, smooth


class Wrist(Step):
    """一隻手腕。hold：原本的握持骨；fist(pos)：哪些點是拳頭；wrist：靜置時手腕的位置；
    pivot：握柄中心，拳頭繞著它轉，不給就用握持骨的原點；
    band：手腕前後多寬一起彎，0 表示手是另外接上去的，前臂自己到底；loose：袖子跟著扭多少（寬袖不該整圈擰起來）"""

    def __init__(self, side, hold, wrist, fist, pivot=None, band=0.022, loose=1.0):
        self.side, self.key, self.hold = side, side[0], hold
        self.wrist, self.fist, self.pivot, self.band, self.loose = np.array(wrist), fist, pivot, band, loose

    def apply(self, body):
        key, lower = self.key, self.side + "LowerArm"
        arm, hold = body.bones.index(lower), body.bones.index(self.hold)
        node = body.glb.json["skins"][0]["inverseBindMatrices"]
        elbow = np.linalg.inv(body.glb.read(node)[arm].reshape(4, 4).T)[:3, 3]
        fist = body.add_bone("Fist" + key, self.hold, self.pivot)
        half, full = (body.add_bone(f"Twist{key}{i}", lower) for i in (1, 2))
        length = np.linalg.norm(self.wrist - elbow)
        along = (self.wrist - elbow) / length
        s = (body.pos - elbow) @ along
        n = len(body.pos)
        dense = np.zeros((n, len(body.bones)), "f4")
        # 用不到的欄位都寫著第 0 根骨頭，直接 += 會互相蓋掉
        np.add.at(dense, (np.arange(n)[:, None], body.joints), body.weights)
        # 拳頭：整塊離開握持骨。手臂上沾到握持骨的一點點權重也歸給拳頭
        held = dense[:, hold]
        mine = self.fist(body.pos) & (held > 0.5)
        stray = (held > 0) & (held <= 0.5) & (dense[:, arm] > 0)
        for m in (mine, stray):
            to = arm if m is stray and not self.band else fist
            dense[m, to] += dense[m, hold]
            dense[m, hold] = 0
        # 手腕前後一小段一起彎，才不會折出一條線；離骨頭太遠的袖口不算
        away = np.linalg.norm(body.pos - elbow - s[:, None] * along, axis=1)
        band = max(self.band, 1e-6)
        near = (np.abs(s - length) < self.band * 1.6) & (away < 0.06) & (dense[:, fist] + dense[:, arm] > 0.98)
        k = smooth(-band, band, s - length)[near]
        dense[near, fist], dense[near, arm] = k, 1 - k
        # 前臂：手肘不扭，越靠近手腕扭越多
        u = np.clip(s / length, 0, 1)
        w = dense[:, arm].copy()
        turn = 2 * smooth(0.12, 0.95, u) * np.where(away < 0.06, 1, self.loose)
        dense[:, arm], dense[:, half], dense[:, full] = w * np.clip(1 - turn, 0, 1), w * (1 - np.abs(turn - 1)), w * np.clip(turn - 1, 0, 1)
        top = np.argsort(-dense, 1)[:, :4]
        weights = np.take_along_axis(dense, top, 1)
        body.joints = top.astype(body.joints.dtype)
        body.weights = weights / weights.sum(1, keepdims=True)


class Center(Step):
    """前臂的網格偏離骨頭，一扭就會甩開：把每一截的中心收回骨頭上，手肘那頭不動"""

    def __init__(self, side, elbow, wrist):
        self.side, self.elbow, self.wrist = side, np.array(elbow, "f8"), np.array(wrist, "f8")

    def apply(self, body):
        way = self.wrist - self.elbow
        length = np.linalg.norm(way)
        way /= length
        share = body.share(self.side + "LowerArm")
        u = (body.pos - self.elbow) @ way / length
        out = body.pos - self.elbow - (u * length)[:, None] * way
        spots, middles = np.linspace(0.2, 1.0, 5), []
        for at in spots:
            ring = out[(share > 0.6) & (np.abs(u - at) < 0.1)]
            middles.append((ring.min(0) + ring.max(0)) / 2)
        off = np.stack([np.interp(u, spots, np.array(middles)[:, k]) for k in range(3)], 1)
        body.pos = (body.pos - off * (share * smooth(0.0, 0.5, u))[:, None]).astype(body.pos.dtype)


class Sever(Step):
    """會各自轉的幾塊（拳頭、武器）沿交界切開。closed：切口封起來；外面有皮條蓋著就不必"""

    def __init__(self, *bones, closed=True):
        self.bones, self.closed = bones, closed

    def apply(self, body):
        for a in range(len(self.bones)):
            for b in range(a + 1, len(self.bones)):
                self.part(body, self.bones[a], self.bones[b])

    def part(self, body, one, two):
        label = np.where(body.share(one) > 0.5, 1, np.where(body.share(two) > 0.5, 2, 0))
        t = label[body.tris]
        across = (t == 1).any(1) & (t == 2).any(1) & (t > 0).all(1)
        if not across.any():
            return
        fields = ("pos", "nrm", "uv", "joints", "weights") + (("tint",) if body.tint is not None else ())
        new, tris, seams = {k: [] for k in fields}, [], {1: [], 2: []}
        count = len(body.pos)

        def middle(i, j, skin):
            """邊的中點；skin：跟哪一頭走"""
            nonlocal count
            for k in fields:
                v = getattr(body, k)
                new[k].append(v[skin] if k in ("joints", "weights", "uv") else (v[i].astype("f8") + v[j]) / 2)
            count += 1
            return count - 1

        for tri in body.tris[across]:
            sides = label[tri]
            lone = next(k for k in range(3) if (sides == sides[k]).sum() == 1)
            a, b, c = tri[lone], tri[(lone + 1) % 3], tri[(lone + 2) % 3]
            ab, ac = middle(a, b, a), middle(a, c, a)
            ba, ca = middle(a, b, b), middle(a, c, c)
            tris += [(a, ab, ac), (ba, b, c), (ba, c, ca)]
            seams[label[a]].append((ac, ab))
            seams[label[b]].append((ba, ca))
        for k in fields:
            old = getattr(body, k)
            setattr(body, k, np.concatenate([old, np.asarray(new[k], old.dtype)]))
        body.tris = np.concatenate([body.tris[~across], np.array(tris)])
        for edges in seams.values() if self.closed else ():
            self.cap(body, np.array(edges))

    def cap(self, body, edges):
        """切口往中心收成一個面"""
        spots, weld = np.unique((body.pos[edges.ravel()] * 2e4).round().astype("i8"), axis=0, return_inverse=True)
        ends, group = weld.reshape(-1, 2), np.arange(len(spots))
        for _ in range(len(spots)):
            low = np.minimum(group[ends[:, 0]], group[ends[:, 1]])
            before = group.copy()
            np.minimum.at(group, ends[:, 0], low)
            np.minimum.at(group, ends[:, 1], low)
            if (group == before).all():
                break
        for g in np.unique(group[ends[:, 0]]):
            rim = edges[group[ends[:, 0]] == g]
            pos = np.concatenate([body.pos[rim].reshape(-1, 3), body.pos[rim].mean((0, 1))[None]])
            tris = np.c_[np.arange(0, len(rim) * 2, 2), np.arange(1, len(rim) * 2, 2), np.full(len(rim), len(pos) - 1)]
            src = np.append(rim.ravel(), rim[0, 0])
            body.grow(pos, normals(pos, tris), body.uv[src], tris, skin=(body.joints[src], body.weights[src]))


class Wrap(Step):
    """握把上纏的皮條：蓋住拳頭與柄的切口。ends：柄上的兩點"""

    def __init__(self, bone, ends, radius, color, turns=9):
        self.bone, self.ends, self.radius, self.color, self.turns = bone, np.array(ends, "f8"), radius, color, turns

    def apply(self, body):
        a, b = self.ends
        way = (b - a) / np.linalg.norm(b - a)
        side = np.cross(way, [0, 0, 1.0])
        side /= np.linalg.norm(side)
        up = np.cross(way, side)
        ring = np.linspace(0, np.pi * 2, 14, endpoint=False)[:, None]
        rows = [a[None].repeat(14, 0)]
        for i in range(self.turns):
            for t, r in ((0.0, 0.93), (0.25, 1), (0.75, 1), (0.98, 0.93)):
                at = a + (b - a) * (i + t) / self.turns
                rows.append(at + (np.cos(ring) * side + np.sin(ring) * up) * self.radius * r)
        rows.append(b[None].repeat(14, 0))
        pos, tris = shell(rows)
        n = normals(pos, tris)
        mid = (a + b) / 2
        out = pos - mid - ((pos - mid) @ way)[:, None] * way
        if (out * n).sum() < 0:
            tris, n = tris[:, ::-1], -n
        body.grow(pos, n, np.tile(body.swatch[self.color], (len(pos), 1)), tris, self.bone)


def clusters(points, tris):
    """每個三角形屬於哪一塊：共用（座標四捨五入後相同的）頂點就算連在一起"""
    _, weld = np.unique(points.round().astype("i8"), axis=0, return_inverse=True)
    corner = weld.ravel()[tris]
    group = np.arange(corner.max() + 1)
    while True:
        low = group[corner].min(1)
        before = group.copy()
        for c in range(3):
            np.minimum.at(group, corner[:, c], low)
        if (group == before).all():
            return group[corner[:, 0]]


class Grasp:
    """一隻握著柄的手：握點、柄的方向（往拇指那一側）、手腕在哪、是左手還是右手"""

    def __init__(self, side, pivot, axis, wrist):
        self.side, self.pivot, self.wrist = side, np.array(pivot, "f8"), np.array(wrist, "f8")
        self.axis = np.array(axis, "f8") / np.linalg.norm(axis)

    def frame(self):
        """柄、朝手腕、側面；左右手的側面相反，所以換手就是鏡像"""
        back = self.wrist - self.pivot
        back = back - self.axis * (back @ self.axis)
        back /= np.linalg.norm(back)
        side = np.cross(self.axis, back) * (1 if self.side == "Right" else -1)
        return np.stack([self.axis, back, side], 1)

    def way(self):
        """手不彎的時候，前臂往手的方向"""
        return -self.frame()[:, 1]

    def seat(self):
        return self.wrist, self.way()


class Donor:
    """一隻可以借出去的手：從哪個模型、哪些點、原本怎麼握。貼圖只抄一次，兩手共用"""

    def __init__(self, path, take, grasp, dye=None, fine=1.0):
        self.path, self.take, self.grasp, self.dye, self.fine = path, take, grasp, dye, fine
        self.pages = {}

    def load(self, body):
        if id(body) in self.pages:
            return self.pages[id(body)]
        from body import Body

        src = Body(self.path)
        mask = self.take(src)
        tris = self.whole(src, src.tris[mask[src.tris].all(1)])
        used, tris = np.unique(tris, return_inverse=True)
        tris = tris.reshape(-1, 3)
        page = src.pos[used].astype("f8"), src.nrm[used].astype("f8"), self.copy(src, body, src.uv[used], tris), tris
        self.pages[id(body)] = page
        return page

    @staticmethod
    def whole(src, tris, least=0.04):
        """只留大塊，順手勾到的袖口碎片丟掉"""
        group = clusters(src.pos * 2e4, tris)
        size = np.bincount(group)
        return tris[size[group] >= least * len(tris)]

    def copy(self, src, body, uv, tris):
        """把用到的每一小片貼圖搬到空格子裡，回傳新的貼圖座標"""
        size, cell = src.color.shape[0], 32
        of = clusters(uv * size * 4, tris)
        island = np.zeros(len(uv), "i8")
        island[tris.ravel()] = of.repeat(3)
        n = body.color.shape[0] // cell
        busy = ((body.bone >= 0) | body.kept)[: n * cell, : n * cell].reshape(n, cell, n, cell).any((1, 3))
        boxes = []
        for g in np.unique(island):
            p = uv[island == g] * size
            boxes.append((g, np.floor(p.min(0)) - 3, np.ceil(p.max(0)) + 3))
        out = np.zeros_like(uv)
        for g, lo, hi in sorted(boxes, key=lambda b: -np.prod(b[2] - b[1])):
            w, h = np.ceil((hi - lo) * self.fine).astype(int)
            cw, ch = -(-w // cell), -(-h // cell)
            y, x = self.room(busy, ch, cw)
            busy[y : y + ch, x : x + cw] = True
            yy, xx = np.mgrid[0:h, 0:w]
            sy = np.clip(lo[1] + (yy + 0.5) / self.fine, 0, size - 1).astype(int)
            sx = np.clip(lo[0] + (xx + 0.5) / self.fine, 0, size - 1).astype(int)
            put = np.s_[y * cell : y * cell + h, x * cell : x * cell + w]
            color, orm = src.color[sy, sx], src.orm[sy, sx]
            if self.dye:
                color, orm = self.dye(color, orm)
            body.color[put], body.orm[put], body.bump[put] = color, orm, src.bump[sy, sx]
            body.flare[put], body.kept[put] = 0, True
            mine = island == g
            out[mine] = ((uv[mine] * size - lo) * self.fine + [x * cell, y * cell]) / body.color.shape[0]
        return out

    @staticmethod
    def room(busy, h, w):
        for y in range(busy.shape[0] - h + 1):
            for x in range(busy.shape[1] - w + 1):
                if not busy[y : y + h, x : x + w].any():
                    return y, x
        raise ValueError("貼圖放不下這隻手，把 fine 調小")


class Transplant(Step):
    """把別的模型的手接到這裡的拳頭骨上。另加一根 Palm*：手腕接在哪裡、前臂該從哪個方向來"""

    def __init__(self, donor, grasp, size=1.0):
        self.donor, self.grasp, self.size = donor, grasp, size

    def apply(self, body):
        pos, nrm, uv, tris = self.donor.load(body)
        a, b = self.donor.grasp, self.grasp
        turn = b.frame() @ a.frame().T
        fist = "Fist" + b.side[0]
        if np.linalg.det(turn) < 0:
            tris = tris[:, ::-1]
        put = lambda p: (p - a.pivot) @ turn.T * self.size + b.pivot
        body.grow(put(pos), nrm @ turn.T, uv, tris, fist)
        # 手的大小形狀跟著來源走，手腕實際在哪要記回去，護腕才對得上
        b.wrist = put(a.wrist)
        body.add_bone("Palm" + b.side[0], fist, b.wrist, b.way())


class Regrasp(Step):
    """把自己的手拆下來，換個方向接回同一根拳頭骨；貼圖原樣沿用。take(body)：哪些點是手（不含柄）"""

    def __init__(self, take, was, now, size=1.0):
        self.take, self.was, self.now, self.size = take, was, now, size

    def apply(self, body):
        a, b = self.was, self.now
        turn = b.frame() @ a.frame().T
        fist = "Fist" + b.side[0]
        mask = self.take(body)
        tris = Donor.whole(body, body.tris[mask[body.tris].all(1)])
        used, tris = np.unique(tris, return_inverse=True)
        tris = tris.reshape(-1, 3)
        put = lambda p: (p - a.pivot) @ turn.T * self.size + b.pivot
        page = put(body.pos[used].astype("f8")), body.nrm[used] @ turn.T, body.uv[used]
        body.tris = body.tris[~body.on(fist)[body.tris].any(1)]
        body.grow(*page, tris, fist)
        body.map()
        b.wrist = put(a.wrist)
        body.add_bone("Palm" + b.side[0], fist, b.wrist, b.way())


class Cuff(Step):
    """護腕：蓋住手和前臂的接縫。bone：跟著手還是前臂走；seat()：手腕在哪、朝哪；rows：沿前臂的（離手腕多遠, 半徑），往手肘為負；trim：兩端滾邊的顏色"""

    def __init__(self, bone, seat, rows, color, trim=None):
        self.bone, self.seat, self.rows, self.color, self.trim = bone, seat, rows, color, trim or color

    def apply(self, body):
        wrist, way = self.seat()
        side = np.cross(way, np.eye(3)[np.abs(way).argmin()])
        side /= np.linalg.norm(side)
        up = np.cross(side, way)
        a = np.linspace(0, np.pi * 2, 20, endpoint=False)[:, None]

        def lathe(rows, color):
            """rows 首尾半徑是零就會自己封口"""
            pos, tris = shell([wrist + way * s + (np.cos(a) * side + np.sin(a) * up) * max(r, 1e-4) for s, r in rows])
            n = normals(pos, tris)
            mid = wrist + way * np.mean([s for s, _ in rows])
            if ((pos - mid) * n).sum() < 0:
                tris, n = tris[:, ::-1], -n
            body.grow(pos, n, np.tile(body.swatch[color], (len(pos), 1)), tris, self.bone)

        (s0, r0), (s1, r1) = self.rows[0], self.rows[-1]
        lathe([(s0, 0), *self.rows, (s1, 0)], self.color)
        for s, r in ((s0, r0), (s1, r1)):
            t = 0.0045
            lathe([(s - t, 0), (s - t, r - t), (s - t * 0.5, r + t * 0.8), (s + t * 0.5, r + t * 0.8), (s + t, r - t), (s + t, 0)], self.trim)
