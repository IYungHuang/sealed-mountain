"""守弦槍手的零件：身體、頭、槍、弦鉤、弦鼓、半面罩，收成一個檔，一件一個節點。

用法：Blender -b -P tools/livery/stringer_kit.py -- <原始檔資料夾> <輸出.glb> [名字…]
原始檔有兩種，見 Source：散裝的網格加三張圖，或收成單一圖集的 glb。新增一件＝PARTS 多一筆；
形狀要修的地方寫成 Fix，依序套用。每件的原點在握住（或貼著身體）的地方，朝前是 -Y、朝上是 Z。
"""
import math
import os
import sys
from abc import ABC, abstractmethod
from dataclasses import dataclass

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Shape:
    """修整中的一件：座標照原始檔（朝前 -Y、朝上 Z），warm 是每個面的底色偏皮革與皮膚、不偏灰綠布的程度"""

    def __init__(self, me, image):
        self.me = me
        self.pos = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", self.pos)
        self.pos = self.pos.reshape(-1, 3)
        self.faces = np.array([f.vertices[:3] for f in me.polygons])
        w, h = image.size
        page = np.array(image.pixels[:], "f4").reshape(h, w, 4)
        uv = np.empty(len(me.loops) * 2, "f4")
        me.uv_layers.active.data.foreach_get("uv", uv)
        mid = uv.reshape(-1, 3, 2).mean(1)
        rgb = page[(mid[:, 1] * h).astype(int) % h, (mid[:, 0] * w).astype(int) % w, :3]
        self.warm = rgb[:, 0] / np.maximum(rgb[:, 1], 1e-3)
        self.keep = np.ones(len(self.faces), bool)

    @property
    def middle(self):
        return self.pos[self.faces].mean(1)


class Fix(ABC):
    @abstractmethod
    def apply(self, shape):
        """改 shape.pos，或把 shape.keep 裡不要的面關掉"""


class Keep(Fix):
    """只留 where(面中心, 偏暖的程度) 說要的面"""

    def __init__(self, where):
        self.where = where

    def apply(self, shape):
        shape.keep &= self.where(shape.middle, shape.warm)


class Calm(Fix):
    """磨掉生成時留下的碎稜角：每個點往鄰居的平均靠，再推回去，大小不變"""

    def __init__(self, times=4):
        self.times = times

    def apply(self, shape):
        a = np.concatenate([shape.faces[:, [i, j]] for i, j in ((0, 1), (1, 2), (2, 0))])
        a = np.concatenate([a, a[:, ::-1]])
        n = np.maximum(np.bincount(a[:, 0], minlength=len(shape.pos)), 1)[:, None]
        for k in (0.5, -0.53) * self.times:
            near = np.stack([np.bincount(a[:, 0], shape.pos[a[:, 1], i], len(shape.pos)) for i in range(3)], 1) / n
            shape.pos += (near - shape.pos) * k


class Upright(Fix):
    """歪掉的圓盤扶正：最薄的那個方向轉成前後，再把厚度乘上 thick"""

    def __init__(self, thick):
        self.thick = thick

    def apply(self, shape):
        mid = (shape.pos.min(0) + shape.pos.max(0)) / 2
        p = shape.pos - mid
        axis = Vector(np.linalg.eigh(p.T @ p)[1][:, 0])
        if axis.y > 0:
            axis.negate()
        p = p @ np.array(axis.rotation_difference(Vector((0, -1, 0))).to_matrix()).T
        shape.pos = p * [1, self.thick, 1]


class Snub(Fix):
    """突出太多的地方往回收：比 front 更前面的部分只留 keep 成；where(點) 限定哪一塊"""

    def __init__(self, front, keep, where):
        self.front, self.keep, self.where = front, keep, where

    def apply(self, shape):
        y = shape.pos[:, 1]
        over = np.minimum(y - self.front, 0)
        shape.pos[:, 1] = y - over * (1 - self.keep) * self.where(shape.pos)


class Worn(ABC):
    """尺寸與原點都定好之後，照著另一件（通常是頭）的表面調整"""

    @abstractmethod
    def fit(self, me, base):
        """me：要調的網格；base：BVHTree"""


class Strapped(Worn):
    """戴在頭上：前面的硬片整片往前推到不穿過臉，後面的帶子貼著頭繞一圈。
    split：比這個 y 更後面的是帶子；gap：離表面多遠"""

    def __init__(self, split, gap):
        self.split, self.gap = split, gap

    def out(self, base, p):
        """從頭的中軸往外看，表面在多遠；沒打到是 0"""
        way = Vector((p[0], p[1], 0))
        hit = base.ray_cast(Vector((0, 0, p[2])) + way.normalized() * 0.5, -way)[0]
        return math.hypot(hit.x, hit.y) if hit else 0

    def fit(self, me, base):
        pos = np.array([v.co for v in me.vertices])
        plate = pos[:, 1] < self.split
        # 每一點要往前多少才不穿過臉；取附近最深的，再抹平，敲打的凹痕才留得住
        need = np.full(len(pos), -9.0)
        for i in np.flatnonzero(plate):
            hit = base.ray_cast(Vector((pos[i, 0], -0.5, pos[i, 2])), Vector((0, 1, 0)))[0]
            if hit:
                need[i] = pos[i, 1] - hit.y + self.gap
        front, flat = need[plate], pos[plate][:, [0, 2]]
        front[front < -1] = front[front > -1].min()
        away = np.hypot(*(flat[:, None] - flat[None]).transpose(2, 0, 1))
        push = np.where(away < 0.012, front[None], -9).max(1)
        soft = np.exp(-((away / 0.012) ** 2))
        push = np.maximum(soft @ push / soft.sum(1), push * 0.5 + (soft @ push / soft.sum(1)) * 0.5)
        deep = np.zeros(len(pos))
        deep[plate] = push
        rim = push[pos[plate][:, 1] > self.split - 0.03].mean()
        far = np.hypot(pos[:, 0], pos[:, 1])
        angle = np.arctan2(pos[:, 0], pos[:, 1])
        for i in np.flatnonzero(~plate):
            near = (abs(angle - angle[i]) < 0.12) & ~plate
            r = self.out(base, pos[i]) + self.gap + min(0.006, far[i] - far[near].min())
            # 接到硬片的那一小段慢慢過渡
            k = ramp(self.split, self.split + 0.05, pos[i, 1])
            pos[i, :2] *= 1 + (r / far[i] - 1) * k
            pos[i, 1] -= rim * (1 - k)
        pos[:, 1] -= deep
        print("FIT", push.min().round(3), push.max().round(3))
        me.vertices.foreach_set("co", pos.ravel())


class Source(ABC):
    """一件東西的原始檔：載進來的網格最長邊是 2、中心在原點，朝前 -Y、朝上 Z"""

    def __init__(self, name):
        self.name = name

    @abstractmethod
    def load(self, root, size):
        """回傳 (物件, 材質, 底色圖)；size：底色縮到多大，其餘一半"""


class Loose(Source):
    """`<名>/<名>.obj` 加上底色、粗糙度與金屬度三張圖"""

    def load(self, root, size):
        folder = os.path.join(root, self.name)
        bpy.ops.object.select_all(action="DESELECT")
        bpy.ops.wm.obj_import(filepath=os.path.join(folder, self.name + ".obj"))
        ob = bpy.context.selected_objects[0]
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        m = bpy.data.materials.new(self.name)
        m.use_nodes = True
        tree = m.node_tree
        skin = tree.nodes["Principled BSDF"]
        for suffix, slot, side in (("", "Base Color", size), ("_roughness", "Roughness", size // 2), ("_metallic", "Metallic", size // 2)):
            image = bpy.data.images.load(os.path.join(folder, self.name + suffix + ".jpg"))
            if suffix:
                image.colorspace_settings.name = "Non-Color"
            image.scale(side, side)
            image.pack()
            node = tree.nodes.new("ShaderNodeTexImage")
            node.image = image
            tree.links.new(node.outputs["Color"], skin.inputs[slot])
        return ob, m, bpy.data.images.load(os.path.join(folder, self.name + ".jpg"))


class Atlas(Source):
    """`<名>_final/<名>_single_atlas.glb`：一個材質球，貼圖都在檔裡"""

    def load(self, root, size):
        bpy.ops.object.select_all(action="DESELECT")
        bpy.ops.import_scene.gltf(filepath=os.path.join(root, f"{self.name}_final", f"{self.name}_single_atlas.glb"))
        ob = next(o for o in bpy.context.selected_objects if o.type == "MESH")
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        lo, hi = ([f(v.co[i] for v in ob.data.vertices) for i in range(3)] for f in (min, max))
        mid = Matrix.Translation([-(a + b) / 2 for a, b in zip(lo, hi)])
        ob.data.transform(Matrix.Scale(2 / max(b - a for a, b in zip(lo, hi)), 4) @ mid)
        m = ob.data.materials[0]
        skin = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        base = skin.inputs["Base Color"].links[0].from_node
        for node in m.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                side = size if node == base else size // 2
                if node.image.size[0] > side:
                    node.image.scale(side, side)
                    node.image.pack()
        return ob, m, base.image


@dataclass(frozen=True)
class Part:
    source: Source
    #: 最長那一邊幾公尺
    long: float
    faces: int
    #: 握在哪：原始座標（最長邊縮成 2）的一個方塊，取裡面頂點的平均
    grip: tuple = None
    #: 繞 Z 轉幾度才會朝前
    yaw: float = 0
    size: int = 1024
    #: 原點直接指定（原始座標）；有寫就不看 grip
    at: tuple = None
    #: 一單位幾公尺；有寫就不看 long
    unit: float = None
    fixes: tuple = ()
    #: (照哪一件, 怎麼貼)
    worn: tuple = None


# ── 頭與身體怎麼接：身體留到領口，脖子以上換成另外生成的那一顆 ──
X, Y, Z = 0, 1, 2
#: 領口的斜面：後高前低，比它高又不是布的就是原本的頭
COLLAR = lambda p: 0.70 + 0.32 * p[:, Y]


def torso(p, warm):
    return ~((p[:, Z] > COLLAR(p)) & (abs(p[:, X]) < 0.16) & ((warm > 1.12) | (p[:, Z] > 0.76)))


def skull(p, warm):
    """胸像裡的頭與脖子；領子以下只留領口裡面那一段"""
    neck = (p[:, X] / 0.33) ** 2 + ((p[:, Y] + 0.03) / 0.36) ** 2 < 1
    jaw = (p[:, Z] > -0.02) | ((p[:, Z] > -0.24) & (abs(p[:, X]) < 0.42) & (p[:, Y] < 0.3))
    return np.where(jaw, warm > 1.02, neck & (warm > 1.12) & (p[:, Z] > -0.5))


#: 身高 2.05 公尺，原始檔從 -1 到 0.993
MAN = 2.05 / 1.991


# 合體的 WorkerGuard_v1 還沒用：胸像的下緣疊在肩上，抬手時會翹出一片，所以身體與頭仍讀分開的兩份
PARTS = {
    "gun": Part(Atlas("BrassRevolver_v1"), 0.95, 9000, ((0.62, 0.86), (-1, 1), (-0.32, -0.08)), 90),
    # 英雄拿的那一把：身上穿的合計有面數上限
    "wear_gun": Part(Atlas("BrassRevolver_v1"), 0.95, 4500, ((0.62, 0.86), (-1, 1), (-0.32, -0.08)), 90),
    "body": Part(Loose("WorkerGuard_v1_Body"), 0, 22000, size=2048, at=(0, 0, -0.998), unit=MAN, fixes=(Calm(3), Keep(torso))),
    # 原點在頭骨的關節（下巴後方）；鼻尖收一點
    "head": Part(
        Loose("WorkerGuard_v1_Bust"), 0, 9000, at=(0, 0.02, -0.12), unit=MAN * 0.277,
        fixes=(Calm(3), Keep(skull), Snub(-0.56, 0.45, lambda p: ramp(0.2, 0.1, abs(p[:, X])) * ramp(0.0, 0.12, p[:, Z]))),
    ),
    "mask": Part(Atlas("IronVisorMask_v1"), 0, 3000, at=(0, 0.12, -0.61), unit=0.235, size=512, fixes=(Calm(2),), worn=("head", Strapped(0.0, 0.006))),
    "hook": Part(Atlas("PulleyHook_v1"), 0.45, 4000, at=(0, 0, -0.42), size=512, fixes=(Calm(2),)),
    # 原點在貼著背的那一面的中央
    "drum": Part(Atlas("BrassRopeReel_v1"), 0.46, 6000, at=(0, -0.2, 0), fixes=(Calm(2), Upright(2.2))),
}


def mend(ob, part, image):
    shape = Shape(ob.data, image)
    for fix in part.fixes:
        fix.apply(shape)
    ob.data.vertices.foreach_set("co", shape.pos.ravel())
    if not shape.keep.all():
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(~shape.keep)], context="FACES")
        # 只留最大的一塊：顏色判斷難免漏掉零星的碎片
        todo, best = set(bm.verts), []
        while todo:
            island, edge = [], [todo.pop()]
            while edge:
                v = edge.pop()
                island.append(v)
                for e in v.link_edges:
                    w = e.other_vert(v)
                    if w in todo:
                        todo.discard(w)
                        edge.append(w)
            best.append(island)
        best.sort(key=len)
        bmesh.ops.delete(bm, geom=[v for island in best[:-1] for v in island], context="VERTS")
        bm.to_mesh(ob.data)
        bm.free()
    ob.data.update()


def build(name, part, root):
    ob, material, image = part.source.load(root, part.size)
    me = ob.data
    # 接縫兩側的頂點先焊起來，減面才不會裂
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode="OBJECT")
    if part.fixes:
        mend(ob, part, image)
    mod = ob.modifiers.new("thin", "DECIMATE")
    mod.ratio = min(1, part.faces / max(1, sum(len(f.vertices) - 2 for f in me.polygons)))
    bpy.ops.object.modifier_apply(modifier="thin")
    me = ob.data
    spans = [max(v.co[i] for v in me.vertices) - min(v.co[i] for v in me.vertices) for i in range(3)]
    norm = 2 / max(spans)
    if part.at:
        at = Vector(part.at)
    else:
        held = [v.co for v in me.vertices if all(lo <= v.co[i] * norm <= hi for i, (lo, hi) in enumerate(part.grip))]
        if not held:
            raise SystemExit(f"{name}：握的地方沒有東西 {part.grip}")
        at = sum(held, Vector()) / len(held)
    me.transform(Matrix.Rotation(math.radians(part.yaw), 4, "Z") @ Matrix.Scale(part.unit or part.long / max(spans), 4) @ Matrix.Translation(-at))
    if part.worn:
        other, how = part.worn
        base = bpy.data.objects.get(other) or build(other, PARTS[other], root)
        how.fit(me, BVHTree.FromPolygons([v.co for v in base.data.vertices], [f.vertices for f in base.data.polygons]))
        me.update()
    me.materials.clear()
    me.materials.append(material)
    for f in me.polygons:
        f.use_smooth = True
    ob.name = me.name = name
    lo = [round(min(v.co[i] for v in me.vertices), 3) for i in range(3)]
    hi = [round(max(v.co[i] for v in me.vertices), 3) for i in range(3)]
    print("PART", name, len(me.polygons), lo, hi)
    return ob


def main():
    root, out, *names = sys.argv[sys.argv.index("--") + 1 :]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in names or PARTS:
        build(name, PARTS[name], root)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_image_format="JPEG", export_image_quality=88, export_yup=True)


main()
