"""石造場地共用的砌法：地板、牆、石堆。座標都是場上的 (x, 高度, z)；頂點色見 stonework.py。"""
import math
import os
import random

import bpy
from mathutils import Matrix, Vector, noise

from stonework import TOP, rock, write


def reset(seed):
    random.seed(seed)
    bpy.ops.wm.read_factory_settings(use_empty=True)


def quad(x0, x1, z0, z1):
    return [Vector(p) for p in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]


def floor(name, x0, x1, z0, z1, tris, y=TOP, thick=0.7):
    """大廳是人砌的：一排一排的方石板，不是碎石拼的"""
    stones, z = [], z0
    while z < z1 - 0.05:
        deep = min(random.uniform(0.85, 1.25), z1 - z)
        if z1 - z - deep < 0.5:
            deep = z1 - z
        x = x0
        while x < x1 - 0.05:
            wide = min(random.uniform(0.9, 1.9), x1 - x)
            if x1 - x - wide < 0.5:
                wide = x1 - x
            stones.append((quad(x + 0.02, x + wide - 0.02, z + 0.02, z + deep - 0.02), y + random.uniform(-0.014, 0.004), y - thick))
            x += wide
        z += deep
    mid = ((x0 + x1) / 2, 0, (z0 + z1) / 2)
    return rock(name, stones, mid, 0.08, tris, 0.7)


def courses(x0, x1, high, hole=None):
    """牆面一層層的石塊；先當地板砌好再立起來，所以縱向就是高度"""
    stones, y, k = [], 0.0, 0
    while y < high:
        tall = random.uniform(0.5, 0.72)
        x = x0 - random.uniform(0, 0.8)
        while x < x1:
            wide = random.uniform(0.8, 1.7)
            a, b = max(x, x0), min(x + wide, x1)
            # 門洞：跨到洞裡的那一截切掉，邊藏在石拱後面
            w = hole(y + tall / 2) if hole else 0
            for a, b in ((a, min(b, -w)), (max(a, w), b)) if w and a < w and b > -w else ((a, b),):
                if b - a < 0.15:
                    continue
                out = random.choice((0, 0, 0.03, 0.06, -0.05))
                stones.append((quad(a + 0.02, b - 0.02, y + 0.02, y + tall - 0.02), out, -0.5))
            x += wide
        y += tall
        k += 1
    return stones


def wall(name, x0, x1, high, tris, place, hole=None):
    ob = rock(name, courses(x0, x1, high, hole), (0, 0, 0), 0.1, tris, 0.8)
    # 地板的 z（往鏡頭）→ 牆的高度，地板的上 → 牆的正面
    up = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    ob.data.transform(up)
    ob.data.flip_normals()
    ob.data.transform(place)
    ob.location = (0, 0, 0)
    ob.data.update()
    return ob


def blunt(ob, over=0.1):
    """減面留下的尖刺：比四周都高、又細又陡的那一點壓回鄰居中間"""
    near = [[] for _ in ob.data.vertices]
    for e in ob.data.edges:
        a, b = e.vertices
        near[a].append(b)
        near[b].append(a)
    was = [v.co.copy() for v in ob.data.vertices]
    for v, ring in zip(ob.data.vertices, near):
        if not ring:
            continue
        rise = was[v.index].z - max(was[k].z for k in ring)
        mid = sum((was[k] for k in ring), Vector()) / len(ring)
        if rise > over and (was[v.index] - mid).xy.length < rise * 1.2:
            v.co = mid


def at(x, y, z, yaw=0):
    """遊戲座標的位置與轉向 → Blender 矩陣"""
    return Matrix.Translation((x, -z, y)) @ Matrix.Rotation(yaw, 4, "Z")


def heap(name, spots, tris):
    """塌下來的石塊：每塊各自歪著，彼此壓著"""
    verts, faces, tones = [], [], []
    for x, y, z, s in spots:
        size = Vector((s * random.uniform(0.7, 1.3), s * random.uniform(0.6, 1.0), s * random.uniform(0.45, 0.8)))
        turn = Matrix.Rotation(random.uniform(0, 6.3), 3, "Z") @ Matrix.Rotation(random.uniform(-0.6, 0.6), 3, "X") @ Matrix.Rotation(random.uniform(-0.5, 0.5), 3, "Y")
        base = len(verts)
        bpy.ops.mesh.primitive_cube_add(size=1)
        cube = bpy.context.object
        bev = cube.modifiers.new("b", "BEVEL")
        bev.width, bev.segments = 0.07, 2
        sub = cube.modifiers.new("s", "SUBSURF")
        sub.subdivision_type, sub.levels = "SIMPLE", 2
        bpy.ops.object.modifier_apply(modifier="b")
        bpy.ops.object.modifier_apply(modifier="s")
        seed, tone = Vector((random.uniform(0, 50),) * 3), random.uniform(0.3, 1)
        for v in cube.data.vertices:
            p = v.co.copy()
            n = v.normal
            # 斷面不平，角崩掉
            p += n * (noise.noise(p * 2.2 + seed) * 0.12 + noise.noise(p * 5 + seed) * 0.04)
            corner = max(0, abs(p.x) + abs(p.y) + abs(p.z) - 1.05)
            p *= 1 - corner * 0.3
            edge = sorted((0.5 - abs(v.co.x), 0.5 - abs(v.co.y), 0.5 - abs(v.co.z)))[1]
            w = turn @ Vector((p.x * size.x, p.y * size.y, p.z * size.z)) + Vector((x, -z, y))
            verts.append(w)
            tones.append((tone, min(1, max(0, edge) / 0.18), min(1, max(0.0, y * 0.5 - (w.z - 0.2)) * 0.6), 1))
        faces += [[base + i for i in f.vertices] for f in cube.data.polygons]
        bpy.data.objects.remove(cube)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for i, t in enumerate(tones):
        col.data[i].color = t
    bpy.context.view_layer.objects.active = ob
    total = sum(len(f.vertices) - 2 for f in me.polygons)
    if total > tris:
        mod = ob.modifiers.new("d", "DECIMATE")
        mod.ratio = tris / total
        bpy.ops.object.modifier_apply(modifier="d")
    for f in ob.data.polygons:
        f.use_smooth = True
    ob.select_set(False)
    return ob


def debris(x0, x1, z0, z1, count, high):
    """中間堆得高、邊上矮"""
    out = []
    for _ in range(count):
        x, z = random.uniform(x0, x1), random.uniform(z0, z1)
        # 靠牆那側最高，往中廳滾下來
        k = (x - x0) / (x1 - x0)
        top = high * (0.15 + 0.85 * k) * (0.7 + 0.3 * noise.noise(Vector((x, z, 0))))
        out.append((x, TOP + random.uniform(0, 1) ** 0.7 * top, z, random.uniform(0.5, 1.35) * (0.7 + 0.5 * k)))
    return out


def merge(parts, folder, out):
    """各自做好的零件併成一個檔"""
    reset(0)
    for name in parts:
        bpy.ops.import_scene.gltf(filepath=os.path.join(folder, name + ".glb"))
    write(out, any(o.data.uv_layers for o in bpy.data.objects if o.type == "MESH"))


def run(parts, args, out, extras=None):
    """命令列：<資料夾> <零件名>｜merge <暫存資料夾>。每個零件一個程序，可同時跑"""
    folder, what = args[:2]
    if extras and what in extras:
        extras[what]()
    elif what == "merge":
        merge(parts, args[2], os.path.join(folder, out))
    else:
        reset(sum(map(ord, what)))
        parts[what]()
        write(os.path.join(folder, what + ".glb"), any("Edge" in o.data.uv_layers for o in bpy.data.objects if o.type == "MESH"))
