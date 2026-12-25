"""一群看熱鬧的小鳥：把大鳥的模型減面，再把幾個動作的每一格烤成一份形狀。
同一份網格可以畫幾十隻，每隻只差在用哪一格，不必各帶一副骨架。
用法：blender -b -P tools/livery/flock.py -- <大鳥.glb> <輸出.glb>
輸出：網格一個，形狀鍵依序是 POSES；貼圖縮小。"""
import os
import sys

import bpy

#: 片名、取幾格。大鳥的 Idle 是一次完整的拍翅
POSES = [("IdlePerch", 4), ("Idle", 12)]
FACES = 1500
PAGE = 512


def main(src, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    bird = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
    bpy.context.view_layer.objects.active = bird
    # 減面要在蒙皮之前，權重會跟著內插
    weld = bird.modifiers.new("weld", "WELD")
    weld.merge_threshold = 1e-4
    slim = bird.modifiers.new("slim", "DECIMATE")
    slim.ratio = FACES / len(bird.data.polygons)
    for name in ("slim", "weld"):
        while bird.modifiers[0].name != name:
            bpy.ops.object.modifier_move_up(modifier=name)
    bpy.ops.object.modifier_apply(modifier="weld")
    bpy.ops.object.modifier_apply(modifier="slim")
    shapes = []
    for clip, count in POSES:
        action = bpy.data.actions[clip]
        arm.animation_data.action = action
        arm.animation_data.action_slot = action.slots[0]
        a, b = action.frame_range
        for i in range(count):
            t = a + (b - a) * i / count
            bpy.context.scene.frame_set(int(t), subframe=t - int(t))
            body = bird.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
            shapes.append([bird.matrix_world @ v.co for v in body.vertices])
    mesh = bird.data.copy()
    mesh.name = "flock"
    for mat in mesh.materials:
        for node in list(mat.node_tree.nodes):
            if node.type == "TEX_IMAGE":
                if node.image.colorspace_settings.name == "sRGB":
                    node.image.scale(PAGE, PAGE)
                else:
                    mat.node_tree.nodes.remove(node)
    flock = bpy.data.objects.new("flock", mesh)
    for o in list(bpy.data.objects):
        if o is not flock:
            bpy.data.objects.remove(o)
    bpy.context.scene.collection.objects.link(flock)
    flock.vertex_groups.clear()
    for v, at in zip(mesh.vertices, shapes[0]):
        v.co = at
    flock.shape_key_add(name="rest")
    for i, shape in enumerate(shapes):
        key = flock.shape_key_add(name=f"pose{i}")
        for point, at in zip(key.data, shape):
            point.co = at
    flock.select_set(True)
    bpy.context.view_layer.objects.active = flock
    bpy.ops.export_scene.gltf(
        filepath=out, use_selection=True, export_animations=False, export_skins=False,
        export_morph=True, export_morph_normal=True, export_image_format="JPEG",
    )
    print("OK", len(mesh.vertices), len(mesh.polygons), os.path.getsize(out))


if __name__ == "__main__":
    main(*sys.argv[sys.argv.index("--") + 1 :])
