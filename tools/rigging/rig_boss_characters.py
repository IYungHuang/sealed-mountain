#!/usr/bin/env python3
"""
Auto-rig & bake AnimationClips for Boss mode CC0 GLB characters using Blender 5.2.3 LTS
(automatic weights, no hand painting):
  - Physically deletes the baked circular pedestal from hero_knight.glb (no burying hack)
  - Builds a proportional Humanoid Armature for each character
  - Binds via Automatic Weights (with smooth bone-segment distance fallback)
  - Bakes NLA AnimationClips:
      Heroes: Idle, Attack, Cast, Parry, Dodge, Hit
      Boss:   Idle, Windup, Strike, Hit
  - Re-exports each GLB in-place with embedded skeleton + animations
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector

ASSETS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "assets", "boss"))

TARGETS = [
    ("hero_knight.glb", False, True),   # (filename, is_boss, remove_pedestal)
    ("hero_mage.glb", False, False),
    ("hero_archer.glb", False, False),
    ("hero_paladin.glb", False, False),
    ("boss_lich.glb", True, False),
]


def remove_pedestal_bmesh(mesh_obj, cutoff_z=0.11):
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.verts.ensure_lookup_table()
    to_del = [v for v in bm.verts if v.co.z < cutoff_z]
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="VERTS")
    # Remove any isolated loose vertices
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(mesh_obj.data)
    bm.free()
    mesh_obj.data.update()
    print(f"  Physically deleted {len(to_del)} pedestal verts (z < {cutoff_z}) and {len(loose)} loose verts.")


def normalize_mesh(mesh_obj, target_h=2.0):
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bbox = [mesh_obj.matrix_world @ Vector(c) for c in mesh_obj.bound_box]
    min_z = min(c.z for c in bbox)
    max_z = max(c.z for c in bbox)
    h = max(0.001, max_z - min_z)
    scale = target_h / h
    cx = (min(c.x for c in bbox) + max(c.x for c in bbox)) * 0.5
    cy = (min(c.y for c in bbox) + max(c.y for c in bbox)) * 0.5
    mesh_obj.location = (-cx * scale, -cy * scale, -min_z * scale)
    mesh_obj.scale = (scale, scale, scale)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def reground_mesh(mesh_obj):
    bbox = [mesh_obj.matrix_world @ Vector(c) for c in mesh_obj.bound_box]
    min_z = min(c.z for c in bbox)
    mesh_obj.location.z -= min_z
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)


def build_armature(name):
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def bone(bname, head, tail, parent=None):
        b = eb.new(bname)
        b.head = head
        b.tail = tail
        if parent:
            b.parent = parent
        return b

    hips = bone("Hips", (0.0, 0.0, 0.96), (0.0, 0.0, 1.12))
    spine = bone("Spine", (0.0, 0.0, 1.12), (0.0, 0.0, 1.34), hips)
    chest = bone("Chest", (0.0, 0.0, 1.34), (0.0, 0.0, 1.56), spine)
    neck = bone("Neck", (0.0, 0.0, 1.56), (0.0, 0.0, 1.66), chest)
    bone("Head", (0.0, 0.0, 1.66), (0.0, 0.0, 1.96), neck)

    # Arms (A-pose style; Blender +X is Left, -X is Right)
    sh_l = bone("LeftShoulder", (0.08, 0.0, 1.50), (0.24, 0.0, 1.48), chest)
    ua_l = bone("LeftUpperArm", (0.24, 0.0, 1.48), (0.48, -0.02, 1.24), sh_l)
    bone("LeftLowerArm", (0.48, -0.02, 1.24), (0.68, -0.05, 0.98), ua_l)

    sh_r = bone("RightShoulder", (-0.08, 0.0, 1.50), (-0.24, 0.0, 1.48), chest)
    ua_r = bone("RightUpperArm", (-0.24, 0.0, 1.48), (-0.48, -0.02, 1.24), sh_r)
    bone("RightLowerArm", (-0.48, -0.02, 1.24), (-0.68, -0.05, 0.98), ua_r)

    # Legs
    ul_l = bone("LeftUpperLeg", (0.14, 0.0, 0.94), (0.15, 0.0, 0.48), hips)
    bone("LeftLowerLeg", (0.15, 0.0, 0.48), (0.16, 0.0, 0.08), ul_l)

    ul_r = bone("RightUpperLeg", (-0.14, 0.0, 0.94), (-0.15, 0.0, 0.48), hips)
    bone("RightLowerLeg", (-0.15, 0.0, 0.48), (-0.16, 0.0, 0.08), ul_r)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def point_to_seg_dist(p, a, b):
    ab = b - a
    denom = ab.dot(ab)
    if denom < 1e-8:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
    return (p - (a + ab * t)).length


def assign_smooth_fallback_weights(mesh_obj, arm_obj):
    bones = arm_obj.data.bones
    segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in bones]
    for g in list(mesh_obj.vertex_groups):
        mesh_obj.vertex_groups.remove(g)
    vgs = {name: mesh_obj.vertex_groups.new(name=name) for name, _, _ in segs}
    for v in mesh_obj.data.vertices:
        p = v.co
        dists = []
        for name, a, b in segs:
            d = point_to_seg_dist(p, a, b)
            dists.append((d, name))
        dists.sort(key=lambda x: x[0])
        top = dists[:3]
        raw = [(1.0 / ((d + 0.06) ** 3.2), name) for d, name in top]
        total = sum(w for w, _ in raw) or 1.0
        for w, name in raw:
            if w / total > 0.03:
                vgs[name].add([v.index], w / total, "REPLACE")
    print("  Applied smooth bone-segment fallback weights.")


def bind_mesh_to_armature(mesh_obj, arm_obj):
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    except Exception as e:
        print(f"  ARMATURE_AUTO exception: {e}")
        bpy.ops.object.parent_set(type="ARMATURE")

    # Verify non-empty weights
    weighted = sum(1 for v in mesh_obj.data.vertices if len(v.groups) > 0)
    if weighted < len(mesh_obj.data.vertices) * 0.5:
        assign_smooth_fallback_weights(mesh_obj, arm_obj)
    else:
        print(f"  Automatic weights OK ({weighted}/{len(mesh_obj.data.vertices)} verts weighted).")


def make_clip(arm_obj, clip_name, frames_data):
    """frames_data: list of (frame_no, {bone_name: (rx_deg, ry_deg, rz_deg)})"""
    act = bpy.data.actions.new(name=clip_name)
    act.use_fake_user = True
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = act

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)

    for frame_no, pose_map in frames_data:
        bpy.context.scene.frame_set(frame_no)
        for pb in arm_obj.pose.bones:
            rot_deg = pose_map.get(pb.name, (0.0, 0.0, 0.0))
            pb.rotation_euler = tuple(math.radians(a) for a in rot_deg)
            pb.keyframe_insert(data_path="rotation_euler", frame=frame_no)

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, start=1, action=act)
    strip.name = clip_name
    arm_obj.animation_data.action = None


def hero_clips():
    return {
        "Idle": [
            (1, {"Chest": (0, 0, 0), "LeftUpperArm": (0, 0, 2), "RightUpperArm": (0, 0, -2)}),
            (24, {"Chest": (3, 0, 0), "Head": (-2, 0, 0), "LeftUpperArm": (4, 0, 5), "RightUpperArm": (4, 0, -5)}),
            (48, {"Chest": (0, 0, 0), "LeftUpperArm": (0, 0, 2), "RightUpperArm": (0, 0, -2)}),
        ],
        "Attack": [
            (1, {}),
            (7, {"Spine": (0, -18, 0), "Chest": (-8, -22, 0), "RightUpperArm": (-75, 0, -18), "RightLowerArm": (-28, 0, 0)}),
            (13, {"Spine": (10, 24, 0), "Chest": (14, 28, 0), "RightUpperArm": (55, 0, 12), "RightLowerArm": (-12, 0, 0), "LeftUpperArm": (-18, 0, 15)}),
            (24, {}),
        ],
        "Cast": [
            (1, {}),
            (10, {"Chest": (-8, 0, 0), "Head": (-10, 0, 0), "LeftUpperArm": (-88, 0, 18), "RightUpperArm": (-88, 0, -18), "LeftLowerArm": (-20, 0, 0), "RightLowerArm": (-20, 0, 0)}),
            (18, {"Chest": (-4, 0, 0), "LeftUpperArm": (-65, 0, 24), "RightUpperArm": (-65, 0, -24)}),
            (24, {}),
        ],
        "Parry": [
            (1, {}),
            (5, {"Chest": (-6, -16, 0), "LeftUpperArm": (-52, 0, 28), "LeftLowerArm": (-68, 0, 0), "RightUpperArm": (-45, 0, -24), "RightLowerArm": (-60, 0, 0)}),
            (12, {"Chest": (-6, -16, 0), "LeftUpperArm": (-52, 0, 28), "LeftLowerArm": (-68, 0, 0), "RightUpperArm": (-45, 0, -24), "RightLowerArm": (-60, 0, 0)}),
            (18, {}),
        ],
        "Dodge": [
            (1, {}),
            (6, {"Hips": (12, 0, 18), "Spine": (14, 0, -12), "LeftUpperArm": (18, 0, 14), "RightUpperArm": (-16, 0, -16)}),
            (16, {}),
        ],
        "Hit": [
            (1, {}),
            (5, {"Spine": (-16, 0, 0), "Chest": (-22, 0, 0), "Head": (-20, 0, 0), "LeftUpperArm": (18, 0, 18), "RightUpperArm": (18, 0, -18)}),
            (18, {}),
        ],
    }


def boss_clips():
    return {
        "Idle": [
            (1, {"Chest": (0, 0, 0), "LeftUpperArm": (0, 0, 2), "RightUpperArm": (0, 0, -2)}),
            (32, {"Chest": (4, 0, 0), "Head": (-3, 0, 0), "LeftUpperArm": (-8, 0, 8), "RightUpperArm": (-8, 0, -8)}),
            (64, {"Chest": (0, 0, 0), "LeftUpperArm": (0, 0, 2), "RightUpperArm": (0, 0, -2)}),
        ],
        "Windup": [
            (1, {}),
            (14, {"Spine": (-14, 0, 0), "Chest": (-18, 0, 0), "Head": (-10, 0, 0), "LeftUpperArm": (-68, 0, 22), "RightUpperArm": (-76, 0, -22)}),
            (22, {"Spine": (-18, 0, 0), "Chest": (-22, 0, 0), "LeftUpperArm": (-75, 0, 26), "RightUpperArm": (-84, 0, -26)}),
        ],
        "Strike": [
            (1, {"Spine": (-16, 0, 0), "Chest": (-18, 0, 0), "LeftUpperArm": (-70, 0, 20), "RightUpperArm": (-75, 0, -20)}),
            (8, {"Spine": (18, 0, 0), "Chest": (22, 0, 0), "LeftUpperArm": (38, 0, -10), "RightUpperArm": (46, 0, 10)}),
            (20, {}),
        ],
        "Hit": [
            (1, {}),
            (6, {"Spine": (-16, -10, 0), "Chest": (-20, -14, 0), "Head": (-18, 0, 0)}),
            (18, {}),
        ],
    }


def process_one(filename, is_boss, remove_pedestal):
    path = os.path.join(ASSETS_DIR, filename)
    print(f"\n=== Processing {filename} (boss={is_boss}, remove_pedestal={remove_pedestal}) ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh found in {filename}")
    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    mesh_obj = meshes[0]
    mesh_obj.name = os.path.splitext(filename)[0]

    normalize_mesh(mesh_obj, 2.0)
    if remove_pedestal:
        remove_pedestal_bmesh(mesh_obj, cutoff_z=0.11)
        reground_mesh(mesh_obj)

    arm_obj = build_armature(mesh_obj.name + "_Armature")
    bind_mesh_to_armature(mesh_obj, arm_obj)

    clips = boss_clips() if is_boss else hero_clips()
    for cname, frames in clips.items():
        make_clip(arm_obj, cname, frames)

    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_animations=True,
        export_nla_strips=True,
        export_yup=True,
    )
    print(f"  Exported {path} with {len(clips)} animation clips.")


def main():
    for filename, is_boss, remove_pedestal in TARGETS:
        process_one(filename, is_boss, remove_pedestal)
    print("\nALL 5 CHARACTERS RIGGED & ANIMATED SUCCESSFULLY.")


if __name__ == "__main__":
    main()
