"""腰上的配件：每一件縮成掛得住的大小，掛點在原點、往下垂（glTF 的 -Y），併成一個檔，每件一個節點。圖示另外用 gear_icons.py 算。

blender -b -P tools/livery/charms.py -- <素材資料夾> <輸出.glb>
素材是 mint.gg 的 CC0 模型，不在版控內。新增一件：CHARMS 多一筆；素材沒有的就寫一個 make_ 函式。
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
TRIS, TEX = 1100, 256


def flat(name, color, rough, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*color, 1)
    return m


def mesh_of(bm, name, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for m in mats:
        me.materials.append(m)
    for f in me.polygons:
        f.use_smooth = True
    return ob


def cord(bm, a, b, r, mat):
    """一段麻繩"""
    a, b = Vector(a), Vector(b)
    d = b - a
    q = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    got = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r, radius2=r, depth=d.length)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ q, verts=got["verts"])
    for f in {f for v in got["verts"] for f in v.link_faces}:
        f.material_index = mat


def ring(bm, at, R, r, normal, mat, squash=1.0):
    n = Vector(normal).to_track_quat("Z", "Y").to_matrix().to_4x4()
    A, B = 26, 8
    vs = [
        [
            bm.verts.new(
                Vector(at)
                + n
                @ Vector(
                    (
                        (R + r * math.cos(v)) * math.cos(u),
                        (R + r * math.cos(v)) * math.sin(u),
                        r * squash * math.sin(v),
                    )
                )
            )
            for v in (k * math.tau / B for k in range(B))
        ]
        for u in (k * math.tau / A for k in range(A))
    ]
    for i in range(A):
        for k in range(B):
            f = bm.faces.new((vs[i][k], vs[(i + 1) % A][k], vs[(i + 1) % A][(k + 1) % B], vs[i][(k + 1) % B]))
            f.material_index = mat


def bar(bm, pts, w, t, up, mat):
    """沿著 pts 走的扁鐵條：w 寬、t 厚；每一截粗細與方向都差一點，像槌打出來的"""
    rows = []
    for i, p in enumerate(pts):
        d = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        side = Vector(up).normalized()
        out = d.cross(side).normalized()
        j = 1 + 0.13 * math.sin(i * 2.3) + 0.07 * math.sin(i * 5.1)
        rows.append(
            [bm.verts.new(Vector(p) + side * w * sx * j + out * t * sy * (2 - j)) for sx, sy in
             ((-1, -0.55), (-0.7, -1), (0.7, -1), (1, -0.55), (1, 0.55), (0.7, 1), (-0.7, 1), (-1, 0.55))]
        )
    for p, q in zip(rows, rows[1:]):
        for k in range(8):
            f = bm.faces.new((p[k], q[k], q[(k + 1) % 8], p[(k + 1) % 8]))
            f.material_index = mat
    for r in (rows[0], rows[-1]):
        bm.faces.new(r).material_index = mat


def make_band():
    """工頭的鐵箍：一條扁鐵彎成的，接頭疊在一起用鉚釘釘住"""
    bm = bmesh.new()
    n, R = 30, 0.058
    # 頭尾重疊一小段，外面那層略高
    pts = [
        (R * (1 + 0.1 * i / n) * math.sin(a), 0, -0.095 + R * (1 + 0.1 * i / n) * math.cos(a) * 0.95)
        for i in range(n + 1)
        for a in [0.5 + i / n * (math.tau + 0.5)]
    ]
    bar(bm, pts, 0.017, 0.0032, (0, 1, 0), 0)
    for a in (0.62, 0.9, 2.6, 4.4):
        for y in (-0.008, 0.008):
            got = bmesh.ops.create_uvsphere(bm, u_segments=7, v_segments=4, radius=0.0042)
            r = R * 1.1 + 0.002 if a < 1 else R * 1.05 + 0.003
            bmesh.ops.translate(bm, vec=(r * math.sin(a), y, -0.095 + r * math.cos(a) * 0.95), verts=got["verts"])
            for f in {f for v in got["verts"] for f in v.link_faces}:
                f.material_index = 1
    cord(bm, (0, 0, 0), (0, 0, -0.04), 0.0045, 2)
    ring(bm, (0, 0, -0.038), 0.009, 0.0035, (1, 0, 0), 2, squash=1)
    return mesh_of(
        bm,
        "foremanBand",
        [flat("iron", (0.21, 0.185, 0.16), 0.5, 0.6), flat("rivet", (0.5, 0.4, 0.28), 0.35, 0.8), ROPE()],
    )


def make_hook():
    """空掛鉤：打扁的柄留著釘孔，下面彎起來的鉤尖磨亮了"""
    bm = bmesh.new()
    pts = [(0, 0, -0.03 - 0.011 * i) for i in range(7)]
    r, mid = 0.027, (0.027, -0.1)
    pts += [(mid[0] - r * math.cos(a), 0, mid[1] - r * math.sin(a)) for a in (k * math.pi / 11 for k in range(12))]
    pts += [(0.0565, 0, -0.09), (0.061, 0, -0.08)]
    bar(bm, pts, 0.0068, 0.0046, (0, 1, 0), 0)
    ring(bm, (0, 0, -0.026), 0.0085, 0.0036, (0, 1, 0), 0)
    cord(bm, (0, 0, 0), (0, 0, -0.02), 0.004, 1)
    ring(bm, (0, 0, -0.018), 0.007, 0.003, (1, 0, 0), 1)
    return mesh_of(bm, "emptyHook", [flat("hook", (0.3, 0.25, 0.2), 0.45, 0.6), ROPE()])


def make_chalk():
    """石灰筆頭：握短了的石灰塊，頭是斜著磨掉的，繩子綁在腰上"""
    bm = bmesh.new()
    got = bmesh.ops.create_cone(bm, cap_ends=True, segments=11, radius1=0.013, radius2=0.017, depth=0.085)
    for v in got["verts"]:
        # 每一面都磨得不一樣平
        j = 1 + 0.12 * math.sin(v.co.x * 900 + v.co.y * 400)
        v.co.x *= j
        v.co.y *= j
        if v.co.z < 0:
            v.co.z += v.co.x * 0.9
    bmesh.ops.translate(bm, vec=(0, 0, -0.092), verts=got["verts"])
    for z in (-0.06, -0.066, -0.072):
        ring(bm, (0, 0, z), 0.0165, 0.0035, (0.06, 0, 1), 1)
    cord(bm, (0, 0, 0), (0.006, 0, -0.062), 0.0036, 1)
    return mesh_of(bm, "chalkStub", [flat("lime", (0.45, 0.42, 0.36), 0.95), ROPE()])


ROPE_MAT = None


def ROPE():
    global ROPE_MAT
    if ROPE_MAT is None:
        ROPE_MAT = flat("rope", (0.25, 0.185, 0.11), 0.95)
    return ROPE_MAT


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    ob = next(o for o in new if o.type == "MESH")
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    ob.rotation_mode = "XYZ"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob


def tint(ob, color, keep):
    for mat in ob.data.materials:
        for node in mat.node_tree.nodes:
            if node.type != "TEX_IMAGE":
                continue
            link = [l for o in node.outputs for l in o.links if l.to_socket.name == "Base Color"]
            node.image.scale(TEX, TEX)
            if not link or color is None:
                continue
            px = list(node.image.pixels)
            for i in range(0, len(px), 4):
                r, g, b = px[i : i + 3]
                lum = min(1, 0.3 * r + 0.55 * g + 0.15 * b)
                for k in range(3):
                    px[i + k] = px[i + k] * keep + color[k] * lum * (1 - keep)
            node.image.pixels = px
            node.image.update()


def from_file(name, file, high, turn=(0, 0, 0), color=None, keep=0.0, rope=0.03):
    """high：高幾公尺；turn：先轉成掛著的方向；rope：上面留多長的繩子"""
    ob = load(os.path.join(SRC, file + ".glb"))
    ob.data.transform(Matrix.Rotation(turn[2], 4, "Z") @ Matrix.Rotation(turn[1], 4, "Y") @ Matrix.Rotation(turn[0], 4, "X"))
    count = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if count > TRIS:
        m = ob.modifiers.new("d", "DECIMATE")
        m.ratio = TRIS / count
        bpy.ops.object.modifier_apply(modifier="d")
    lo = Vector([min(v.co[i] for v in ob.data.vertices) for i in range(3)])
    hi = Vector([max(v.co[i] for v in ob.data.vertices) for i in range(3)])
    k = high / (hi.z - lo.z)
    # 從最高那一帶的中心垂下來，才不會掛歪
    top = [v.co for v in ob.data.vertices if v.co.z > hi.z - (hi.z - lo.z) * 0.06]
    mid = sum(top, Vector()) / len(top)
    for v in ob.data.vertices:
        v.co = Vector(((v.co.x - mid.x) * k, (v.co.y - mid.y) * k, (v.co.z - hi.z) * k - rope + 0.004))
    tint(ob, color, keep)
    bm = bmesh.new()
    cord(bm, (0, 0, 0), (0, 0, -rope - 0.004), 0.004, 0)
    ring(bm, (0, 0, -rope), 0.008, 0.0032, (0, 1, 0), 0)
    knot = mesh_of(bm, name + "_cord", [ROPE()])
    # 貼圖座標對齊，才併得起來
    if ob.data.uv_layers:
        knot.data.uv_layers.new(name=ob.data.uv_layers[0].name)
    bpy.ops.object.select_all(action="DESELECT")
    knot.select_set(True)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.join()
    ob.name = ob.data.name = name
    return ob


bpy.ops.wm.read_factory_settings(use_empty=True)
CHARMS = [
    make_hook,
    lambda: from_file("birdCage", "domed-bird-cage", 0.17, color=(0.62, 0.46, 0.28), keep=0.25),
    lambda: from_file("blackQuill", "white-bird-feather", 0.24, turn=(0, math.pi, math.pi / 2), color=(0.13, 0.13, 0.17), keep=0.0),
    lambda: from_file("ragDoll", "cloth-rag-doll", 0.19, color=(0.62, 0.52, 0.4), keep=0.3),
    lambda: from_file("windingKey", "medieval-iron-key", 0.17, turn=(0, 0, math.pi / 2), color=(0.95, 0.78, 0.52), keep=0.2),
    make_band,
    make_chalk,
]
made = [f() for f in CHARMS]
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=86, export_yup=True)
for ob in made:
    print("CHARM", ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons), [round(c, 3) for c in ob.dimensions])
