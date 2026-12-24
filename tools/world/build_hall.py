"""第 5 層山門大廳的石造零件：地面、哨台、側牆、背牆、方柱、塌下來的柱廊。

blender -b -P tools/world/build_hall.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_hall.py -- assets/models merge <暫存資料夾>
blender -b -P tools/world/build_hall.py -- assets/models column|block
輸出 hall.glb（每個零件一個節點，座標就是場上的位置）、hall_column.glb（一根柱子，底在 0）與 hall_block.glb（落石）。
尺寸要與 src/rules/arenas/hall.ts 一致；頂點色見 stonework.py。
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stonework import TOP, paving, rock, tidy, write

OUT = sys.argv[sys.argv.index("--") + 1]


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


SIDE = 7.2 + 12.5
MID = (12.5 - 7.2) / 2


def gap(y):
    """門洞在這個高度半邊多寬：下半直、上半圓，比石拱的外緣小一圈"""
    return math.sqrt(max(0, 3.1**2 - max(0, y - 6.4) ** 2))


def beams(name, side):
    """柱頭上的石樑：一條沿著柱列，三條搭到側牆"""
    low, stones = TOP + 3.88, []
    for a, b in ((-3.7, -1.4), (-1.36, 1.5), (1.54, 4.5)):
        stones.append((quad(4.6 - 0.42, 4.6 + 0.42, a, b), low + 0.5, low))
    for z in (-3, 0.4, 3.8):
        stones.append((quad(5.06, 8.75, z - 0.36, z + 0.36), low + 0.46, low + 0.02))
    if side < 0:
        stones = [([Vector((-p.x, p.y)) for p in poly[::-1]], t, b) for poly, t, b in stones]
    ob = rock(name, stones, (0, 0, 0), 0.05, 5000, 0.35)
    for c in ob.data.color_attributes["Color"].data:
        r, g, b, a = c.color
        c.color = (r, g, b * 0.12, a)
    return ob


#: 零件名 → 怎麼做。各自一個程序跑，最後用 merge 併成一個檔
PARTS = {
    "nave": lambda: floor("nave", -4.6, 4.6, -7.2, 12.5, 24000),
    "west": lambda: floor("west", -8.7, -4.6, -7.2, 5, 8000),
    "east": lambda: floor("east", 4.6, 8.7, -7.2, 5, 8000),
    "postL": lambda: floor("postL", -8.7, -4.6, 5, 8.6, 5000, TOP + 0.7, 1.2),
    "postR": lambda: floor("postR", 4.6, 8.7, 5, 8.6, 5000, TOP + 0.7, 1.2),
    "endL": lambda: floor("endL", -8.7, -4.6, 8.6, 12.5, 3000),
    "endR": lambda: floor("endR", 4.6, 8.7, 8.6, 12.5, 3000),
    # 側牆：正面朝中廳
    "wallL": lambda: wall("wallL", -SIDE / 2, SIDE / 2, 6.6, 14000, at(-8.7, TOP - 0.1, MID, math.pi / 2)),
    "wallR": lambda: wall("wallR", -SIDE / 2, SIDE / 2, 6.6, 14000, at(8.7, TOP - 0.1, MID, -math.pi / 2)),
    "back": lambda: wall("back", -9.2, 9.2, 10.4, 18000, at(0, TOP - 0.1, -7.2), gap),
    "beamL": lambda: beams("beamL", -1),
    "beamR": lambda: beams("beamR", 1),
    "fallen": lambda: heap("fallen", debris(4.9, 8.6, -6.6, 3.0, 90, 2.6), 20000),
}


def merge(folder, out):
    reset(0)
    for name in PARTS:
        bpy.ops.import_scene.gltf(filepath=os.path.join(folder, name + ".glb"))
    write(out)


def column():
    """方柱：底座、六層石塊、柱頭；一角崩掉，看得出年紀"""
    reset(77)
    parts, y = [], 0
    layers = [(0.62, 0.3), (0.55, 0.22)] + [(0.45, random.uniform(0.52, 0.64)) for _ in range(5)] + [(0.52, 0.2), (0.6, 0.26)]
    for i, (half, tall) in enumerate(layers):
        turn = random.uniform(-0.02, 0.02)
        poly = [Vector((x * math.cos(turn) - z * math.sin(turn), x * math.sin(turn) + z * math.cos(turn))) for x, z in ((-half, -half), (half, -half), (half, half), (-half, half))]
        ob = rock(f"c{i}", [(poly, tall - 0.012, 0.0)], (0, 0, 0), 0.03, 900, 0.35)
        ob.location.z = y
        parts.append(ob)
        y += tall
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    ob = bpy.context.object
    ob.name = "column"
    lo = min(v.co.z for v in ob.data.vertices)
    for v in ob.data.vertices:
        v.co.z -= lo
    # 每塊自己的下半截不該當成「離地面很深」而發黑
    for c in ob.data.color_attributes["Color"].data:
        r, g, b, a = c.color
        c.color = (r, g, b * 0.12, a)
    print("COLUMN", y)
    write(os.path.join(OUT, "hall_column.glb"))


def block():
    """滾到中廳的落石：一大塊，旁邊幾塊碎的。底在 0"""
    reset(31)
    near = [(0, 0.55, 0, 1.45), (0.05, 1.0, -0.1, 0.8)]
    for i in range(6):
        a = i * 1.05 + random.uniform(-0.3, 0.3)
        near.append((math.cos(a) * 0.72, 0.2, math.sin(a) * 0.72, random.uniform(0.35, 0.65)))
    ob = heap("block", near, 1600)
    lo = min(v.co.z for v in ob.data.vertices)
    for v in ob.data.vertices:
        v.co.z -= lo
    print("BLOCK", max(v.co.z for v in ob.data.vertices), max(v.co.x for v in ob.data.vertices))
    write(os.path.join(OUT, "hall_block.glb"))


WHAT = sys.argv[sys.argv.index("--") + 2]
if WHAT == "column":
    column()
elif WHAT == "block":
    block()
elif WHAT == "merge":
    merge(sys.argv[sys.argv.index("--") + 3], os.path.join(OUT, "hall.glb"))
else:
    reset(sum(map(ord, WHAT)))
    PARTS[WHAT]()
    write(os.path.join(OUT, WHAT + ".glb"))
