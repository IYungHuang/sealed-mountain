"""赫蘭的王冠：他頂門之前自己摘下來的。發黑的舊銀，斷了一根尖，石粒從一側爬上來。半徑 1、底在原點。

blender -b -P tools/world/build_crown.py -- assets/models/crown.glb
"""
import math
import sys

import bpy
from mathutils import Vector, noise

OUT = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
AROUND, UP, POINTS = 224, 32, 8
BAND = 0.36
SILVER, TARNISH, LIME, STONE = (Vector(c) for c in ((0.72, 0.74, 0.78), (0.10, 0.105, 0.12), (0.62, 0.58, 0.5), (0.3, 0.31, 0.33)))


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def crest(a):
    """這個方向的上緣多高：門楣形的寬尖，高低相間，有一根斷了"""
    k = a / math.tau * POINTS
    i, f = int(k) % POINTS, abs(k % 1 - 0.5) * 2
    tall = 0.62 if i % 2 == 0 else 0.4
    peak = tall * (1 - smooth(0.1, 0.62, f)) + 0.05 * (1 - smooth(0.0, 0.12, f))
    if i == 2:
        peak = min(peak, 0.2 + 0.09 * noise.noise(Vector((a * 14, 0, 3))))
    return BAND + peak


def grain(p):
    """石粒：0 在縫、1 在粒中間"""
    d, _ = noise.voronoi(p * 9)
    return smooth(0.0, 0.25, d[1] - d[0])


verts, colors = [], []
for side in (1, -1):
    for j in range(UP + 1):
        for i in range(AROUND):
            a = i / AROUND * math.tau
            y = crest(a) * j / UP
            edge = min(1.0, (crest(a) - y) / 0.06)
            thick = 0.045 * (0.35 + 0.65 * math.sqrt(max(0.0, edge)))
            # 上下兩道鑲邊、每根尖底下一顆鉚釘
            trim = max(1 - abs(y - 0.05) / 0.045, 1 - abs(y - BAND + 0.045) / 0.035, 0) ** 0.5
            k = a / math.tau * POINTS % 1 - 0.5
            stud = max(0.0, 1 - math.hypot(k * math.tau / POINTS, y - 0.2) / 0.062) ** 0.5
            out = Vector((math.sin(a), -math.cos(a), 0))
            p = out + Vector((0, 0, y))
            dent = noise.noise(p * 1.7 + Vector((4, 1, 0))) * 0.07 + noise.noise(p * 5) * 0.018
            r = 1 + 0.10 * y + dent + side * thick + (side > 0) * (0.035 * trim + 0.055 * stud)
            # 石粒從一側的底下爬上來
            crawl = smooth(0.0, 0.34, 0.62 - abs(math.remainder(a - 0.9, math.tau)) * 0.45 - y * 0.75 + noise.noise(p * 4) * 0.22)
            g = grain(p)
            r += side * crawl * (0.03 + 0.06 * g)
            v = out * r
            verts.append((v.x, v.y * 0.88, y + noise.noise(p * 2.2) * 0.025))
            worn = max(trim * 0.8, stud, 1 - edge) * (0.55 + 0.45 * noise.noise(p * 12)) * (side > 0)
            c = TARNISH.lerp(SILVER, max(0.0, min(1.0, 0.16 + worn + 0.25 * noise.noise(p * 7))))
            c = c.lerp(LIME * 0.8, smooth(0.15, 0.5, noise.noise(p * 3 + Vector((0, 7, 0)))) * 0.5)
            stone = STONE * (0.55 + 0.75 * g) * (1 + 0.5 * noise.noise(p * 26))
            colors.append((*c.lerp(stone, crawl), 1))
ring, half = AROUND, (UP + 1) * AROUND
faces = []
for s in (0, 1):
    for j in range(UP):
        for i in range(ring):
            n = (i + 1) % ring
            q = [s * half + j * ring + i, s * half + j * ring + n, s * half + (j + 1) * ring + n, s * half + (j + 1) * ring + i]
            faces.append(q if s == 0 else q[::-1])
for i in range(ring):
    n = (i + 1) % ring
    top = UP * ring
    faces.append([top + i, top + n, half + top + n, half + top + i])
    faces.append([n, i, half + i, half + n])
me = bpy.data.meshes.new('crown')
me.from_pydata(verts, [], faces)
ob = bpy.data.objects.new('crown', me)
bpy.context.collection.objects.link(ob)
for f in me.polygons:
    f.use_smooth = True
col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
for v, c in zip(col.data, colors):
    v.color = c
mat = bpy.data.materials.new('crown')
mat.use_nodes = True
b = mat.node_tree.nodes['Principled BSDF']
b.inputs['Metallic'].default_value, b.inputs['Roughness'].default_value = 0.35, 0.5
me.materials.append(mat)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_texcoords=False)
print('DONE', len(faces) * 2)
