"""巨龍的兩張剪影：從頭上飛過的影子（展翼俯視）、水簾後面的側臉。都從模型算出來，不用畫的。

blender -b -P tools/world/dragon_shade.py -- <RedDragon 的 glb> <輸出資料夾>
dragon_wings.png：r 是擋住多少光。dragon_face.png：r 是輪廓，g 是臉上的明暗。頭都朝圖的上方／左方。
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

#: 翼：從身體多遠開始算、腕、肩（離地高, 前後）、收著時翼尖的位置
ROOT, WRIST, SHOULDER, TIP = (0.34, 0.5), (1.78, -0.78), (1.05, -0.42), (0.55, 0.55)
#: 展開之後翼尖從腕往外後方指的角度
SPREAD = 28


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def soar(p):
    """收著站立的姿勢 → 展翼飛行：翼先放平，再繞著腕像扇子一樣打開；頸子往前伸直"""
    x, y, z = p.T
    wing = ramp(*ROOT, abs(x)) * ramp(0.25, 0.4, z)
    out, back = z - SHOULDER[0], y
    w = np.array([WRIST[0] - SHOULDER[0], WRIST[1]])
    dx, dy = out - w[0], back - w[1]
    far, ang = np.hypot(dx, dy), np.degrees(np.arctan2(dy, dx))
    arm = np.degrees(np.arctan2(SHOULDER[1] - w[1], -w[0]))
    tip = np.degrees(np.arctan2(TIP[1] - w[1], TIP[0] - SHOULDER[0] - w[0]))
    k = np.clip((arm - ang) / (arm - tip), 0, 1.15)
    turned = np.radians(ang + k * (SPREAD - tip))
    nx, ny = w[0] + far * np.cos(turned), w[1] + far * np.sin(turned)
    q = p.copy()
    q[:, 0] = x * (1 - wing) + np.sign(x) * (0.3 + nx * 1.15) * wing
    q[:, 1] = y * (1 - wing) + ny * wing
    neck = ramp(-0.85, -1.15, y) * ramp(1.0, 1.25, z) * (1 - wing)
    q[:, 1] -= neck * (z - 1.0) * 0.95
    return q


def shoot(path, look, center, scale, side, shading):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = sc.render.resolution_y = side
    sc.render.film_transparent = True
    sc.display.shading.light = "STUDIO" if shading else "FLAT"
    sc.display.shading.color_type = "SINGLE"
    sc.display.shading.single_color = (1, 1, 1)
    sc.display.shading.show_cavity = shading
    sc.view_settings.view_transform = "Standard"
    cam = sc.camera
    cam.data.ortho_scale = scale
    d = Vector(look)
    cam.location = Vector(center) + d * 10
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path)
    px = np.array(im.pixels[:], "f4").reshape(side, side, 4)
    mask = px[..., 3]
    tone = px[..., :3].mean(-1)
    out = np.zeros_like(px)
    out[..., 0], out[..., 1], out[..., 3] = mask, np.clip((tone - 0.45) / 0.5, 0, 1) ** 1.4 * mask, 1
    im.pixels.foreach_set(out.ravel())
    im.save()


def main():
    src, folder = sys.argv[sys.argv.index("--") + 1 :]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply()
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    # 側臉：頭、角與半截頸子
    shoot(os.path.join(folder, "dragon_face.png"), (1, 0, 0), (0, -1.38, 1.5), 1.25, 1024, True)
    p = np.array([v.co for v in ob.data.vertices])
    ob.data.vertices.foreach_set("co", soar(p).ravel())
    ob.data.update()
    q = soar(p)
    print("SPAN", q.min(0).round(2), q.max(0).round(2))
    shoot(os.path.join(folder, "dragon_wings.png"), (0, 0, 1), (0, -0.1, 0), 6.9, 512, False)


main()
