"""大廳與結算畫面的裝備圖示：直接拿遊戲裡穿戴的模型算圖，長相才會一致。

blender -b -P tools/livery/gear_icons.py -- assets/models assets/ui
新增一件：ICONS 多一筆（模型檔、檔裡的節點、往旁邊傾幾度、轉幾度、立起來幾度）。
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

MODELS, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
CHARM = "charms.glb"
# 太長的只拍上面這幾成，不然縮成一條線
TOP = {"lanternStaff": 0.36}
# 弦在身體的模型上，圖示裡要自己補：兩端的位置（Blender 座標）
STRING = {"cordBow": ((-0.722, 0.261, -0.304), (0.722, -0.261, -0.304))}
# 顏色淺的少曝光一點
EXPOSE = {"cordBow": 0.5}
ICONS = {
    "gateShield": ("wear_gate_shield.glb", None, 8, 24, 90),
    "gateBar": ("wear_knight_greatsword.glb", None, 45, 0, 0),
    "sealMaul": ("wear_seal_maul.glb", None, 32, 18, 0),
    "cordBow": ("wear_cord_bow.glb", None, 38, 20, 0),
    "stringGun": ("wear_string_gun.glb", None, 0, 90, 0),
    "lanternStaff": ("wear_lantern_staff.glb", None, 22, 12, 0),
    **{
        n: (CHARM, n, 10, 28, 0)
        for n in ("emptyHook", "birdCage", "blackQuill", "ragDoll", "windingKey", "foremanBand", "chalkStub")
    },
}
for name, (file, node, tilt, turn, up) in ICONS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, file))
    sc = bpy.context.scene
    parts = [o for o in sc.objects if o.type == "MESH" and (node is None or o.name == node)]
    if name in STRING:
        line = bpy.data.curves.new("string", "CURVE")
        line.dimensions, line.bevel_depth = "3D", 0.005
        run = line.splines.new("POLY")
        run.points.add(1)
        for p, at in zip(run.points, STRING[name]):
            p.co = (*at, 1)
        string = bpy.data.objects.new("string", line)
        sc.collection.objects.link(string)
        bpy.context.view_layer.objects.active = string
        string.select_set(True)
        bpy.ops.object.convert(target="MESH")
        parts.append(bpy.context.view_layer.objects.active)
    for o in sc.objects:
        o.hide_render = o not in parts
    spin = Matrix.Rotation(math.radians(tilt), 4, "Y") @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Rotation(math.radians(up), 4, "X")
    for o in parts:
        o.matrix_world = spin @ o.matrix_world
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in parts for v in o.data.vertices]
    if name in TOP:
        floor = max(p.z for p in pts) - TOP[name] * (max(p.z for p in pts) - min(p.z for p in pts))
        pts = [p for p in pts if p.z >= floor]
    lo, hi = (Vector([f(p[i] for p in pts) for i in range(3)]) for f in (min, max))
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "TEXTURE"
    sc.display.shading.show_cavity = True
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = EXPOSE.get(name, 0.9 if file == CHARM else 1.9)
    sc.render.film_transparent = True
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.resolution_x = sc.render.resolution_y = 128
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    cam.data.type, cam.data.ortho_scale = "ORTHO", max(hi.x - lo.x, hi.z - lo.z) * 1.1
    sc.collection.objects.link(cam)
    sc.camera = cam
    mid = (lo + hi) / 2
    cam.location = mid + Vector((0, -5, 1.2))
    cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, f"gear_{name}.png")
    bpy.ops.render.render(write_still=True)
