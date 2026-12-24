"""從 Mixamo 式骨名的 FBX 取出關節軌跡與轉動，存成與我們骨架無關的表。套用由 captured.py 負責。

用法：blender -b -P tools/rigging/extract_motion.py -- <來源.fbx> <輸出.json> [面向修正角度]
原始動捕檔不放進版控；輸出是套到我們骨架上的衍生資料。
座標：+X = 角色左手、-Y = 正面、+Z = 上（公尺）。turn 是相對站直 T 字姿勢的轉動（四元數 w,x,y,z）。
"""
import json
import math
import sys

import bpy
from mathutils import Matrix

SIDES = ("Left", "Right")
JOINTS = ["Hips", "Neck", "Head"] + [s + n for s in SIDES for n in ("UpLeg", "Leg", "Foot", "ToeBase", "Arm", "ForeArm", "Hand")]
TURNS = ["Hips", "Spine2", "Head", "LeftHand", "RightHand"]


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    src, out = a[:2]
    face = Matrix.Rotation(math.radians(float(a[2]) if len(a) > 2 else 0), 3, "Z")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    pose = {b.name.split(":")[-1]: b for b in arm.pose.bones}
    world = arm.matrix_world.to_3x3().normalized()
    rest = {n: (world @ pose[n].bone.matrix_local.to_3x3()).normalized() for n in TURNS}
    lo, hi = (int(round(x)) for x in arm.animation_data.action.frame_range)
    sc = bpy.context.scene
    rows = []
    for f in range(lo, hi + 1):
        sc.frame_set(f)
        at = {n: [round(x, 4) for x in face @ (arm.matrix_world @ pose[n].head)] for n in JOINTS}
        turn = {}
        for n in TURNS:
            now = (world @ pose[n].matrix.to_3x3()).normalized()
            turn[n] = [round(x, 5) for x in (face @ now @ rest[n].inverted()).to_quaternion()]
        rows.append({"at": at, "turn": turn})
    json.dump({"fps": sc.render.fps, "frames": rows}, open(out, "w"), separators=(",", ":"))
    print("MOTION", out, len(rows), "frames")


main()
