"""會動的山門：把 gate_back.glb 的門板從石拱上切下來，分成左右兩扇，軸心在門軸上。

blender -b -P tools/world/build_gate_leaves.py -- assets/models/gate_back.glb assets/models/gate_leaves.glb
輸出：frame（石拱）、leafL、leafR，以及跟著門板轉的抓痕 scratchL、scratchR。
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix

SRC, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
#: 門板的半寬、拱從多高開始、拱高（公尺）
HALF, SPRING, RISE = 2.5, 6.6, 2.42


def prism(name, x0, x1, grow=0.0):
    """門洞的形狀：下半直、上半是拱；只取 x0～x1 這一段"""
    n = 24
    pts = [(x0, -0.5)]
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        k = max(0.0, 1 - (x / (HALF + grow)) ** 2)
        pts.append((x, SPRING + (RISE + grow) * math.sqrt(k)))
    pts.append((x1, -0.5))
    verts = [(x, y, z) for y in (-3, 3) for x, z in pts]
    m = len(pts)
    faces = [tuple(range(m)), tuple(reversed(range(m, 2 * m)))]
    faces += [((i + 1) % m, i, i + m, (i + 1) % m + m) for i in range(m)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    ob.select_set(False)
    return ob


def cut(door, name, tool, how):
    ob = door.copy()
    ob.data = door.data.copy()
    ob.name = ob.data.name = name
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new("b", "BOOLEAN")
    mod.object, mod.operation, mod.solver = tool, how, "EXACT"
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier="b")
    return ob


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
door = bpy.data.objects["door"]
marks = bpy.data.objects["scratches"]
bpy.context.view_layer.objects.active = door
door.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
door.select_set(False)
made = [
    cut(door, "frame", prism("whole", -HALF, HALF), "DIFFERENCE"),
    cut(door, "leafL", prism("left", -HALF, -0.012), "INTERSECT"),
    cut(door, "leafR", prism("right", 0.012, HALF), "INTERSECT"),
]
for ob, side in zip(made[1:], (-1, 1)):
    ob.data.transform(Matrix.Translation((-side * HALF, 0, 0)))
    ob.location = (side * HALF, 0, 0)
# 抓痕照中縫分成兩邊，跨到石拱上的不要
for name, side in (("scratchL", -1), ("scratchR", 1)):
    ob = marks.copy()
    ob.data = marks.data.copy()
    ob.name = ob.data.name = name
    bpy.context.scene.collection.objects.link(ob)
    ob.data.transform(marks.matrix_world)
    ob.matrix_world = Matrix.Identity(4)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    out = [f for f in bm.faces if not 0.02 < f.calc_center_median().x * side < HALF - 0.03]
    bmesh.ops.delete(bm, geom=out, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.transform(Matrix.Translation((-side * HALF, 0, 0)))
    ob.location = (side * HALF, 0, 0)
    made.append(ob)
for ob in list(bpy.data.objects):
    if ob not in made:
        bpy.data.objects.remove(ob)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=86, export_vertex_color="ACTIVE", export_all_vertex_colors=True)
for ob in made:
    print("LEAF", ob.name, len(ob.data.polygons), [round(c, 2) for c in ob.dimensions])
