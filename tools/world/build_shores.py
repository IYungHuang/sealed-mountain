"""鐵壁頂起來的石楔：從地裡翹起的石板碎塊，一面是磨平的地面，其餘是新斷口。

用法：blender -b --python-exit-code 1 -P tools/world/build_shores.py -- <輸出.glb>
每塊以高為 1，原點在埋進地裡的那一頭，y 往上；磨平的那面朝 +z。頂點色 r 新斷口、g 離稜邊多近、b 埋得多深。
"""
import math
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

#: 名字 → (寬, 厚, 頂緣兩端各多高, 種子)
SHORES = {
    "shore_a": (0.78, 0.34, (0.82, 1.0), 3),
    "shore_b": (0.62, 0.40, (1.0, 0.74), 8),
    "shore_c": (0.90, 0.30, (0.92, 0.80), 21),
    "shore_d": (0.55, 0.44, (0.78, 1.0), 34),
}
TRIS = 1100
DEEP = 0.45


def outline(wide, tops, rnd):
    """正面的外形：下窄上寬、頂緣斜斷，沒有一邊是直的"""
    half = wide / 2
    left = [(-half * rnd.uniform(0.62, 0.78), -DEEP), (-half * rnd.uniform(0.82, 0.95), 0.2), (-half, 0.62), (-half * rnd.uniform(0.8, 0.95), tops[0])]
    top = [(half * rnd.uniform(-0.25, 0.2), (tops[0] + tops[1]) / 2 + rnd.uniform(-0.09, 0.05))]
    right = [(half * rnd.uniform(0.78, 0.95), tops[1]), (half, 0.55), (half * rnd.uniform(0.8, 0.95), 0.12), (half * rnd.uniform(0.6, 0.75), -DEEP)]
    return [Vector((x, y)) for x, y in left + top + right]


def build(name, wide, thick, tops, seed):
    rnd = random.Random(seed)
    ring = outline(wide, tops, rnd)
    n = len(ring)
    # 背面比正面小一圈，斷口是斜的
    back = [Vector((p.x * rnd.uniform(0.66, 0.9), p.y * (0.9 if p.y > 0 else 1) - (0.04 if p.y > 0 else 0))) for p in ring]
    verts = [(p.x, -thick / 2, p.y) for p in ring] + [(p.x, thick / 2 * rnd.uniform(0.75, 1.15), p.y) for p in back]
    faces = [list(range(n)), list(range(2 * n - 1, n - 1, -1))]
    faces += [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    me.remesh_voxel_size = 0.022
    bpy.ops.object.voxel_remesh()
    off = Vector((seed * 1.7, seed * 0.9, 4))
    # 先抄下法線：邊改座標邊讀，法線會跟著變
    for v, way in [(v, v.normal.copy()) for v in me.vertices]:
        p = v.co.copy()
        # 磨平的那面只有細微起伏，其餘照劈裂的方向一階一階剝開
        flat = max(0.0, min(1.0, (-way.y - 0.6) / 0.3))
        q = Vector((p.x * 1.0, p.y * 2.6, p.z * 1.4)) + off
        step = noise.cell(Vector((q.x * 1.6, q.y * 2.0, q.z * 1.9)))
        rough = noise.noise(q * 1.5) * 0.10 + (step - 0.5) * 0.045 + noise.noise(q * 5) * 0.03
        v.co += way * (rough * (1 - flat) + noise.noise(p * 5 + off) * 0.008 * flat)
    # 位移會讓薄的地方摺到自己：重建一次，摺痕就沒了
    me.remesh_voxel_size = 0.018
    bpy.ops.object.voxel_remesh()
    ob.modifiers.new("s", "SMOOTH").iterations = 2
    bpy.ops.object.modifier_apply(modifier="s")
    for v, way in [(v, v.normal.copy()) for v in me.vertices]:
        # 稜邊的小缺角
        chip = max(0.0, noise.noise(v.co * 4.1 + off) - 0.18)
        v.co -= way * chip * 0.12
    d = ob.modifiers.new("d", "DECIMATE")
    d.ratio = TRIS / sum(len(f.vertices) - 2 for f in me.polygons)
    bpy.ops.object.modifier_apply(modifier="d")
    for f in me.polygons:
        f.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(38))
    col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    edges = {}
    for e in me.edges:
        for i in e.vertices:
            edges.setdefault(i, []).append(e.vertices[0] if e.vertices[1] == i else e.vertices[1])
    for v in me.vertices:
        flat = max(0.0, min(1.0, (-v.normal.y - 0.55) / 0.3))
        around = sum((me.vertices[k].normal for k in edges[v.index]), Vector()) / len(edges[v.index])
        ridge = max(0.0, min(1.0, (1 - around.length) * 3.2))
        col.data[v.index].color = (1 - flat, ridge, max(0.0, min(1.0, 0.5 - v.co.z)), 1)
    ob.select_set(False)
    return ob


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, (wide, thick, tops, seed) in SHORES.items():
        build(name, wide, thick, tops, seed)
    bpy.ops.object.select_all(action="SELECT")
    out = sys.argv[sys.argv.index("--") + 1]
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_texcoords=False)
    print("DONE", {o.name: len(o.data.polygons) for o in bpy.data.objects})
