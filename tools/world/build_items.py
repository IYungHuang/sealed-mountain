"""把 17 種道具模型縮減面數、套用與圖示相同的染色，統一握點與尺寸後併成一個 items.glb。

PYTHONDONTWRITEBYTECODE=1 blender -b --python-exit-code 1 -P tools/world/build_items.py -- <素材資料夾> <輸出.glb>
素材是 mint.gg 的 CC0 模型，不在版控內；染色參數與 tools/world/item_icons.py 一致。
"""
import math
import os
import sys

import bpy
from mathutils import Vector

SRC, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]

TEX = 256
#: 道具 → (模型檔名不含 .glb, 染色 RGB, 保留原色比例, 最大邊長(公尺), 目標面數, 額外旋轉度數(x,y,z), 握點在包圍盒的正規化座標(x,y,z))
#: 匯出前會套用旋轉：在 Blender 座標下 +Z 朝上、-Y 朝前；glTF 匯出後變成 +Y 朝上、+Z 朝前。
ITEMS = {
    "salve": ("granite-mortar-and-pestle", (0.62, 0.85, 0.68), 0.35, 0.30, 1000, (0, 0, 0), (0.5, 0.5, 0.42)),
    "warmth": ("bottle-gourd", (0.86, 0.5, 0.2), 0.0, 0.36, 950, (0, 0, 0), (0.5, 0.5, 0.48)),
    "pitch": ("burning-wooden-torch", None, 1.0, 0.54, 1100, (0, 0, 0), (0.5, 0.5, 0.22)),
    "frostSalt": ("gold-coin-pouch", (0.72, 0.88, 1.0), 0.12, 0.28, 950, (0, 0, 0), (0.5, 0.5, 0.46)),
    "antidote": ("garlic-bulb", (0.93, 0.9, 0.76), 0.5, 0.27, 900, (0, 0, 0), (0.5, 0.5, 0.45)),
    "shade": ("gold-coin-pouch", (0.5, 0.44, 0.6), 0.08, 0.30, 950, (0, 0, 180), (0.5, 0.5, 0.46)),
    "moss": ("kokedama-moss-plant", (0.72, 0.8, 0.5), 0.6, 0.30, 1050, (0, 0, 0), (0.5, 0.5, 0.40)),
    "venom": ("medieval-war-horn", (0.78, 0.85, 0.26), 0.35, 0.38, 1000, (0, 0, 0), (0.5, 0.5, 0.36)),
    "quill": ("white-bird-feather", (0.86, 0.92, 1.0), 0.5, 0.42, 850, (0, 0, 0), (0.5, 0.5, 0.20)),
    "crust": ("quartz-crystal-cluster", (0.96, 0.9, 0.86), 0.3, 0.30, 1050, (0, 0, 0), (0.5, 0.5, 0.28)),
    "tea": ("enamel-camping-kettle", (0.6, 0.34, 0.2), 0.45, 0.34, 1100, (0, 0, 0), (0.5, 0.5, 0.52)),
    "mortar": ("masonry-trowel", (0.72, 0.72, 0.72), 0.55, 0.42, 950, (0, 0, 0), (0.5, 0.5, 0.22)),
    "fan": ("folding-hand-fan", (0.66, 0.52, 0.36), 0.0, 0.54, 1100, (0, 0, 0), (0.5, 0.5, 0.14)),
    "dubbin": ("brown-leather-boot", (0.62, 0.44, 0.26), 0.45, 0.30, 950, (0, 0, 0), (0.5, 0.5, 0.45)),
    "clay": ("medieval-wooden-bucket", (0.72, 0.5, 0.36), 0.35, 0.36, 1050, (0, 0, 0), (0.5, 0.5, 0.78)),
    "spore": ("oyster-mushroom", (0.68, 0.58, 0.8), 0.3, 0.30, 1050, (0, 0, 0), (0.5, 0.5, 0.24)),
    "lime": ("climbing-chalk-bag", (0.95, 0.93, 0.88), 0.3, 0.30, 950, (0, 0, 0), (0.5, 0.5, 0.52)),
}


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


def tint_pixels(img, color, keep):
    w, h = img.size
    if w > TEX or h > TEX:
        img.scale(TEX, TEX)
    px = list(img.pixels)
    for i in range(0, len(px), 4):
        r, g, b = px[i : i + 3]
        lum = min(1.0, (0.3 * r + 0.55 * g + 0.15 * b) * 1.5)
        for k in range(3):
            px[i + k] = max(0.0, min(1.0, px[i + k] * keep + color[k] * lum * (1.0 - keep)))
    img.pixels = px


def rebuild_material(mat, item_id, color, keep):
    """簡化材質：只保留染色後的底色貼圖，去掉法線與 ORM，壓低飽和與金屬感。"""
    src_tex = find_tex(mat)
    img_copy = None
    if src_tex and src_tex.image:
        img_copy = src_tex.image.copy()
        img_copy.name = f"tex_{item_id}_{mat.name}"
        if color is not None:
            tint_pixels(img_copy, color, keep)
        elif img_copy.size[0] > TEX or img_copy.size[1] > TEX:
            img_copy.scale(TEX, TEX)
        img_copy.pack()

    out = bpy.data.materials.new(name=f"mat_{item_id}")
    out.use_nodes = True
    nt = out.node_tree
    nt.nodes.clear()
    output = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.78
    bsdf.inputs["Metallic"].default_value = 0.08 if item_id in ("mortar", "tea") else 0.0
    if img_copy is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img_copy
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        c = color if color is not None else (0.55, 0.52, 0.48)
        bsdf.inputs["Base Color"].default_value = (*c, 1.0)
    nt.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    return out


def tris_of(ob):
    me = ob.data
    return sum(max(1, len(p.vertices) - 2) for p in me.polygons)


def world_bounds(ob):
    bpy.context.view_layer.update()
    pts = [ob.matrix_world @ Vector(v) for v in ob.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def build_one(item_id, spec):
    slug, color, keep, target_span, target_tris, rot_deg, grip_frac = spec
    path = os.path.join(SRC, slug + ".glb")
    if not os.path.exists(path):
        raise FileNotFoundError(f"Missing source GLB for {item_id}: {path}")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    sc = bpy.context.scene
    meshes = [o for o in sc.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh in {path}")

    # 合併多塊網格並套用轉換
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = item_id
    ob.data.name = f"mesh_{item_id}"
    ob.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # 縮減面數
    cur_tris = tris_of(ob)
    if cur_tris > target_tris:
        mod = ob.modifiers.new("dec", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = max(0.02, target_tris / cur_tris)
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # 轉向、縮放與把握點搬到原點
    rx, ry, rz = rot_deg
    if rx or ry or rz:
        ob.rotation_mode = "XYZ"
        ob.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    mn, mx = world_bounds(ob)
    span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
    if span <= 1e-6:
        raise RuntimeError(f"Degenerate bounds for {item_id}")
    scale = target_span / span
    ob.scale = (scale, scale, scale)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    mn, mx = world_bounds(ob)
    gx = mn.x + (mx.x - mn.x) * grip_frac[0]
    gy = mn.y + (mx.y - mn.y) * grip_frac[1]
    gz = mn.z + (mx.z - mn.z) * grip_frac[2]
    ob.location = (-gx, -gy, -gz)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # 材質統一重建（只留染色後的 256x256 底色）
    if ob.data.materials:
        mat = rebuild_material(ob.data.materials[0], item_id, color, keep)
    else:
        mat = rebuild_material(None, item_id, color, keep)
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.material_index = 0
        p.use_smooth = True

    final_tris = tris_of(ob)
    mn, mx = world_bounds(ob)
    dims = mx - mn
    tmp_blend = os.path.join("/tmp", f"item_pack_{item_id}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=tmp_blend)
    print(f"BUILT {item_id:10s} src={cur_tris:6d} -> tris={final_tris:4d} dims=({dims.x:.2f},{dims.y:.2f},{dims.z:.2f})")
    return tmp_blend, final_tris


def main():
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    built = []
    total_tris = 0
    for item_id, spec in ITEMS.items():
        path, tris = build_one(item_id, spec)
        built.append((item_id, path))
        total_tris += tris

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    for item_id, path in built:
        with bpy.data.libraries.load(path, link=False) as (data_from, data_to):
            data_to.objects = [item_id]
        for ob in data_to.objects:
            if ob is not None:
                sc.collection.objects.link(ob)

    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(OUT),
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=85,
        export_normals=True,
        export_texcoords=True,
    )
    size = os.path.getsize(OUT)
    print(f"EXPORTED {OUT}: {size / 1024:.1f} KB ({size / (1024 * 1024):.2f} MB), total_tris={total_tris}")
    for _, path in built:
        if os.path.exists(path):
            os.remove(path)


if __name__ == "__main__":
    main()
