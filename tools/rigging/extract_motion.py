"""從 Mixamo 式骨名的 FBX 取出關節軌跡與轉動，存成與我們骨架無關的表。套用由 captured.py 負責。

用法：blender -b -P tools/rigging/extract_motion.py -- <來源.fbx> <輸出.json> [面向修正角度]
一次取很多支：… -- --many <來源資料夾> <輸出資料夾> <片名=輸出名> …
原始動捕檔不放進版控；輸出是套到我們骨架上的衍生資料。
座標：+X = 角色左手、-Y = 正面、+Z = 上（公尺）。turn 是相對站直 T 字姿勢的轉動（四元數 w,x,y,z）。
shaft 是掌心裡那根柄的方向（由小指往食指，手指握起來時量），沒有手指骨頭的來源不寫。
"""
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

SIDES = ("Left", "Right")
JOINTS = ["Hips", "Neck", "Head"] + [s + n for s in SIDES for n in ("UpLeg", "Leg", "Foot", "ToeBase", "Arm", "ForeArm", "Hand")]
TURNS = ["Hips", "Spine2", "Head", "LeftHand", "RightHand", "LeftFoot", "RightFoot"]


def shaft(at, side):
    """握拳時柄穿過四指圍起來的洞：食指那圈的中心減小指那圈的中心"""
    rings = [sum((at(f"{side}Hand{f}{k}") for k in (1, 2, 3)), Vector()) / 3 for f in ("Index", "Pinky")]
    return (rings[0] - rings[1]).normalized()


def extract(src, out, yaw=0.0):
    face = Matrix.Rotation(math.radians(yaw), 3, "Z")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    pose = {b.name.split(":")[-1]: b for b in arm.pose.bones}
    world = arm.matrix_world.to_3x3().normalized()
    rest = {n: (world @ pose[n].bone.matrix_local.to_3x3()).normalized() for n in TURNS}
    lo, hi = (int(round(x)) for x in arm.animation_data.action.frame_range)
    sc = bpy.context.scene
    fingers = all(f"{s}Hand{f}3" in pose for s in SIDES for f in ("Index", "Pinky"))

    def spot(n):
        return face @ (arm.matrix_world @ pose[n].head)

    rows = []
    for f in range(lo, hi + 1):
        sc.frame_set(f)
        row = {"at": {n: [round(x, 4) for x in spot(n)] for n in JOINTS}, "turn": {}}
        for n in TURNS:
            now = (world @ pose[n].matrix.to_3x3()).normalized()
            row["turn"][n] = [round(x, 5) for x in (face @ now @ rest[n].inverted()).to_quaternion()]
        if fingers:
            row["shaft"] = {s + "Hand": [round(x, 4) for x in shaft(spot, s)] for s in SIDES}
        rows.append(row)
    json.dump({"fps": sc.render.fps, "frames": rows}, open(out, "w"), separators=(",", ":"))
    print("MOTION", out, len(rows), "frames", flush=True)


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    if a[0] == "--many":
        for pair in a[3:]:
            name, out = pair.split("=")
            extract(os.path.join(a[1], name + ".fbx"), os.path.join(a[2], out + ".json"))
        return
    extract(a[0], a[1], float(a[2]) if len(a) > 2 else 0.0)


main()
