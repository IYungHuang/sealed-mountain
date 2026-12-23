"""從動作捕捉 FBX 取出步態，存成與體型無關的表（長度以腿長為 1）。

用法：blender -b -P tools/rigging/extract_gait.py -- <來源.fbx> <輸出.json> [起始格 結束格 間隔]
給了格數就當成有位移的單次動作（例如爬梯）：保留原本的移動，手腳都是絕對位置。
只看關節位置，不看骨頭的靜置方向，所以哪種骨架的檔案都能用（骨名需為 Mixamo 式）。
原始動捕檔不放進版控；輸出是套到我們骨架上的衍生資料。
座標：+X = 角色左手、-Y = 正面、+Z = 上。
"""
import json
import math
import sys

import bpy
from mathutils import Vector


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    src, out = args[:2]
    once = [int(x) for x in args[2:5]]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    bones = {b.name.split(":")[-1]: b for b in arm.pose.bones}
    lo, hi = (int(round(x)) for x in arm.animation_data.action.frame_range)
    sc = bpy.context.scene
    want = ["Hips", "Neck"] + [s + n for s in ("Left", "Right") for n in ("UpLeg", "Leg", "Foot", "ToeBase", "Arm", "Hand")]
    seq = []
    if once:
        lo, hi = once[0], once[1]
    for f in range(lo, hi + 1, once[2] if once else 1):
        sc.frame_set(f)
        seq.append({n: arm.matrix_world @ bones[n].head for n in want})
    n = len(seq) - (0 if once else 1)  # 循環動作的最後一格與第一格相同
    a = seq[0]
    leg = (a["LeftUpLeg"] - a["LeftLeg"]).length + (a["LeftLeg"] - a["LeftFoot"]).length
    drift = seq[-1]["Hips"] - a["Hips"]
    if once:
        drift = Vector((0, 0, 0))
    mid = 0 if once else sum(((p["Hips"] - drift * (i / n)).y for i, p in enumerate(seq[:n]))) / n
    floor = min(p[s + "Foot"].z for p in seq for s in ("Left", "Right"))

    def slope(p, s):
        d = p[s + "ToeBase"] - p[s + "Foot"]
        return math.degrees(math.atan2(d.z, Vector((d.x, d.y)).length))

    flat = {s: slope(min(seq, key=lambda p: p[s + "Foot"].z), s) for s in ("Left", "Right")}
    rows = []
    for i, p in enumerate(seq[:n]):
        o = Vector((0, mid + drift.y * i / n, 0 if once else floor))
        hip = (p["LeftUpLeg"] + p["RightUpLeg"]) / 2
        yaw = lambda v: math.degrees(math.atan2(v.y, v.x))  # noqa: E731
        hl, sl = p["LeftUpLeg"] - p["RightUpLeg"], p["LeftArm"] - p["RightArm"]
        t = p["Neck"] - hip
        row = {
            "hips": [hip.x, hip.y - o.y, hip.z - o.z],
            "hipYaw": yaw(hl), "chestYaw": yaw(sl), "lean": math.degrees(math.atan2(-t.y, t.z)),
            "hipRoll": math.degrees(math.asin(max(-1, min(1, hl.z / hl.length)))),
        }
        for s in ("Left", "Right"):
            foot, hand = p[s + "Foot"] - o, p[s + "Hand"] - (Vector() if once else (p["LeftArm"] + p["RightArm"]) / 2)
            row["foot" + s[0]] = [foot.x, foot.y, foot.z]
            row["pitch" + s[0]] = slope(p, s) - flat[s]
            row["hand" + s[0]] = list(hand)
        for k in ("hips", "footL", "footR", "handL", "handR"):
            row[k] = [round(x / leg, 4) for x in row[k]]
        rows.append({k: round(v, 2) if isinstance(v, float) else v for k, v in row.items()})
    json.dump({"fps": sc.render.fps, "leg": round(leg, 4), "stride": round(-drift.y / leg, 4), "frames": rows}, open(out, "w"), indent=1)
    print("GAIT", out, n, "frames; stride", round(-drift.y / leg, 3), "legs; lean", rows[0]["lean"], "hipz", [r["hips"][2] for r in rows][::4])


main()
