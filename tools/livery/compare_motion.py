"""新舊動作對照圖：上排是舊的，下排是新的，同一個角度、同一刻，附腳底與兵器的最低點。
改過任何動作，交件前都要跑；看圖的標準在 docs/orders/motion.md。

python3 tools/livery/compare_motion.py boss_gaffer 圖.png Windup@0.6 Strike@0.27 Idle@1.4 [--base HEAD] [--view -35:4]
--base：舊的取自哪一版提交，預設是還沒提交前的 HEAD"""
import os
import subprocess
import sys
import tempfile

SIZE = 340
BLENDER = os.environ.get("BLENDER", "/Applications/Blender.app/Contents/MacOS/Blender")


def shoot(source, out, view, shots):
    """在 Blender 裡：一格一張圖，順便量最低點"""
    import math

    import bpy
    from mathutils import Vector

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=source)
    sc = bpy.context.scene
    sc.render.fps = 30
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "TEXTURE"
    sc.display.shading.show_cavity = True
    sc.view_settings.view_transform = "Standard"
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0.35, 0.35, 0.35)
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    rig.animation_data_create()
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    skins = [o for o in bpy.data.objects if o.type == "MESH" and o.vertex_groups]
    owner = {}
    for o in skins:
        names = [g.name for g in o.vertex_groups]
        owner[o.name] = [names[max(v.groups, key=lambda g: g.weight).group] if v.groups else "" for v in o.data.vertices]
    tall = max((o.matrix_world @ Vector(v)).z for o in skins for v in o.bound_box)
    bpy.ops.mesh.primitive_plane_add(size=3)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type, cam.data.ortho_scale = "ORTHO", tall * 1.65
    look = Vector((0, -0.05 * tall, tall * 0.55))
    yaw, up = (math.radians(float(a)) for a in view.split(":"))
    cam.location = look + Vector((math.sin(yaw) * math.cos(up), -math.cos(yaw) * math.cos(up), math.sin(up))) * 8
    cam.rotation_euler = (look - cam.location).to_track_quat("-Z", "Y").to_euler()
    for i, shot in enumerate(shots):
        clip, at = shot.split("@")
        act = next(a for a in bpy.data.actions if a.name == clip or a.name.startswith(clip + "_"))
        rig.animation_data.action = act
        if act.slots:
            rig.animation_data.action_slot = act.slots[0]
        frame = float(at) * 30
        sc.frame_set(int(frame), subframe=frame % 1)
        graph = bpy.context.evaluated_depsgraph_get()
        low = {"Foot": 9.0, "Hand": 9.0}
        for o in skins:
            posed = o.evaluated_get(graph)
            for v, bone in zip(posed.data.vertices, owner[o.name]):
                for part in low:
                    if part in bone:
                        low[part] = min(low[part], (posed.matrix_world @ v.co).z)
        print(f"LOW {shot} foot {low['Foot']:.3f} weapon {low['Hand']:.3f}")
        sc.render.filepath = f"{out}_{i:02d}.png"
        bpy.ops.render.render(write_still=True)


def main(args):
    from PIL import Image

    def option(name, default):
        if name not in args:
            return default
        i = args.index(name)
        value = args[i + 1]
        del args[i : i + 2]
        return value

    base, view = option("--base", "HEAD"), option("--view", "-35:4")
    model, out, *shots = args
    path = f"assets/models/{model}.glb"
    with tempfile.TemporaryDirectory() as tmp:
        old = os.path.join(tmp, "old.glb")
        blob = subprocess.run(["git", "show", f"{base}:{path}"], check=True, capture_output=True).stdout
        with open(old, "wb") as f:
            f.write(subprocess.run(["git", "lfs", "smudge"], input=blob, check=True, capture_output=True).stdout)
        jobs = {
            name: subprocess.Popen(
                [BLENDER, "-b", "--python-exit-code", "1", "-P", __file__, "--", source, os.path.join(tmp, name), view, *shots],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
            )
            for name, source in (("old", old), ("new", os.path.abspath(path)))
        }
        sheet = Image.new("RGB", (SIZE * len(shots), SIZE * 2))
        for row, (name, job) in enumerate(jobs.items()):
            log = job.communicate()[0]
            if job.returncode:
                sys.exit(log)
            for line in log.splitlines():
                if line.startswith("LOW "):
                    print(name, line[4:])
            for i in range(len(shots)):
                sheet.paste(Image.open(os.path.join(tmp, f"{name}_{i:02d}.png")).convert("RGB"), (SIZE * i, SIZE * row))
        sheet.save(out)


if "bpy" in sys.modules or "--" in sys.argv:
    source, out, view, *shots = sys.argv[sys.argv.index("--") + 1 :]
    shoot(source, out, view, shots)
else:
    main(sys.argv[1:])
