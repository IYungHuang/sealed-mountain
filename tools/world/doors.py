"""從另一邊閂上的門：厚木板、鐵帶、石門框，門縫透著那一頭的光。哪個場地要，給位置與朝向就好。"""
import math
import random

import bpy
from mathutils import Matrix, Vector

from tackle import OAK, STEEL, STONE, Part, v

#: 門後的燈：顏色就是亮度
LAMP = (0.8, 0.34, 0.1)


def _stand(part, at, yaw):
    """門是朝 +z 做的，搬到牆上去。at：門檻正中央；yaw：繞著往上的軸轉（弧度）"""
    ob = part.mesh()
    ob.data.transform(Matrix.Translation(v(*at)) @ Matrix.Rotation(yaw, 4, "Z"))
    return ob


def shut(name, at, yaw, half=0.44, high=1.72):
    """門本身。中間一條橫閂的鐵座是空的：閂在另一邊"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = Part()
    k.name = name
    # 石門框與門楣
    for s in (-1, 1):
        y = 0
        while y < high - 0.05:
            tall = min(random.uniform(0.36, 0.55), high - y)
            deep = random.uniform(0.17, 0.23)
            k.lump((s * (half + 0.17), y + tall / 2, 0.02), (0.165, tall / 2 - 0.008, deep), STONE, 0.07, y * 7 + s, 18, 28, 6)
            y += tall
    k.lump((0, high + 0.17, 0.03), (half + 0.38, 0.175, 0.25), STONE, 0.06, 3.3, 20, 40, 6)
    k.lump((0, 0.02, 0.09), (half + 0.05, 0.055, 0.2), STONE, 0.06, 8.1, 12, 34, 6)
    # 五片厚木板，寬窄不一，縫裡漏光
    x = -half + 0.012
    for i, w in enumerate((0.18, 0.15, 0.2, 0.145, 0.16)):
        w *= (2 * half - 0.024) / 0.835
        c = [q * random.uniform(0.75, 1.1) for q in OAK]
        k.plank(v(x + w / 2, 0.095 + 0.01 * (i % 2), 0), v(x + w / 2, high - 0.015, 0), Vector((1, 0, 0)), w + (0.004 if i != 2 else -0.012), 0.075, c, i * 2.7, 16)
        x += w
    # 三道鐵帶，釘子一顆顆
    for y in (0.34, 0.92, 1.46):
        k.plank(v(-half + 0.04, y, 0.05), v(half - 0.05, y, 0.05), Vector((0, 0, 1)), 0.085, 0.022, STEEL, y, 10)
        for i in range(6):
            k.lump((-half + 0.12 + i * (2 * half - 0.24) / 5, y, 0.066), (0.02, 0.02, 0.016), STEEL, 0.1, i, 6, 9)
        k.log((-half + 0.03, y - 0.09, 0.04), (-half + 0.03, y + 0.09, 0.04), 0.032, STEEL, 9, 3, 0.05)
    # 這一面只有一個磨亮的拉環
    ring = [v(half - 0.2 + 0.075 * math.sin(a), 1.09 - 0.075 * math.cos(a), 0.085) for a in (i / 18 * math.tau for i in range(19))]
    k.tube(ring, 0.013, STEEL, 7, 0.05)
    k.lump((half - 0.2, 1.17, 0.06), (0.05, 0.065, 0.02), STEEL, 0.05, 2, 8, 12, 5)
    return _stand(k, at, yaw)


def leak(name, at, yaw, half=0.44, high=1.72):
    """門後的光：比門小一圈的一片，只從門檻、門頂與板縫露出來。門檻外面的石頭上另外有一灘"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = Part()
    k.name = name
    grid = [[v(x, y, -0.03) for x in (-half, half)] for y in (0.05, high)]
    k.patch(grid, lambda r, c, p: list(LAMP))
    return _stand(k, at, yaw)
