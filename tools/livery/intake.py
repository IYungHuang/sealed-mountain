"""收模型：把高面數的原檔減面、重新展開貼圖，再把原檔的顏色、粗糙度與凹凸烘到新的貼圖上。
直接減面會沿著貼圖接縫裂開；先焊起來再減，細節改由凹凸貼圖留著。輸出的檔案一塊網格、一份材質，供 Riser 與 Gear 使用。
面數與貼圖大小不能自己填，由 fineness.py 照「最近拍多近」算；達不到標準就不輸出。
用法：blender -b --python-exit-code 1 --python tools/livery/intake.py -- <高面數.glb> <輸出.glb> <hand|face|body|near|far> <原檔一公尺在遊戲裡幾公尺> [只留哪份材質] [保留細節的地方 y0,y1,r]"""
import json
import random
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).parent))
from fineness import GRADES, Receipt

ARGS = sys.argv[sys.argv.index("--") + 1 :]
#: 往外找原檔表面的距離（公尺）；衣服的夾層比這個厚，不會烘到另一面
REACH = 0.006
PASSES = {"color": "Base Color", "rough": "Roughness"}


def load(path, material):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    high = next(o for o in bpy.data.objects if o.type == "MESH")
    bpy.context.view_layer.objects.active = high
    high.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if material:
        slots = [i for i, m in enumerate(high.data.materials) if material in m.name]
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="DESELECT")
        bpy.ops.object.mode_set(mode="OBJECT")
        for p in high.data.polygons:
            p.select = p.material_index not in slots
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.delete(type="FACE")
        bpy.ops.object.mode_set(mode="OBJECT")
    return high


tris_of = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
area_of = lambda o: sum(p.area for p in o.data.polygons)


def drift(points, low):
    """原檔的點離減面後的表面多遠 → (百分之九十九的點以內, 最遠)"""
    tree = BVHTree.FromPolygons([v.co for v in low.data.vertices], [p.vertices for p in low.data.polygons])
    far = sorted(tree.find_nearest(p)[3] for p in points)
    return far[int(len(far) * 0.99)], far[-1]


def settle(high, grade, scale, keep):
    """從邊長合格的面數開始，走樣就加，直到兩樣都合格 → (模型, 走樣, 最糟, 原檔面數)"""
    g, px, source = GRADES[grade], GRADES[grade].pixel(scale), tris_of(high)
    points = [v.co.copy() for v in high.data.vertices]
    random.seed(1)
    points = random.sample(points, min(len(points), 20000))
    count = g.count(area_of(high), scale)
    while True:
        low = lighten(high, count, keep)
        most, worst = (d / px for d in drift(points, low))
        if (most <= g.drift and worst <= g.worst) or count >= source:
            return low, most, worst, source
        bpy.data.objects.remove(low)
        count = min(source, int(count * 1.3))


def lighten(high, count, keep):
    """keep：(y0, y1, r) 這段高度、離中線 r 以外的地方（手）少減一點"""
    low = high.copy()
    low.data = high.data.copy()
    bpy.context.collection.objects.link(low)
    bpy.ops.object.select_all(action="DESELECT")
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode="OBJECT")
    mod = low.modifiers.new("less", "DECIMATE")
    tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    mod.ratio = min(1, count / tris)
    if keep:
        y0, y1, r = keep
        group = low.vertex_groups.new(name="coarse")
        for v in low.data.vertices:
            fine = y0 < v.co.z < y1 and abs(v.co.x) > r
            group.add([v.index], 0.12 if fine else 1.0, "REPLACE")
        mod.vertex_group, mod.vertex_group_factor = "coarse", 1.0
    bpy.ops.object.modifier_apply(modifier="less")
    return low


def unwrap(low):
    """重新展開貼圖 → 用到幾成"""
    bpy.ops.object.select_all(action="DESELECT")
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    for layer in list(low.data.uv_layers):
        low.data.uv_layers.remove(layer)
    low.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.001, area_weight=0.6)
    bpy.ops.object.mode_set(mode="OBJECT")
    low.data.shade_smooth()
    used, uv = 0.0, low.data.uv_layers[0].data
    for p in low.data.polygons:
        q = [uv[i].uv for i in p.loop_indices]
        used += abs(sum(a.x * b.y - b.x * a.y for a, b in zip(q, q[1:] + q[:1]))) / 2
    return used


def bake(high, low, size):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 1, False
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion, scene.render.bake.max_ray_distance = REACH, REACH * 3
    scene.render.bake.margin = 6
    mat = bpy.data.materials.new("skin")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    face = nodes["Principled BSDF"]
    low.data.materials.clear()
    low.data.materials.append(mat)
    pages = {}

    def page(name, plain):
        image = bpy.data.images.new(name, size, size)
        image.colorspace_settings.name = "Non-Color" if plain else "sRGB"
        node = nodes.new("ShaderNodeTexImage")
        node.image = image
        nodes.active = node
        pages[name] = node
        return node

    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    # 顏色與粗糙度：把原檔的那條線改接到自發光，烘出來就是貼圖本身，沒有光影
    for name, slot in PASSES.items():
        for m in high.data.materials:
            tree = m.node_tree
            src = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
            out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
            glow = tree.nodes.get("glow") or tree.nodes.new("ShaderNodeEmission")
            glow.name = "glow"
            for link in list(glow.inputs["Color"].links):
                tree.links.remove(link)
            if src.inputs[slot].links:
                tree.links.new(src.inputs[slot].links[0].from_socket, glow.inputs["Color"])
            else:
                glow.inputs["Color"].default_value = (src.inputs[slot].default_value,) * 3 + (1,)
            tree.links.new(glow.outputs[0], out.inputs["Surface"])
        page(name, name != "color")
        bpy.ops.object.bake(type="EMIT")
    for m in high.data.materials:
        tree = m.node_tree
        src = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        tree.links.new(src.outputs[0], next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    page("normal", True)
    bpy.ops.object.bake(type="NORMAL")
    links.new(pages["color"].outputs[0], face.inputs["Base Color"])
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(pages["rough"].outputs[0], split.inputs[0])
    links.new(split.outputs["Green"], face.inputs["Roughness"])
    links.new(split.outputs["Blue"], face.inputs["Metallic"])
    bump = nodes.new("ShaderNodeNormalMap")
    links.new(pages["normal"].outputs[0], bump.inputs["Color"])
    links.new(bump.outputs[0], face.inputs["Normal"])


def main(src, out, grade, scale, material="", keep=""):
    g, scale = GRADES[grade], float(scale)
    high = load(src, material)
    low, most, worst, source = settle(high, grade, scale, tuple(map(float, keep.split(","))) if keep else None)
    used, area, tris = unwrap(low), area_of(low), tris_of(low)
    size = g.size(area, used, scale) or 4096
    px = g.pixel(scale)
    paper = Receipt(grade, scale, source, tris, (area / tris / 0.433) ** 0.5 / px, most, worst, size, (used / area) ** 0.5 * size * px)
    print("RECEIPT", Path(out).name, paper.record(), f"貼圖用到 {used:.0%}")
    if paper.faults():
        sys.exit("不合格：" + "、".join(paper.faults()))
    bake(high, low, size)
    low.data["intake"] = json.dumps(paper.record())
    low.name = low.data.name = Path(out).stem
    bpy.data.objects.remove(high)
    with tempfile.TemporaryDirectory() as folder:
        for image in bpy.data.images:
            if image.name in ("color", "rough", "normal"):
                image.filepath_raw, image.file_format = f"{folder}/{image.name}.png", "PNG"
                image.save()
        bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=False, export_image_format="AUTO", export_yup=True, export_extras=True)
    print("OK", out, sum(len(p.vertices) - 2 for p in low.data.polygons))


main(*ARGS)
