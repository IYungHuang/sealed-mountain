"""打碎：把模型原有的表面切成一塊塊，每塊自己一根骨頭，之後可以一塊一塊掉。
碎塊有厚度，斷口補上牆面；掉了以後露出什麼（內芯）由使用的一方另外放。"""
import numpy as np

from loft import weld_normals
from steps import Step, noise


class Chunk:
    """一塊碎片：seed 是中心；reach 越大搶到的地盤越多"""

    def __init__(self, seed, reach=0.0):
        self.seed, self.reach = np.asarray(seed, "f8"), reach


class Break(Step):
    """bone：打碎哪根骨頭上的表面，碎塊也掛在它底下；chunks：會掉的；stays：留著不掉的地方，跟碎塊搶地盤；
    first：骨頭從幾號開始編；deep：碎塊多厚；fine：邊界上的三角形切細幾次；rough：斷口多不整齊"""

    def __init__(self, bone, chunks, stays, first, deep=0.045, fine=2, rough=0.05):
        self.bone, self.chunks, self.stays, self.first = bone, chunks, stays, first
        self.deep, self.fine, self.rough = deep, fine, rough

    def owner(self, p):
        """每一點歸哪塊；-1 是留著的"""
        q = p + (np.stack([noise(p, 15, k) for k in (91, 92, 93)], -1) - 0.5) * self.rough
        far = np.stack([np.linalg.norm(q - c.seed, axis=1) - c.reach for c in (*self.chunks, *self.stays)], 1)
        who = far.argmin(1)
        return np.where(who < len(self.chunks), who, -1)

    def refine(self, body, mine):
        """跨在兩塊交界上的三角形一分為四，斷口才不會是一條條長直線"""
        tris = body.tris[mine]
        who = self.owner(body.pos.astype("f8"))
        edge = np.ptp(who[tris], axis=1) > 0
        cut, rest = tris[edge], tris[~edge]
        if not len(cut):
            return
        ends = np.sort(np.concatenate([cut[:, [0, 1]], cut[:, [1, 2]], cut[:, [2, 0]]]), 1)
        pairs, back = np.unique(ends, axis=0, return_inverse=True)
        a, b = pairs.T
        n = len(body.pos)
        mid = lambda key: (getattr(body, key)[a] + getattr(body, key)[b]) / 2
        body.grow(mid("pos"), mid("nrm"), mid("uv"), np.zeros((0, 3), int), skin=(body.joints[a], mid("weights")))
        m, k, o = n + back.reshape(3, -1)
        x, y, z = cut.T
        four = np.concatenate([np.stack(t, 1) for t in ((x, m, o), (m, y, k), (o, k, z), (m, k, o))])
        body.tris = np.concatenate([body.tris[~mine], rest, four])

    def apply(self, body):
        on = body.bones.index(self.bone)
        ours = lambda: (body.joints[np.arange(len(body.joints)), body.weights.argmax(1)] == on)[body.tris].all(1)
        for _ in range(self.fine):
            self.refine(body, ours())
        mine = ours()
        tris = body.tris[mine]
        who = self.owner(body.pos[tris].mean(1).astype("f8"))
        middle = body.pos[np.unique(tris)].mean(0)
        # 貼圖接縫兩側是不同的點，看位置才知道相不相連
        _, same = np.unique(body.pos.round(5), axis=0, return_inverse=True)
        same = same.ravel()
        whole = self.sides(tris, same)
        keep = body.tris[~mine]
        lids, tops = [], [tris[who < 0]]
        lids.append(self.wall(body, tris[who < 0], same, whole, middle, self.bone))
        for i, chunk in enumerate(self.chunks):
            part = tris[who == i]
            if not len(part):
                raise ValueError(f"第 {i} 塊沒有分到任何面")
            name = f"Shell{self.first + i:02d}"
            used, local = np.unique(part, return_inverse=True)
            local = local.reshape(-1, 3)
            body.add_bone(name, self.bone, body.pos[used].mean(0))
            lids.append(self.wall(body, part, same, whole, middle, name))
            n = len(body.pos)
            inner = self.sunk(body.pos[used], middle)
            body.grow(inner, -body.nrm[used], body.uv[used], np.zeros((0, 3), int), bone=name)
            lids.append(local[:, ::-1] + n)
            n = len(body.pos)
            body.grow(body.pos[used], body.nrm[used], body.uv[used], np.zeros((0, 3), int), bone=name)
            tops.append(local + n)
        # 斷口與背面排在前面：貼圖重疊的地方以正面為準
        body.tris = np.concatenate([*lids, keep, *tops])

    @staticmethod
    def sides(tris, same):
        s = same[tris]
        return {(a, b) for x, y in ((0, 1), (1, 2), (2, 0)) for a, b in zip(s[:, x], s[:, y])}

    def sunk(self, p, middle):
        way = middle - p
        return p + way / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-6) * self.deep

    def wall(self, body, tris, same, whole, middle, bone):
        """新斷開的邊往裡面拉出一圈牆；模型本來就有的開口不管"""
        own = self.sides(tris, same)
        ends = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
        s = same[ends]
        rim = ends[[(b, a) not in own and (b, a) in whole for a, b in s]]
        if not len(rim):
            return np.zeros((0, 3), int)
        n, m = len(body.pos), len(rim)
        a, b = body.pos[rim[:, 0]], body.pos[rim[:, 1]]
        pos = np.concatenate([a, b, self.sunk(a, middle), self.sunk(b, middle)])
        k = np.arange(m)
        faces = np.concatenate([np.stack([k + m, k, k + 2 * m], 1), np.stack([k + m, k + 2 * m, k + 3 * m], 1)])
        uv = np.concatenate([body.uv[rim[:, 0]], body.uv[rim[:, 1]]] * 2)
        body.grow(pos, weld_normals(pos, faces), uv, np.zeros((0, 3), int), bone=bone)
        return faces + n
