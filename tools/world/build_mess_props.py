"""礦工飯廳與坑道裡的擺設：縮到實際大小、減面、壓貼圖、調成同一個色調，併成一個檔，每件一個節點，底在 0。

blender -b -P tools/world/build_mess_props.py -- <素材資料夾> assets/models/mess.glb
素材是 mint.gg 的 CC0 模型，不在版控內。新增一件：PROPS 多一筆。
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
WOOD, IRON, HIDE, CLAY, BREAD = (0.5, 0.42, 0.34), (0.42, 0.43, 0.46), (0.42, 0.33, 0.25), (0.62, 0.55, 0.45), (0.8, 0.6, 0.38)
#: 節點名：(檔名, 量哪一軸, 幾公尺, 面數, 貼圖, 染什麼色, 留多少原色, 轉幾度)
PROPS = {
    "table": ("medieval-tavern-table", "x", 2.3, 2600, 512, WOOD, 0.4, 0),
    "bench": ("wooden-bench", "x", 2.1, 1500, 512, WOOD, 0.4, 0),
    "stool": ("three-legged-wooden-stool", "z", 0.46, 900, 256, WOOD, 0.4, 0),
    "workbench": ("wooden-workbench", "x", 1.95, 3000, 512, WOOD, 0.4, 0),
    "tankard": ("wooden-beer-tankard", "z", 0.17, 700, 256, WOOD, 0.5, 0),
    "bowl": ("wooden-salad-bowl", "x", 0.24, 600, 256, WOOD, 0.5, 0),
    "bread": ("crusty-bread-loaf", "x", 0.27, 600, 256, BREAD, 0.6, 0),
    "candle": ("medieval-candle-holder", "z", 0.16, 700, 256, IRON, 0.5, 0),
    "kettle": ("enamel-camping-kettle", "z", 0.26, 900, 256, IRON, 0.3, 0),
    "cauldron": ("witch-iron-cauldron", "x", 0.78, 1600, 512, IRON, 0.3, 0),
    "bucket": ("medieval-wooden-bucket", "z", 0.42, 1200, 256, WOOD, 0.5, 0),
    "crate": ("medieval-wooden-supply-crate", "x", 0.72, 1300, 512, WOOD, 0.4, 0),
    "boot": ("leather-work-boot", "z", 0.27, 900, 256, HIDE, 0.4, 0),
    "rope": ("coiled-hemp-rope", "x", 0.46, 1300, 256, CLAY, 0.5, 0),
    "chalkbox": ("box-of-white-chalk", "x", 0.22, 700, 256, CLAY, 0.4, 0),
    "lamp": ("iron-lantern", "z", 0.42, 1500, 512, IRON, 0.5, 0),
}


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, name + ".glb"))
    new = [o for o in bpy.data.objects if o not in before]
    ob = next(o for o in new if o.type == "MESH")
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    ob.rotation_mode = "XYZ"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in new:
        if o is not ob:
            bpy.data.objects.remove(o)
    return ob


def make(name, file, axis, size, tris, tex, color, keep, turn):
    ob = load(file)
    count = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if count > tris:
        m = ob.modifiers.new("d", "DECIMATE")
        m.ratio = tris / count
        bpy.ops.object.modifier_apply(modifier="d")
    ob.data.transform(Matrix.Rotation(math.radians(turn), 4, "Z"))
    lo = Vector([min(v.co[i] for v in ob.data.vertices) for i in range(3)])
    hi = Vector([max(v.co[i] for v in ob.data.vertices) for i in range(3)])
    k = size / (hi - lo)["xyz".index(axis)]
    for v in ob.data.vertices:
        v.co = Vector(((v.co.x - (lo.x + hi.x) / 2) * k, (v.co.y - (lo.y + hi.y) / 2) * k, (v.co.z - lo.z) * k))
    done = set()
    for mat in ob.data.materials:
        for node in mat.node_tree.nodes:
            if node.type != "TEX_IMAGE" or not node.image or node.image.name in done:
                continue
            done.add(node.image.name)
            node.image.scale(tex, tex)
            if not any(l.to_socket.name == "Base Color" for o in node.outputs for l in o.links):
                continue
            px = list(node.image.pixels)
            for i in range(0, len(px), 4):
                r, g, b = px[i : i + 3]
                lum = min(1, 0.3 * r + 0.55 * g + 0.15 * b)
                # 麥酒的泡沫、漂白的木面在燈下會爆掉：太亮的壓下來
                if lum > 0.42:
                    low = (0.42 + (lum - 0.42) * 0.2) / lum
                    r, g, b, lum = r * low, g * low, b * low, lum * low
                    px[i : i + 3] = r, g, b
                for c in range(3):
                    px[i + c] = px[i + c] * keep + color[c] * lum * 1.5 * (1 - keep)
            node.image.pixels = px
            node.image.update()
    ob.name = ob.data.name = name
    return ob


bpy.ops.wm.read_factory_settings(use_empty=True)
made = [make(name, *spec) for name, spec in PROPS.items()]
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=84)
for ob in made:
    print("PROP", ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons), [round(c, 2) for c in ob.dimensions])
