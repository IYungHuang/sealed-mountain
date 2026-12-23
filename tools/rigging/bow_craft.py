"""弓手的弓：拆掉與衣服、拳頭黏在一起的舊弓，照原曲線重塑弓身、皮革握把、角質弓梢、弦與箭。"""
import math

import bmesh
import bpy
from mathutils import Vector

V = Vector
WOOD, WOOD_HI, LEATHER, HORN, STRING, STEEL, FEATHER = (0.055, 0.026, 0.012), (0.16, 0.08, 0.035), (0.2, 0.085, 0.03), (0.42, 0.33, 0.2), (0.5, 0.42, 0.28), (0.45, 0.47, 0.5), (0.3, 0.045, 0.03)


def gear_material():
    m = bpy.data.materials.new("gear")
    m.use_nodes = True
    m.diffuse_color = (0.09, 0.045, 0.02, 1)  # Workbench 預覽用
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = 0.52
    bs.inputs["Metallic"].default_value = 0.0
    c = nt.nodes.new("ShaderNodeVertexColor")
    c.layer_name = "Col"
    nt.links.new(c.outputs["Color"], bs.inputs["Base Color"])
    return m


def is_old_bow(p):
    x = abs(p.x)
    if abs(p.z - 1.187) < 0.01 and -0.158 < p.y < -0.145:
        return True  # 弦
    if x > 0.355 and p.y < -0.112 and p.z > 0.9:
        return True  # 弓臂
    return x < 0.2 and 0.848 < p.z < 0.902 and p.y < (-0.155 if x < 0.1 else -0.138)  # 握把段


def key(v):
    return tuple(round(c, 5) for c in v.co)


def open_edges(bm):
    """真正的破口邊：以座標合併（貼圖接縫的頂點是分開的）後只剩一個面"""
    seen = {}
    for face in bm.faces:
        for lp in face.loops:
            a, b = key(lp.vert), key(lp.link_loop_next.vert)
            seen.setdefault(frozenset((a, b)), []).append((a, b, lp))
    return {k: v[0] for k, v in seen.items() if len(v) == 1 and len(k) == 2}


def fill_wounds(bm, uv, before):
    """拆掉舊弓後的破口：沿邊界串成圈，往中心縮兩圈補成緩弧面"""
    nxt = {}
    for k, (a, b, lp) in open_edges(bm).items():
        if k not in before:
            nxt.setdefault(b, []).append((a, lp))
    fills, patch = 0, {}
    while nxt:
        start = next(iter(nxt))
        loop, at = [], start
        while at in nxt:
            to, lp = nxt[at].pop()
            if not nxt[at]:
                del nxt[at]
            loop.append((at, lp[uv].uv.copy()))
            at = to
            if at == start:
                break
        if len(loop) < 3:
            continue
        c = sum((V(p) for p, _ in loop), V((0, 0, 0))) / len(loop)
        span = max((V(p) - c).length for p, _ in loop)
        if span > 0.16:
            print("SKIP WOUND", len(loop), round(span, 3), tuple(round(x, 2) for x in c))
            continue
        rows = [[bm.verts.new(c.lerp(V(p), k)) for p, _ in loop] for k in (1, 0.5)]
        mid = bm.verts.new(c)
        n = len(loop)
        for v, (p, _) in [*zip(rows[1], loop), (mid, loop[0])]:
            patch[key(v)] = V(p)
        for i in range(n):
            j = (i + 1) % n
            for vs in ((rows[0][i], rows[0][j], rows[1][j], rows[1][i]), (rows[1][i], rows[1][j], mid)):
                face = bm.faces.new(vs)
                face.smooth = True
                for lp in face.loops:
                    lp[uv].uv = loop[i][1]
        fills += 1
    print("WOUNDS", fills)
    return patch


def relax(bm, near, keep, patch, radius=0.065, rounds=14):
    """破口四周的布料抹平；同座標的頂點一起動，手與武器（keep）不動"""
    groups, nb = {}, {}
    for v in bm.verts:
        groups.setdefault(key(v), []).append(v)
    for e in bm.edges:
        a, b = key(e.verts[0]), key(e.verts[1])
        if a != b:
            nb.setdefault(a, set()).add(b)
            nb.setdefault(b, set()).add(a)
    amount = {}
    for k in groups:
        p = V(k)
        if k in nb and not keep(patch.get(k, p)):
            d = min((p - q).length for q in near)
            if d < radius:
                amount[k] = 0.6 * (1 - d / radius) ** 0.5
    pos = {k: V(k) for k in groups}
    for _ in range(rounds):
        new = {k: pos[k].lerp(sum((pos[j] for j in nb[k]), V((0, 0, 0))) / len(nb[k]), w) for k, w in amount.items()}
        pos.update(new)
    moved = {}
    for k in amount:
        moved[tuple(round(c, 5) for c in pos[k])] = patch.get(k, V(k))
        for v in groups[k]:
            v.co = pos[k]
    patch.update(moved)
    print("RELAX", len(amount))


def weld_normals(mesh):
    """改過形狀後重算平滑法線；貼圖接縫兩側取同一個法線，接縫才不會露出來"""
    me = mesh.data
    if me.has_custom_normals:
        bpy.context.view_layer.objects.active = mesh
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    acc = {}
    for p in me.polygons:
        for i in p.vertices:
            k = tuple(round(c, 5) for c in me.vertices[i].co)
            acc[k] = acc.get(k, V((0, 0, 0))) + p.normal * p.area
    me.normals_split_custom_set_from_vertices([acc.get(tuple(round(c, 5) for c in v.co), V((0, 0, 1))).normalized() for v in me.vertices])


def cut_bridges(mesh, limb, drop=None):
    """手、袖子和衣服在原模型裡黏成一片：切開相連的面，兩側各自補平。limb(p)＝True 手臂、False 身體、None 不處理"""
    me = mesh.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.active
    before = set(open_edges(bm))
    if drop:  # 先拆掉舊弓，破口才不會把手和衣服重新縫在一起
        old = [v for v in bm.verts if drop(v.co)]
        print("OLD BOW", len(old))
        bmesh.ops.delete(bm, geom=old, context="VERTS")
    side = {v: limb(v.co) for v in bm.verts}
    bad = [f for f in bm.faces if {side[v] for v in f.verts} >= {True, False}]
    bmesh.ops.delete(bm, geom=bad, context="FACES")
    print("BRIDGES", len(bad))
    patch = fill_wounds(bm, uv, before)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    relax(bm, [V(p) for p in patch], lambda p: limb(p) and (p.z < 0.97 or p.x < -0.25), patch)
    bm.to_mesh(me)
    bm.free()
    return patch


def replace_bow(mesh, G, up, f, brace, curve):
    me = mesh.data
    bm = bmesh.new()
    bm.from_mesh(me)
    first = len(bm.verts)
    col = bm.verts.layers.float_color.new("Col")
    for v in bm.verts:
        v[col] = (1, 1, 1, 1)
    side = up.cross(f).normalized()
    tag = []  # (頂點, 權重)

    def tube(pts, radii, colors, weight, seg=10, flat=1.0, ref=None):
        rings = []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            a = ref or side
            a = (a - t * a.dot(t)).normalized()
            b = t.cross(a)
            row = []
            for j in range(seg):
                w = 2 * math.pi * j / seg
                v = bm.verts.new(p + a * math.cos(w) * radii[i] + b * math.sin(w) * radii[i] * flat)
                shade = 0.72 + 0.28 * math.sin(w + 0.6)
                v[col] = (*[c * shade for c in colors[i]], 1)
                tag.append((v, weight(p)))
                row.append(v)
            rings.append(row)
        for r0, r1 in zip(rings, rings[1:]):
            for j in range(seg):
                face = bm.faces.new((r0[j], r0[(j + 1) % seg], r1[(j + 1) % seg], r1[j]))
                face.smooth, face.material_index = True, 1
        for row, flip in ((rings[0], True), (rings[-1], False)):
            face = bm.faces.new(row[::-1] if flip else row)
            face.material_index = 1

    def at(s, bend):
        return G + up * s - f * bend

    def sample(s):
        s = abs(s)
        for (a0, b0, r0), (a1, b1, r1) in zip(curve, curve[1:]):
            if s <= a1:
                k = (s - a0) / (a1 - a0)
                k = k * k * (3 - 2 * k) * 0.35 + k * 0.65
                return b0 + (b1 - b0) * k, r0 + (r1 - r0) * k
        return curve[-1][1], curve[-1][2]

    end = curve[-1][0]
    n = 96
    pts, rad, cols = [], [], []
    for i in range(n + 1):
        s = -end + 2 * end * i / n
        b, r = sample(s)
        x = abs(s)
        grain = 0.5 + 0.5 * math.sin(s * 160 + math.sin(s * 41) * 2)
        c = [w + (h - w) * (0.18 + 0.3 * grain) for w, h in zip(WOOD, WOOD_HI)]
        if x < 0.085:  # 皮革纏繞
            r *= 1.12 + 0.07 * math.sin(s * 520)
            c = [k * (0.75 + 0.35 * (0.5 + 0.5 * math.sin(s * 520))) for k in LEATHER]
        elif x < 0.1:
            r, c = r * 1.3, list(HORN)
        elif 0.71 < x < 0.728:
            r, c = r * 1.25, list(HORN)
        elif x > 0.79:
            c = list(HORN)
        pts.append(at(s, b))
        rad.append(r)
        cols.append(c)
    hold = {"HandL": 1.0}
    tube(pts, rad, cols, lambda p: hold, 12, 1.25)
    # 弦：兩端跟弓、中點跟 String 骨，線性混合就會拉成 V 形
    tip = 0.765
    sp = [at(tip * (1 - 2 * i / 40), brace) for i in range(41)]
    sp[0], sp[-1] = at(tip, sample(tip)[0]), at(-tip, sample(tip)[0])

    def sw(p):
        k = max(0.0, 1 - abs((p - G).dot(up)) / tip)
        return {"HandL": 1 - k, "String": k} if k > 0 else hold
    tube(sp, [0.0042] * 41, [STRING] * 41, sw, 6)
    tube([at(s * 0.05, brace) for s in (-1, -0.5, 0, 0.5, 1)], [0.0062] * 5, [LEATHER] * 5, sw, 6)
    # 箭：箭尾在弦上，箭鏃略過握把
    ar = {"Arrow": 1.0}
    nock = G - f * brace + side * 0.0
    ln = 0.86
    k = [0, 0.012, 0.02, 0.5, 0.955, 0.96]
    tube([nock + f * ln * i for i in k], [0.007, 0.0075, 0.0055, 0.0055, 0.0055, 0.008], [HORN, HORN, WOOD_HI, WOOD_HI, WOOD_HI, STEEL], lambda p: ar, 8, 1, up)
    tube([nock + f * (ln * i) for i in (0.958, 0.975, 1.0, 1.045)], [0.008, 0.02, 0.014, 0.0008], [STEEL] * 4, lambda p: ar, 4, 0.35, up)
    for j in range(3):  # 羽片：有厚度與上翹弧線
        w = 2 * math.pi * j / 3
        o = (up * math.cos(w) + side * math.sin(w)).normalized()
        t = f.cross(o).normalized()
        prof = [(0.03, 0.004), (0.045, 0.026), (0.09, 0.03), (0.15, 0.021), (0.19, 0.005)]
        rows = []
        for d, h in prof:
            q = nock + f * d
            row = [q + o * 0.004 + t * 0.0016, q + o * h, q + o * 0.004 - t * 0.0016]
            vs = []
            for p, c in zip(row, (0.6, 1.25, 0.6)):
                v = bm.verts.new(p)
                v[col] = (*[x * c for x in FEATHER], 1)
                tag.append((v, ar))
                vs.append(v)
            rows.append(vs)
        for r0, r1 in zip(rows, rows[1:]):
            for i0, i1 in ((0, 1), (1, 2), (2, 0)):
                face = bm.faces.new((r0[i0], r0[i1], r1[i1], r1[i0]))
                face.material_index = 1
    bm.verts.index_update()
    extra = {v.index: w for v, w in tag}
    print("NEW BOW", len(bm.verts) - first)
    new_faces = [x for x in bm.faces if x.material_index == 1]
    bmesh.ops.recalc_face_normals(bm, faces=new_faces)
    me.materials.append(gear_material())
    bm.to_mesh(me)
    bm.free()
    return extra
