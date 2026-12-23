"""石像守衛的骨架與動作。來源模型是一整塊沒有骨架的網格，關節剛好落在岩塊的縫裡。

用法：blender -b --factory-startup -P tools/rigging/rig_sentinel.py -- <stone-golem.glb> <輸出.glb> [預覽資料夾]
座標：身高正規化成 2，正面朝 -Y，+X 是它的左手。動作的時間點要和 core.js 的 bossPose 一致。
"""
import math
import os
import sys

import bpy
from mathutils import Euler, Quaternion, Vector

FPS = 30
CONTACT = 0.267  # 揮擊接觸的時間（秒）

# 名稱: (頭, 尾, 父)；L 會自動鏡射出 R
MID = {
    "Hips": ((0, 0.02, 0.86), (0, 0.02, 1.06), None),
    "Spine": ((0, 0.02, 1.06), (0, 0.04, 1.24), "Hips"),
    "Chest": ((0, 0.04, 1.24), (0, 0.06, 1.66), "Spine"),
    "Head": ((0, -0.12, 1.66), (0, -0.30, 1.92), "Chest"),
}
SIDE = {
    "UpperArm": ((0.47, 0.06, 1.62), (0.73, 0.06, 1.17), "Chest"),
    "LowerArm": ((0.73, 0.06, 1.17), (0.83, -0.02, 0.76), "UpperArm"),
    "Hand": ((0.83, -0.02, 0.76), (0.80, -0.08, 0.42), "LowerArm"),
    "UpperLeg": ((0.26, 0.0, 0.80), (0.31, -0.02, 0.46), "Hips"),
    "LowerLeg": ((0.31, -0.02, 0.46), (0.33, 0.0, 0.14), "UpperLeg"),
    "Foot": ((0.33, 0.0, 0.14), (0.36, -0.2, 0.04), "LowerLeg"),
}


def mirror(p):
    return (-p[0], p[1], p[2])


def bones():
    out = dict(MID)
    for name, (a, b, parent) in SIDE.items():
        for s, f in (("Left", tuple), ("Right", mirror)):
            up = s + parent if parent in SIDE else parent
            out[s + name] = (f(a), f(b), up)
    return out


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=path)
    mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    lo = [min(v.co[i] for v in mesh.data.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in mesh.data.vertices) for i in range(3)]
    k = 2.0 / (hi[2] - lo[2])
    for v in mesh.data.vertices:
        v.co = Vector(
            ((v.co.x - (lo[0] + hi[0]) / 2) * k, (v.co.y - (lo[1] + hi[1]) / 2) * k, (v.co.z - lo[2]) * k)
        )
    mesh.name = "sentinel"
    return mesh


def armature():
    data = bpy.data.armatures.new("sentinel_Armature")
    arm = bpy.data.objects.new("sentinel_Armature", data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (a, b, parent) in bones().items():
        e = data.edit_bones.new(name)
        e.head, e.tail = a, b
        if parent:
            e.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def step(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def weigh(p):
    """依岩縫的位置分骨頭。石頭不會軟：每塊只跟一根，縫的兩側各留一點過渡"""
    side = "Left" if p.x > 0 else "Right"
    x, z = abs(p.x), p.z
    # 手臂與身體的分界：上半沿著肩甲內緣，下半沿著上臂內側
    edge = 0.40 + 0.05 * step(1.75, 1.45, z) if z > 1.35 else 0.45 + 0.09 * step(1.35, 1.15, z)
    arm = step(edge - 0.03, edge + 0.03, x) if z > 0.36 else 0.0
    if z < 0.80:
        arm = 1.0 if x > 0.545 and z > 0.37 else 0.0
    w = {}
    if arm > 0:
        low = step(1.20, 1.13, z)
        hand = step(0.79, 0.73, z)
        w[side + "UpperArm"] = arm * (1 - low)
        w[side + "LowerArm"] = arm * low * (1 - hand)
        w[side + "Hand"] = arm * low * hand
    body = 1 - arm
    if body > 0:
        head = step(1.52, 1.58, z) * step(-0.10, -0.18, p.y) * step(0.24, 0.17, x)
        chest = step(1.12, 1.20, z)
        spine = step(0.98, 1.05, z) * (1 - chest)
        hips = (1 - step(0.98, 1.05, z)) * (1 - chest)
        # 腰前那塊護板跟著骨盆，兩側才是腿
        leg = step(0.86, 0.76, z) * step(0.08, 0.13, x)
        knee = step(0.50, 0.44, z)
        foot = step(0.16, 0.11, z)
        w["Head"] = body * head
        w["Chest"] = body * chest * (1 - head)
        w["Spine"] = body * spine
        w["Hips"] = body * hips * (1 - leg)
        w[side + "UpperLeg"] = body * hips * leg * (1 - knee)
        w[side + "LowerLeg"] = body * hips * leg * knee * (1 - foot)
        w[side + "Foot"] = body * hips * leg * knee * foot
    return w


def bind(mesh, arm):
    groups = {b.name: mesh.vertex_groups.new(name=b.name) for b in arm.data.bones}
    for v in mesh.data.vertices:
        w = {k: x for k, x in weigh(v.co).items() if x > 0.01}
        total = sum(w.values())
        for k, x in w.items():
            groups[k].add([v.index], x / total, "REPLACE")
    mesh.parent = arm
    mesh.modifiers.new("Armature", "ARMATURE").object = arm


def both(**kw):
    """左右對稱：俯仰相同，偏轉與側傾相反"""
    out = {}
    for k, (x, y, z) in kw.items():
        out["Left" + k] = (x, y, z)
        out["Right" + k] = (x, -y, -z)
    return out


def one(side, **kw):
    s = 1 if side == "Left" else -1
    return {side + k: (x, y * s, z * s) for k, (x, y, z) in kw.items()}


REST = both(UpperArm=(-8, -5, 0), LowerArm=(-16, 0, 0), Hand=(-10, 0, 0))
BREATH = {
    "Chest": (3, 0, 0),
    "Head": (-4, 0, 0),
    **both(UpperArm=(-11, -8, 0), LowerArm=(-19, 0, 0), Hand=(-12, 0, 0)),
}


def hook_up(side):
    """單手掄起：重心壓到同一側，拳頭舉過頭頂"""
    s = 1 if side == "Left" else -1
    other = "Right" if side == "Left" else "Left"
    return {
        "Hips": (-3, 0, 12 * s),
        "Spine": (-8, 6 * s, 14 * s),
        "Chest": (-12, 8 * s, 20 * s),
        "Head": (8, 0, -26 * s),
        **one(side, UpperArm=(-128, -26, 0), LowerArm=(-58, 0, 0), Hand=(-20, 0, 0)),
        **one(other, UpperArm=(-34, -10, 0), LowerArm=(-46, 0, 0), Hand=(-14, 0, 0)),
    }


def hook_down(side):
    s = 1 if side == "Left" else -1
    other = "Right" if side == "Left" else "Left"
    return {
        "Hips": (10, 0, -10 * s),
        "Spine": (16, -6 * s, -14 * s),
        "Chest": (22, -8 * s, -20 * s),
        "Head": (-20, 0, 14 * s),
        **one(side, UpperArm=(-106, 0, -30), LowerArm=(-8, 0, 0), Hand=(-6, 0, 0)),
        **one(other, UpperArm=(16, -16, 0), LowerArm=(-40, 0, 0), Hand=(-12, 0, 0)),
    }


SMASH_UP = {
    "Hips": (-6, 0, 0),
    "Spine": (-12, 0, 0),
    "Chest": (-16, 0, 0),
    "Head": (16, 0, 0),
    **both(UpperArm=(-158, 22, 0), LowerArm=(-46, 0, 0), Hand=(-16, 0, 0)),
}
SMASH_DOWN = {
    "Hips": (14, 0, 0),
    "Spine": (20, 0, 0),
    "Chest": (26, 0, 0),
    "Head": (-34, 0, 0),
    **both(UpperArm=(-78, 0, -20), LowerArm=(-6, 0, 0), Hand=(-4, 0, 0)),
}
HURT = {
    "Hips": (-4, 0, 0),
    "Spine": (-12, 4, -6),
    "Chest": (-18, 6, -10),
    "Head": (-14, 0, 10),
    **both(UpperArm=(20, -18, 0), LowerArm=(-34, 0, 0), Hand=(-10, 0, 0)),
}
BUCKLE = {
    "Hips": (10, 0, 0),
    "Spine": (18, 5, 0),
    "Chest": (24, 6, 4),
    "Head": (26, 0, 8),
    **both(UpperArm=(-26, -4, 0), LowerArm=(-20, 0, 0), Hand=(-16, 0, 0)),
}


def clips():
    out = {
        "Idle": [(0, REST), (1.1, BREATH), (2.2, REST)],
        "Hit": [(0, REST), (0.13, HURT), (0.27, HURT), (0.6, REST)],
        "Fall": [(0, HURT), (0.35, HURT), (0.9, BUCKLE), (1.4, BUCKLE)],
    }
    poses = {
        "": (SMASH_UP, SMASH_DOWN),
        "L": (hook_up("Left"), hook_down("Left")),
        "R": (hook_up("Right"), hook_down("Right")),
    }
    for tag, (up, down) in poses.items():
        out["Windup" + tag] = [(0.033, REST), (0.32, up), (0.45, up), (0.733, up)]
        # 接觸後往下沉一點再起身，才有重量
        out["Strike" + tag] = [(0.033, up), (0.1, up), (CONTACT, down), (0.38, down), (0.667, REST)]
    return out


def pose(arm, rot, frame):
    """rot 是相對父骨頭、以全身座標軸表示的角度：x 俯仰、y 側傾、z 偏轉"""
    for pb in arm.pose.bones:
        rest = pb.bone.matrix_local.to_quaternion()
        q = Euler([math.radians(a) for a in rot.get(pb.name, (0, 0, 0))]).to_quaternion()
        pb.rotation_mode = "QUATERNION"
        now = rest.inverted() @ q @ rest
        if frame is None:
            pb.rotation_quaternion = now
            continue
        if now.dot(pb.rotation_quaternion) < 0:
            now = Quaternion([-c for c in now])
        pb.rotation_quaternion = now
        pb.keyframe_insert("rotation_quaternion", frame=frame)


def bake(arm):
    arm.animation_data_create()
    for name, keys in clips().items():
        act = bpy.data.actions.new(name)
        arm.animation_data.action = act
        for t, rot in keys:
            pose(arm, rot, t * FPS)
        arm.animation_data.action = None
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, act).name = name


def preview(arm, mesh, folder):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.color_type = "TEXTURE"
    sc.render.resolution_x = sc.render.resolution_y = 420
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 3.6
    shots = {
        "rest": REST,
        "smash_up": SMASH_UP,
        "smash_down": SMASH_DOWN,
        "hook_up": hook_up("Right"),
        "hook_down": hook_down("Right"),
        "hurt": HURT,
        "buckle": BUCKLE,
    }
    for name, rot in shots.items():
        pose(arm, rot, None)
        for tag, a in (("f", 25), ("s", 80)):
            r = math.radians(a)
            cam.location = Vector((math.sin(r) * 8, -math.cos(r) * 8, 1.3))
            cam.rotation_euler = (math.pi / 2, 0, r)
            sc.render.filepath = os.path.join(folder, f"{name}_{tag}.png")
            bpy.ops.render.render(write_still=True)
    pose(arm, {}, None)


def main():
    src, out, *rest = sys.argv[sys.argv.index("--") + 1 :]
    mesh = load(src)
    arm = armature()
    bind(mesh, arm)
    if rest:
        preview(arm, mesh, rest[0])
    bake(arm)
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True, export_animations=True,
                              export_animation_mode="NLA_TRACKS")
    print("OK", out, os.path.getsize(out))


main()
