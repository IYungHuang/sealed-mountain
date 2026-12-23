"""靠在高台邊的木梯：手劈的圓木、麻繩綁死的橫檔，略為歪斜。頂點色帶出舊木與繩的深淺。

blender -b -P tools/world/build_ladder.py -- assets/models/ladder.glb [預覽.png]
高 1.5 公尺的台子配 2.0 公尺長的梯；梯面朝 +Y（Three.js 的 -Z），腳在原點。
"""
import math
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

args = sys.argv[sys.argv.index('--') + 1:]
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
verts, faces, cols = [], [], []


def tube(points, radius, col, seg=14, rough=0.12, ends=True):
    """沿折線長出一根不規則的圓木（或繩）"""
    base = len(verts)
    n = len(points)
    for i, p in enumerate(points):
        d = (points[min(i + 1, n - 1)] - points[max(i - 1, 0)]).normalized()
        u = d.orthogonal().normalized() if abs(d.x) < 0.9 else d.cross(Vector((0, 0, 1))).normalized()
        w = d.cross(u)
        for k in range(seg):
            a = k / seg * math.tau
            o = u * math.cos(a) + w * math.sin(a)
            # 沿木紋的長溝，加上劈鑿的平面
            g = noise.noise(Vector((math.cos(a) * 2.2, math.sin(a) * 2.2, i * 0.11)) + points[0] * 3)
            groove = noise.noise(Vector((math.cos(a) * 7, math.sin(a) * 7, i * 0.05)) + points[0] * 5)
            r = radius(i / (n - 1)) if callable(radius) else radius
            verts.append(p + o * r * (1 + rough * g + rough * 0.7 * groove))
            v = max(0, min(1, 0.62 + 0.55 * groove + 0.25 * g))
            cols.append([c * (0.45 + 0.75 * v) for c in col])
    for i in range(n - 1):
        for k in range(seg):
            a, b = base + i * seg + k, base + i * seg + (k + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    if ends:
        for i, flip in ((0, True), (n - 1, False)):
            loop = [base + i * seg + k for k in range(seg)]
            faces.append(tuple(reversed(loop)) if flip else tuple(loop))


WOOD, RUNG, ROPE = (0.30, 0.19, 0.11), (0.36, 0.24, 0.14), (0.52, 0.41, 0.25)
LEN = 2.15
tilt = 0.1


def at(x, h, out=0.0):
    """梯面座標 → 空間：往台子（+Y）傾斜"""
    return Vector((x, h * tilt - out, h))


def rail_x(s, h):
    return s * (0.27 - 0.012 * h) + 0.012 * math.sin(h * 3.1 + s) + 0.008 * math.sin(h * 7 + s * 2)


for s in (-1, 1):
    tube([at(rail_x(s, h), h, 0.012 * math.sin(h * 4 + s)) for h in [LEN * i / 40 for i in range(41)]],
         lambda k: 0.046 - 0.008 * k, WOOD)
for j in range(7):
    h = 0.25 + j * 0.27 + random.uniform(-0.012, 0.012)
    sk = random.uniform(-0.018, 0.018)
    ends = [rail_x(-1, h) - 0.075 - random.uniform(0, 0.03), rail_x(1, h) + 0.075 + random.uniform(0, 0.03)]
    n = 16
    tube([at(ends[0] + (ends[1] - ends[0]) * i / n, h + sk * (i / n - 0.5) - 0.012 * math.sin(math.pi * i / n), 0.055)
          for i in range(n + 1)], lambda k: 0.027 + 0.004 * math.sin(k * 9), RUNG, seg=12)
    for s in (-1, 1):  # 交叉綁繩
        c = at(rail_x(s, h), h, 0.028)
        for diag in (-1, 1):
            m = Matrix.Rotation(diag * 0.75, 3, 'Y')
            pts = []
            for i in range(49):
                a = i / 48 * math.tau * 3
                p = Vector((0.0, math.cos(a) * 0.078, math.sin(a) * 0.05))
                p.x = (i / 48 - 0.5) * 0.036
                p = m @ Vector((p.x, p.y, p.z))
                pts.append(c + p)
            tube(pts, 0.0085, ROPE, seg=6, rough=0.2)

me = bpy.data.meshes.new('ladder')
me.from_pydata(verts, [], faces)
att = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
for i, c in enumerate(cols):
    att.data[i].color = (*c, 1)
me.color_attributes.active_color = att
for p in me.polygons:
    p.use_smooth = len(p.vertices) == 4
ob = bpy.data.objects.new('ladder', me)
bpy.context.scene.collection.objects.link(ob)
mat = bpy.data.materials.new('wood')
mat.use_nodes = True
bsdf = mat.node_tree.nodes['Principled BSDF']
bsdf.inputs['Roughness'].default_value = 0.85
vc = mat.node_tree.nodes.new('ShaderNodeVertexColor')
vc.layer_name = 'Color'
mat.node_tree.links.new(vc.outputs[0], bsdf.inputs['Base Color'])
me.materials.append(mat)
bpy.ops.export_scene.gltf(filepath=args[0], export_format='GLB', export_vertex_color='ACTIVE')
print('DONE', len(me.polygons), 'faces')
if len(args) > 1:
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'VERTEX'
    sc.display.shading.show_cavity = True
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = (1.7, -3.2, 1.6)
    cam.rotation_euler = (Vector((0, 0.1, 1.05)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = 560, 640
    sc.render.filepath = args[1]
    bpy.ops.render.render(write_still=True)
