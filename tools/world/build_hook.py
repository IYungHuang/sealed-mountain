"""牆上掛名牌的鐵鉤：一面牆兩千多支，所以只留不到三十個面，不帶貼圖。

blender -b -P tools/world/build_hook.py -- <fishing-hook.glb> <輸出.glb>
原點在釘進牆的那一點，鉤尖朝 +Z（離開牆面），高 0.17 公尺。
"""
import math
import sys

import bpy
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
bpy.context.view_layer.objects.active = ob
ob.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=1e-4)
bpy.ops.object.mode_set(mode="OBJECT")
mod = ob.modifiers.new("d", "DECIMATE")
mod.ratio = 28 / max(1, sum(len(f.vertices) - 2 for f in ob.data.polygons))
bpy.ops.object.modifier_apply(modifier="d")
lo, hi = ([f(v.co[i] for v in ob.data.vertices) for i in range(3)] for f in (min, max))
k = 0.17 / (hi[2] - lo[2])
# 柄靠牆、鉤尖朝外
for v in ob.data.vertices:
    v.co = Vector(((v.co.x - (lo[0] + hi[0]) / 2) * k, (v.co.y - hi[1]) * k, (v.co.z - hi[2]) * k))
ob.data.materials.clear()
while ob.data.uv_layers:
    ob.data.uv_layers.remove(ob.data.uv_layers[0])
for f in ob.data.polygons:
    f.use_smooth = True
ob.name = "hook"
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_materials="NONE")
print("DONE", len(ob.data.polygons), lo, hi)
