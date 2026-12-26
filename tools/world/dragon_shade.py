"""巨龍的兩張剪影：從頭上飛過的影子（展翼俯視）、水簾後面的側臉。都從模型算出來，不用畫的。

blender -b -P tools/world/dragon_shade.py -- face <RedDragon 的 glb> <輸出資料夾>
blender -b -P tools/world/dragon_shade.py -- wings <FlyingRedDragon 的 glb> <輸出資料夾>
dragon_wings.png：r 是擋住多少光。dragon_face.png：r 是輪廓，g 是臉上的明暗。頭都朝圖的上方／左方。
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

#: 翼從身體多遠開始算；肩的位置（前後, 高）
ROOT, SHOULDER = (0.36, 0.72), (-0.42, 0.1)
#: 滑翔時翼面往前放平幾度、翼展拉寬多少、翼面前後加寬多少
LEVEL, REACH, CHORD = 62, 1.12, 1.3


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def glide(p):
    """揚翼的姿勢 → 滑翔：翼膜本來立著，從正上方看只剩一條線；繞著肩把整面翼放平"""
    x, y, z = p.T
    wing = ramp(*ROOT, abs(x)) * ramp(-0.05, 0.2, z + 0.5 * ramp(0.8, 1.2, abs(x)))
    a = np.radians(LEVEL) * wing
    dy, dz = y - SHOULDER[0], z - SHOULDER[1]
    q = p.copy()
    q[:, 0] = x * (1 + (REACH - 1) * wing)
    q[:, 1] = SHOULDER[0] + (dy * np.cos(a) - dz * np.sin(a)) * (1 + (CHORD - 1) * wing)
    q[:, 2] = SHOULDER[1] + dy * np.sin(a) + dz * np.cos(a)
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


def load(src):
    """清空場景，放進一隻，攝影機架好"""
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
    return ob


def face(src, folder):
    """側臉：頭、角與半截頸子"""
    load(src)
    shoot(os.path.join(folder, "dragon_face.png"), (1, 0, 0), (0, -1.38, 1.5), 1.25, 1024, True)


def wings(src, folder):
    ob = load(src)
    p = np.array([v.co for v in ob.data.vertices])
    p -= (p.min(0) + p.max(0)) / 2
    q = glide(p)
    ob.data.vertices.foreach_set("co", q.ravel())
    ob.data.update()
    lo, hi = q.min(0), q.max(0)
    print("SPAN", (hi - lo).round(2))
    # 翼展佔圖寬九成
    shoot(os.path.join(folder, "dragon_wings.png"), (0, 0, 1), (0, (lo[1] + hi[1]) / 2, 0), (hi[0] - lo[0]) / 0.9, 512, False)


def main():
    kind, src, folder = sys.argv[sys.argv.index("--") + 1 :]
    {"face": face, "wings": wings}[kind](src, folder)


main()
