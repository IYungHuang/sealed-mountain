"""手劈木料、麻繩與鐵件的共用產生器：全部是帶頂點色的網格，輸出 GLB 與預覽圖。"""
import math

import bpy
from mathutils import Vector, noise

WOOD, RUNG, ROPE = (0.30, 0.19, 0.11), (0.36, 0.24, 0.14), (0.52, 0.41, 0.25)
IRON, PITCH = (0.10, 0.10, 0.12), (0.035, 0.025, 0.02)


class Timber:
    def __init__(self, name):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.name = name
        self.verts, self.faces, self.cols = [], [], []
        #: 布料才有：第幾個頂點 → 離邊多遠、離釘住的地方多遠，見 drape.measure
        self.marks = {}

    def tube(self, points, radius, col, seg=14, rough=0.12, ends=True):
        """沿折線長出一根不規則的圓木（或繩）"""
        base = len(self.verts)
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
                self.verts.append(p + o * r * (1 + rough * g + rough * 0.7 * groove))
                v = max(0, min(1, 0.62 + 0.55 * groove + 0.25 * g))
                self.cols.append([c * (0.45 + 0.75 * v) for c in col])
        for i in range(n - 1):
            for k in range(seg):
                a, b = base + i * seg + k, base + i * seg + (k + 1) % seg
                self.faces.append((a, b, b + seg, a + seg))
        if ends:
            for i, flip in ((0, True), (n - 1, False)):
                loop = [base + i * seg + k for k in range(seg)]
                self.faces.append(tuple(reversed(loop)) if flip else tuple(loop))

    def patch(self, grid, col, close=False, marks=None):
        """rows × cols 的點陣鋪成一張面；col(r, c, 位置) 給顏色；marks：布料每一點的量測值"""
        base, w = len(self.verts), len(grid[0])
        for r, row in enumerate(grid):
            for c, p in enumerate(row):
                if marks:
                    self.marks[len(self.verts)] = marks[r][c]
                self.verts.append(p)
                self.cols.append(col(r, c, p))
        for r in range(len(grid) - 1):
            for c in range(w if close else w - 1):
                d = (c + 1) % w
                a = base + r * w
                self.faces.append((a + c, a + d, a + w + d, a + w + c))

    def plank(self, a, b, up, wide, thick, col, seed=0.0, n=18):
        """a 到 b 的一片厚木板，up 是寬的方向；邊緣有劈痕，兩端參差"""
        along = (b - a).normalized()
        out = along.cross(up).normalized()
        ring = 20
        rows = []
        for i in range(n + 1):
            t = i / n
            row = []
            for k in range(ring):
                q = k / ring * math.tau
                # 圓角方形的斷面
                cx, cy = math.cos(q), math.sin(q)
                f = 1 / max(abs(cx) ** 6 + abs(cy) ** 6, 1e-6) ** (1 / 6)
                x, y = cx * f, cy * f
                edge = noise.noise(Vector((t * 5 + seed, x * 1.3, seed))) * 0.09
                cup = noise.noise(Vector((t * 2.2, x * 2.5 + seed, 3.1))) * 0.35
                ragged = noise.noise(Vector((x * 3 + seed, y, i))) * 0.035 if i in (0, n) else 0
                row.append(a.lerp(b, t) + along * ragged + up * (x * (1 + edge) * wide / 2)
                           + out * ((y + cup) * thick / 2))
            rows.append(row)

        def tone(r, c, p):
            g = noise.noise(Vector((p.dot(up) * 34, p.dot(along) * 1.6, seed)))
            h = noise.noise(Vector((p.dot(up) * 7, p.dot(along) * 2.4, seed + 9)))
            end = 0.62 if r in (0, n) else 1.0
            return [x * end * (0.62 + 0.42 * g + 0.3 * h) for x in col]
        self.patch(rows, tone, close=True)
        base = len(self.verts) - ring * (n + 1)
        self.faces.append(tuple(reversed(range(base, base + ring))))
        self.faces.append(tuple(range(base + n * ring, base + (n + 1) * ring)))

    def lash(self, at, radius, turns=3, tall=0.09, col=ROPE):
        """一圈圈綁在直木上的麻繩"""
        n = 16 * turns
        self.tube([at + Vector((math.cos(i / 16 * math.tau) * radius, math.sin(i / 16 * math.tau) * radius,
                               (i / n - 0.5) * tall)) for i in range(n + 1)], 0.014, col, seg=6, rough=0.2)

    def mesh(self):
        """放進場景裡的網格，頂點色就是木色"""
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.verts, [], self.faces)
        att = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(self.cols):
            att.data[i].color = (*[max(0, x) for x in c], 1)
        me.color_attributes.active_color = att
        if self.marks:
            # glTF 匯出會把 v 上下顛倒，先顛倒一次，讀到的就是公尺
            for i, name in enumerate(('Edge', 'Hang')):
                layer = me.uv_layers.new(name=name)
                for loop in me.loops:
                    u, v = self.marks.get(loop.vertex_index, ((9, 9), (0, 0)))[i]
                    layer.data[loop.index].uv = (u, 1 - v)
        for p in me.polygons:
            p.use_smooth = len(p.vertices) == 4
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        mat = bpy.data.materials.new('wood')
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Roughness'].default_value = 0.85
        vc = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Color'
        mat.node_tree.links.new(vc.outputs[0], bsdf.inputs['Base Color'])
        me.materials.append(mat)
        return ob

    def save(self, args, cam_at=(1.7, -3.2, 1.6), look=(0, 0.1, 1.05)):
        """args：輸出的 GLB 與可省略的預覽圖"""
        me = self.mesh().data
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
            cam.location = cam_at
            cam.rotation_euler = (Vector(look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
            sc.render.resolution_x, sc.render.resolution_y = 560, 640
            sc.render.filepath = args[1]
            bpy.ops.render.render(write_still=True)
