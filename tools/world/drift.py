"""鑿在岩盤裡的一條路：好幾段房間接在一起，各有自己的高低。每一段都有地、岩壁、頂板與坑木。

新的一段路＝一份 Drifts（尺寸、牆高、地面高度、岩壁清單）加上自己的坑木；見 build_passage.py、build_dimming.py。
"""
import math
import os
import random

import bpy
from mathutils import Vector

from hewn import ground, hewn, join, roof, stand
from masonry import at, quad
from stonework import TOP
from timber import Timber

HALF = math.pi / 2
LIME = (0.62, 0.59, 0.5)
WOOD = (0.15, 0.115, 0.085)


def ease(a, b, v):
    return max(0, min(1, (v - a) / (b - a)))


#: 岩壁：(寬, 高, 牆腳高, 中心 x, z, 朝哪)
def WX(x, z0, z1, face, high, base=0.0):
    return (abs(z1 - z0), high, base, x, (z0 + z1) / 2, HALF * face)


def WZ(z, x0, x1, face, high, base=0.0):
    return (abs(x1 - x0), high, base, (x0 + x1) / 2, z, 0 if face > 0 else math.pi)


class Drifts:
    """rooms：{名字: (x0, x1, z0, z1)}；high：牆高；level：{名字: (x, z) → 地面高度}；walls：{名字: [WX/WZ…]}"""

    def __init__(self, rooms, high, level, walls, fine=(), backed=False):
        self.rooms, self.high, self.level, self.walls = rooms, high, level, walls
        #: 岩壁後面墊一片，石塊之間的空隙看到的是石頭
        self.backed = backed
        #: 地面要多細：大房間不寫也夠
        self.fine = dict(fine)

    def settle(self, ob, room):
        """在平地上砌好，再照這一段的坡度抬上去"""
        level = self.level[room]
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for v in ob.data.vertices:
            v.co.z += level(v.co.x, -v.co.y) - TOP
        ob.data.update()
        ob.select_set(False)
        return ob

    def faces(self, room, holes=None):
        """這一段的岩壁；holes(x, z, 石塊) 說哪幾塊石頭要拿掉（門洞）"""
        parts = []
        for i, (wide, high, base, x, z, yaw) in enumerate(self.walls[room]):
            stones = hewn(wide, high)
            if holes:
                stones = [s for s in stones if not holes(x, z, sum(p.x for p in s[0]) / len(s[0]), sum(p.y for p in s[0]) / len(s[0]))]
            parts.append(stand(f"w{i}", stones, at(x, TOP - 0.12 + base, z, yaw), max(260, int(95 * wide * high)), 0.1 if high < 6 else 0.13))
            if self.backed:
                # 走路時貼著牆看：掉了石塊的地方只壓暗，不塗成黑洞
                for c in parts[-1].data.color_attributes["Color"].data:
                    r, g, b, a = c.color
                    c.color = (r, g, min(b, 0.24), a)
                # 自成一塊才會照自己的邊緣上色；跟石塊一起雕會被當成石縫塗黑
                # 一段一段跟著 hewn 的外傾走，凹進去的地方才不會越高越深
                rows = [high * n / 6 for n in range(7)]
                back = [(quad(-wide / 2, wide / 2, lo, hi), ((lo + hi) / 2 / high) ** 2 * 0.45 - 0.06, -0.6) for lo, hi in zip(rows, rows[1:])]
                # 不動用石塊的亂數，加不加墊片石塊都排得一樣
                kept = random.getstate()
                parts.append(stand(f"b{i}", back, at(x, TOP - 0.12 + base, z, yaw), max(80, int(14 * wide * high)), 0.13))
                random.setstate(kept)
                for c in parts[-1].data.color_attributes["Color"].data:
                    c.color = (0.85, 0.6, 0, 1)
        return parts

    def lid(self, room):
        x0, x1, z0, z1 = self.rooms[room]
        area = (x1 - x0 + 0.8) * (z1 - z0)
        return roof("roof", x0 - 0.4, x1 + 0.4, z0, z1, TOP + self.high[room] - 0.12, max(6, int(area * 0.5)), int(area * 42))

    def rock(self, room, parts):
        return self.settle(join("rock_" + room, parts), room)

    def floor(self, room):
        x0, x1, z0, z1 = self.rooms[room]
        if room in self.fine:
            return self.settle(ground("floor_" + room, x0, x1, z0, z1, *self.fine[room]), room)
        area = (x1 - x0) * (z1 - z0)
        # 往牆底下多鋪一點，牆腳才不會漏縫
        return self.settle(ground("floor_" + room, x0 - 0.25, x1 + 0.25, z0 - 0.05, z1 + 0.05, max(8, int(area * 0.62)), int(area * 95)), room)


class Shoring(Timber):
    """坑木：立柱、橫樑、斜撐、楔子、頂板"""

    def __init__(self, name, level, seed):
        super().__init__(name)
        self.level, self.dice = level, random.Random(seed)

    def p(self, x, y, z):
        return Vector((x, -z, y + self.level(x, z)))

    def tone(self, k=1.0):
        s = k * self.dice.uniform(0.72, 1.05)
        return [c * s for c in WOOD]

    def log(self, a, b, r, k=1.0):
        a, b = self.p(*a), self.p(*b)
        self.tube([a.lerp(b, i / 9) for i in range(10)], lambda t: r * (1.07 - 0.14 * t), self.tone(k), 12, 0.16)

    def board(self, a, b, wide, thick, up=(0, 1, 0), k=1.0):
        d = self.dice
        self.plank(self.p(*a), self.p(*b), Vector((up[0], -up[2], up[1])).normalized(), wide, thick, self.tone(k), d.random() * 50, 9)

    def wedge(self, x, y, z, sx, sz):
        self.board((x - sx, y, z - sz), (x + sx, y, z + sz), 0.09, 0.05, (0, 1, 0), 1.3)

    def frame(self, x, z, half, high, along="x", brace=0):
        """一組門形坑木；brace：哪一側加斜撐，從柱子上半頂到橫樑，人走得過去"""
        d = self.dice
        P = (lambda u, y, w=0.0: (x + u, y, z + w)) if along == "x" else (lambda u, y, w=0.0: (x + w, y, z + u))
        for s in (-1, 1):
            lean = d.uniform(0.02, 0.1)
            self.log(P(s * half, -0.12), P(s * (half - lean), high), 0.125)
            self.wedge(*P(s * (half - lean), high + 0.03), 0.12 if along == "x" else 0.05, 0.05 if along == "x" else 0.12)
        sag = d.uniform(-0.05, 0.03)
        self.log(P(-half - 0.22, high + 0.14), P(half + 0.22, high + 0.14 + sag), 0.14)
        if brace:
            a, b = P(brace * (half - 0.04), high - 1.0, 0.1), P(brace * half * 0.56, high + 0.04, 0.06)
            self.log(a, b, 0.085, 0.9)
            self.wedge(*P(brace * half * 0.56, high + 0.06, 0.06), 0.1 if along == "x" else 0.05, 0.05 if along == "x" else 0.1)

    def lagging(self, x0, x1, z0, z1, y, count, along="z"):
        """架在橫樑上的頂板，有幾片掉了"""
        d = self.dice
        for i in range(count):
            if d.random() < 0.22:
                continue
            t = (i + 0.5) / count
            if along == "z":
                x = x0 + (x1 - x0) * t
                self.board((x, y, z0 + d.uniform(-0.2, 0.1)), (x + d.uniform(-0.05, 0.05), y + d.uniform(-0.02, 0.03), z1 + d.uniform(-0.1, 0.2)), (x1 - x0) / count * 0.86, 0.045, (1, 0, 0), 0.85)
            else:
                z = z0 + (z1 - z0) * t
                self.board((x0 + d.uniform(-0.2, 0.1), y, z), (x1 + d.uniform(-0.1, 0.2), y + d.uniform(-0.02, 0.03), z + d.uniform(-0.05, 0.05)), (z1 - z0) / count * 0.86, 0.045, (0, 0, 1), 0.85)

    def done(self):
        ob = self.mesh()
        ob.name = ob.data.name = self.name
        return ob


def ray(ob, origin, way):
    ok, p, n, _ = ob.ray_cast(origin, way)
    return (p, n) if ok else None


def chalk(folder, level, marks, draw, seed=31):
    """石灰記號要貼著做好的岩壁畫，所以讀已經算好的零件。
    marks：(哪一段, 射線起點 x, 高, z, 牆在哪個方向, 往哪一側, 其餘交給 draw)；draw(stroke, 其餘) 決定畫什麼"""
    kit, dice = Timber("lime"), random.Random(seed)
    for room, x, high, z, (dx, dz), way, *more in marks:
        bpy.ops.import_scene.gltf(filepath=os.path.join(folder, f"rock_{room}.glb"))
        ob = next(o for o in bpy.context.selected_objects if o.type == "MESH")
        bpy.context.view_layer.update()
        inv = ob.matrix_world.inverted()
        out = Vector((dx, -dz, 0))
        side = Vector((0, 0, 1)).cross(out) * -way
        base = Vector((x, -z, level[room](x, z) + high))

        def stroke(a, b, w, n=16):
            spine = []
            for i in range(n):
                t = i / (n - 1)
                q = base + side * (a[0] + (b[0] - a[0]) * t) + Vector((0, 0, a[1] + (b[1] - a[1]) * t))
                hit = ray(ob, inv @ q, inv.to_3x3() @ out)
                if hit:
                    spine.append(ob.matrix_world @ hit[0] - out * 0.018)
            if len(spine) < 4:
                return
            d = (spine[-1] - spine[0]).normalized()
            across = d.cross(out).normalized()
            rows = [
                [p + across * (s * w * dice.uniform(0.7, 1.1) * (0.35 if i in (0, len(spine) - 1) else 1)) for s in (-1, -0.3, 0.3, 1)]
                for i, p in enumerate(spine)
            ]
            # 石灰乾擦在粗石上，濃淡不勻
            tone = lambda r, c, p: [v * k for k in (dice.uniform(0.55, 1.05) * (0.7 if c in (0, 3) else 1),) for v in LIME]  # noqa: E731
            kit.patch(rows, tone)
            kit.patch([r[::-1] for r in rows], tone)

        draw(stroke, *more)
        bpy.data.objects.remove(ob)
    ob = kit.mesh()
    ob.name = ob.data.name = "lime"
    return ob
