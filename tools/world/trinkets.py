"""小擺設：把幾個下載的素材縮小貼圖、減面、轉成場上的尺寸，併成一個檔，每件一個節點。

blender -b -P tools/world/trinkets.py -- <素材資料夾> <輸出.glb> <名字=檔名:高度> ...
"""
import os
import sys

import bpy
from mathutils import Vector

SRC, OUT, *ITEMS = sys.argv[sys.argv.index("--") + 1 :]
TRIS, TEX = 2600, 512
bpy.ops.wm.read_factory_settings(use_empty=True)
for item in ITEMS:
    name, rest = item.split("=")
    file, high = rest.split(":")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, file + ".glb"))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for ob in meshes:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = ob = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    if len(meshes) > 1:
        bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in new:
        if o.name in bpy.data.objects and o is not ob:
            bpy.data.objects.remove(o)
    count = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if count > TRIS:
        m = ob.modifiers.new("d", "DECIMATE")
        m.ratio = TRIS / count
        bpy.ops.object.modifier_apply(modifier="d")
    lo = Vector([min(v.co[i] for v in ob.data.vertices) for i in range(3)])
    hi = Vector([max(v.co[i] for v in ob.data.vertices) for i in range(3)])
    k = float(high) / (hi.z - lo.z)
    mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    for v in ob.data.vertices:
        v.co = (v.co - mid) * k
    ob.name = ob.data.name = name
    print("SIZE", name, [round(c * k, 2) for c in hi - lo], count)
for img in bpy.data.images:
    if img.size[0] > TEX:
        img.scale(TEX, TEX)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_yup=True)
