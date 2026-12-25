"""第 17 層孩子坑道的零件：地面、鑿出來的岩壁、三條支線的封牆與上面的石灰刻記、撐頂的坑木。

blender -b -P tools/world/build_cradle.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_cradle.py -- assets/models merge <暫存資料夾>
輸出 cradle.glb。尺寸要與 src/rules/arenas/cradle.ts 一致。
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import at, blunt, courses, heap, run
from stonework import TOP, cells, inset, paving, rock, tidy
from timber import WOOD, Timber

HIGH = 3.1
LIME = (0.62, 0.59, 0.5)
HALF = math.pi / 2


def ground(name, x0, x1, z0, z1, count, tris):
    """坑道的地沒有鋪過，是踩平的岩盤：石塊大、縫細"""
    return rock(name, paving(x0, x1, z0, z1, count, 0.022), ((x0 + x1) / 2, 0, (z0 + z1) / 2), 0.075, tris, 0.9)


def stand(name, stones, place, tris, voxel=0.085):
    """照地板的做法雕好再立起來"""
    ob = rock(name, stones, (0, 0, 0), voxel, tris, 1.0)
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


#: 每一組岩壁一起淡出：(寬, 高, 擺在哪)。支線朝鏡頭的那一面只留牆腳，不然看不到裡面
WALLS = {
    "back": [
        (4.3, HIGH, at(-3.85, TOP - 0.1, -3.9)),
        (4.3, HIGH, at(3.85, TOP - 0.1, -3.9)),
        (3.8, HIGH, at(-1.95, TOP - 0.1, -5.6, HALF)),
        (3.8, HIGH, at(1.95, TOP - 0.1, -5.6, -HALF)),
    ],
    "sideL": [
        (2.7, HIGH, at(-5.75, TOP - 0.1, -2.75, HALF)),
        (6.6, HIGH, at(-5.75, TOP - 0.1, 5.7, HALF)),
        (3.4, HIGH, at(-7.3, TOP - 0.1, -1.6, 0)),
        (3.2, 0.62, at(-7.3, TOP - 0.1, 2.45, math.pi)),
    ],
    "sideR": [
        (2.7, HIGH, at(5.75, TOP - 0.1, -2.75, -HALF)),
        (6.6, HIGH, at(5.75, TOP - 0.1, 5.7, -HALF)),
        (3.4, HIGH, at(7.3, TOP - 0.1, -1.6, 0)),
        (3.2, 0.62, at(7.3, TOP - 0.1, 2.45, math.pi)),
    ],
}
#: 三條支線盡頭的封牆：(寬, 擺在哪)
SEALS = {
    "north": (3.9, at(0, TOP - 0.1, -7.25)),
    "west": (4.1, at(-8.7, TOP - 0.1, 0.4, HALF)),
    "east": (4.1, at(8.7, TOP - 0.1, 0.4, -HALF)),
}


def cliff(name):
    return join(name, [stand(f"{name}{i}", hewn(w, h), place, int(1500 * w * h / HIGH)) for i, (w, h, place) in enumerate(WALLS[name])])


def seal(name):
    """人砌的封牆，跟岩壁一眼分得出來。孩子從裡面、也從外面在上面畫：數日子、量身高"""
    wide, place = SEALS[name]
    # Timber 會清空場景，要先建
    dice, kit = random.Random(name), Timber("chalk_" + name)
    ob = stand("seal_" + name, courses(-wide / 2, wide / 2, HIGH - 0.3), place, 6500, 0.08)

    def mark(a, b, w):
        """一道石灰：貼著石面走，遇到石縫就斷"""
        n, spine = 9, []
        way = (Vector(b) - Vector(a)).normalized()
        for i in range(n):
            q = Vector(a).lerp(Vector(b), i / (n - 1))
            ok, p, normal, _ = ob.ray_cast(place @ Vector((q[0], -2, q[1])), place.to_3x3() @ Vector((0, 1, 0)))
            if ok:
                spine.append(p + place.to_3x3() @ Vector((0, -0.012, 0)))
        if len(spine) < 4:
            return
        across = place.to_3x3() @ Vector((-way[1], 0, way[0]))
        rows = [[p + across * (s * w * (0.5 + 0.5 * dice.random()) * math.sin(math.pi * (i + 0.6) / (len(spine) + 0.2))) for s in (-1, 1)] for i, p in enumerate(spine)]
        # 正反兩面都看得見
        kit.patch(rows, lambda r, c, p: [x * dice.uniform(0.7, 1.05) for x in LIME])
        kit.patch([row[::-1] for row in rows], lambda r, c, p: LIME)

    # 一束五道，數了很多天，越後面越歪
    x, y = -wide * 0.36, 1.12
    for k in range(13):
        tilt = 0.01 + k * 0.004
        for i in range(4):
            mark((x + i * 0.075, y - 0.13), (x + i * 0.075 + dice.uniform(-tilt, tilt), y + 0.13 + dice.uniform(-0.03, 0.03)), 0.013)
        mark((x - 0.04, y - 0.08), (x + 0.27, y + 0.09), 0.013)
        x += 0.46
        if x > wide * 0.34:
            x, y = -wide * 0.36 + dice.uniform(-0.05, 0.08), y - 0.36
    # 量身高：一根直線、幾道橫線，一次比一次高
    h = wide * 0.41
    mark((h, 0.42), (h, 1.46), 0.012)
    for t in (0.72, 0.8, 0.93, 1.0, 1.16):
        mark((h - 0.13, t), (h + 0.13, t + dice.uniform(-0.01, 0.01)), 0.012)
    kit.mesh()
    return ob


def props():
    """撐頂的坑木：兩根柱、一根橫樑、楔子。舊了，有幾根歪著"""
    kit, dice = Timber("props"), random.Random(17)

    def log(a, b, r):
        n = 9
        kit.tube([Vector((a[0], -a[2], a[1])).lerp(Vector((b[0], -b[2], b[1])), i / (n - 1)) for i in range(n)], lambda t: r * (1.06 - 0.12 * t), [c * dice.uniform(0.7, 1.0) for c in WOOD], 12, 0.16)

    y0, y1 = TOP - 0.1, TOP + 2.45
    for a, b in (((-1.62, -3.75), (1.62, -3.75)), ((-1.6, -5.6), (1.6, -5.6)), ((-5.6, -1.2), (-5.6, 2.0)), ((-7.4, -1.25), (-7.4, 2.05)), ((5.6, -1.2), (5.6, 2.0)), ((7.4, -1.25), (7.4, 2.05))):
        d = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        for p, s in ((a, 1), (b, -1)):
            log((p[0] - d.x * 0.08 * s + dice.uniform(-0.05, 0.05), y0, p[1] - d.y * 0.08 * s), (p[0] + d.x * 0.1 * s, y1, p[1] + d.y * 0.1 * s), 0.12)
        log((a[0] - d.x * 0.3, y1 + 0.1, a[1] - d.y * 0.3), (b[0] + d.x * 0.3, y1 + dice.uniform(0.02, 0.16), b[1] + d.y * 0.3), 0.135)
    # 靠著岩壁的單柱
    for x, z, lean in ((-5.45, 4.6, 0.12), (-5.4, 7.4, -0.05), (5.45, 4.6, -0.1), (5.4, 7.2, 0.06), (-4.2, -3.55, 0.05), (4.3, -3.55, -0.08)):
        log((x, y0, z), (x + lean, y1 + 0.3, z), 0.11)
    # 掛燈的矮樁
    for x, z in ((0.95, -3.1), (-4.95, 4.9), (4.95, 4.9)):
        log((x, y0, z), (x + 0.02, TOP + 1.25, z), 0.06)
        log((x, TOP + 1.2, z), (x - 0.34 * (1 if x > 0 else -1), TOP + 1.24, z), 0.035)
    return kit.mesh()


def crumbs():
    """牆腳掉下來的碎石"""
    dice, spots = random.Random(5), []
    for x0, z0, x1, z1, n in ((-5.4, -3.5, -2.1, -3.5, 10), (2.1, -3.5, 5.4, -3.5, 10), (-5.4, 2.8, -5.4, 8, 14), (5.4, 2.8, 5.4, 8, 14), (-1.5, -7, 1.5, -7, 6), (-8.4, -1, -8.4, 2, 6), (8.4, -1, 8.4, 2, 6)):
        for _ in range(n):
            t, s = dice.random(), dice.uniform(0.1, 0.42)
            spots.append((x0 + (x1 - x0) * t + dice.uniform(-0.18, 0.18), TOP + s * 0.2, z0 + (z1 - z0) * t + dice.uniform(-0.18, 0.18), s))
    return heap("crumbs", spots, 9000)


def cap():
    """坑道是從山裡挖出來的：牆頂以外全是沒挖過的岩體，剖開來看才知道人在多深的地方"""
    # 挖空的地方，往外留一點牆的厚度
    hollow = ((-6.1, 6.1, -4.2, 30), (-2.3, 2.3, -7.6, 0), (-9.1, 9.1, -2, 2.8))
    stones = []
    for poly in cells(-20, 20, -17, 13, 150):
        mid = sum(poly, Vector((0, 0))) / len(poly)
        gap = min(max(x0 - mid.x, mid.x - x1, z0 - mid.y, mid.y - z1) for x0, x1, z0, z1 in hollow)
        if gap < 0.55:
            continue
        # 離坑道越遠隆得越高，往山裡去
        y = TOP + HIGH - 0.35 + min(2.6, gap * 0.34) + random.uniform(-0.3, 0.3)
        # 後面一路往上堆進黑暗裡，低角度才不會看到一片石頭地
        y += max(0, -5 - mid.y) * 1.15
        stones.append((tidy(inset(poly, 0.015)) or poly, y, y - 4.6))
    return rock("cap", stones, (0, 0, 0), 0.2, 15000, 1.0)


PARTS = {
    "room": lambda: ground("room", -5.9, 5.9, -3.9, 8.6, 66, 22000),
    "north": lambda: ground("north", -2, 2, -7.4, -3.9, 13, 4200),
    "west": lambda: ground("west", -8.9, -5.9, -1.8, 2.6, 13, 4200),
    "east": lambda: ground("east", 5.9, 8.9, -1.8, 2.6, 13, 4200),
    **{k: lambda k=k: cliff(k) for k in WALLS},
    **{"seal_" + k: lambda k=k: seal(k) for k in SEALS},
    "props": props,
    "cap": cap,
    "crumbs": crumbs,
}

run(PARTS, sys.argv[sys.argv.index("--") + 1 :], "cradle.glb")
