"""從 mint.gg CC0 模型製作三把新武器（封門鎚、絞繩弓、提燈杖）與橫閂大劍兩條演化，共 11 個剛體 GLB。

PYTHONDONTWRITEBYTECODE=1 /opt/homebrew/bin/blender -b --python-exit-code 1 -P tools/livery/wear_trio.py -- ../gear-sources assets/models
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

SRC, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]

TEX = 256
# 對應 wear_warden_bow.glb 的 HandL 座標弓梢（讓所有新弓對上既有 String 骨頭）
BOW_AXIS = Vector((-0.942, 0.0, -0.336)).normalized()
BOW_MID = Vector((0.0, -0.15, 0.0))


def find_tex(mat):
    if not mat or not mat.use_nodes:
        return None
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if not bsdf:
        return None
    links = bsdf.inputs["Base Color"].links
    if not links:
        return None
    seen = set()
    stack = [links[0].from_node]
    while stack:
        node = stack.pop()
        if node in seen:
            continue
        seen.add(node)
        if node.type == "TEX_IMAGE" and node.image is not None:
            return node
        for inp in node.inputs:
            for l in inp.links:
                stack.append(l.from_node)
    return None


def recolor_mat(mat, name, tint, keep=0.25, rough=0.78, metal=0.18, level=False):
    src_tex = find_tex(mat)
    img_copy = None
    if src_tex and src_tex.image:
        img_copy = src_tex.image.copy()
        img_copy.name = f"tex_{name}"
        if img_copy.size[0] > TEX or img_copy.size[1] > TEX:
            img_copy.scale(TEX, TEX)
        px = list(img_copy.pixels)
        # 原圖太黑的先拉到中間調，染色才看得出深淺
        lums = [0.3 * px[i] + 0.55 * px[i + 1] + 0.15 * px[i + 2] for i in range(0, len(px), 4)]
        lift = min(8.0, 0.6 / max(0.02, sum(lums) / len(lums))) if level else 1.0
        for i in range(0, len(px), 4):
            px[i : i + 3] = [min(1.0, c * lift) for c in px[i : i + 3]]
            r, g, b = px[i : i + 3]
            lum = min(1.0, (0.3 * r + 0.55 * g + 0.15 * b) * 1.4)
            for k in range(3):
                px[i + k] = max(0.0, min(1.0, px[i + k] * keep + tint[k] * lum * (1.0 - keep)))
        img_copy.pixels = px
        img_copy.pack()

    m = bpy.data.materials.new(name=f"mat_{name}")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    # 礦燈一律熄滅：不發光
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 0.0
    if img_copy is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img_copy
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*tint, 1.0)
    nt.links.new(bsdf.outputs["BSDF"], out_n.inputs["Surface"])
    return m


def iron_mat(name, tint, rough=0.62):
    """鍛鐵：錘痕、鏽斑與刮傷畫成一張貼圖，不是一整片平色"""
    rng = np.random.default_rng(len(name) * 97 + int(tint[0] * 1000))
    n = 128

    def cloud(cells):
        grid = rng.random((cells, cells))
        at = np.arange(n) * cells / n
        i, k = at.astype(int), at % 1
        k = k * k * (3 - 2 * k)
        rows = grid[i] * (1 - k)[:, None] + grid[(i + 1) % cells] * k[:, None]
        return rows[:, i] * (1 - k) + rows[:, (i + 1) % cells] * k

    dents = 0.72 + 0.4 * cloud(11) + 0.22 * (cloud(37) - 0.5)
    rust = np.clip((cloud(6) * 0.6 + cloud(23) * 0.4 - 0.52) * 5, 0, 1)
    for _ in range(26):
        y, x, long = rng.integers(0, n), rng.integers(0, n), rng.integers(6, 34)
        dents[y, x : x + long] += 0.3
    face = np.array(tint)[None, None] * dents[..., None]
    face = face * (1 - 0.6 * rust[..., None]) + np.array([0.24, 0.15, 0.1])[None, None] * 0.6 * rust[..., None]
    img = bpy.data.images.new(f"tex_{name}", n, n)
    img.pixels = np.dstack([np.clip(face, 0, 1), np.ones((n, n))]).ravel().tolist()
    img.pack()
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def forge(ob, dent=0.006):
    """敲打過的表面：切細、照位置推出淺凹，再攤開貼圖"""
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.subdivide(number_cuts=1)
    bpy.ops.object.mode_set(mode="OBJECT")
    push = [(v.normal.copy(), noise.noise(v.co * 17.0) * dent + noise.noise(v.co * 41.0) * dent * 0.5) for v in ob.data.vertices]
    for v, (way, k) in zip(ob.data.vertices, push):
        v.co += way * k
    ob.data.update()
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.cube_project(cube_size=0.45)
    bpy.ops.object.mode_set(mode="OBJECT")


def tris_of(ob):
    return sum(max(1, len(p.vertices) - 2) for p in ob.data.polygons)


def decimate(ob, target_tris):
    cur = tris_of(ob)
    if cur <= target_tris:
        return
    mod = ob.modifiers.new("dec", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.03, target_tris / cur)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def bounds(ob):
    bpy.context.view_layer.update()
    pts = [ob.matrix_world @ Vector(v) for v in ob.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def import_single(filename, name, target_tris):
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, filename))
    meshes = [o for o in bpy.context.selected_objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    decimate(ob, target_tris)
    return ob


def export_ob(objects, filename):
    bpy.ops.object.select_all(action="DESELECT")
    total = 0
    for ob in objects:
        ob.select_set(True)
        total += tris_of(ob)
    bpy.context.view_layer.objects.active = objects[0]
    path = os.path.join(OUT, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        use_selection=True,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=85,
        export_normals=True,
        export_texcoords=True,
    )
    kb = os.path.getsize(path) / 1024.0
    print(f"EXPORT {filename:28s} tris={total:4d} size={kb:6.1f}KB")


def finalize_mat(ob, name, tint, keep=0.22, rough=0.76, metal=0.2, level=False):
    m = recolor_mat(ob.data.materials[0] if ob.data.materials else None, name, tint, keep, rough, metal, level)
    ob.data.materials.clear()
    ob.data.materials.append(m)
    for p in ob.data.polygons:
        p.material_index = 0
        p.use_smooth = True


def tube(name, path, radius, sides=6):
    """沿著一串點拉一根管子：繩圈與鐵鉤用"""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = max(0, sides // 2 - 2)
    curve.use_fill_caps = True
    line = curve.splines.new("POLY")
    line.points.add(len(path) - 1)
    for p, at in zip(line.points, path):
        p.co = (*at, 1.0)
    ob = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(ob)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target="MESH")
    return bpy.context.view_layer.objects.active


def align_tall_to_blender_z(ob, total_len, grip_frac_z, shaft_scale=None):
    """Blender Z 為長軸（export_yup 後變成 glTF +Y），把握點放在原點 (0,0,0)"""
    mn, mx = bounds(ob)
    dims = mx - mn
    # 找出目前最長的軸，轉到 +Z
    longest = max(range(3), key=lambda i: dims[i])
    if longest == 0:
        ob.rotation_euler = (0, math.pi / 2, 0)
    elif longest == 1:
        ob.rotation_euler = (-math.pi / 2, 0, 0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    mn, mx = bounds(ob)
    span = max(mx.z - mn.z, 1e-4)
    s = total_len / span
    ob.scale = (s, s, s)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    mn, mx = bounds(ob)
    cx = (mn.x + mx.x) * 0.5
    cy = (mn.y + mx.y) * 0.5
    gz = mn.z + (mx.z - mn.z) * grip_frac_z
    ob.location = (-cx, -cy, -gz)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    if shaft_scale:
        mn, mx = bounds(ob)
        h_cut = mn.z + (mx.z - mn.z) * 0.68
        for v in ob.data.vertices:
            if v.co.z < h_cut:
                v.co.x *= shaft_scale[0]
                v.co.y *= shaft_scale[1]
        ob.data.update()


def block(name, size, at, bevel=0.012):
    """一塊倒角的鐵件；size 是全長"""
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.scale = size
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mod = ob.modifiers.new("edge", "BEVEL")
    mod.width, mod.segments = bevel, 2
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return ob


def taper(ob, near, far, start, end):
    """沿 Y 從 start 到 end 收成刃：near、far 是兩端的厚度比例"""
    for v in ob.data.vertices:
        k = max(0.0, min(1.0, (v.co.y - start) / (end - start)))
        mid = ob["mid"]
        v.co.z = mid + (v.co.z - mid) * (near + (far - near) * k)
    ob.data.update()


def bare_head(ob, cut):
    """只留木柄：鎚頭換成另外做的"""
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.bisect(plane_co=(0, 0, cut), plane_no=(0, 0, 1), clear_outer=True, use_fill=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def brace_head(mid):
    """頂門：一塊橫寬的鐵枕，兩道箍，正面平得可以抵住門板"""
    pad = block("pad", (0.44, 0.2, 0.24), (0, 0, mid), 0.035)
    for v in pad.data.vertices:
        k = max(0.0, abs(v.co.x) - 0.15) / 0.07
        v.co.z = mid + (v.co.z - mid) * (1 - 0.2 * k)
        v.co.y *= 1 - 0.12 * k
    pad.data.update()
    return [
        ("iron", pad),
        ("band", block("bandL", (0.05, 0.235, 0.275), (-0.14, 0, mid))),
        ("band", block("bandR", (0.05, 0.235, 0.275), (0.14, 0, mid))),
        ("band", block("collar", (0.1, 0.12, 0.1), (0, 0, mid - 0.15))),
    ]


def wedge_head(mid):
    """楔縫：一頭是方鎚面，另一頭收成打進石縫的楔刃"""
    body = block("wedge", (0.15, 0.56, 0.2), (0, 0.04, mid), 0.012)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.subdivide(number_cuts=1)
    bpy.ops.object.mode_set(mode="OBJECT")
    body["mid"] = mid
    taper(body, 1.0, 0.1, 0.0, 0.32)
    return [
        ("iron", body),
        ("band", block("poll", (0.19, 0.06, 0.235), (0, -0.215, mid))),
        ("band", block("eye", (0.18, 0.1, 0.23), (0, 0, mid))),
        ("band", block("collar", (0.09, 0.09, 0.1), (0, 0, mid - 0.14))),
    ]


def build_seal_maul():
    # 檔名、名稱、鐵色、箍色、全長、握點、柄的粗細、鎚頭怎麼做（沒寫就用原模型的圓鎚頭）
    variants = [
        ("wear_seal_maul.glb", "seal_maul", (0.3, 0.29, 0.28), (0.2, 0.2, 0.21), 1.24, 0.42, 0.66, None),
        ("wear_seal_maul_brace.glb", "seal_brace", (0.33, 0.35, 0.38), (0.15, 0.155, 0.17), 1.2, 0.4, 0.78, brace_head),
        ("wear_seal_maul_wedge.glb", "seal_wedge", (0.36, 0.36, 0.36), (0.22, 0.2, 0.19), 1.32, 0.42, 0.6, wedge_head),
    ]
    for fn, name, iron_tint, band_tint, length, grip, girth, head in variants:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        ob = import_single("sledgehammer.glb", name, 1900)
        align_tall_to_blender_z(ob, length, grip, shaft_scale=(girth, girth))
        source = ob.data.materials[0] if ob.data.materials else None
        # 鐵頭與木柄各一種顏色；握把是敲門敲到磨平的
        wood = recolor_mat(source, f"{name}_grip", (0.3, 0.2, 0.12), 0.2, 0.7, 0.0, True)
        mn, mx = bounds(ob)
        cut = mn.z + (mx.z - mn.z) * 0.68
        parts = [ob]
        if head:
            bare_head(ob, cut + 0.02)
            mats = {"iron": iron_mat(f"{name}_iron", iron_tint), "band": iron_mat(f"{name}_band", band_tint)}
            for kind, part in head(cut + 0.17):
                forge(part)
                part.data.materials.clear()
                part.data.materials.append(mats[kind])
                parts.append(part)
            ob.data.materials.clear()
            ob.data.materials.append(wood)
        else:
            iron = recolor_mat(source, name, iron_tint, 0.2, 0.62, 0.05, True)
            ob.data.materials.clear()
            ob.data.materials.append(iron)
            ob.data.materials.append(wood)
        for p in ob.data.polygons:
            p.material_index = 0 if head or p.center.z >= cut else 1
            p.use_smooth = True
        export_ob(parts, fn)


def limb_at(limb, ax, u):
    """弓臂在 u 處的中心與粗細"""
    near = [v.co for v in limb.data.vertices if abs(v.co.dot(ax) - u) < 0.035]
    mid = sum(near, Vector()) / len(near)
    side = Vector((-ax.y, ax.x, 0.0))
    return mid, max(math.hypot((c - mid).dot(side), c.z - mid.z) for c in near)


def wrap(limb, ax, start, end, turns, name):
    """一段吊繩：貼著弓臂一圈一圈纏過去"""
    side = Vector((-ax.y, ax.x, 0.0))
    knots = [limb_at(limb, ax, start + (end - start) * k / 8) for k in range(9)]
    path = []
    steps = turns * 9
    for n in range(steps + 1):
        k = n / steps * 8
        i = min(7, int(k))
        mid = knots[i][0].lerp(knots[i + 1][0], k - i)
        r = knots[i][1] + (knots[i + 1][1] - knots[i][1]) * (k - i) + 0.004
        a = n / 9 * math.tau
        path.append(mid + side * math.cos(a) * r + Vector((0, 0, math.sin(a) * r)))
    return tube(name, path, 0.0085, 5)


def build_cord_bow():
    """弓身沿用 wear_warden_bow.glb 的座標，弓梢掛弦的地方不動，才接得上骨架的 String"""
    # 檔名、名稱、弓臂顏色、粗細、中段加深、弓梢往外延伸、每一邊的繩圈（起、迄、圈數）
    variants = [
        ("wear_cord_bow.glb", "cord_bow", (0.34, 0.24, 0.15), 1.15, 0.0, 0.0, [(0.14, 0.36, 11)]),
        ("wear_cord_bow_taut.glb", "cord_taut", (0.22, 0.17, 0.13), 1.5, 0.05, 0.0, [(0.12, 0.42, 15), (0.54, 0.66, 6)]),
        ("wear_cord_bow_gust.glb", "cord_gust", (0.44, 0.35, 0.24), 0.92, -0.03, 0.16, [(0.12, 0.22, 5), (0.6, 0.68, 4)]),
    ]
    ax = Vector((-0.942, 0.336, 0.0)).normalized()
    perp = Vector((-ax.y, ax.x, 0.0)).normalized()
    for fn, name, tint, thick, deepen, ears, cords in variants:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, "wear_warden_bow.glb"))
        ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
        ob.parent = None
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0002)
        bpy.ops.mesh.separate(type="LOOSE")
        bpy.ops.object.mode_set(mode="OBJECT")
        parts = sorted((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: -len(o.data.vertices))
        # 弦在身體的模型上，這個檔只有弓臂
        assert len(parts) == 1, [len(p.data.vertices) for p in parts]
        limb = parts[0]
        for v in limb.data.vertices:
            u = v.co.dot(ax)
            au = min(1.0, abs(u) / 0.87)
            if abs(u) <= 0.06:
                continue
            mid_k = math.sin(au * math.pi)
            v.co += perp * v.co.dot(perp) * (thick - 1.0) * mid_k
            v.co.z -= deepen * mid_k
            e = max(0.0, (au - 0.92) / 0.08)
            v.co += ax * ears * e * (1.0 if u > 0 else -1.0)
            v.co.z += ears * 0.6 * e * e
        limb.data.update()
        finalize_mat(limb, name, tint, keep=0.2, rough=0.8, metal=0.0, level=True)
        ropes = []
        for start, end, turns in cords:
            for way in (1, -1):
                rope = wrap(limb, ax, start * way, end * way, turns, f"{name}_cord")
                finalize_mat(rope, f"{name}_cord", (0.5, 0.42, 0.29), rough=0.95, metal=0.0)
                ropes.append(rope)
        export_ob([limb, *ropes], fn)


def build_lantern_staff():
    """以學者測桿為杖身（無紫色水晶球）＋熄滅的暗鐵礦燈（零發光）"""
    variants = [
        ("wear_lantern_staff.glb", "lantern_staff", (0.31, 0.27, 0.23), (0.24, 0.25, 0.27), -0.17, 0.36, 0.0, False),
        ("wear_lantern_staff_ash.glb", "lantern_ash", (0.48, 0.46, 0.42), (0.44, 0.42, 0.39), -0.17, 0.36, 0.0, True),
        ("wear_lantern_staff_hook.glb", "lantern_hook", (0.26, 0.25, 0.24), (0.22, 0.23, 0.25), -0.34, 0.36, -0.16, False),
    ]
    rod_path = os.path.join(OUT, "wear_timer_rod.glb")
    for fn, name, staff_tint, lamp_tint, hook_x, lamp_size, bend_x, twin in variants:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=rod_path)
        staff = next(o for o in bpy.context.scene.objects if o.type == "MESH")
        staff.name = f"{name}_rod"
        staff.parent = None
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        decimate(staff, 1250)
        if bend_x:
            for v in staff.data.vertices:
                if v.co.z > 0.30:
                    t = (v.co.z - 0.30) / 0.42
                    v.co.x += bend_x * (t ** 1.4)
            staff.data.update()
        finalize_mat(staff, f"{name}_rod", staff_tint, keep=0.22, rough=0.82, metal=0.10)

        lamp = import_single("iron-lantern.glb", f"{name}_lamp", 950)
        mn, mx = bounds(lamp)
        span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z, 1e-4)
        s = lamp_size / span
        lamp.scale = (s, s, s)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        mn, mx = bounds(lamp)
        lamp.location = (hook_x - (mn.x + mx.x) * 0.5, -(mn.y + mx.y) * 0.5, 0.7 - mx.z)
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
        finalize_mat(lamp, f"{name}_lamp", lamp_tint, keep=0.14, rough=0.72, metal=0.05, level=True)
        # 掛燈的鐵鉤：從杖身彎出去，穿過燈環
        arms = []
        for way in (1, -1) if twin else (1,):
            foot = bend_x * 0.75
            reach = hook_x * way - foot
            path = []
            for n in range(11):
                k = n / 10
                path.append(Vector((foot + reach * k, 0.0, 0.62 + 0.11 * math.sin(k * math.pi * 0.72))))
            path.append(Vector((hook_x * way, 0.0, 0.665)))
            arm = tube(f"{name}_arm", path, 0.011, 6)
            finalize_mat(arm, f"{name}_arm", (0.13, 0.135, 0.15), rough=0.7, metal=0.05)
            arms.append(arm)

        if twin:
            lamp2 = lamp.copy()
            lamp2.data = lamp.data.copy()
            lamp2.location = (-hook_x * 2, 0.0, 0.0)
            bpy.context.scene.collection.objects.link(lamp2)
            bpy.ops.object.select_all(action="DESELECT")
            lamp2.select_set(True)
            bpy.context.view_layer.objects.active = lamp2
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            export_ob([staff, lamp, lamp2, *arms], fn)
        else:
            export_ob([staff, lamp, *arms], fn)


def build_gate_bar_evolutions():
    """橫閂大劍兩條演化：以 wear_knight_greatsword.glb 為基底，確保握點與劍尖朝向一致"""
    variants = [
        ("wear_gate_bar_pry.glb", "gate_bar_pry", (0.36, 0.37, 0.40), 0.72, 1.12, 0.86),
        ("wear_gate_bar_bolt.glb", "gate_bar_bolt", (0.28, 0.29, 0.32), 1.38, 0.94, 1.48),
    ]
    base_sword_path = os.path.join(OUT, "wear_knight_greatsword.glb")
    for fn, name, tint, blade_w, blade_l, guard_w in variants:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=base_sword_path)
        ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
        ob.name = name
        ob.parent = None
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        decimate(ob, 1950)
        for v in ob.data.vertices:
            if v.co.z > 0.26:
                v.co.x *= blade_w
                v.co.z = 0.26 + (v.co.z - 0.26) * blade_l
                if name == "gate_bar_pry":
                    t = min(1.0, (v.co.z - 0.26) / 1.25)
                    v.co.x *= 1.0 - 0.35 * t
            elif 0.14 < v.co.z <= 0.26:
                v.co.x *= guard_w
        ob.data.update()
        finalize_mat(ob, name, tint, keep=0.22, rough=0.68, metal=0.45)
        export_ob([ob], fn)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    build_seal_maul()
    build_cord_bow()
    build_lantern_staff()
    build_gate_bar_evolutions()
