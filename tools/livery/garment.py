"""穿在身上的軟東西：頭巾、披肩，還有另外接上的頭。各自一塊網格與材質，跟著底下的身體彎。
Part 把收好的零件（見 intake.py）擺到身體的座標、照位置重新上色；Garment 再把它穿上去。"""
import numpy as np

from gear import Gear, bone_index
from glb import Glb
from riser import Riser
from swell import Bend

SLOTS = ("baseColorTexture", "metallicRoughnessTexture")


class Part:
    """path：收好的零件；place(pos, nrm) → 擺到身體座標的 (pos, nrm)；bends：上色與改形狀的步驟；drop(pos)：不要的點"""

    def __init__(self, path, place, bends=(), drop=None):
        self.glb = Glb(path)
        self.riser = r = Riser(self.glb, {}, [], bends, fitted=True)
        r.pos, r.nrm = place(r.pos, r.nrm)
        if drop is not None:
            r.tris = r.tris[~drop(r.pos)[r.tris].any(1)]
        r.rest = r.pos.copy()
        for bend in bends:
            bend.apply(r)


def nearest(points, to, step=512):
    """to 裡離每個點最近的是第幾個"""
    return np.concatenate([((points[i : i + step, None] - to[None]) ** 2).sum(2).argmin(1) for i in range(0, len(points), step)])


class Garment(Gear):
    """身上的骨頭借底下身體最近那一點的；firm(pos)：0～1，這裡改跟著 bone（兜帽跟頭，披肩跟身體）；
    skip：不借這些骨頭（手肘以下），改算到 bones 的下一根"""

    def __init__(self, name, bone, part, firm, only=None):
        super().__init__(name, bone)
        self.part, self.firm, self.only = part, firm, only

    def build(self, glb):
        r, src = self.part.riser, self.part.glb
        mat = src.json["materials"][r.prim["material"]]
        own, pbr = glb.json, dict(mat["pbrMetallicRoughness"])

        def bring(slot, label):
            source = src.json["textures"][slot["index"]]["source"]
            image = src.json["images"][source]
            own["images"].append({"bufferView": glb.view(src.image(source)), "mimeType": image["mimeType"], "name": f"{self.name}_{label}"})
            own["textures"].append({"sampler": 0, "source": len(own["images"]) - 1})
            return {"index": len(own["textures"]) - 1}

        for slot in SLOTS:
            pbr[slot] = bring(pbr[slot], slot)
        used, tris = np.unique(r.tris, return_inverse=True)
        uv = src.read(r.prim["attributes"]["TEXCOORD_0"])[used]
        out = {"pbrMetallicRoughness": pbr, "normalTexture": bring(mat["normalTexture"], "normal"), "doubleSided": True}
        return r.pos[used], r.nrm[used], uv, tris.reshape(-1, 3), out

    def papers(self):
        extras = self.part.glb.json["meshes"][0].get("extras")
        return {"extras": extras} if extras else {}

    def weigh(self, glb, pos):
        body = glb.json["meshes"][0]["primitives"][0]["attributes"]
        at, bones, share = (glb.read(body[k]) for k in ("POSITION", "JOINTS_0", "WEIGHTS_0"))
        n = len(glb.json["skins"][0]["joints"])
        full = np.zeros((len(at), n))
        np.add.at(full, (np.arange(len(at))[:, None], bones), share)
        if self.only:
            # 只借得到這幾根：其餘的點不算在身體裡
            kept = [bone_index(glb, b) for b in self.only]
            mine = full[:, kept].sum(1) > 0.98
            at, full = at[mine], full[mine]
        w = full[nearest(pos, at.astype("f8"))]
        k = np.clip(self.firm(pos), 0, 1)[:, None]
        w = w * (1 - k)
        w[:, bone_index(glb, self.bone)] += k[:, 0]
        order = np.argsort(-w, axis=1)[:, :4]
        top = np.take_along_axis(w, order, 1)
        return order, top / top.sum(1, keepdims=True)


class Clear(Bend):
    """外層的布不能卡進裡層：埋在身體裡、或貼得太近的點，順著身體表面往外推。
    under：(身體的點, 法線)；gap：離多遠；where(pos)：0～1，哪一段要管。推完再把推的量抹開，摺子才不會被推平"""

    def __init__(self, under, gap, where, rounds=4):
        self.under, self.gap, self.where, self.rounds = under, gap, where, rounds

    def peel(self, riser, at, out):
        """布是夾層的：貼著身體的那一面看不到，推出來會跟外面那一面疊在一起，先拿掉"""
        a, b, c = (riser.pos[riser.tris[:, i]] for i in range(3))
        mid, way = (a + b + c) / 3, np.cross(b - a, c - a)
        k = nearest(mid, at)
        way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-12)
        inner = ((way * out[k]).sum(1) < -0.15) & (np.linalg.norm(mid - at[k], axis=1) < 0.1) & (self.where(mid) > 0.5)
        riser.tris = riser.tris[~inner]

    def apply(self, riser):
        at, out = self.under
        self.peel(riser, at, out)
        key, weld = np.unique((riser.rest * 2e4).round().astype("i8"), axis=0, return_inverse=True)
        weld = weld.ravel()
        n = len(key)
        t = weld[riser.tris]
        edges = np.unique(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]], t[:, [1, 0]], t[:, [2, 1]], t[:, [0, 2]]]), axis=0)
        near = np.maximum(np.bincount(edges[:, 0], minlength=n), 1)[:, None]
        for _ in range(self.rounds):
            k = nearest(riser.pos, at)
            deep = self.gap - ((riser.pos - at[k]) * out[k]).sum(1)
            # 離身體很遠的（帽子裡、下襬外）不算埋住
            deep = np.where(np.linalg.norm(riser.pos - at[k], axis=1) < 0.16, np.clip(deep, 0, 0.12), 0) * self.where(riser.pos)
            push = out[k] * deep[:, None]
            some = np.bincount(weld, minlength=n)[:, None]
            v = np.stack([np.bincount(weld, c, n) for c in push.T], 1) / some
            for _ in range(3):
                v = np.maximum(abs(v), abs(0.5 * v + 0.5 * np.stack([np.bincount(edges[:, 0], c[edges[:, 1]], n) for c in v.T], 1) / near)) * np.sign(np.where(v == 0, np.stack([np.bincount(edges[:, 0], c[edges[:, 1]], n) for c in v.T], 1), v))
            riser.pos = riser.pos + v[weld]
