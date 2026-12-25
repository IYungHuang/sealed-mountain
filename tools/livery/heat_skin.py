"""可重複使用的 Blender 體積熱擴散蒙皮（Bone Heat / ARMATURE_AUTO）工具。
用於取代單純 1D 座標切分的 Riser 權重，徹底消除肩甲塌陷、腋下撕裂與手肘硬折。
不更動既有 riser.py / stance.py 介面：在 riser.rise(...) 建立完骨架後呼叫 apply_blender_heat_weights(...) 覆寫 JOINTS_0 / WEIGHTS_0。
"""
import json
import os
import subprocess
import tempfile

import numpy as np

BLENDER_BIN = os.environ.get("BLENDER_BIN", "/Applications/Blender.app/Contents/MacOS/Blender")

_BLENDER_SOLVE_SCRIPT = r"""
import json
import os
import sys
import bpy
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
mesh_glb, joints_json, out_npz, smooth_iters = argv[0], argv[1], argv[2], int(argv[3])

with open(joints_json) as f:
    meta = json.load(f)
joint_order = meta["order"]
joint_defs = meta["joints"]  # name -> {"at": [x,y,z], "parent": str|None}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=mesh_glb)
mesh_obj = next(o for o in bpy.data.objects if o.type == "MESH")
bpy.context.view_layer.update()
mw = mesh_obj.matrix_world.copy()
mesh_obj.parent = None
mesh_obj.matrix_world = mw
for other in list(bpy.data.objects):
    if other != mesh_obj:
        bpy.data.objects.remove(other, do_unlink=True)

bpy.ops.object.select_all(action="DESELECT")
mesh_obj.select_set(True)
bpy.context.view_layer.objects.active = mesh_obj
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# glTF Y-up -> Blender Z-up: (x, y, z)_gltf == (x, -z, y)_bl
def to_bl(p):
    return Vector((float(p[0]), -float(p[2]), float(p[1])))

# 建立與 glb 骨架座標完全一致的 Blender Armature
children = {}
for name in joint_order:
    par = joint_defs[name]["parent"]
    if par in joint_defs:
        children.setdefault(par, []).append(name)

arm_data = bpy.data.armatures.new("HeatRig")
arm_obj = bpy.data.objects.new("HeatRig", arm_data)
bpy.context.collection.objects.link(arm_obj)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode="EDIT")

edit_bones = {}
for name in joint_order:
    b = arm_data.edit_bones.new(name)
    head = to_bl(joint_defs[name]["at"])
    kids = children.get(name, [])
    if kids:
        avg = sum((to_bl(joint_defs[k]["at"]) for k in kids), Vector((0, 0, 0))) / len(kids)
        tail = avg if (avg - head).length > 0.04 else head + Vector((0, 0, 0.12))
    else:
        par = joint_defs[name]["parent"]
        if par in joint_defs:
            d = head - to_bl(joint_defs[par]["at"])
            tail = head + (d.normalized() * 0.16 if d.length > 0.02 else Vector((0, 0, 0.14)))
        else:
            tail = head + Vector((0, 0, 0.16))
    b.head = head
    b.tail = tail
    edit_bones[name] = b

for name in joint_order:
    par = joint_defs[name]["parent"]
    if par in edit_bones:
        edit_bones[name].parent = edit_bones[par]

bpy.ops.object.mode_set(mode="OBJECT")

# 在焊接複本上執行 ARMATURE_AUTO（避免 UV seam 分裂頂點導致熱擴散失敗）
dup = mesh_obj.copy()
dup.data = mesh_obj.data.copy()
bpy.context.collection.objects.link(dup)
bpy.ops.object.select_all(action="DESELECT")
dup.select_set(True)
bpy.context.view_layer.objects.active = dup
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=0.0002)
bpy.ops.object.mode_set(mode="OBJECT")

bpy.ops.object.select_all(action="DESELECT")
dup.select_set(True)
arm_obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.parent_set(type="ARMATURE_AUTO")

# 進入權重繪製模式執行跨關節平滑與 4 骨上限正規化
bpy.ops.object.select_all(action="DESELECT")
dup.select_set(True)
bpy.context.view_layer.objects.active = dup
bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
if smooth_iters > 0:
    try:
        bpy.ops.object.vertex_group_smooth(
            group_select_mode="ALL", factor=0.42, repeat=smooth_iters, expand=0.0
        )
    except Exception as exc:
        print(f"[HEAT_WARN] smooth skipped: {exc}")
bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
bpy.ops.object.mode_set(mode="OBJECT")

# 用 KDTree 把權重精準轉寫回原始未合併 UV seam 的 mesh_obj（確保頂點編號 1:1 不變）
from mathutils.kdtree import KDTree

n_dup = len(dup.data.vertices)
kd = KDTree(n_dup)
for i, v in enumerate(dup.data.vertices):
    kd.insert(v.co, i)
kd.balance()

vg_to_idx = {vg.index: joint_order.index(vg.name) for vg in dup.vertex_groups if vg.name in joint_order}
bone_pts = np.array([list(to_bl(joint_defs[n]["at"])) for n in joint_order], dtype="f4")

n_orig = len(mesh_obj.data.vertices)
joints_out = np.zeros((n_orig, 4), dtype="u1")
weights_out = np.zeros((n_orig, 4), dtype="f4")
fallback_count = 0

for i, v in enumerate(mesh_obj.data.vertices):
    _, di, _ = kd.find(v.co)
    dv = dup.data.vertices[di]
    pairs = []
    for g in dv.groups:
        if g.group in vg_to_idx and g.weight > 1e-5:
            pairs.append((g.weight, vg_to_idx[g.group]))
    pairs.sort(reverse=True)
    pairs = pairs[:4]
    total = sum(w for w, _ in pairs)
    if total < 1e-5:
        fallback_count += 1
        d2 = np.sum((bone_pts - np.array([v.co.x, v.co.y, v.co.z], dtype="f4")) ** 2, axis=1)
        joints_out[i, 0] = int(np.argmin(d2))
        weights_out[i, 0] = 1.0
    else:
        for k, (w, jidx) in enumerate(pairs):
            joints_out[i, k] = jidx
            weights_out[i, k] = w / total

print(f"[HEAT_SKIN] verts={n_orig} fallback={fallback_count} ({100.0*fallback_count/max(n_orig,1):.2f}%)")
np.savez(out_npz, joints=joints_out, weights=weights_out)
"""


def _export_prim0_glb(glb, out_path):
    """把當前 normalized glb 的 meshes[0].primitives[0] 寫成精簡暫存 GLB（僅含 POSITION/NORMAL/indices）。"""
    import struct

    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = glb.read(at["POSITION"]).astype("<f4")
    idx = glb.read(prim["indices"]).ravel().astype("<u4")
    nrm = glb.read(at["NORMAL"]).astype("<f4") if "NORMAL" in at else None

    buf = bytearray()
    bvs = []
    accs = []

    def push(arr, target, comp, kind, bounds=False):
        raw = arr.tobytes()
        off = len(buf)
        buf.extend(raw)
        while len(buf) % 4:
            buf.append(0)
        bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw), "target": target})
        acc = {"bufferView": len(bvs) - 1, "componentType": comp, "count": len(arr), "type": kind}
        if bounds:
            acc["min"] = arr.min(0).tolist()
            acc["max"] = arr.max(0).tolist()
        accs.append(acc)
        return len(accs) - 1

    p_acc = push(pos, 34962, 5126, "VEC3", bounds=True)
    attrs = {"POSITION": p_acc}
    if nrm is not None:
        attrs["NORMAL"] = push(nrm, 34962, 5126, "VEC3")
    i_acc = push(idx, 34963, 5125, "SCALAR")

    gltf = {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "TempMesh"}],
        "meshes": [{"primitives": [{"attributes": attrs, "indices": i_acc}]}],
        "accessors": accs,
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(buf)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(js) % 4:
        js += b" "
    with open(out_path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(buf)))
        f.write(struct.pack("<I4s", len(js), b"JSON") + js)
        f.write(struct.pack("<I4s", len(buf), b"BIN\0") + buf)


def apply_blender_heat_weights(glb, joints, smooth_iters=4):
    """對已完成 riser.rise(...) 的 glb 執行 Blender ARMATURE_AUTO 體積熱擴散蒙皮，覆寫 meshes[0].primitives[0] 權重。"""
    nodes = glb.json["nodes"]
    skin_joints = glb.json["skins"][0]["joints"]
    order = [nodes[i]["name"] for i in skin_joints]
    j_meta = {
        "order": order,
        "joints": {
            name: {
                "at": [float(v) for v in joints[name].at],
                "parent": joints[name].parent,
            }
            for name in order
            if name in joints
        },
    }
    # 若 skin 中有額外未列在 joints dict 的骨頭，給預設原點避免 key error
    for name in order:
        if name not in j_meta["joints"]:
            j_meta["joints"][name] = {"at": [0.0, 0.0, 0.0], "parent": None}

    with tempfile.TemporaryDirectory(prefix="heat_skin_") as tmp:
        mesh_glb = os.path.join(tmp, "mesh.glb")
        joints_json = os.path.join(tmp, "joints.json")
        out_npz = os.path.join(tmp, "weights.npz")
        script_py = os.path.join(tmp, "solve.py")

        _export_prim0_glb(glb, mesh_glb)
        with open(joints_json, "w") as f:
            json.dump(j_meta, f)
        with open(script_py, "w") as f:
            f.write(_BLENDER_SOLVE_SCRIPT)

        proc = subprocess.run(
            [BLENDER_BIN, "-b", "--python", script_py, "--", mesh_glb, joints_json, out_npz, str(smooth_iters)],
            capture_output=True,
            text=True,
        )
        for line in (proc.stdout + proc.stderr).splitlines():
            if line.startswith("[HEAT_"):
                print(line)
        if proc.returncode != 0 or not os.path.isfile(out_npz):
            raise RuntimeError(f"Blender heat skinning failed (rc={proc.returncode}):\n{proc.stderr[-800:]}")

        data = np.load(out_npz)
        j_arr = data["joints"].astype("u1")
        w_arr = data["weights"].astype("f4")

    # 確保每列權重總和嚴格為 1.0 且無 NaN
    w_arr = np.nan_to_num(w_arr, nan=0.0, posinf=0.0, neginf=0.0)
    sums = w_arr.sum(axis=1, keepdims=True)
    bad = (sums[:, 0] < 1e-5)
    if np.any(bad):
        j_arr[bad] = 0
        w_arr[bad] = [1.0, 0.0, 0.0, 0.0]
        sums[bad] = 1.0
    w_arr = w_arr / sums

    prim = glb.json["meshes"][0]["primitives"][0]
    prim["attributes"]["JOINTS_0"] = glb.add(j_arr, "VEC4")
    prim["attributes"]["WEIGHTS_0"] = glb.add(w_arr, "VEC4")
