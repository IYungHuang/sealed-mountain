"""山門的內側：鐵箍雙扇門，門板上滿是從裡面留下的抓痕。

blender -b -P tools/world/build_gate_back.py -- <dungeon-wooden-door.glb> <輸出.glb>
抓痕是貼著門板的細長刻痕（照門板的起伏投影上去），獨立成 scratches 節點；人搆得到的高度最密。
"""
import math
import random
import sys

import bpy
from mathutils import Vector

SRC, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
WIDE = 7.3  # 連石拱的寬度（公尺）
random.seed(4112)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
door = next(o for o in bpy.context.scene.objects if o.type == "MESH")
bpy.context.view_layer.objects.active = door
door.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
lo, hi = ([f(v.co[i] for v in door.data.vertices) for i in range(3)] for f in (min, max))
k = WIDE / (hi[0] - lo[0])
for v in door.data.vertices:
    v.co = Vector(((v.co.x - (lo[0] + hi[0]) / 2) * k, v.co.y * k, (v.co.z - lo[2]) * k))
door.name = "door"
for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, 1024)

verts, faces, cols = [], [], []


def hit(x, z):
    ok, p, n, _ = door.ray_cast(Vector((x, -4, z)), Vector((0, 1, 0)))
    return (p, n) if ok and n.y < -0.6 else None


def stroke(x, z, dx, dz, wide, fresh):
    """一道刻痕：中間最寬、兩頭收尖。左緣深、右緣淺，光從側面來才像刻進去的"""
    n, spine = 7, []
    for i in range(n):
        t = i / (n - 1)
        h = hit(x + dx * t + math.sin(t * 3 + x * 9) * 0.012, z + dz * t)
        if not h or (spine and abs(h[0].y - spine[-1].y) > 0.03):
            break
        spine.append(h[0] + Vector((0, -0.006, 0)))
    if len(spine) < 4:
        return
    across = Vector((dz, 0, -dx)).normalized()
    base = len(verts)
    for i, p in enumerate(spine):
        w = wide * math.sin(math.pi * (i + 0.35) / (len(spine) - 0.3))
        for side, tone in ((-1, 0.012), (0.1, 0.02 + 0.03 * fresh), (1, 0.2 + 0.25 * fresh)):
            verts.append(p + across * w * side)
            cols.append((tone * 1.05, tone * 0.92, tone * 0.78, 1))
    for i in range(len(spine) - 1):
        for s in (0, 1):
            a = base + i * 3 + s
            faces.append((a, a + 1, a + 4, a + 3))


inside = 2.55
for _ in range(330):
    # 五指一組：往下拖；門縫與門環附近最多
    x = random.gauss(0, 0.8) if random.random() < 0.6 else random.uniform(-inside, inside)
    z = min(2.5, abs(random.gauss(1.15, 0.5)) + 0.15)
    lean, long, fresh = random.gauss(0, 0.25), random.uniform(0.2, 0.75), random.random()
    for f in range(random.choice((3, 4, 4, 5))):
        off = (f - 1.5) * random.uniform(0.035, 0.05)
        stroke(x + off, z + abs(f - 1.5) * -0.02, lean * long, -long * random.uniform(0.75, 1.1), random.uniform(0.006, 0.012), fresh)
# 刻日子的人：一排直線、一道斜線
for row in range(9):
    x, z = random.uniform(-2.3, 1.6), random.uniform(0.7, 2.0)
    for g in range(random.randint(2, 5)):
        for i in range(4):
            stroke(x + g * 0.27 + i * 0.045, z + 0.09, random.gauss(0, 0.006), -0.17, 0.006, 0.6)
        stroke(x + g * 0.27 - 0.03, z - 0.05, 0.2, 0.11, 0.006, 0.6)
me = bpy.data.meshes.new("scratches")
me.from_pydata(verts, [], faces)
ob = bpy.data.objects.new("scratches", me)
bpy.context.collection.objects.link(ob)
col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
for i, c in enumerate(cols):
    col.data[i].color = c
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_image_format="JPEG", export_jpeg_quality=88)
print("DONE", len(faces))
