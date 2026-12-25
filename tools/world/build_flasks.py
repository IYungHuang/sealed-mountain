"""腰上帶的瓶罐：火瓶、油罐、水袋，加上打破後的碎片與癟掉的皮袋。

用法：blender -b -P tools/world/build_flasks.py -- <素材包 glTF 資料夾> <輸出.glb> [圖示資料夾]
素材包是 Quaternius 的 Fantasy Props MegaKit（CC0），不在版控內；資料夾裡要同時有 .gltf、.bin 與 T_Trim_*.png。
貼圖烤成頂點色，遊戲裡不必載貼圖。原點在瓶口的繩圈（掛著的那一點），瓶身往下；單位是公尺。
新增一種瓶罐：繼承 Ware，填好來源與大小，覆寫 tone()，登記進 WARES。
"""
import math
import os
import random
import sys
from abc import ABC, abstractmethod

import bpy
from mathutils import Vector, noise
from mathutils.kdtree import KDTree

V = Vector
ROPE = (0.46, 0.35, 0.2)


def mix(a, b, k):
    return tuple(x + (y - x) * k for x, y in zip(a, b))


def step(a, b, x):
    k = max(0, min(1, (x - a) / (b - a)))
    return k * k * (3 - 2 * k)


class Skin:
    """貼圖讀進記憶體，照 UV 取色"""

    cache = {}

    def __init__(self, image):
        self.w, self.h = image.size
        self.px = Skin.cache.setdefault(image.name, list(image.pixels))

    def at(self, u, v):
        x, y = int(u % 1 * self.w) % self.w, int(v % 1 * self.h) % self.h
        o = (y * self.w + x) * 4
        return self.px[o:o + 3]


class Ware(ABC):
    """一種瓶罐"""

    source = ""
    tall = 0.3
    smooth = 1
    # 繩圈套在多高的地方（0 底、1 頂），圈多粗
    neck, girth = 0.8, 0.04
    pieces = 0

    def shape(self, p):
        """改外形；p 已縮成高 tall、底在 0"""
        return p

    @abstractmethod
    def tone(self, k, lum, p):
        """k：高度 0～1，lum：原貼圖的明暗（約 0.5 為中間）。回傳顏色"""

    def glows(self, k):
        """這個高度的面會不會自己發光"""
        return False

    def build(self, folder, name):
        old = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(folder, self.source + ".gltf"))
        new = [o for o in bpy.data.objects if o not in old]
        ob = max((o for o in new if o.type == "MESH"), key=lambda o: len(o.data.vertices))
        ob.parent = None
        bpy.context.view_layer.update()
        me = ob.data
        me.transform(ob.matrix_world)
        ob.matrix_world.identity()
        for o in new:
            if o is not ob:
                bpy.data.objects.remove(o)
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        # 先焊起來再細分：低面數的稜角才會變圓
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=1e-5)
        bpy.ops.object.mode_set(mode="OBJECT")
        mod = ob.modifiers.new("s", "SUBSURF")
        mod.levels = self.smooth
        bpy.ops.object.modifier_apply(modifier="s")
        lo = min(v.co.z for v in me.vertices)
        s = self.tall / (max(v.co.z for v in me.vertices) - lo)
        skin = Skin(self.picture(me.materials[0]))
        uv = me.uv_layers[0].data
        lum = [[] for _ in me.vertices]
        for l in me.loops:
            c = skin.at(*uv[l.index].uv)
            lum[l.vertex_index].append(0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2])
        cols = []
        for v, ls in zip(me.vertices, lum):
            raw = V((v.co.x * s, v.co.y * s, (v.co.z - lo) * s))
            cols.append(self.tone(raw.z / self.tall, (sum(ls) / len(ls)) ** 0.45, raw))
            v.co = self.shape(raw) - V((0, 0, self.neck * self.tall))
        tris = []
        me.calc_loop_triangles()
        for t in me.loop_triangles:
            tris.append(tuple(t.vertices))
        verts = [v.co.copy() for v in me.vertices]
        bpy.data.objects.remove(ob)
        self.body = (verts, tris, cols)
        out = [self.emit(name, verts, tris, cols, cord=True)]
        for i, part in enumerate(self.broken()):
            out.append(self.emit(f"{name}_{i}", *part))
        return out

    @staticmethod
    def picture(mat):
        n = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        todo = [l.from_node for l in n.inputs["Base Color"].links]
        while todo:
            x = todo.pop()
            if x.type == "TEX_IMAGE":
                return x.image
            todo += [l.from_node for i in x.inputs for l in i.links]
        raise SystemExit("找不到底色貼圖")

    def cord(self):
        """頸上纏兩圈，再往上留一個掛鉤用的繩圈"""
        r = self.girth
        path = [V((math.cos(a) * r, math.sin(a) * r, -0.012 + 0.012 * a / math.tau)) for a in [i / 14 * math.tau for i in range(29)]]
        loop = [V((r + (0.02 - r) * t if t < 0.5 else 0.02 - (0.02 + r) * (t - 0.5) * 2, 0, 0.012 + math.sin(t * math.pi) * 0.085)) for t in [i / 16 for i in range(17)]]
        return self.tube(path, 0.0085), self.tube(loop, 0.007)

    @staticmethod
    def tube(pts, r, seg=6):
        vs, fs = [], []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            u = d.cross(V((0.3, 1, 0.2))).normalized()
            w = d.cross(u)
            vs += [p + (u * math.cos(a) + w * math.sin(a)) * r for a in [k / seg * math.tau for k in range(seg)]]
        for i in range(len(pts) - 1):
            for k in range(seg):
                a, b = i * seg + k, i * seg + (k + 1) % seg
                fs += [(a, b, b + seg), (a, b + seg, a + seg)]
        return vs, fs

    def broken(self):
        """碎片：照最近的種子分塊，往內長出厚度。回傳 [(頂點, 三角形, 顏色)]"""
        if not self.pieces:
            return []
        verts, tris, cols = self.body
        random.seed(7)
        pick = random.sample(range(len(tris)), self.pieces)
        mid = [(verts[a] + verts[b] + verts[c]) / 3 for a, b, c in tris]
        kd = KDTree(self.pieces)
        for i, t in enumerate(pick):
            kd.insert(mid[t], i)
        kd.balance()
        lots = [[] for _ in pick]
        for t, m in zip(tris, mid):
            lots[kd.find(m + V([noise.noise(m * 40 + V((s, 0, 0))) * 0.02 for s in (0, 9, 18)]))[1]].append(t)
        out = []
        for lot in lots:
            if len(lot) < 12:
                continue
            idx = {v: i for i, v in enumerate(sorted({v for t in lot for v in t}))}
            n = len(idx)
            src = list(idx)
            axis = lambda p: V((p.x, p.y, 0)).normalized() * 0.012  # noqa: E731
            vs = [verts[v] for v in src] + [verts[v] - axis(verts[v]) for v in src]
            cs = [cols[v] for v in src] + [mix(cols[v], (0, 0, 0), 0.5) for v in src]
            fs = [tuple(idx[v] for v in t) for t in lot]
            edges = {}
            for a, b, c in fs:
                for e in ((a, b), (b, c), (c, a)):
                    edges[e] = edges.get(e, 0) + 1
            rim = [(a, b) for a, b in edges if (b, a) not in edges]
            fs = fs + [(c + n, b + n, a + n) for a, b, c in fs]
            for a, b in rim:
                fs += [(b, a, a + n), (b, a + n, b + n)]
            out.append((vs, fs, cs))
        return out

    def emit(self, name, vs, fs, cs, cord=False):
        vs, fs, cs = list(vs), list(fs), list(cs)
        body = len(fs)
        if cord:
            for rv, rf in self.cord():
                o = len(vs)
                vs += rv
                fs += [tuple(i + o for i in f) for f in rf]
                cs += [[c * (0.8 + 0.5 * noise.noise(p * 90)) for c in ROPE] for p in rv]
        me = bpy.data.meshes.new(name)
        me.from_pydata(vs, [], fs)
        att = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(cs):
            att.data[i].color = (*[max(0, x) for x in c], 1)
        me.color_attributes.active_color = att
        for m in ("ware", "ember"):
            me.materials.append(material(m))
        for i, p in enumerate(me.polygons):
            p.use_smooth = True
            k = p.center.z / self.tall + self.neck
            p.material_index = 1 if i < body and self.glows(k) else 0
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


class FireFlask(Ware):
    """長頸玻璃瓶，裡面的火油自己會亮"""

    source, tall, neck, girth, pieces = "Potion_2", 0.36, 0.74, 0.031, 9

    def tone(self, k, lum, p):
        if k > 0.9:
            return mix((0.16, 0.1, 0.05), (0.5, 0.34, 0.18), lum)
        # 液面在瓶頸下方：以上是深色玻璃，以下越靠中段越亮
        hot = step(0.0, 0.32, k) * (1 - step(0.4, 0.66, k))
        c = mix((0.3, 0.035, 0.012), (1.0, 0.3, 0.05), hot)
        return tuple(x * (0.35 + 1.05 * lum) for x in c)

    def glows(self, k):
        return k < 0.62


class OilJar(Ware):
    """粗陶罐，罐口用布塞住，油漬往下淌"""

    source, tall, neck, girth, pieces = "Vase_4", 0.34, 0.8, 0.058, 9

    def tone(self, k, lum, p):
        clay = mix((0.13, 0.065, 0.035), (0.5, 0.27, 0.14), lum)
        a = math.atan2(p.y, p.x)
        run = noise.noise(V((a * 2.3, 0.3, 1.7))) * 0.45 + 0.42
        wet = step(run - 0.02, run + 0.05, k)
        return mix(clay, (0.03, 0.02, 0.014), wet * 0.86)

    def cord(self):
        # 罐口塞一團布
        rows, n = [], 14
        top = (1 - self.neck) * self.tall
        for r, z in ((0.037, -0.012), (0.046, 0.006), (0.03, 0.02), (0.02, 0.034), (0.033, 0.052), (0.001, 0.058)):
            rows.append([V((math.cos(a) * r * (1 + 0.22 * math.sin(a * 5 + z * 60)), math.sin(a) * r * (1 + 0.22 * math.cos(a * 4)), top + z)) for a in [i / n * math.tau for i in range(n)]])
        fs = []
        for i in range(len(rows) - 1):
            for k in range(n):
                a, b = i * n + k, i * n + (k + 1) % n
                fs += [(a, b, b + n), (a, b + n, a + n)]
        return (*super().cord(), ([p for r in rows for p in r], fs))


class WaterSkin(Ware):
    """皮水袋：上窄下寬，袋口紮緊"""

    source, tall, neck, girth, smooth = "Bag", 0.38, 0.79, 0.034, 1

    def shape(self, p):
        k = p.z / self.tall
        # 布袋太胖：收窄、壓扁，下半往下墜成水滴形
        w = (0.76 - 0.26 * step(0.3, 0.8, k)) * (0.72 + 0.28 * step(0, 0.16, k))
        return V((p.x * w, p.y * w * 0.74, p.z - 0.02 * math.sin(k * math.pi)))

    def tone(self, k, lum, p):
        hide = mix((0.07, 0.034, 0.018), (0.4, 0.2, 0.1), lum)
        seam = 1 - 0.5 * (1 - step(0.004, 0.012, abs(p.y)))  # 兩側縫線
        wet = step(0.35, 0.0, k) * 0.35
        return tuple(x * seam for x in mix(hide, (0.05, 0.05, 0.06), wet))

    def broken(self):
        """不會碎：剩一張癟掉的皮"""
        verts, tris, cols = self.body
        flat = [V((p.x * 1.25, p.y * 0.16 + 0.02 * math.sin(p.z * 26 + p.x * 18), p.z)) for p in verts]
        return [(flat, tris, [mix(c, (0.02, 0.02, 0.03), 0.35) for c in cols])]


class SeedPouch(Ware):
    """種子袋：粗麻小袋，袋口冒出幾根等不及的芽"""

    source, tall, neck, girth, smooth = "Bag", 0.27, 0.76, 0.044, 1

    def shape(self, p):
        # 矮胖、一邊鼓出來：裡面裝的是一顆顆種子
        k = p.z / self.tall
        lump = 1 + 0.13 * noise.noise(p * 26) * (1 - step(0.6, 0.8, k))
        return V((p.x * 0.78 * lump + 0.012 * math.sin(k * math.pi), p.y * 0.62 * lump, p.z))

    def tone(self, k, lum, p):
        weave = 0.86 + 0.14 * math.sin(p.z * 520) * math.sin(math.atan2(p.y, p.x) * 60)
        sack = mix((0.1, 0.085, 0.045), (0.46, 0.4, 0.24), lum)
        damp = step(0.4, 0.0, k) * 0.45
        return tuple(x * weave for x in mix(sack, (0.09, 0.12, 0.05), damp))

    def cord(self):
        top = (1 - self.neck) * self.tall
        sprouts = []
        for i, (a, long) in enumerate(((0.4, 0.1), (2.3, 0.075), (4.4, 0.09))):
            out = V((math.cos(a), math.sin(a), 0))
            path = [out * (0.008 + 0.05 * t * t) + V((0, 0, top - 0.03 + long * t)) for t in [k / 7 for k in range(8)]]
            sprouts.append(self.tube(path, 0.0055))
        return (*super().cord(), *sprouts)

    def broken(self):
        """不會碎：剩一張掀開的麻布"""
        verts, tris, cols = self.body
        flat = [V((p.x * 1.3, p.y * 0.2 + 0.018 * math.sin(p.z * 30 + p.x * 21), p.z)) for p in verts]
        return [(flat, tris, cols)]


WARES = {"fire": FireFlask(), "oil": OilJar(), "water": WaterSkin(), "wood": SeedPouch()}


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree
    b = n.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.35 if name == "ember" else 0.7
    c = n.nodes.new("ShaderNodeVertexColor")
    c.layer_name = "Color"
    n.links.new(c.outputs[0], b.inputs["Base Color"])
    return m


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    made = {n: w.build(a[0], n) for n, w in WARES.items()}
    for m in [m for m in bpy.data.materials if m.name.startswith("MI_")]:
        bpy.data.materials.remove(m)
    bpy.ops.export_scene.gltf(filepath=a[1], export_format="GLB", export_vertex_color="ACTIVE", export_texcoords=False)
    for n, parts in made.items():
        print("WARE", n, [len(o.data.polygons) for o in parts])
    if len(a) > 2:
        preview(made, a[2])


def preview(made, folder):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.color_type = "VERTEX"
    sc.display.shading.show_cavity = True
    x = 0
    for parts in made.values():
        for o in parts:
            o.location.x, x = x, x + 0.34
    c = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    c.data.type, c.data.ortho_scale = "ORTHO", x
    c.location, c.rotation_euler = (x / 2 - 0.17, -4, 0.5), (math.radians(82), 0, 0)
    sc.collection.objects.link(c)
    sc.camera = c
    sc.render.resolution_x, sc.render.resolution_y = 2200, 200
    sc.render.filepath = os.path.join(folder, "flasks.png")
    bpy.ops.render.render(write_still=True)


def icons(path, folder):
    """The HUD buttons show the same flasks: one square picture each, transparent behind."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "VERTEX"
    sc.display.shading.show_cavity = True
    sc.display.shading.show_object_outline = False
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = 0.7
    sc.render.film_transparent = True
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.resolution_x = sc.render.resolution_y = 128
    c = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    c.data.type, c.data.ortho_scale = "ORTHO", 0.41
    sc.collection.objects.link(c)
    sc.camera = c
    os.makedirs(folder, exist_ok=True)
    kinds = tuple(WARES)
    for name in kinds:
        for o in sc.objects:
            o.hide_render = o.name != name
        o = sc.objects[name]
        o.rotation_mode = "XYZ"
        box = [o.matrix_world @ Vector(v) for v in o.bound_box]
        mid = sum(box, Vector()) / 8
        c.location = mid + Vector((0, -3, 0.35))
        c.rotation_euler = (mid - c.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(folder, f"flask_{name}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    if args[0] == "--icons":
        icons(args[1], args[2])
    else:
        main()
