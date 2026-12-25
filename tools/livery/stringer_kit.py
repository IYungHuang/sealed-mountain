"""守弦槍手身上拆得下來的東西：槍、弦鉤、弦鼓、半面罩，收成一個檔，一件一個節點。

用法：Blender -b -P tools/livery/stringer_kit.py -- <原始檔資料夾> <輸出.glb> [名字…]
原始檔是 `<來源>/<來源>.obj` 加上底色、粗糙度與金屬度三張圖。新增一件＝PARTS 多一筆。
每件的原點在握住（或貼著身體）的地方，朝前是 -Y、朝上是 Z。
"""
import math
import os
import sys
from dataclasses import dataclass

import bpy
from mathutils import Matrix, Vector


@dataclass(frozen=True)
class Part:
    source: str
    #: 最長那一邊幾公尺
    long: float
    faces: int
    #: 握在哪：原始座標（最長邊縮成 2）的一個方塊，取裡面頂點的平均
    grip: tuple
    #: 繞 Z 轉幾度才會朝前
    yaw: float = 0
    size: int = 1024


PARTS = {
    "gun": Part("BrassRevolver_v1", 0.95, 9000, ((0.62, 0.86), (-1, 1), (-0.32, -0.08)), 90),
    # 英雄拿的那一把：身上穿的合計有面數上限
    "wear_gun": Part("BrassRevolver_v1", 0.95, 4500, ((0.62, 0.86), (-1, 1), (-0.32, -0.08)), 90),
}


def paint(source, folder, size):
    """底色、粗糙度、金屬度接成一個材質"""
    m = bpy.data.materials.new(source)
    m.use_nodes = True
    tree = m.node_tree
    skin = tree.nodes["Principled BSDF"]

    def tex(suffix, side, data):
        image = bpy.data.images.load(os.path.join(folder, source + suffix + ".jpg"))
        if data:
            image.colorspace_settings.name = "Non-Color"
        image.scale(side, side)
        image.pack()
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        return node.outputs["Color"]

    tree.links.new(tex("", size, False), skin.inputs["Base Color"])
    tree.links.new(tex("_roughness", size // 2, True), skin.inputs["Roughness"])
    tree.links.new(tex("_metallic", size // 2, True), skin.inputs["Metallic"])
    return m


def build(name, part, root):
    folder = os.path.join(root, part.source)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.wm.obj_import(filepath=os.path.join(folder, part.source + ".obj"))
    ob = bpy.context.selected_objects[0]
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    me = ob.data
    # 接縫兩側的頂點先焊起來，減面才不會裂
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode="OBJECT")
    mod = ob.modifiers.new("thin", "DECIMATE")
    mod.ratio = min(1, part.faces / max(1, sum(len(f.vertices) - 2 for f in me.polygons)))
    bpy.ops.object.modifier_apply(modifier="thin")
    me = ob.data
    spans = [max(v.co[i] for v in me.vertices) - min(v.co[i] for v in me.vertices) for i in range(3)]
    norm = 2 / max(spans)
    held = [v.co for v in me.vertices if all(lo <= v.co[i] * norm <= hi for i, (lo, hi) in enumerate(part.grip))]
    if not held:
        raise SystemExit(f"{name}：握的地方沒有東西 {part.grip}")
    at = sum(held, Vector()) / len(held)
    me.transform(Matrix.Rotation(math.radians(part.yaw), 4, "Z") @ Matrix.Scale(part.long / max(spans), 4) @ Matrix.Translation(-at))
    me.materials.clear()
    me.materials.append(paint(part.source, folder, part.size))
    for f in me.polygons:
        f.use_smooth = True
    ob.name = me.name = name
    lo = [round(min(v.co[i] for v in me.vertices), 3) for i in range(3)]
    hi = [round(max(v.co[i] for v in me.vertices), 3) for i in range(3)]
    print("PART", name, len(me.polygons), lo, hi)


def main():
    root, out, *names = sys.argv[sys.argv.index("--") + 1 :]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in names or PARTS:
        build(name, PARTS[name], root)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_image_format="JPEG", export_image_quality=88, export_yup=True)


main()
