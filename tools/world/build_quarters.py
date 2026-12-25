"""第 6～10 層礦工住處的石造零件：街面、四棟屋子、屋頂、岩壁上鑿出來的一排排屋面、地縫。

blender -b -P tools/world/build_quarters.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_quarters.py -- assets/models merge <暫存資料夾>
輸出 quarters.glb。尺寸要與 src/rules/arenas/quarters.ts 一致；頂點色見 stonework.py。
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rooftop import HOME, KINDS, STORE, fit
from masonry import at, blunt, courses, floor, heap, quad, run
from stonework import TOP, cells, inset, paving, rock, tidy
from timber import RUNG, WOOD, Timber

#: 屋子佔的地 (x0, x1, z0, z1)
NW, SW = (-6.2, -2.3, -2.4, 0.6), (-6.2, -2.3, 2.2, 5)
NE, SE = (2.3, 6.2, -2.4, 0.6), (2.3, 6.2, 2.2, 5)
LOW = 1.5


def street(name, x0, x1, z0, z1, count, tris):
    """街面是礦工自己鋪的：大小不一的碎石板"""
    return rock(name, paving(x0, x1, z0, z1, count, 0.035), ((x0 + x1) / 2, 0, (z0 + z1) / 2), 0.075, tris, 0.8)


def face(wide, high, door=None, windows=(), ruin=None, deep=0.2):
    """一面牆的石塊。door：(中心, 半寬, 高)；windows：[(中心, 半寬, 下, 上)]，都用石頭封死；ruin(x)：這裡塌到多高"""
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
        for c, half, y0, y1 in holes:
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


def fitted(owner, kind):
    """屋頂上的東西，一種材料一件"""
    box, plan = ROOFTOPS[owner]
    made = fit(plan, box, LOW, kind)
    return join(f"{kind}_{owner}", made if isinstance(made, list) else [made])


def slates(name, box, high, gable):
    """兩面斜的石瓦，一排壓一排；有幾片滑掉了"""
    x0, x1, z0, z1 = box
    mx, half = (x0 + x1) / 2, (x1 - x0) / 2 + 0.2
    stones = []
    for side in (-1, 1):
        for row in range(6):
            a, b = half * (1 - row / 6), half * (1 - (row + 1.25) / 6)
            z = z0 - 0.2
            while z < z1 + 0.15:
                wide = random.uniform(0.45, 0.8)
                if random.random() > 0.07:
                    lift = random.uniform(-0.015, 0.02) + row * 0.004
                    xs = sorted((mx + side * a, mx + side * max(0, b)))
                    stones.append((quad(*xs, z + 0.012, min(z + wide, z1 + 0.2) - 0.012), high + TOP + 0.1 + lift, high + TOP - 0.02))
                z += wide
    ob = rock(name, stones, (0, 0, 0), 0.05, 7000, 0.35)
    for v in ob.data.vertices:
        # 每一排的下緣翹起一點，才看得出是一片壓一片
        s = abs(v.co.x - mx) / half
        v.co.z += (gable + 0.05) * (1 - s) + 0.055 * ((1 - s) * 6 % 1 < 0.35)
    ob.data.update()
    return ob


def ruin(x):
    """塌掉的屋子剩多高"""
    return 0.55 + 0.75 * max(0, noise.noise(Vector((x * 0.55, 3.3, 0))) + 0.35)


def rubble():
    x0, x1, z0, z1 = SE
    out = []
    for _ in range(46):
        x, z = random.uniform(x0 + 0.45, x1 - 0.45), random.uniform(z0 + 0.45, z1 - 0.45)
        k = 1 - max(abs(x - (x0 + x1) / 2) / 2, abs(z - (z0 + z1) / 2) / 1.5)
        out.append((x, TOP + random.uniform(0, 0.25 + 0.55 * max(0, k)), z, random.uniform(0.35, 0.95)))
    return heap("rubble", out, 9000)


def openings(name, wide, rows):
    """岩壁屋面的門窗：[(第幾層, 門, 窗)]。牆與釘在門上的木板各自算，所以用名字當亂數種子"""
    dice, out = random.Random(name), []
    n = max(2, round(wide / 3.6))
    step = wide / n
    for r in range(rows):
        doors, windows = [], []
        for i in range(n):
            c = -wide / 2 + (i + 0.5) * step + dice.uniform(-0.3, 0.3)
            if dice.random() < 0.62:
                doors.append((c - 0.6, 0.46, 0, 1.8))
                windows.append((c + 0.75, 0.34, 0.95, 1.6))
            else:
                windows += [(c - 0.55, 0.34, 0.95, 1.6), (c + 0.65, 0.34, 0.95, 1.6)]
        out.append((r, doors, windows))
    return out


#: 每往上一層退多少、一層多高
SETBACK, RISE = 0.55, 2.9


def terrace(name, wide, rows, place, tris):
    """岩壁上一層層鑿出來的屋面：封死的門與窗，一層比一層退"""
    stones = []
    for r, doors, windows in openings(name, wide, rows):
        back = -SETBACK * r
        for poly, top, bottom in face(wide, RISE, None, doors + windows, deep=0.34):
            stones.append(([Vector((p.x, p.y + r * RISE)) for p in poly], top * 0.6 + back, bottom + back))
        # 樓層之間一道挑出來的石簷
        x = -wide / 2
        while x < wide / 2 - 0.3:
            b = min(x + random.uniform(1.1, 2.1), wide / 2)
            stones.append((quad(x + 0.015, b - 0.015, (r + 1) * RISE - 0.2, (r + 1) * RISE + 0.04), 0.2 + back, -0.6 + back))
            x = b
    return raise_wall(name, stones, place, tris, 0.1)


#: 三面岩壁：(寬, 幾層, 擺在哪)
CLIFFS = {
    "back": (20, 4, at(0, TOP - 0.1, -6.4)),
    "sideL": (20, 3, at(-8.7, TOP - 0.1, 3.4, math.pi / 2)),
    "sideR": (20, 3, at(8.7, TOP - 0.1, 3.4, -math.pi / 2)),
}


def boards(owner):
    """封門的木料：門框、橫木，與交叉釘上去的板子。逃不出去的人把自己住過的地方也封了"""
    kit, dice = Timber("boards_" + owner), random.Random(owner)

    def nail(place, a, b, wide, thick, out, col=WOOD):
        p, q = (place @ Vector((x, -out, z)) for x, z in (a, b))
        up = place.to_3x3() @ Vector((-(b[1] - a[1]), 0, b[0] - a[0])).normalized()
        kit.plank(p, q, up, wide, thick, [c * dice.uniform(0.75, 1.1) for c in col], dice.uniform(0, 40), 6)

    def frame(place, c, half, y0, y1, out, door):
        for side in (-1, 1):
            nail(place, (c + side * half, y0), (c + side * half * 0.97, y1 + 0.04), 0.15, 0.12, out)
        nail(place, (c - half - 0.2, y1 + 0.08), (c + half + 0.2, y1 + 0.1), 0.18, 0.16, out + 0.02)
        for k in range(3 if door else 2):
            y = y0 + (y1 - y0) * (0.24 + 0.27 * k + dice.uniform(-0.04, 0.04))
            tilt = dice.uniform(-0.16, 0.16)
            nail(place, (c - half - 0.1, y - tilt), (c + half + 0.1, y + tilt), 0.17, 0.05, out + 0.08 + 0.02 * k, RUNG)

    if owner in CLIFFS:
        wide, rows, place = CLIFFS[owner]
        for r, doors, windows in openings(owner, wide, rows)[:2]:
            for hole, door in [(d, True) for d in doors] + [(w, False) for w in windows]:
                if door or dice.random() < 0.55:
                    c, half, y0, y1 = hole
                    frame(place, c, half, y0 + r * RISE, y1 + r * RISE, 0.02 - SETBACK * r, door)
        return kit.mesh()
    box, _, sides = HOUSES[owner]
    x0, x1, z0, z1 = box
    mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
    spots = {
        "south": at(mx, TOP - 0.12, z1, 0),
        "north": at(mx, TOP - 0.12, z0, math.pi),
        "east": at(x1, TOP - 0.12, mz, math.pi / 2),
        "west": at(x0, TOP - 0.12, mz, -math.pi / 2),
    }
    for side, opts in sides.items():
        if "door" in opts:
            c, half, y1 = opts["door"]
            frame(spots[side], c, half, 0.1, y1, 0.02, True)
    return kit.mesh()


def chimney():
    """高屋的煙囪，封著"""
    x, z, y = -5.5, -1.7, TOP + 2.3
    layers, parts = [(0.36, 0.3)] * 5 + [(0.45, 0.16)], []
    for i, (half, tall) in enumerate(layers):
        ob = rock(f"c{i}", [(quad(-half, half, -half, half), tall - 0.01, 0.0)], (0, 0, 0), 0.04, 500, 0.35)
        ob.location = (x, -z, y)
        ob.rotation_euler.z = random.uniform(-0.05, 0.05)
        parts.append(ob)
        y += tall
    return join("chimney", parts)


def hearth():
    """角落那處火的石圈"""
    out = [(6.9 + 0.5 * math.cos(a), TOP + 0.1, 8.6 + 0.5 * math.sin(a), 0.36) for a in (i * math.tau / 9 for i in range(9))]
    out += [(6.9 + 0.28 * math.cos(a), TOP + 0.16, 8.6 + 0.28 * math.sin(a), 0.32) for a in (i * math.tau / 5 for i in range(5))]
    return heap("hearth", out, 2200)


DOOR = lambda c, h=1.2: (c, 0.42, h)
WIN = lambda c, y=0.62: (c, 0.26, y, y + 0.5)
#: 四間屋子：(佔地, 牆高, 每一面的門窗)
HOUSES = {
    "houseL": (SW, LOW - 0.2, {"south": {"door": DOOR(-0.9, 1.0)}, "north": {"windows": [WIN(0.7, 0.5)]}, "east": {"windows": [WIN(0.2, 0.5)]}, "west": {"door": DOOR(0.4, 1.0)}}),
    "houseR": (NE, LOW - 0.2, {"south": {"door": DOOR(-1.0, 1.0)}, "north": {"windows": [WIN(-0.6, 0.5), WIN(0.8, 0.5)]}, "east": {"windows": [WIN(0, 0.5)]}, "west": {"door": DOOR(0.3, 1.0)}}),
    "tall": (NW, 2.3, {"south": {"door": DOOR(0.8, 1.6), "windows": [WIN(-0.8, 0.9)]}, "north": {"windows": [WIN(-0.9, 0.9), WIN(0.9, 0.9)]}, "east": {"door": DOOR(-0.3, 1.6)}, "west": {"windows": [WIN(0, 0.9)]}}),
    "ruin": (SE, 1.5, {"south": {"door": DOOR(0.7, 0.9)}}),
}
#: 走得上去的屋頂：(佔地, 上面有什麼)
ROOFTOPS = {"houseL": (SW, HOME), "houseR": (NE, STORE)}

PARTS = {
    "north": lambda: street("north", -8.7, 8.7, -6.4, -0.9, 74, 17000),
    "middle": lambda: street("middle", -8.7, 8.7, -0.9, 4.4, 72, 17000),
    "square": lambda: street("square", -8.7, 8.7, 4.4, 9.9, 74, 17000),
    "south": lambda: street("south", -8.7, 8.7, 9.9, 13, 30, 5000),
    # 走得上去的兩間矮屋：半埋在地裡，門只剩一截
    "houseL": lambda: house("houseL", *HOUSES["houseL"]),
    "houseR": lambda: house("houseR", *HOUSES["houseR"]),
    "roofL": lambda: slab_roof("roofL", SW, LOW),
    "roofR": lambda: slab_roof("roofR", NE, LOW),
    # 還立著的高屋，與前面塌掉的那間
    "tall": lambda: house("tall", *HOUSES["tall"], gable=1.05),
    "slates": lambda: slates("slates", NW, 2.3, 1.05),
    "chimney": chimney,
    "ruin": lambda: house("ruin", *HOUSES["ruin"], ruin=ruin, tris=2600),
    "rubble": rubble,
    "hearth": hearth,
    **{"boards_" + k: lambda k=k: boards(k) for k in (*CLIFFS, *HOUSES)},
    **{f"{k}_{o}": lambda o=o, k=k: fitted(o, k) for o in ROOFTOPS for k in KINDS},
    # 三面岩壁上的屋面
    "back": lambda: terrace("back", *CLIFFS["back"], 26000),
    "sideL": lambda: terrace("sideL", *CLIFFS["sideL"], 18000),
    "sideR": lambda: terrace("sideR", *CLIFFS["sideR"], 18000),
}

run(PARTS, sys.argv[sys.argv.index("--") + 1 :], "quarters.glb")
