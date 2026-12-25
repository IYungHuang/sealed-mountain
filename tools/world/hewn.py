"""從岩盤裡鑿出來的坑道：踩平的地、粗鑿的岩面、頂板。座標與頂點色見 stonework.py。"""
import random

import bpy
from mathutils import Matrix

from masonry import blunt
from stonework import cells, inset, paving, rock, tidy


def ground(name, x0, x1, z0, z1, count, tris):
    """坑道的地沒有鋪過，是踩平的岩盤：石塊大、縫細"""
    return rock(name, paving(x0, x1, z0, z1, count, 0.022), ((x0 + x1) / 2, 0, (z0 + z1) / 2), 0.075, tris, 0.9)


def stand(name, stones, place, tris, voxel=0.085, rough=1.0):
    """照地板的做法雕好再立起來"""
    ob = rock(name, stones, (0, 0, 0), voxel, tris, rough)
    ob.data.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, -1, 0, 0), (0, 0, 0, 1))))
    ob.data.flip_normals()
    ob.data.transform(place)
    ob.location = (0, 0, 0)
    blunt(ob)
    ob.data.update()
    return ob


def hewn(wide, high):
    """鑿出來的岩面：大塊不規則的斷面，越往上越往外傾，像要合攏"""
    out = []
    for poly in cells(-wide / 2, wide / 2, 0, high, max(5, round(wide * high * 0.85))):
        up = sum(p.y for p in poly) / len(poly) / high
        lean = up * up * 0.45 + random.uniform(-0.16, 0.16)
        p = tidy(inset(poly, 0.008))
        if p:
            out.append((p, lean, -0.7))
    return out


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    ob = bpy.context.object
    ob.name = ob.data.name = name
    ob.select_set(False)
    return ob


def roof(name, x0, x1, z0, z1, high, count, tris, voxel=0.13):
    """頂板：從下面看上去的岩面，一塊塊高低不齊"""
    stones = []
    for poly in cells(x0, x1, z0, z1, count):
        p = tidy(inset(poly, 0.012))
        if p:
            low = high + random.uniform(-0.12, 0.2)
            stones.append((p, low + 1.1, low))
    ob = rock(name, stones, (0, 0, 0), voxel, tris, 0.8)
    # 朝下的面離「頂」很遠，會被當成很深的石縫塗黑；改成照高低給深淺
    for v, c in zip(ob.data.vertices, ob.data.color_attributes["Color"].data):
        r, g, _, a = c.color
        c.color = (r, g, max(0.0, min(0.6, (v.co.z - high + 0.05) * 1.6)), a)
    return ob
