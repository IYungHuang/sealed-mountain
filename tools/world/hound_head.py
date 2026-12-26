"""看水口的三頭犬：只取中間那顆頭當遠景。閉上嘴、去掉項圈與鏈子，毛色洗成冷黑，眼睛留一張遮罩給畫面端睜閉。

blender -b -P tools/world/hound_head.py -- <Cerberus_v1_final.glb> <輸出.glb>
牠的頭有一座水車那麼大，會被貼近看，所以從高解析的原始檔切，不用遊戲裡那份減過面的。
houndhead 朝 -Y（遊戲裡是 +Z）、原點在下巴的正中間，單位照原模型；頂點色 r 是眼睛，g 是濕的地方（鼻頭），b 是脖子沒入黑暗多少。
houndshape 是整隻的輪廓，只拿來當走過去的黑影，沒有貼圖，原點同樣在中間那顆頭的下巴。
"""
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

#: 嘴角：下顎繞著它闔上；張開幾度；嘴唇縫往下斜幾度
HINGE, OPEN, SEAM = (-1.235, 1.425), 31, 17
#: 頭從哪裡切開：這個 y 以後是項圈
COLLAR = -1.13
SIDE = 0.24
CHIN = Vector((0, -1.36, 1.33))
#: 兩隻眼睛的中心與半徑
EYES, EYE_R = ((-0.092, -1.385, 1.555), (0.071, -1.412, 1.587)), 0.036
NOSE = (0.0, -1.55, 1.5)


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def shut(p):
    """把下顎往上轉，嘴角附近慢慢過渡"""
    y, z = p[:, 1] - HINGE[0], p[:, 2] - HINGE[1]
    far = np.hypot(y, z)
    down = np.degrees(np.arctan2(-z, -y))
    k = ramp(SEAM - 5, SEAM + 7, down) * ramp(150, 95, down) * ramp(0.0, 0.07, far)
    a = np.radians(-OPEN) * k
    out = p.copy()
    out[:, 1] = HINGE[0] + y * np.cos(a) - z * np.sin(a)
    out[:, 2] = HINGE[1] + y * np.sin(a) + z * np.cos(a)
    return out


def silhouette(ob, tris=5000):
    """整隻減面成一塊影子"""
    me = ob.data.copy()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(me)
    bm.free()
    out = bpy.data.objects.new("houndshape", me)
    bpy.context.collection.objects.link(out)
    bpy.context.view_layer.objects.active = out
    mod = out.modifiers.new("d", "DECIMATE")
    mod.ratio = tris / len(me.polygons)
    bpy.ops.object.modifier_apply(modifier="d")
    me.materials.clear()
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.transform(Matrix.Translation(-CHIN))
    me.name = "houndshape"


def main():
    src, out = sys.argv[sys.argv.index("--") + 1 :]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply()
    silhouette(ob)
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    # 貼圖接縫兩側的頂點先焊起來，才分得出哪些是一整塊
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    away = [f for f in bm.faces if f.calc_center_median().y > COLLAR or abs(f.calc_center_median().x) > SIDE or f.calc_center_median().z < 1.18]
    bmesh.ops.delete(bm, geom=away, context="FACES")
    # 項圈的尖刺和旁邊兩顆頭的耳朵會剩零星碎片：只留大塊
    todo, islands = set(bm.verts), []
    while todo:
        island, edge = [], [todo.pop()]
        while edge:
            v = edge.pop()
            island.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w in todo:
                    todo.discard(w)
                    edge.append(w)
        islands.append(island)
    print("ISLANDS", sorted((len(i) for i in islands), reverse=True)[:12])
    bmesh.ops.delete(bm, geom=[v for i in islands if len(i) < 60 for v in i], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    p = np.array([v.co for v in me.vertices])
    # 頭自己有一張貼圖：留下用得最多的那個材質
    used = np.bincount([f.material_index for f in me.polygons])
    skin = me.materials[int(used.argmax())]
    print("SKIN", skin.name, used)
    me.materials.clear()
    me.materials.append(skin)
    for f in me.polygons:
        f.material_index = 0
    img = next(n for n in skin.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].links[0].from_node.image
    w, h = img.size
    page = np.array(img.pixels[:], "f4").reshape(h, w, 4)
    uv = np.empty(len(me.loops) * 2, "f4")
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    at = np.empty(len(me.loops), "i4")
    me.loops.foreach_get("vertex_index", at)
    rgb = page[(uv[:, 1] * h).astype(int) % h, (uv[:, 0] * w).astype(int) % w, :3]
    hot = (rgb[:, 0] > 0.75) & (rgb[:, 1] > 0.25) & (p[at][:, 1] < -1.25) & (p[at][:, 2] > 1.5)
    for s in (-1, 1):
        q = p[at][hot & (p[at][:, 0] * s > 0)]
        if len(q):
            print("EYE", s, len(q), q.mean(0).round(3), q.std(0).round(3))
    eye = np.max([ramp(EYE_R, EYE_R * 0.55, np.linalg.norm(p - np.array(e), axis=1)) for e in EYES], axis=0)
    nose = ramp(0.075, 0.04, np.linalg.norm(p - np.array(NOSE), axis=1))
    dark = ramp(-1.3, COLLAR - 0.02, p[:, 1])
    col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    col.data.foreach_set("color", np.c_[eye, nose, dark, np.ones(len(p))].ravel())
    me.color_attributes.active_color = col
    me.vertices.foreach_set("co", shut(p).ravel())
    # 毛色：亮度留著，顏色洗成冷黑
    lum = page[..., :3] @ [0.3, 0.59, 0.11]
    cold = np.clip(0.05 + lum * 0.42, 0, 0.5)[..., None] * [0.92, 1.0, 1.12]
    page[..., :3] = cold
    img.pixels.foreach_set(page.ravel())
    for n in [n for n in skin.node_tree.nodes if n.type == "TEX_IMAGE" and n.image != img]:
        skin.node_tree.nodes.remove(n)
    if img.size[0] > 2048:
        img.scale(2048, 2048)
    img.pack()
    me.transform(Matrix.Translation(-CHIN))
    me.update()
    for f in me.polygons:
        f.use_smooth = True
    ob.name = me.name = "houndhead"
    print("HEAD", len(me.polygons))
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_image_format="JPEG", export_image_quality=88, export_yup=True, export_vertex_color="ACTIVE")


main()
