"""一個綁好骨架的角色：網格、貼圖，以及每個貼圖像素落在身體哪裡。"""
import os
import tempfile

import bpy
import numpy as np

from glb import Glb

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


class Body:
    def __init__(self, path):
        self.glb = Glb(path)
        g = self.glb.json
        self.prim = g["meshes"][0]["primitives"][0]
        at = self.prim["attributes"]
        self.pos, self.nrm = self.glb.read(at["POSITION"]), self.glb.read(at["NORMAL"])
        self.uv = self.glb.read(at["TEXCOORD_0"])
        self.joints, self.weights = self.glb.read(at["JOINTS_0"]), self.glb.read(at["WEIGHTS_0"])
        self.tris = self.glb.read(self.prim["indices"]).reshape(-1, 3).astype("i8")
        self.bones = [g["nodes"][k]["name"] for k in g["skins"][0]["joints"]]
        self.material = g["materials"][self.prim["material"]]
        pbr = self.material["pbrMetallicRoughness"]
        self.image = {k: g["textures"][pbr[slot]["index"]]["source"] for k, slot in SLOTS.items()}
        self.color, self.orm = (decode(self.glb.image(self.image[k])) for k in SLOTS)
        # 出招才亮的部位：r 徽記的針腳，g 內裡
        self.flare = np.zeros_like(self.color)
        self.map()

    def bone_of(self):
        return self.joints[np.arange(len(self.joints)), self.weights.argmax(1)]

    def on(self, *names):
        """主要跟著這些骨頭走的頂點；名字以 * 結尾是開頭相符"""
        hit = [i for i, b in enumerate(self.bones) if any(b.startswith(n[:-1]) if n[-1] == "*" else b == n for n in names)]
        return np.isin(self.bone_of(), hit)

    def map(self):
        """把三角形攤到貼圖上，記下每個像素的位置、法線與骨頭"""
        size = self.color.shape[0]
        self.at = np.zeros((size, size, 3), "f4")
        self.facing = np.zeros((size, size, 3), "f4")
        self.bone = np.full((size, size), -1, "i2")
        bones = self.bone_of()
        for t in self.tris:
            p = self.uv[t] * size - 0.5
            lo = np.maximum(np.floor(p.min(0)).astype(int) - 1, 0)
            hi = np.minimum(np.ceil(p.max(0)).astype(int) + 2, size)
            x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
            a, b, c = p
            area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(area) < 1e-9 or not x.size:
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

    def texels(self, *names):
        hit = [i for i, b in enumerate(self.bones) if any(b.startswith(n[:-1]) if n[-1] == "*" else b == n for n in names)]
        return np.isin(self.bone, hit)

    def grow(self, pos, nrm, uv, tris, bone):
        """接上新的一塊，整塊跟著一根骨頭"""
        n = len(self.pos)
        j = np.zeros((len(pos), 4), self.joints.dtype)
        j[:, 0] = self.bones.index(bone)
        w = np.zeros((len(pos), 4), "f4")
        w[:, 0] = 1
        for key, add in (("pos", pos), ("nrm", nrm), ("uv", uv), ("joints", j), ("weights", w)):
            old = getattr(self, key)
            setattr(self, key, np.concatenate([old, np.asarray(add, old.dtype)]))
        self.tris = np.concatenate([self.tris, np.asarray(tris) + n])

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
        self.prim["indices"] = g.add(self.tris.astype("u4").reshape(-1, 1), "SCALAR")
        g.set_image(self.image["color"], encode(self.color))
        g.set_image(self.image["orm"], encode(self.orm))
        self.material["emissiveTexture"] = {"index": g.add_texture("flare", encode(self.flare))}
        g.save(path)
