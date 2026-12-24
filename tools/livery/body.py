"""一個綁好骨架的角色：網格、貼圖，以及每個貼圖像素落在身體哪裡。"""
import os
import tempfile

import bpy
import numpy as np

from glb import KIND, Glb

SLOTS = {"color": "baseColorTexture", "orm": "metallicRoughnessTexture"}


def decode(data):
    with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as f:
        f.write(data)
    img = bpy.data.images.load(f.name)
    img.colorspace_settings.name = "Non-Color"
    w, h = img.size
    px = np.empty(w * h * 4, "f4")
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    os.unlink(f.name)
    return px.reshape(h, w, 4)[::-1, :, :3].copy()


def encode(px, quality=88):
    h, w = px.shape[:2]
    img = bpy.data.images.new("out", w, h)
    img.colorspace_settings.name = "Non-Color"
    full = np.ones((h, w, 4), "f4")
    full[..., :3] = np.clip(px, 0, 1)[::-1]
    img.pixels.foreach_set(full.ravel())
    path = tempfile.mktemp(suffix=".jpg")
    img.filepath_raw, img.file_format = path, "JPEG"
    bpy.context.scene.render.image_settings.quality = quality
    img.save(quality=quality)
    bpy.data.images.remove(img)
    data = open(path, "rb").read()
    os.unlink(path)
    return data


def pad(px, used):
    """沒用到的地方填上鄰近的顏色，壓縮與縮圖時才不會滲進舊顏色"""
    if min(used.shape) < 2:
        return px
    h, w = used.shape[0] // 2, used.shape[1] // 2
    quad = lambda a: a.reshape(h, 2, w, 2, -1).sum((1, 3))
    count = quad(used[..., None].astype("f4"))
    small = pad(quad(px * used[..., None]) / np.maximum(count, 1), count[..., 0] > 0)
    return np.where(used[..., None], px, small.repeat(2, 0).repeat(2, 1))


class Body:
    def __init__(self, path):
        self.glb = Glb(path)
        g = self.glb.json
        self.prim = g["meshes"][0]["primitives"][0]
        at = self.prim["attributes"]
        self.pos, self.nrm = self.glb.read(at["POSITION"]), self.glb.read(at["NORMAL"])
        self.uv = self.glb.read(at["TEXCOORD_0"])
        self.joints, self.weights = self.glb.read(at["JOINTS_0"]), self.glb.read(at["WEIGHTS_0"])
        # 頂點色有的模型才有
        self.tint = self.glb.read(at["COLOR_0"]) if "COLOR_0" in at else None
        self.tris = self.glb.read(self.prim["indices"]).reshape(-1, 3).astype("i8")
        self.bones = [g["nodes"][k]["name"] for k in g["skins"][0]["joints"]]
        self.material = g["materials"][self.prim["material"]]
        pbr = self.material["pbrMetallicRoughness"]
        self.image = {k: g["textures"][pbr[slot]["index"]]["source"] for k, slot in SLOTS.items()}
        self.color, self.orm = (decode(self.glb.image(self.image[k])) for k in SLOTS)
        self.image["bump"] = g["textures"][self.material["normalTexture"]["index"]]["source"]
        self.bump = decode(self.glb.image(self.image["bump"]))
        # 出招才亮的部位：r 徽記的針腳，g 內裡
        self.flare = np.zeros_like(self.color)
        # 原本沒用到、後來拿來放新零件顏色的地方
        self.kept = np.zeros(self.color.shape[:2], bool)
        # 還沒改過的顏色：判斷哪裡是什麼料子都看它，不受前面步驟影響
        self.origin = self.color.copy()
        self.swatch = {}
        self.map()

    def bone_of(self):
        return self.joints[np.arange(len(self.joints)), self.weights.argmax(1)]

    def add_bone(self, name, parent, at=None, way=None):
        self.bones.append(name)
        return self.glb.add_bone(name, parent, at, way)

    def share(self, *names):
        """每個頂點有多少跟著這些骨頭"""
        hit = np.isin(self.joints, [self.bones.index(n) for n in names])
        return (self.weights * hit).sum(1)

    def on(self, *names):
        """主要跟著這些骨頭走的頂點；名字以 * 結尾是開頭相符"""
        hit = [i for i, b in enumerate(self.bones) if any(b.startswith(n[:-1]) if n[-1] == "*" else b == n for n in names)]
        return np.isin(self.bone_of(), hit)

    def patches(self):
        """模型原本的補面：整片三角形只取一個像素的顏色"""
        return (np.ptp(self.uv[self.tris], axis=1) < 1e-5).all(1)

    def map(self):
        """把三角形攤到貼圖上，記下每個像素的位置、法線與骨頭"""
        size = self.color.shape[0]
        self.at = np.zeros((size, size, 3), "f4")
        self.facing = np.zeros((size, size, 3), "f4")
        self.bone = np.full((size, size), -1, "i2")
        bones, dots = self.bone_of(), []
        for t in self.tris:
            p = self.uv[t] * size - 0.5
            lo = np.maximum(np.floor(p.min(0)).astype(int) - 1, 0)
            hi = np.minimum(np.ceil(p.max(0)).astype(int) + 2, size)
            x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
            a, b, c = p
            area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(area) < 0.5 or not x.size:
                # 補面常把整塊縮到一個像素上取色，那幾個像素也要算進來
                dots.append((p, t))
                continue
            v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
            w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
            # 邊緣多畫一點，取樣時才不會吃到隔壁的顏色
            slack = 1.2 / max(np.sqrt(abs(area)), 1.2)
            inside = (v > -slack) & (w > -slack) & (v + w < 1 + slack)
            core = (v >= 0) & (w >= 0) & (v + w <= 1)
            free = self.bone[y, x] < 0
            use = core | (inside & free)
            yy, xx, vv, ww = y[use], x[use], v[use][:, None], w[use][:, None]
            self.at[yy, xx] = self.pos[t[0]] * (1 - vv - ww) + self.pos[t[1]] * vv + self.pos[t[2]] * ww
            self.facing[yy, xx] = self.nrm[t[0]] * (1 - vv - ww) + self.nrm[t[1]] * vv + self.nrm[t[2]] * ww
            self.bone[yy, xx] = bones[t[0]]
        for p, t in dots:
            for corner, v in zip(p, t):
                x, y = np.clip(np.floor(corner).astype(int), 1, size - 3)
                near = np.s_[y - 1 : y + 3, x - 1 : x + 3]
                free = self.bone[near] < 0
                self.at[near][free], self.facing[near][free], self.bone[near][free] = self.pos[v], self.nrm[v], bones[v]

    def texels(self, *names):
        hit = [i for i, b in enumerate(self.bones) if any(b.startswith(n[:-1]) if n[-1] == "*" else b == n for n in names)]
        return np.isin(self.bone, hit)

    def skin_at(self, points):
        """離這些點最近的表面跟著哪些骨頭走"""
        near = [np.linalg.norm(self.pos - p, axis=1).argmin() for p in points]
        return self.joints[near], self.weights[near]

    def grow(self, pos, nrm, uv, tris, bone=None, skin=None):
        """接上新的一塊。bone：整塊跟著一根骨頭；skin：每點自己的（骨頭, 權重）"""
        n = len(self.pos)
        j = np.zeros((len(pos), 4), self.joints.dtype)
        w = np.zeros((len(pos), 4), "f4")
        if skin is None:
            j[:, 0], w[:, 0] = self.bones.index(bone), 1
        else:
            j[:], w[:] = skin
        for key, add in (("pos", pos), ("nrm", nrm), ("uv", uv), ("joints", j), ("weights", w)):
            old = getattr(self, key)
            setattr(self, key, np.concatenate([old, np.asarray(add, old.dtype)]))
        if self.tint is not None:
            self.tint = np.concatenate([self.tint, np.ones((len(pos), self.tint.shape[1]), self.tint.dtype)])
        self.tris = np.concatenate([self.tris, np.asarray(tris) + n])

    def hit(self, start, way, only=slice(None)):
        """從 start 往 way 射一條線，碰到表面的那一點。only：只看哪些面"""
        start, way = np.asarray(start, "f8"), np.asarray(way, "f8")
        a, b, c = (self.pos[self.tris[only, k]].astype("f8") for k in range(3))
        e1, e2 = b - a, c - a
        h = np.cross(way, e2)
        det = (e1 * h).sum(1)
        with np.errstate(all="ignore"):
            s = start - a
            u = (s * h).sum(1) / det
            q = np.cross(s, e1)
            v = (way * q).sum(1) / det
            t = (e2 * q).sum(1) / det
        ok = (np.abs(det) > 1e-12) & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0)
        if not ok.any():
            raise ValueError("沒有碰到身體")
        return start + way * t[ok].min()

    def shrink(self, px):
        k = getattr(self, "coarse", 1)
        return px.reshape(px.shape[0] // k, k, px.shape[1] // k, k, 3).mean((1, 3)) if k > 1 else px

    def save(self, path):
        used, self.tris = np.unique(self.tris, return_inverse=True)
        self.tris = self.tris.reshape(-1, 3)
        for key in ("pos", "nrm", "uv", "joints", "weights"):
            setattr(self, key, getattr(self, key)[used])
        g = self.glb
        self.prim["attributes"] = {
            "POSITION": g.add(self.pos.astype("f4"), "VEC3", True),
            "NORMAL": g.add(self.nrm.astype("f4"), "VEC3"),
            "TEXCOORD_0": g.add(self.uv.astype("f4"), "VEC2"),
            "JOINTS_0": g.add(self.joints.astype("u1"), "VEC4"),
            "WEIGHTS_0": g.add(self.weights.astype("f4"), "VEC4"),
        }
        if self.tint is not None:
            self.prim["attributes"]["COLOR_0"] = g.add(self.tint[used], KIND[self.tint.shape[1]])
        self.prim["indices"] = g.add(self.tris.astype("u4").reshape(-1, 1), "SCALAR")
        used = (self.bone >= 0) | self.kept
        g.set_image(self.image["color"], encode(pad(self.color, used)))
        g.set_image(self.image["bump"], encode(pad(self.bump, used), 92))
        g.set_image(self.image["orm"], encode(self.shrink(pad(self.orm, used))))
        self.material["emissiveTexture"] = {"index": g.add_texture("flare", encode(self.shrink(self.flare)))}
        g.save(path)
