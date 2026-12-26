"""第 11 層風井：木棧道、吊橋、絞盤台、繫繩柱、絞盤、四面井壁與井口。

blender -b --python-exit-code 1 -P tools/world/build_shaft.py -- <暫存資料夾> <零件名>
blender -b --python-exit-code 1 -P tools/world/build_shaft.py -- assets/models merge <暫存資料夾>
輸出 shaft.glb。尺寸要與 src/rules/arenas/shaft.ts 一致；頂點色見 stonework.py。
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import at, courses, run
from stonework import TOP, rock, write
from timber import IRON, ROPE, RUNG, WOOD, Timber

#: 規則裡的矩形，不能改
NORTH_W = (-8.0, 0.0, -7.0, -3.6)
NORTH_E = (0.0, 8.0, -7.0, -3.6)
SOUTH = (-8.0, 8.0, 5.0, 8.6)
EAST_N = (4.8, 8.0, -3.6, -1.6)
EAST_S = (4.8, 8.0, 2.6, 5.0)
STAGE = (4.8, 8.0, -1.6, 2.6)
WEST = (-8.0, -4.8, -3.6, 5.0)
BRIDGE = (-1.4, 1.4, -3.6, 5.0)
WEST_N = (-8.0, -4.8, -3.6, -1.4)
WEST_S = (-8.0, -4.8, 2.4, 5.0)
PLANK = (-7.6, -6.6, -1.4, 2.4)
STUB_N = (-1.4, 1.4, -3.6, -2.4)
GAP = (-6.6, -4.8, -1.4, 2.4)
WELL = (-4.8, 4.8, -3.6, 5.0)
POSTS = [(-2.6, 5.8), (2.6, 5.8), (-5.6, 4.2), (-5.6, -4.4), (2.6, -4.4), (5.6, 1.6)]
WINCHES = [("winchE", 7.2, 0.5), ("winchW", -7.2, 4.2)]
STAGE_Y = 1.5
WALL = 11.15
MOUTH = 17.4
DEEP = -13.5


def g(x, y, z):
    """遊戲座標 → Blender"""
    return Vector((x, -z, y))


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    ob = bpy.context.object
    ob.name = name
    return ob


def boards(t, rect, y=TOP, along="x"):
    """一塊棧道：踏面木板、底下橫樑。沿井的那一側不封死，落差才看得見"""
    x0, x1, z0, z1 = rect
    # up 是板寬的方向：要水平，踏面才是平的；寫成竖直會變成側立的圓木
    if along == "x":
        n = max(6, int(round((z1 - z0) / 0.30)))
        for i in range(n):
            z = z0 + (i + 0.5) * (z1 - z0) / n
            wobble = ((i * 13) % 5) * 0.003
            t.plank(g(x0 + 0.03, y + wobble, z), g(x1 - 0.03, y + wobble, z), Vector((0, 1, 0)), 0.28, 0.055, RUNG, seed=i * 0.37)
    else:
        n = max(6, int(round((x1 - x0) / 0.30)))
        for i in range(n):
            x = x0 + (i + 0.5) * (x1 - x0) / n
            wobble = ((i * 11) % 5) * 0.003
            t.plank(g(x, y + wobble, z0 + 0.03), g(x, y + wobble, z1 - 0.03), Vector((1, 0, 0)), 0.28, 0.055, RUNG, seed=i * 0.41)
    # 兩根縱樑托住踏面
    for k in (0.18, 0.82):
        if along == "x":
            z = z0 + (z1 - z0) * k
            t.tube([g(x0 + 0.08, y - 0.12, z), g(x1 - 0.08, y - 0.12, z)], 0.07, WOOD, seg=8, rough=0.1)
        else:
            x = x0 + (x1 - x0) * k
            t.tube([g(x, y - 0.12, z0 + 0.08), g(x, y - 0.12, z1 - 0.08)], 0.07, WOOD, seg=8, rough=0.1)


def braces(t, rect, y, wall_axis, wall_at):
    """斜撐從棧道打進岩壁，人的尺寸，帶楔子"""
    x0, x1, z0, z1 = rect
    if wall_axis == "x":
        xs = [x0 + 0.35, (x0 + x1) / 2, x1 - 0.35]
        z_deck = z0 + 0.2 if wall_at < z0 else z1 - 0.2
        for x in xs:
            t.tube([g(x, y - 0.08, z_deck), g(x, y - 1.15, wall_at)], 0.065, WOOD, seg=8, rough=0.12)
            t.tube([g(x, y - 1.15, wall_at), g(x, y - 1.15, wall_at + (0.18 if wall_at < z0 else -0.18))], 0.05, WOOD, seg=6)
    else:
        zs = [z0 + 0.35, (z0 + z1) / 2, z1 - 0.35]
        x_deck = x0 + 0.2 if wall_at < x0 else x1 - 0.2
        for z in zs:
            t.tube([g(x_deck, y - 0.08, z), g(wall_at, y - 1.15, z)], 0.065, WOOD, seg=8, rough=0.12)
            t.tube([g(wall_at, y - 1.15, z), g(wall_at + (0.18 if wall_at < x0 else -0.18), y - 1.15, z)], 0.05, WOOD, seg=6)


def deck_part(name, rect, y=TOP, along="x", wall=None):
    t = Timber(name)
    boards(t, rect, y, along)
    if wall:
        braces(t, rect, y, wall[0], wall[1])
    return t.mesh()


def lone_boards(name, rect, y=TOP, along="z"):
    t = Timber(name)
    boards(t, rect, y, along)
    return t.mesh()


def posts():
    t = Timber("posts")
    for i, (x, z) in enumerate(POSTS):
        t.tube([g(x, TOP - 0.02, z), g(x, TOP + 1.35, z)], lambda u: 0.09 - 0.015 * u, WOOD, seg=10, rough=0.14)
        t.lash(g(x, TOP + 1.18, z), 0.1, turns=4, tall=0.12)
        # 繫繩：垂到井沿，風來才看得出方向
        t.tube([g(x, TOP + 1.12, z), g(x + 0.04, TOP + 0.35, z + 0.55), g(x - 0.02, TOP - 0.4, z + 0.9)], 0.018, ROPE, seg=6, rough=0.2)
    return t.mesh()


def winch(name, x, z, y):
    """絞盤：木鼓、鐵軸、搖柄、垂進井裡的鉤索。檢修用的，不是裝飾齒輪"""
    t = Timber(name)
    t.tube([g(x - 0.48, y + 0.62, z), g(x + 0.48, y + 0.62, z)], 0.2, WOOD, seg=14, rough=0.1)
    t.tube([g(x, y + 0.62, z - 0.12), g(x, y + 0.62, z + 0.12)], 0.05, IRON, seg=8, rough=0.04)
    for dx in (-0.38, 0.38):
        t.tube([g(x + dx, y + 0.02, z), g(x + dx, y + 0.62, z)], 0.055, WOOD, seg=8)
        t.tube([g(x + dx, y + 0.02, z - 0.16), g(x + dx, y + 0.02, z + 0.16)], 0.04, WOOD, seg=6)
    t.tube([g(x + 0.48, y + 0.62, z), g(x + 0.72, y + 0.62, z)], 0.028, IRON, seg=6)
    t.tube([g(x + 0.72, y + 0.62, z), g(x + 0.72, y + 0.92, z + 0.16)], 0.026, IRON, seg=6)
    t.lash(g(x, y + 0.62, z), 0.21, turns=6, tall=0.32)
    t.tube([g(x, y + 0.42, z), g(x, y - 0.9, z + 0.18), g(x + 0.08, y - 1.8, z + 0.04)], 0.018, ROPE, seg=6, rough=0.18)
    return t.mesh()


def frame():
    """吊橋兩頭的門架與懸索：橋斷了，索還掛在架上"""
    t = Timber("frame")
    for z in (-3.45, 4.85):
        for x in (-1.55, 1.55):
            t.tube([g(x, TOP - 0.05, z), g(x, TOP + 2.4, z)], 0.09, WOOD, seg=10, rough=0.12)
        t.tube([g(-1.55, TOP + 2.35, z), g(1.55, TOP + 2.35, z)], 0.07, WOOD, seg=8)
        t.tube([g(-1.45, TOP + 2.2, z), g(0, TOP + 1.55, z), g(1.45, TOP + 2.2, z)], 0.02, ROPE, seg=6, rough=0.16)
    # 橋面兩側的扶索
    for x in (-1.28, 1.28):
        t.tube([g(x, TOP + 0.85, -3.4), g(x, TOP + 0.72, 0.7), g(x, TOP + 0.85, 4.8)], 0.018, ROPE, seg=6, rough=0.18)
        for z in (-3.4, 0.7, 4.8):
            t.tube([g(x, TOP + 0.02, z), g(x, TOP + 0.85, z)], 0.035, WOOD, seg=6)
    return t.mesh()


def fallen_west():
    """西側塌下去的那一段：板子斜插進井裡，窄板還連著兩頭"""
    x0, x1, z0, z1 = GAP
    t = Timber("fallenWest")
    n = 8
    for i in range(n):
        z = z0 + (i + 0.5) * (z1 - z0) / n
        drop = 0.4 + (i % 3) * 0.35
        t.plank(
            g(x0 + 0.1, TOP - drop, z),
            g(x1 - 0.05, TOP - drop - 1.4, z + 0.15),
            Vector((0, 1, 0)),
            0.24,
            0.06,
            WOOD,
            seed=i * 0.5,
        )
    t.tube([g(x0, TOP - 0.2, z0), g((x0 + x1) / 2, TOP - 2.2, (z0 + z1) / 2)], 0.06, WOOD, seg=8)
    return t.mesh()


def fallen_bridge():
    """吊橋中段斷開，兩截垂進井裡"""
    t = Timber("fallenBridge")
    for i, z in enumerate((-1.6, -0.4, 0.8, 2.0, 3.2)):
        sag = 1.1 + (i % 3) * 0.25
        t.plank(g(-1.3, TOP - sag, z), g(1.3, TOP - sag - 0.35, z + 0.1), Vector((0, 1, 0)), 0.26, 0.07, WOOD, seed=i)
    t.tube([g(-1.2, TOP + 0.1, 0.4), g(0, TOP - 2.4, 0.8), g(1.2, TOP - 0.2, 1.1)], 0.02, ROPE, seg=6)
    return t.mesh()


def collar(face):
    """井框：撐住井壁的一圈粗木，正好壓在兩節井壁的交接處"""
    t = Timber("collar" + face)
    turn = {"N": 0, "W": 1, "S": 2, "E": 3}[face]

    def put(along, out, up=0.0):
        x, z = along, -(WALL - out)
        for _ in range(turn):
            x, z = z, -x
        return g(x, MOUTH + up, z)

    flat = put(0, 1) - put(0, 0)
    side = WALL + 0.1
    for up, out, wide in ((0.0, 0.34, 0.62), (0.46, 0.22, 0.4), (-0.44, 0.24, 0.4)):
        t.plank(put(-side, out, up), put(side, out, up), flat, wide, 0.44, WOOD, seed=turn + up * 3, n=40)
    for k in range(-3, 4):
        x = k * 3.1 + 0.4 * math.sin(k * 5 + turn)
        t.tube([put(x, 0.3, 0.3), put(x + 0.04, 0.62, -0.2), put(x, 0.12, -1.7)], 0.13, WOOD, seg=8, rough=0.16)
    return t.mesh()


def ledges(face):
    """井壁上廢棄的舊棧板：兩根樑頭插在牆裡，上面剩一兩片板。位置與畫面共用 client/set/shaftLedges.json"""
    import json

    with open(os.path.join(os.path.dirname(__file__), "../../client/set/shaftLedges.json")) as f:
        spots = json.load(f)
    t = Timber("ledges" + face)
    for n, s in enumerate(spots):
        if s["wall"] != face:
            continue
        half, y, at = s["long"] / 2, s["y"], s["at"]

        def put(along, out, up=0.0, wall=s["wall"], at=at, y=y):
            """along：沿牆；out：離牆多遠"""
            far = WALL - out
            x, z = {"N": (at + along, -far), "W": (-far, at + along), "E": (far, at + along)}[wall]
            return g(x, y + up, z)

        flat = Vector((0, 1, 0)) if s["wall"] == "N" else Vector((1, 0, 0))
        for k in (-0.72, 0.68):
            t.tube([put(half * k, -0.4, -0.11), put(half * k + 0.03, 0.95, -0.13)], 0.075, WOOD, seg=8, rough=0.16)
            t.tube([put(half * k, 0.0, -0.75), put(half * k, 0.62, -0.17)], 0.045, WOOD, seg=6, rough=0.14)
        t.plank(put(-half, 0.55), put(half, 0.57), flat, 0.27, 0.055, WOOD, seed=n * 0.7)
        # 外側那片斷了一截，或只剩一頭還架著
        end = half * (0.25 + 0.3 * (n % 3))
        t.plank(put(-half * 0.95, 0.84), put(end, 0.85, -0.05 * (n % 2)), flat, 0.25, 0.05, WOOD, seed=n * 0.9 + 3)
    return t.mesh()


#: 北牆的大破口：水從上面掉下來，後面是塔外的霧。中心 x、半寬、底、頂；與 client/set/curtain.js 的 BREACH 一致
BREACH = (-5.7, 3.7, -0.3, 13.2)


def torn(y):
    """破口在這個高度有多寬（半寬）：震開的，兩側參差，越往上越收"""
    _, half, low, top = BREACH
    if not low < y < top:
        return 0
    k = (y - low) / (top - low)
    # 每一層石頭斷在不同的地方
    bite = random.uniform(-0.55, 0.35)
    return max(0.5, half * (1 - max(0, (k - 0.5) / 0.5) ** 2) ** 0.5 + 0.5 * math.sin(y * 0.9 + 0.6) + bite)


def shaft_wall(name, x0, x1, place, hole=None):
    """井壁又高又寬，體素比大廳粗一點，不然重網格要跑好幾分鐘"""
    ob = rock(name, courses(x0, x1, MOUTH - DEEP, hole), (0, 0, 0), 0.22, 7000, 0.85)
    up = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    ob.data.transform(up)
    ob.data.flip_normals()
    ob.data.transform(place)
    ob.location = (0, 0, 0)
    ob.data.update()
    return ob


def mouth():
    """井口石圈：天光從這裡灌下來"""
    from masonry import floor

    # 四面井口的石唇，中間留空
    parts = []
    lip = 0.55
    rings = [
        ("mN", -WALL - 0.4, WALL + 0.4, -WALL - 0.4, -WALL + lip),
        ("mS", -WALL - 0.4, WALL + 0.4, WALL - lip, WALL + 0.4),
        ("mW", -WALL - 0.4, -WALL + lip, -WALL + lip, WALL - lip),
        ("mE", WALL - lip, WALL + 0.4, -WALL + lip, WALL - lip),
    ]
    for name, x0, x1, z0, z1 in rings:
        parts.append(floor(name, x0, x1, z0, z1, 2500, MOUTH, 0.45))
    return join("mouth", parts)


PARTS = {
    "northW": lambda: deck_part("northW", NORTH_W, TOP, "x", ("z", -WALL + 0.15)),
    "northE": lambda: deck_part("northE", NORTH_E, TOP, "x", ("z", -WALL + 0.15)),
    "south": lambda: deck_part("south", SOUTH, TOP, "x", ("z", WALL - 0.15)),
    "eastN": lambda: deck_part("eastN", EAST_N, TOP, "z", ("x", WALL - 0.15)),
    "eastS": lambda: deck_part("eastS", EAST_S, TOP, "z", ("x", WALL - 0.15)),
    "stage": lambda: deck_part("stage", STAGE, TOP + STAGE_Y, "z", ("x", WALL - 0.15)),
    "west": lambda: deck_part("west", WEST, TOP, "z", ("x", -WALL + 0.15)),
    "bridge": lambda: lone_boards("bridge", BRIDGE, TOP, "z"),
    "westN": lambda: deck_part("westN", WEST_N, TOP, "z", ("x", -WALL + 0.15)),
    "westS": lambda: deck_part("westS", WEST_S, TOP, "z", ("x", -WALL + 0.15)),
    "plank": lambda: lone_boards("plank", PLANK, TOP, "z"),
    "stubN": lambda: lone_boards("stubN", STUB_N, TOP, "z"),
    "posts": posts,
    "winchE": lambda: winch("winchE", 7.2, 0.5, TOP + STAGE_Y),
    "winchW": lambda: winch("winchW", -7.2, 4.2, TOP),
    "frame": frame,
    "fallenWest": fallen_west,
    "fallenBridge": fallen_bridge,
    "collarN": lambda: collar("N"),
    "collarE": lambda: collar("E"),
    "collarS": lambda: collar("S"),
    "collarW": lambda: collar("W"),
    "ledgesN": lambda: ledges("N"),
    "ledgesE": lambda: ledges("E"),
    "ledgesW": lambda: ledges("W"),
    "wallN": lambda: shaft_wall("wallN", -WALL - 0.3 - BREACH[0], WALL + 0.3 - BREACH[0], at(BREACH[0], DEEP, -WALL), lambda h: torn(h + DEEP)),
    "wallS": lambda: shaft_wall("wallS", -WALL - 0.3, WALL + 0.3, at(0, DEEP, WALL, math.pi)),
    "wallW": lambda: shaft_wall("wallW", -WALL - 0.3, WALL + 0.3, at(-WALL, DEEP, 0, math.pi / 2)),
    "wallE": lambda: shaft_wall("wallE", -WALL - 0.3, WALL + 0.3, at(WALL, DEEP, 0, -math.pi / 2)),
    "mouth": mouth,
}

if __name__ == "__main__":
    run(PARTS, sys.argv[sys.argv.index("--") + 1 :], "shaft.glb")
