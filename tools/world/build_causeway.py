"""石橋：不規則石板切成 3 路 × 6 段（可逐段坍塌），加上護石與通往洞口的引道。

blender -b -P tools/world/build_causeway.py -- assets/models/causeway.glb

座標沿用遊戲的橋面：x 橫向、z 縱深（Blender 裡是 -y）、橋面頂 y = 0.35。
頂點色：r 石塊深淺、g 到石縫的距離、b 離橋面的深度。
"""
import random
import sys

import bpy
from mathutils import Vector, kdtree, noise

OUT = sys.argv[sys.argv.index('--') + 1]
TOP, LANE_W, DECK_L, DECK_Z, SEGS = 0.35, 2.4, 14.2, 1.8, 6
LANE_X = (-2.4, 0.0, 2.4)
SEG_L = DECK_L / SEGS
HOME_Y = -0.2
random.seed(41)
bpy.ops.wm.read_factory_settings(use_empty=True)


def clip(poly, p, n):
    """留下 (q - p)·n <= 0 的部分"""
    out = []
    for i, a in enumerate(poly):
        b = poly[(i + 1) % len(poly)]
        da, db = (a - p).dot(n), (b - p).dot(n)
        if da <= 0:
            out.append(a)
        if da * db < 0:
            out.append(a + (b - a) * (da / (da - db)))
    return out


def cells(x0, x1, z0, z1, count):
    """把矩形切成大小不一的石板；種子先鬆弛一次，避免碎屑"""
    seeds = [Vector((random.uniform(x0, x1), random.uniform(z0, z1))) for _ in range(count)]
    polys = []
    for step in range(3):
        polys = []
        for i, s in enumerate(seeds):
            poly = [Vector(p) for p in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]
            for j, t in enumerate(seeds):
                if i != j and poly:
                    poly = clip(poly, (s + t) / 2, (t - s).normalized())
            polys.append(poly)
        if step < 2:
            seeds = [sum(p, Vector((0, 0))) / len(p) for p in polys]
    return [p for p in map(tidy, polys) if p]


def tidy(poly):
    """去掉重合的頂點；太小的碎片回傳空的"""
    out = [a for i, a in enumerate(poly) if (a - poly[i - 1]).length > 0.02]
    area = abs(sum(a.x * b.y - b.x * a.y for a, b in zip(out, out[1:] + out[:1]))) / 2
    return out if len(out) > 2 and area > 0.05 else []


def inset(poly, d):
    """每條邊往內收 d；用裁切而不是延伸交點，尖角才不會噴出去"""
    area = sum(a.x * b.y - b.x * a.y for a, b in zip(poly, poly[1:] + poly[:1]))
    out = poly
    for a, b in zip(poly, poly[1:] + poly[:1]):
        e = (b - a).normalized()
        n = Vector((e.y, -e.x)) if area > 0 else Vector((-e.y, e.x))
        if out:
            out = clip(out, a - n * d, n)
    return out


def edge_dist(poly, p):
    best = 9.0
    for a, b in zip(poly, poly[1:] + poly[:1]):
        e = b - a
        t = max(0.0, min(1.0, (p - a).dot(e) / max(1e-6, e.length_squared)))
        best = min(best, (p - a - e * t).length)
    return best


def rock(name, stones, origin, voxel, tris, rough=1.0):
    """stones：(多邊形, 頂, 底)。體素重建 → 雕刻位移 → 減面 → 頂點色"""
    verts, faces = [], []
    for poly, top, bottom in stones:
        n, base = len(poly), len(verts)
        for y in (top, bottom):
            verts += [(p.x, -p.y, y) for p in poly]
        area = sum(a.x * -b.y + b.x * a.y for a, b in zip(poly, poly[1:] + poly[:1]))
        up = list(range(base, base + n))
        down = list(range(base + n, base + 2 * n))
        if area < 0:
            up.reverse()
        else:
            down.reverse()
        faces += [up, down]
        for i in range(n):
            j = (i + 1) % n
            q = [base + i, base + j, base + n + j, base + n + i]
            faces.append(q if area < 0 else q[::-1])
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    me.remesh_voxel_size = voxel
    me.remesh_voxel_adaptivity = 0
    bpy.ops.object.voxel_remesh()
    tops = {id(s): s[1] for s in stones}
    tree = kdtree.KDTree(len(stones))
    for i, s in enumerate(stones):
        c = sum(s[0], Vector((0, 0))) / len(s[0])
        tree.insert((c.x, c.y, 0), i)
    tree.balance()

    def owner(q):
        near = [stones[i] for _, i, _ in tree.find_n((q.x, q.y, 0), 6)]
        return min(near, key=lambda s: 0 if inside(s[0], q) else edge_dist(s[0], q))

    for v in me.vertices:
        p, q = v.co.copy(), Vector((v.co.x, -v.co.y))
        near = owner(q)
        # 夾在 0 以上：護石的頂點可能分到旁邊較矮的石板，深度變負會把位移放大十幾倍
        depth, rim = max(0.0, tops[id(near)] - p.z), edge_dist(near[0], q)
        # 橋面要平（貼地光效離頂面只有 3 公分），崩角與側面才大幅雕刻
        flat = max(0.0, 1 - depth / 0.09) * min(1.0, rim / 0.10)
        big = noise.noise(p * 1.3 + Vector((3, 7, 1))) * 0.16 + noise.noise(p * 3.7) * 0.07
        chip = max(0.0, noise.noise(p * 2.6 + Vector((9, 2, 4)))) * 0.10
        v.co += v.normal * ((big - 0.03) * (1 - flat) * min(1.0, depth / 0.35 + 0.12) * rough)
        if rim < 0.13 and depth < 0.16:
            v.co.z -= chip * (1 - rim / 0.13) + 0.02 * (1 - rim / 0.13) ** 2
        v.co.z += flat * noise.noise(Vector((p.x * 2.1, p.y * 2.1, 0))) * 0.010
        if depth > 0.45:
            v.co.z -= (noise.noise(Vector((p.x * 1.9, p.y * 1.9, 8))) + 0.25) * 0.5 * (depth - 0.45) * rough
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = min(1.0, tris / max(1, sum(len(f.vertices) - 2 for f in me.polygons)))
    bpy.ops.object.modifier_apply(modifier='d')
    for f in me.polygons:
        f.use_smooth = True
    tone = {id(s): random.uniform(0.25, 1.0) for s in stones}
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for v in me.vertices:
        q = Vector((v.co.x, -v.co.y))
        near = owner(q)
        depth = max(0.0, tops[id(near)] - v.co.z)
        col.data[v.index].color = (tone[id(near)], min(1.0, edge_dist(near[0], q) / 0.3), min(1.0, depth), 1)
    ox, oy, oz = origin
    for v in me.vertices:
        v.co -= Vector((ox, -oz, oy))
    ob.location = (ox, -oz, oy)
    ob.select_set(False)
    return ob


def inside(poly, p):
    s = 0
    for a, b in zip(poly, poly[1:] + poly[:1]):
        c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
        if abs(c) < 1e-9:
            continue
        if s and (c > 0) != (s > 0):
            return False
        s = c
    return True


def paving(x0, x1, z0, z1, count, gap):
    stones = [tidy(inset(p, gap)) for p in cells(x0, x1, z0, z1, count)]
    return [(p, TOP + random.uniform(-0.012, 0.006), TOP - random.uniform(0.75, 1.25)) for p in stones if p]


for lane, x in enumerate(LANE_X):
    for s in range(SEGS):
        z0 = DECK_Z - DECK_L / 2 + SEG_L * s
        mid = (x, HOME_Y, z0 + SEG_L / 2)
        stones = paving(x - LANE_W / 2, x + LANE_W / 2, z0, z0 + SEG_L, random.choice((3, 4, 4, 5)), 0.022)
        rock('slab_%d_%d' % (lane, s), stones, mid, 0.05, 3000)
        if lane != 1:
            cx, blocks, z = (-3.75 if lane == 0 else 3.75), [], z0
            while z < z0 + SEG_L - 0.3:
                ln = min(random.uniform(0.6, 1.3), z0 + SEG_L - z)
                if random.random() > 0.16:
                    w, h = random.uniform(0.20, 0.27), random.choice((0.28, 0.42, 0.5, 0.62, 0.95))
                    quad = [Vector(q) for q in ((cx - w, z + 0.045), (cx + w, z + 0.045), (cx + w, z + ln - 0.045), (cx - w, z + ln - 0.045))]
                    blocks.append((quad, TOP + h, TOP - random.uniform(0.6, 1.0)))
                z += ln
            if blocks:
                rock('curb_%d_%d' % (lane, s), blocks, (cx, 0.42, mid[2]), 0.045, 1400)

# 引道：從洞口延伸到橋頭，越遠石塊越大
far = DECK_Z + DECK_L / 2
stones = paving(-3.62, 3.62, far, far + 20, 64, 0.03)
for sx in (-1, 1):
    z = far
    while z < far + 19:
        ln = random.uniform(0.8, 1.8)
        if random.random() > 0.2:
            c, w = 3.78 * sx, random.uniform(0.22, 0.32)
            stones.append(([Vector(q) for q in ((c - w, z), (c + w, z), (c + w, z + ln - 0.16), (c - w, z + ln - 0.16))], TOP + random.choice((0.3, 0.5, 0.9, 1.5)), TOP - 0.8))
        z += ln
rock('approach', stones, (0, HOME_Y, far + 10), 0.07, 30000)

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_texcoords=False)
print('DONE', sum(len(o.data.polygons) for o in bpy.data.objects))
