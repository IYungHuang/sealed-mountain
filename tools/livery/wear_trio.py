"""從 mint.gg CC0 模型製作三把新武器（封門鎚、絞繩弓、提燈杖）與橫閂大劍兩條演化，共 11 個剛體 GLB。

PYTHONDONTWRITEBYTECODE=1 /opt/homebrew/bin/blender -b --python-exit-code 1 -P tools/livery/wear_trio.py -- /Users/appgongyong/front_end/gear-sources assets/models
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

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


def recolor_mat(mat, name, tint, keep=0.25, rough=0.78, metal=0.18):
    src_tex = find_tex(mat)
    img_copy = None
    if src_tex and src_tex.image:
        img_copy = src_tex.image.copy()
        img_copy.name = f"tex_{name}"
        if img_copy.size[0] > TEX or img_copy.size[1] > TEX:
            img_copy.scale(TEX, TEX)
        px = list(img_copy.pixels)
        for i in range(0, len(px), 4):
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


def finalize_mat(ob, name, tint, keep=0.22, rough=0.76, metal=0.2):
    m = recolor_mat(ob.data.materials[0] if ob.data.materials else None, name, tint, keep, rough, metal)
    ob.data.materials.clear()
    ob.data.materials.append(m)
    for p in ob.data.polygons:
        p.material_index = 0
        p.use_smooth = True


def align_tall_to_blender_z(ob, total_len, grip_frac_z, head_scale=None, shaft_scale=None):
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

    if head_scale or shaft_scale:
        mn, mx = bounds(ob)
        h_cut = mn.z + (mx.z - mn.z) * 0.68
        for v in ob.data.vertices:
            if head_scale and v.co.z >= h_cut:
                v.co.x *= head_scale[0]
                v.co.y *= head_scale[1]
                v.co.z = h_cut + (v.co.z - h_cut) * head_scale[2]
            elif shaft_scale and v.co.z < h_cut:
                v.co.x *= shaft_scale[0]
                v.co.y *= shaft_scale[1]
        ob.data.update()


def build_seal_maul():
    variants = [
        ("wear_seal_maul.glb", "seal_maul", (0.28, 0.25, 0.23), 1.24, 0.42, (1.0, 1.0, 1.0), (1.0, 1.0)),
        ("wear_seal_maul_brace.glb", "seal_brace", (0.34, 0.35, 0.37), 1.20, 0.40, (1.42, 1.32, 1.18), (1.18, 1.18)),
        ("wear_seal_maul_wedge.glb", "seal_wedge", (0.30, 0.28, 0.26), 1.32, 0.42, (1.58, 0.72, 1.05), (0.95, 0.95)),
    ]
    for fn, name, tint, length, grip, h_sc, s_sc in variants:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        ob = import_single("sledgehammer.glb", name, 1900)
        align_tall_to_blender_z(ob, length, grip, head_scale=h_sc, shaft_scale=s_sc)
        if name == "seal_wedge":
            # 楔縫：兩端槌頭收尖成鑿門楔形
            for v in ob.data.vertices:
                if v.co.z > 0.36:
                    t = min(1.0, abs(v.co.x) / 0.24)
                    v.co.y *= (1.0 - 0.55 * t)
                    v.co.z += 0.04 * t
            ob.data.update()
        finalize_mat(ob, name, tint, keep=0.22, rough=0.72, metal=0.35)
        export_ob([ob], fn)


def build_cord_bow():
    """直接對齊 wear_warden_bow.glb 的 HandL 座標系：弓身長軸沿 [-0.942, 0.336, 0]、弓腹朝 -Z"""
    variants = [
        ("wear_cord_bow.glb", "cord_bow", (0.38, 0.33, 0.26), 1.0, 0.0, 0.0),
        ("wear_cord_bow_taut.glb", "cord_taut", (0.28, 0.26, 0.23), 1.38, 0.05, 0.0),
        ("wear_cord_bow_gust.glb", "cord_gust", (0.52, 0.49, 0.43), 0.92, -0.04, 0.10),
    ]
    base_bow_path = os.path.join(OUT, "wear_warden_bow.glb")
    for fn, name, tint, thick, tighten, flare in variants:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=base_bow_path)
        ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
        ob.name = name
        ob.parent = None
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        decimate(ob, 1850)

        # 沿弓臂軸向 [-0.942, 0.336, 0] 做出三種清楚可辨的剪影（兩端 nock 維持不變以便接上 String）
        ax = Vector((-0.942, 0.336, 0.0)).normalized()
        perp = Vector((-ax.y, ax.x, 0.0)).normalized()
        for v in ob.data.vertices:
            u = v.co.dot(ax)
            au = min(1.0, abs(u) / 0.87)
            if abs(u) > 0.06:
                d_perp = v.co.dot(perp)
                # 握把附近保持，往弓梢逐漸加厚或收細
                s_t = 1.0 + (thick - 1.0) * math.sin(au * math.pi * 0.85)
                v.co += perp * d_perp * (s_t - 1.0)
                if tighten:
                    # 絞緊：中段弓腹更深、更厚實
                    v.co.z -= tighten * math.sin(au * math.pi)
                if flare:
                    # 順風：雙翼弓梢向外反曲張開
                    v.co += perp * (flare * (au ** 2.2) * (1.0 if u > 0 else -1.0))
                    v.co.z += flare * 0.55 * (au ** 2.5)
        ob.data.update()
        finalize_mat(ob, name, tint, keep=0.22, rough=0.80, metal=0.08)
        export_ob([ob], fn)


def build_lantern_staff():
    """以學者測桿為杖身（無紫色水晶球）＋熄滅的暗鐵礦燈（零發光）"""
    variants = [
        ("wear_lantern_staff.glb", "lantern_staff", (0.31, 0.27, 0.23), (0.24, 0.25, 0.27), 0.14, 0.36, 0.0, False),
        ("wear_lantern_staff_ash.glb", "lantern_ash", (0.48, 0.46, 0.42), (0.44, 0.42, 0.39), 0.13, 0.42, 0.0, True),
        ("wear_lantern_staff_hook.glb", "lantern_hook", (0.26, 0.25, 0.24), (0.22, 0.23, 0.25), 0.30, 0.36, 0.16, False),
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
        lamp.location = (hook_x - (mn.x + mx.x) * 0.5, -(mn.y + mx.y) * 0.5, 0.72 - mx.z)
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
        finalize_mat(lamp, f"{name}_lamp", lamp_tint, keep=0.14, rough=0.72, metal=0.45)

        if twin:
            lamp2 = lamp.copy()
            lamp2.data = lamp.data.copy()
            lamp2.location = (-hook_x * 1.9, 0.0, -0.05)
            bpy.context.scene.collection.objects.link(lamp2)
            bpy.ops.object.select_all(action="DESELECT")
            lamp2.select_set(True)
            bpy.context.view_layer.objects.active = lamp2
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            export_ob([staff, lamp, lamp2], fn)
        else:
            export_ob([staff, lamp], fn)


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
