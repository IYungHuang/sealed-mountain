"""道具按鈕上的圖示：用模型算圖，跟腰上瓶罐的圖示同一套打光。

blender -b -P tools/world/item_icons.py -- <模型資料夾> <輸出資料夾>
新增一種道具：ICONS 多一筆。模型是 mint.gg 的 CC0 素材，不在版控內。
"""
import math
import os
import sys

import bpy
from mathutils import Vector

SRC, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
#: 道具 → (模型, 染成什麼顏色, 留多少原色, 轉幾度, 傾斜)
ICONS = {
    "salve": ("granite-mortar-and-pestle", (0.62, 0.85, 0.68), 0.35, 20, 0),
    "warmth": ("bottle-gourd", (0.86, 0.5, 0.2), 0.0, 15, 0.12),
    "pitch": ("burning-wooden-torch", None, 1, 10, 0.5),
    "frostSalt": ("gold-coin-pouch", (0.72, 0.88, 1.0), 0.12, 15, 0),
    "antidote": ("garlic-bulb", (0.93, 0.9, 0.76), 0.5, 10, 0),
    "shade": ("gold-coin-pouch", (0.5, 0.44, 0.6), 0.08, 200, 0.1),
    "moss": ("kokedama-moss-plant", (0.72, 0.8, 0.5), 0.6, 20, 0),
    "venom": ("medieval-war-horn", (0.78, 0.85, 0.26), 0.35, 20, 0),
    "quill": ("white-bird-feather", (0.86, 0.92, 1.0), 0.5, 30, 0.35),
    "crust": ("quartz-crystal-cluster", (0.96, 0.9, 0.86), 0.3, 20, 0),
    "tea": ("enamel-camping-kettle", (0.6, 0.34, 0.2), 0.45, 25, 0),
    "mortar": ("masonry-trowel", (0.72, 0.72, 0.72), 0.55, 25, 0.5),
    "fan": ("folding-hand-fan", (0.66, 0.52, 0.36), 0.0, 0, 0.25),
    "dubbin": ("brown-leather-boot", (0.62, 0.44, 0.26), 0.45, 35, 0),
    "clay": ("medieval-wooden-bucket", (0.72, 0.5, 0.36), 0.35, 20, 0),
    "spore": ("oyster-mushroom", (0.68, 0.58, 0.8), 0.3, 20, 0),
    "lime": ("climbing-chalk-bag", (0.95, 0.93, 0.88), 0.3, 20, 0),
}


def tint(img, color, keep):
    px = list(img.pixels)
    for i in range(0, len(px), 4):
        r, g, b = px[i : i + 3]
        lum = min(1, (0.3 * r + 0.55 * g + 0.15 * b) * 1.5)
        for k in range(3):
            px[i + k] = px[i + k] * keep + color[k] * lum * (1 - keep)
    img.pixels = px


for name, (file, color, keep, yaw, lean) in ICONS.items():
    # 只重做手邊有素材的那幾種
    if not os.path.exists(os.path.join(SRC, file + ".glb")):
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, file + ".glb"))
    sc = bpy.context.scene
    ob = next(o for o in sc.objects if o.type == "MESH")
    if color:
        for mat in ob.data.materials:
            base = mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].links
            node = base[0].from_node
            while node.type != "TEX_IMAGE":
                node = next(l.from_node for i in node.inputs for l in i.links)
            node.image.scale(256, 256)
            tint(node.image, color, keep)
            mat.node_tree.nodes.active = node
    ob.rotation_mode = "XYZ"
    ob.rotation_euler = (ob.rotation_euler.x, lean, math.radians(yaw))
    bpy.context.view_layer.update()
    box = [ob.matrix_world @ Vector(v) for v in ob.bound_box]
    mid = sum(box, Vector()) / 8
    size = max(max(p[i] for p in box) - min(p[i] for p in box) for i in (0, 2))
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "TEXTURE"
    sc.display.shading.show_cavity = True
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = 0.9
    sc.render.film_transparent = True
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.resolution_x = sc.render.resolution_y = 128
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    cam.data.type, cam.data.ortho_scale = "ORTHO", size * 1.12
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = mid + Vector((0, -5, 1.4))
    cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, f"item_{name}.png")
    bpy.ops.render.render(write_still=True)
