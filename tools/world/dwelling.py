"""石造民居共用的砌法：碎石街面、開了門窗的石牆、四面牆的屋子、走得上去的石板平頂。
座標都是場上的 (x, 高度, z)；頂點色見 stonework.py。"""
import math
import random

import bpy
from mathutils import Matrix, Vector

from masonry import at, blunt, courses, quad
from stonework import TOP, cells, inset, paving, rock, tidy


def street(name, x0, x1, z0, z1, count, tris, packed=False):
    """街面是礦工自己鋪的：大小不一的碎石板。packed：走久了縫裡填滿踩實的土，不會露出黑洞"""
    middle = ((x0 + x1) / 2, 0, (z0 + z1) / 2)
    if not packed:
        return rock(name, paving(x0, x1, z0, z1, count, 0.035), middle, 0.075, tris, 0.8)
    bed = [(quad(x0, x1, z0, z1), TOP - 0.055, TOP - 0.75)]
    return rock(name, paving(x0, x1, z0, z1, count, 0.045), middle, 0.06, tris, 0.8, bed)


def face(wide, high, door=None, windows=(), ruin=None, deep=0.2, gaps=()):
    """一面牆的石塊。door：(中心, 半寬, 高)；windows：[(中心, 半寬, 下, 上)]，都用石頭封死；gaps：同樣的格式，但是真的空著；ruin(x)：這裡塌到多高"""
    holes = ([(door[0], door[1], 0, door[2])] if door else []) + list(windows)
    out = []
    for poly, top, bottom in courses(-wide / 2, wide / 2, high):
        a, b = poly[0].x, poly[1].x
        # 最上面一排切齊，牆才不會高過屋頂
        lo, hi = poly[0].y, min(poly[2].y, high)
        if hi - lo < 0.12:
            continue
        if ruin and lo > ruin((a + b) / 2):
            continue
        spans = [(a, b)]
        for c, half, y0, y1 in [*holes, *gaps]:
            if hi <= y0 + 0.05 or lo >= y1 - 0.05:
                continue
            spans = [s for p, q in spans for s in ((p, min(q, c - half)), (max(p, c + half), q)) if s[1] - s[0] > 0.12]
        out += [(quad(p, q, lo, hi), top, bottom) for p, q in spans]
    for c, half, y0, y1 in holes:
        # 門楣與窗楣一整條，封口退在牆面後頭
        out.append((quad(c - half - 0.28, c + half + 0.28, y1, y1 + 0.24), 0.1, -0.5))
        y = y0
        while y < y1 - 0.02:
            tall = min(random.uniform(0.3, 0.46), y1 - y)
            split = random.uniform(-0.4, 0.4) * half
            for p, q in ((c - half, c + split), (c + split, c + half)):
                out.append((quad(p + 0.012, q - 0.012, y + 0.012, y + tall - 0.012), -deep + random.uniform(-0.05, 0.03), -deep - 0.3))
            y += tall
    return out


def raise_wall(name, stones, place, tris, voxel=0.07):
    ob = rock(name, stones, (0, 0, 0), voxel, tris, 0.6)
    ob.data.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, -1, 0, 0), (0, 0, 0, 1))))
    ob.data.flip_normals()
    ob.data.transform(place)
    ob.location = (0, 0, 0)
    blunt(ob)
    ob.data.update()
    return ob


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


def house(name, box, high, sides, ruin=None, gable=0.0, tris=3600):
    """四面牆。sides：每一面給 face() 的參數；gable：山牆多高"""
    x0, x1, z0, z1 = box
    mx, mz, w, d = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0
    spots = {
        "south": (w, at(mx, TOP - 0.12, z1, 0)),
        "north": (w, at(mx, TOP - 0.12, z0, math.pi)),
        "east": (d, at(x1, TOP - 0.12, mz, math.pi / 2)),
        "west": (d, at(x0, TOP - 0.12, mz, -math.pi / 2)),
    }
    parts = [raise_wall(name + k, face(wide, high + 0.12, ruin=ruin, **sides.get(k, {})), place, tris) for k, (wide, place) in spots.items()]
    ob = join(name, parts)
    if gable:
        for v in ob.data.vertices:
            k = max(0, 1 - abs(v.co.x - mx) / (w / 2))
            v.co.z += gable * k * max(0, (v.co.z - TOP - high * 0.55) / (high * 0.45))
    return ob


def slab_roof(name, box, high):
    """走得上去的平屋頂：大小不一的薄石板壓在樑上，中間平，屋簷一片長一片短"""
    x0, x1, z0, z1 = box
    y, stones = TOP + high, []
    for poly in cells(x0 - 0.14, x1 + 0.14, z0 - 0.14, z1 + 0.14, 15):
        slip = random.uniform(-0.09, 0.13)
        out = []
        for p in inset(poly, 0.022):
            # 碰到屋簷的角各自伸出去或缺一塊
            q = Vector(p)
            if p.x < x0 or p.x > x1:
                q.x += math.copysign(slip + random.uniform(-0.05, 0.05), p.x - (x0 + x1) / 2)
            if p.y < z0 or p.y > z1:
                q.y += math.copysign(slip + random.uniform(-0.05, 0.05), p.y - (z0 + z1) / 2)
            out.append(q)
        out = tidy(out)
        if out:
            stones.append((out, y + random.uniform(-0.02, 0.006), y - random.uniform(0.13, 0.2)))
    return rock(name, stones, ((x0 + x1) / 2, 0, (z0 + z1) / 2), 0.05, 6000, 0.7)
