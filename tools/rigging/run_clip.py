"""把動捕（mocap/*.json）套成各角色的走路、跑步與爬梯動作，並只把新動作併進現有模型。

用法：blender -b -P tools/rigging/run_clip.py -- <knight|mage|archer|paladin> <重建來源.glb> <遊戲用.glb[,另一個.glb]> <Walk|Run|Climb> [預覽資料夾]
腳、髖、軀幹來自動捕；手與武器用各角色的持握姿勢，再加上一部分擺動。裙擺與披風由前端即時計算。
"""
import json
import math
import os
import struct
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from knight_moves import P  # noqa: E402

GAITS = {c: json.load(open(os.path.join(HERE, "mocap", f))) for c, f in (("Run", "run.json"), ("Walk", "walk.json"))}
# 持握姿勢、手跟著擺動的比例、軀幹扭轉的比例
CARRY = {
    "knight": (P(hand=(-0.36, -0.12, 1.08), blade=(-0.42, 0.86, -0.26), back=(0.3, 0.5, 0.8)), {"hand": 0.22}, 0.7),
    "mage": (P(handR=(-0.44, -0.16, 1.14), dirR=(-0.16, -0.72, 0.68), backR=(0, 0.7, 0.7), handL=(0.34, -0.16, 1.16), dirL=(0.1, -0.9, 0.2), backL=(0.9, 0, 0)), {"handR": 0.3, "handL": 0.8}, 0.8),
    "archer": (P(handL=(0.36, -0.2, 1.06), dirL=(0.1, -0.7, -0.7), backL=(0.25, -0.6, 0.75), handR=(-0.32, -0.16, 1.16), dirR=(-0.1, -0.9, 0.2), backR=(-0.9, 0, 0), lock=0, draw=0, arrow=0), {"handL": 0.35, "handR": 0.85}, 0.85),
    "paladin": (P(handR=(-0.42, -0.1, 1.08), dirR=(-0.3, 0.62, 0.72), backR=(0, 0.7, -0.7), handL=(0.3, -0.36, 1.2), dirL=(0.35, -1, 0), backL=(0, 0, 1)), {"handR": 0.35, "handL": 0.25}, 0.6),
}
# 後踢的高度與距離打幾折、布往後揚幾度：長披風和長袍要收，腳才不會踢穿
KICK = {"knight": (0.5, 0.75, 46), "mage": (0.34, 0.62, 40), "archer": (0.9, 0.95, 24), "paladin": (0.4, 0.68, 40)}
# 走路時軀幹比動捕多前傾幾度、後踢怎麼收：步子小，不必像跑步收那麼多
STEP = {"Run": (5, KICK), "Walk": (1.5, {"knight": (0.8, 0.95, 12), "mage": (0.7, 0.9, 10), "archer": (1, 1, 6), "paladin": (0.75, 0.92, 10)})}


def poses(hero, bones, clip):
    """逐格姿勢。步態以腿長為單位，乘上這個角色的腿長"""
    v = lambda n, i=0: bones[n][i]  # noqa: E731
    d = lambda a, b: math.dist(a, b)  # noqa: E731
    leg = d(v("LeftUpperLeg"), v("LeftLowerLeg")) + d(v("LeftLowerLeg"), v("LeftFoot"))
    gait, (stoop, kicks) = GAITS[clip], STEP[clip]
    base, swing, twist = CARRY[hero]
    hipz = (v("LeftUpperLeg")[2] + v("RightUpperLeg")[2]) / 2
    mean = {k: [sum(r[k][i] for r in gait["frames"]) / len(gait["frames"]) for i in range(3)] for k in ("handL", "handR")}
    out = []
    for r in gait["frames"]:
        hy, cy = r["hipYaw"] * twist, r["chestYaw"] * twist
        lean = r["lean"] + stoop
        p = P(base, hrot=(lean * 0.35, 0, hy), spine=(lean * 0.3, 0, (cy - hy) * 0.45), chest=(lean * 0.35, 0, (cy - hy) * 0.55),
              head=(-lean * 0.8, 0, -cy * 0.9))
        ankle = sum(v(s + "Foot")[2] for s in ("Left", "Right")) / 2
        p["hips"] = (0, 0, r["hips"][2] * leg + ankle - hipz)
        for s, n in (("L", "Left"), ("R", "Right")):
            f, rest = r["foot" + s], v(n + "Foot")
            # 動捕的步寬較窄：留一半自己的站寬，甲冑與裙擺才不互穿
            x = (f[0] - r["hips"][0]) * leg * 0.5 + rest[0] * 0.5
            y, z = f[1] * leg, max(0, f[2] * leg)
            behind = max(0, min(1, y / 0.25))
            y *= 1 - (1 - kicks[hero][1]) * behind
            z *= 1 - (1 - kicks[hero][0]) * behind
            p["foot" + s] = (x - rest[0], y - rest[1], z, 0, r["pitch" + s])
        p["cape"] = (kicks[hero][2], 0)
        for k, w in swing.items():
            src = "handR" if k == "hand" else k
            p[k] = tuple(b + (r[src][i] - mean[src][i]) * leg * w for i, b in enumerate(base[k]))
        out.append(p)
    return out + [out[0]]


CLIMB = json.load(open(os.path.join(HERE, "mocap", "climb.json")))
RISE = 1.5  # 高台高度（公尺）
# 沒拿武器的手抓梯；拿武器的手貼著梯邊往上帶。數字是手相對動捕手腕的位移
GRAB = {
    "knight": P(blade=(-0.62, 0.62, -0.48), back=(0.3, 0.5, 0.8)),
    "mage": P(dirR=(-0.3, 0.5, 0.8), backR=(0, 0.8, -0.5), dirL=(0, -0.75, 0.65), backL=(0.9, 0, 0)),
    "archer": P(dirL=(0.5, 0.5, -0.7), backL=(0.25, 0.6, 0.75), dirR=(0, -0.75, 0.65), backR=(-0.9, 0, 0), lock=0, draw=0, arrow=0),
    "paladin": P(dirR=(-0.35, 0.6, 0.72), backR=(0, 0.7, -0.7), dirL=(0.75, -0.65, 0), backL=(0, 0, 1)),
}


def climb_poses(hero, bones):
    """從地面爬上高台站穩：整段位移都在動作裡，前端播完才把人移到台上"""
    v = lambda n, i=0: bones[n][i]  # noqa: E731
    leg = math.dist(v("LeftUpperLeg"), v("LeftLowerLeg")) + math.dist(v("LeftLowerLeg"), v("LeftFoot"))
    unit = CLIMB["leg"]
    rows = CLIMB["frames"]
    sole = min(rows[-1]["footL"][2], rows[-1]["footR"][2]) * unit
    ankle0 = 0.12  # 動捕演員站平時的腳踝高
    k = RISE / (sole - ankle0)
    up = lambda z: (z * unit - ankle0) * k  # noqa: E731
    hipz = (v("LeftUpperLeg")[2] + v("RightUpperLeg")[2]) / 2
    ankle = (v("LeftFoot")[2] + v("RightFoot")[2]) / 2
    out = []
    for i, r in enumerate(rows):
        done = max(0, min(1, (i / (len(rows) - 1) - 0.72) / 0.28))  # 站穩後回到持握姿勢
        done = done * done * (3 - 2 * done)
        lean = min(38, r["lean"])
        hy, cy = r["hipYaw"] * 0.7, r["chestYaw"] * 0.7
        p = P(GRAB[hero], hrot=(lean * 0.35, 0, hy), spine=(lean * 0.3, 0, (cy - hy) * 0.45), chest=(lean * 0.35, 0, (cy - hy) * 0.55),
              head=(-lean * 0.7 - 8 * (1 - done), 0, -cy * 0.8))
        # 腿長不同：骨盆離腳的距離照自己的腿長縮放
        low = min(r["footL"][2], r["footR"][2])
        p["hips"] = (0, r["hips"][1] * unit, up(low) + (r["hips"][2] - low) * leg + ankle - hipz)
        for s, n in (("L", "Left"), ("R", "Right")):
            f, rest = r["foot" + s], v(n + "Foot")
            x = f[0] * unit * 0.6 + rest[0] * 0.4
            p["foot" + s] = (x - rest[0], f[1] * unit - rest[1] * 0.3, max(0, up(f[2])), 0, max(-50, min(35, r["pitch" + s])))
        reach = lambda s, dx: ((r["hand" + s][0] * unit + dx), r["hand" + s][1] * unit - 0.06, up(r["hand" + s][2]) + 0.1)  # noqa: E731
        want = {}
        if hero == "knight":
            a, b = reach("L", 0), reach("R", 0)
            want["hand"] = tuple((x + y) / 2 for x, y in zip(a, b))
        else:
            want["handL"], want["handR"] = reach("L", 0.1), reach("R", -0.1)
        hold = CARRY[hero][0]
        for key, pos in want.items():
            rest = (hold[key][0], hold[key][1] + p["hips"][1], hold[key][2] + RISE)
            p[key] = tuple(x + (y - x) * done for x, y in zip(pos, rest))
        for key in ("blade", "back", "dirL", "dirR", "backL", "backR"):
            if key in GRAB[hero]:
                p[key] = tuple(x + (y - x) * done for x, y in zip(GRAB[hero][key], hold[key]))
        p["cape"] = (6, 0)
        out.append(p)
    return out


def read_glb(path):
    b = open(path, "rb").read()
    n = struct.unpack_from("<I", b, 12)[0]
    return json.loads(b[20:20 + n]), b[20 + n + 8:]


def merge(src, dst, name):
    """把 src 的一段動作接到 dst 後面；網格、骨架、舊動作都不動"""
    a, ab = read_glb(src)
    g, gb = read_glb(dst)
    gb = gb[:g["buffers"][0]["byteLength"]]
    at = {n["name"]: i for i, n in enumerate(g["nodes"])}
    if any(x["name"] == name for x in g["animations"]):
        raise SystemExit(f"{dst} 已有 {name}，先還原再併入")
    gb = bytearray(gb)
    seen = {}

    def accessor(i):
        if i in seen:
            return seen[i]
        acc = dict(a["accessors"][i])
        bv = a["bufferViews"][acc["bufferView"]]
        while len(gb) % 4:
            gb.append(0)
        o = bv.get("byteOffset", 0)
        g["bufferViews"].append({"buffer": 0, "byteOffset": len(gb), "byteLength": bv["byteLength"]})
        gb.extend(ab[o:o + bv["byteLength"]])
        acc["bufferView"] = len(g["bufferViews"]) - 1
        g["accessors"].append(acc)
        seen[i] = len(g["accessors"]) - 1
        return seen[i]

    anim = next(x for x in a["animations"] if x["name"] == name)
    new = {"name": name, "samplers": [], "channels": []}
    for c in anim["channels"]:
        n = a["nodes"][c["target"]["node"]]
        t = g["nodes"][at[n["name"]]]
        for k in ("translation", "rotation"):
            far = max((abs(x - y) for x, y in zip(n.get(k, [0] * 4), t.get(k, [0] * 4))), default=0)
            assert far < 1e-3, (n["name"], k, far)
        s = anim["samplers"][c["sampler"]]
        new["samplers"].append({**s, "input": accessor(s["input"]), "output": accessor(s["output"])})
        new["channels"].append({"sampler": len(new["samplers"]) - 1, "target": {"node": at[n["name"]], "path": c["target"]["path"]}})
    g["animations"].append(new)
    while len(gb) % 4:
        gb.append(0)
    g["buffers"][0]["byteLength"] = len(gb)
    js = json.dumps(g, separators=(",", ":"), ensure_ascii=False).encode()
    js += b" " * (-len(js) % 4)
    with open(dst, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(gb)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(gb), 0x004E4942) + gb)
    print("MERGED", dst, name, len(new["channels"]), "channels")


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    hero, src, dst = a[:3]
    clip = a[3]
    prev = a[4] if len(a) > 4 else None
    make = climb_poses if clip == "Climb" else lambda h, b: poses(h, b, clip)
    tmp = os.path.join(bpy.app.tempdir, f"{hero}_{clip}.glb")
    if hero == "knight":
        import knight_moves  # noqa: PLC0415
        import rig_knight as R  # noqa: PLC0415

        mesh, arm = R.build(src)
        seq = make(hero, R.BONES)
        knight_moves.CLIPS[clip] = [(i / 30, "lin", p) for i, p in enumerate(seq)]
        knight_moves.bake_all(R, mesh, arm, [src, tmp, None, clip])
        put = lambda p: R.set_pose(arm, p)  # noqa: E731
    else:
        import party_moves  # noqa: PLC0415
        import rig_party  # noqa: PLC0415

        R = rig_party.Rig(hero)
        mesh, arm = R.build(src)
        seq = make(hero, R.BONES)
        party_moves.SETS[hero][clip] = [(i / 30, "lin", p) for i, p in enumerate(seq)]
        party_moves.bake(R, mesh, arm, tmp, None, [clip])
        put = lambda p: R.set_pose(arm, p)  # noqa: E731
    leg = math.dist(R.BONES["LeftUpperLeg"][0], R.BONES["LeftLowerLeg"][0]) + math.dist(R.BONES["LeftLowerLeg"][0], R.BONES["LeftFoot"][0])
    if clip in GAITS:
        print("STRIDE", clip, hero, "metres per cycle", round(GAITS[clip]["stride"] * leg, 3), "seconds", round(len(GAITS[clip]["frames"]) / 30, 3))
    if prev:
        from rig_knight import shoot, studio  # noqa: PLC0415

        cam = studio()
        sc = bpy.context.scene
        sc.render.resolution_x = sc.render.resolution_y = 300
        arm.animation_data.use_nla = False
        frame = {}
        if clip == "Climb":
            frame = {"at": (0, -0.6, 1.6), "far": 7}
            for z in [0.25 * k for k in range(1, 7)]:  # 只給預覽看的梯子與高台
                bpy.ops.mesh.primitive_cube_add(location=(0, -0.5, z - 0.02))
                bpy.context.object.scale = (0.3, 0.02, 0.02)
            bpy.ops.mesh.primitive_cube_add(location=(0, -1.6, 0.75))
            bpy.context.object.scale = (0.9, 1.0, 0.75)
        for i in range(0, len(seq), max(1, len(seq) // 7)):
            put(seq[i])
            for v in ("side", "back"):
                shoot(cam, f"{prev}/{clip}_{hero}_{v}_{i:02d}.png", v, **frame)
    for path in dst.split(","):
        merge(tmp, path, clip)


if __name__ == "__main__":
    main()
