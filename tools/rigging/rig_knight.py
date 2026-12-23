"""重建騎士骨架：雙手與大劍共用一根 Weapon 骨，手腳由 IK 解算後烘成逐格動作。

用法：blender -b -P scripts/rig_knight.py -- <來源.glb> <輸出.glb> [預覽資料夾]
來源固定用 git 6636fb7 的 hero_knight.glb（底座已切除，不可重切）。模型頂點位置不變，只換骨架、權重與動作。
座標：Blender +X = 角色左手、-Y = 正面、+Z = 上。
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
FPS = 30
V = Vector

GRIP = V((0, -0.42, 1.34))
# 名稱: (頭, 尾, 父)
BONES = {
    "Hips": ((0, 0.0, 0.96), (0, 0.0, 1.10), None),
    "Spine": ((0, 0.0, 1.10), (0, 0.0, 1.28), "Hips"),
    "Chest": ((0, 0.0, 1.28), (0, 0.02, 1.52), "Spine"),
    "Neck": ((0, 0.0, 1.56), (0, -0.02, 1.66), "Chest"),
    "Head": ((0, -0.02, 1.66), (0, -0.02, 1.96), "Neck"),
    "Weapon": (tuple(GRIP), (0, -0.42, 0.11), "Chest"),
}
for s, n in ((1, "Left"), (-1, "Right")):
    wrist = (0.1, -0.355, 1.32) if s > 0 else (-0.1, -0.355, 1.38)
    BONES[n + "Shoulder"] = ((0.06 * s, 0.03, 1.53), (0.26 * s, 0.01, 1.52), "Chest")
    BONES[n + "UpperArm"] = ((0.26 * s, 0.01, 1.52), (0.31 * s, -0.18, 1.335), n + "Shoulder")
    BONES[n + "LowerArm"] = ((0.31 * s, -0.18, 1.335), wrist, n + "UpperArm")
    BONES[n + "UpperLeg"] = ((0.13 * s, 0.0, 0.94), (0.2 * s, -0.02, 0.52), "Hips")
    BONES[n + "LowerLeg"] = ((0.2 * s, -0.02, 0.52), (0.24 * s, 0.05, 0.17), n + "UpperLeg")
    BONES[n + "Foot"] = ((0.24 * s, 0.05, 0.17), (0.28 * s, -0.12, 0.12), n + "LowerLeg")
for c, x in (("L", 1), ("M", 0), ("R", -1)):
    pts = [(0.12 * x, 0.13, 1.42), (0.24 * x, 0.2, 1.05), (0.4 * x, 0.27, 0.68), (0.56 * x, 0.32, 0.25)]
    for i in range(3):
        BONES[f"Cape{c}{i + 1}"] = (pts[i], pts[i + 1], "Chest" if i == 0 else f"Cape{c}{i}")

# 分區權重：(骨, 半徑)；膠囊距離除以半徑後取最近幾根混合
RADIUS = {
    "Hips": 0.17, "Spine": 0.19, "Chest": 0.21, "Neck": 0.08, "Head": 0.13,
    "Shoulder": 0.09, "UpperArm": 0.095, "LowerArm": 0.075, "UpperLeg": 0.13, "LowerLeg": 0.09, "Foot": 0.08,
}


def seg(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.dot(ab)))
    return (p - (a + ab * t)).length, t


def sm(a, b, v):
    k = max(0.0, min(1.0, (v - a) / (b - a)))
    return k * k * (3 - 2 * k)


def is_weapon(p):
    if p.z < 1.225:
        return p.y < -0.335 and abs(p.x) < 0.2
    return p.z < 1.47 and p.y < -0.31 and abs(p.x) < 0.082


def cape_amount(p, n):
    """披風：背後那片，以及往兩側張開的下擺"""
    if p.z > 1.46:
        return 0.0
    back = 0.135 + (1.42 - p.z) * 0.06
    side = 0.33 if p.z < 1.02 else 0.38 if p.z < 1.18 else 9
    if p.z < 0.24 and abs(p.x) < 0.38 and p.y < 0.24:
        return 0.0  # 腳跟
    if p.y > back or abs(p.x) > side or (p.z < 0.9 and p.y > 0.06 and abs(p.x) < 0.09):
        return sm(1.46, 1.36, p.z)
    return 0.0


def body_weights(p):
    res = []
    for name, (a, b, _) in BONES.items():
        key = name.replace("Left", "").replace("Right", "")
        if key not in RADIUS:
            continue
        side = 1 if name.startswith("Left") else -1 if name.startswith("Right") else 0
        if side and p.x * side < -0.02:
            continue
        # 前臂懸在胸甲前方：不讓軀幹搶權重；胯前布條跟著骨盆，不跟腿
        if p.y < (-0.262 if abs(p.x) < 0.12 else -0.235) and 1.24 < p.z < 1.5 and abs(p.x) < 0.34 and key not in ("LowerArm", "UpperArm"):
            continue
        if abs(p.x) < 0.085 and p.z < 0.98 and "Leg" in key:
            continue
        d, _t = seg(p, V(a), V(b))
        res.append((d / RADIUS[key], name))
    res.sort()
    best = res[0][0]
    out = {n: 1 / (0.15 + max(0, d - best)) ** 4 for d, n in res[:4]}
    s = sum(out.values())
    return {n: w / s for n, w in out.items() if w / s > 0.02}


def cape_weights(p):
    # 橫向在三條鏈之間線性混合，縱向沿骨節混合
    u = max(-1.0, min(1.0, p.x / (0.1 + (1.42 - p.z) * 0.42)))
    cols = {"M": 1 - abs(u)}
    cols["L" if u > 0 else "R"] = abs(u)
    t = max(0.0, min(2.999, (1.42 - p.z) / 0.39))
    i = int(t)
    f = t - i
    rows = {i: 1 - sm(0.55, 1.0, f) * 0.5}
    if i < 2:
        rows[i + 1] = 1 - rows[i]
    if i > 0:
        k = 0.5 * (1 - sm(0.0, 0.45, f))
        rows = {r: w * (1 - k) for r, w in rows.items()}
        rows[i - 1] = k
    s = sum(rows.values())
    return {f"Cape{c}{r + 1}": cw * rw / s for c, cw in cols.items() for r, rw in rows.items() if cw * rw > 0.01}


def build(src):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("hero"))
    mw = mesh.matrix_world.copy()
    mesh.parent = None
    mesh.modifiers.clear()
    mesh.vertex_groups.clear()
    mesh.matrix_world = mw
    for o in list(bpy.data.objects):
        if o is not mesh:
            bpy.data.objects.remove(o)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    data = bpy.data.armatures.new("hero_knight_Armature")
    arm = bpy.data.objects.new("hero_knight_Armature", data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (h, t, par) in BONES.items():
        b = data.edit_bones.new(name)
        b.head, b.tail = h, t
        if par:
            b.parent = data.edit_bones[par]
    bpy.ops.object.mode_set(mode="OBJECT")
    skin(mesh)
    mesh.parent = arm
    mesh.modifiers.new("Armature", "ARMATURE").object = arm
    return mesh, arm


def skin(mesh):
    me = mesh.data
    # 焊接 UV 接縫：同位置頂點共用一份權重，否則接縫會裂開
    key = {}
    rep = []
    for v in me.vertices:
        k = tuple(round(c, 5) for c in v.co)
        rep.append(key.setdefault(k, v.index))
    uniq = sorted(set(rep))
    nb = {i: set() for i in uniq}
    for e in me.edges:
        a, b = rep[e.vertices[0]], rep[e.vertices[1]]
        if a != b:
            nb[a].add(b)
            nb[b].add(a)
    W, rigid = {}, set()
    for i in uniq:
        v = me.vertices[i]
        p = v.co
        if is_weapon(p):
            W[i] = {"Weapon": 1.0}
            rigid.add(i)
            continue
        c = cape_amount(p, v.normal)
        w = {n: x * (1 - c) for n, x in body_weights(p).items()} if c < 1 else {}
        if c > 0:
            for n, x in cape_weights(p).items():
                w[n] = w.get(n, 0) + x * c
            if c >= 1:
                pass
        W[i] = w
    for _ in range(4):
        N = {}
        for i in uniq:
            if i in rigid or not nb[i]:
                N[i] = W[i]
                continue
            acc = {n: x * 0.5 for n, x in W[i].items()}
            k = 0.5 / len(nb[i])
            for j in nb[i]:
                for n, x in W[j].items():
                    acc[n] = acc.get(n, 0) + x * k
            N[i] = acc
        W = N
    groups = {n: mesh.vertex_groups.new(name=n) for n in BONES}
    for v in me.vertices:
        top = sorted(W[rep[v.index]].items(), key=lambda x: -x[1])[:4]
        s = sum(x for _, x in top)
        for n, x in top:
            groups[n].add([v.index], x / s, "REPLACE")
    print("SKIN", len(uniq), "weapon", len(rigid))


# ── 姿勢解算 ──
REST = {
    # hips: 位移 xyz + 旋轉（俯仰 rx、側傾 ry、轉身 yaw）角度；spine/chest/head 同樣是 (rx, ry, yaw)
    "hips": (0, 0, 0), "hrot": (0, 0, 0), "spine": (0, 0, 0), "chest": (0, 0, 0), "head": (0, 0, 0),
    "hand": (0, -0.42, 1.34), "blade": (0, 0, -1), "back": (0, 1, 0),
    "footL": (0, 0, 0, 0), "footR": (0, 0, 0, 0),  # 位移 xyz + yaw
    "cape": (0, 0),  # 往後揚起、往側擺（度）
    "turn": 0,  # 整個人繞垂直軸轉（迴旋斬）
}


def rot(deg):
    rx, ry, rz = (math.radians(a) for a in deg)
    return Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(ry, 4, "Y")


def about(p, m):
    return Matrix.Translation(p) @ m @ Matrix.Translation(-p)


def weapon_basis(blade, back):
    d = V(blade).normalized()
    b = V(back)
    b = (b - d * b.dot(d)).normalized()
    return Matrix((d.cross(b), b, -d)).transposed()  # 靜置時為單位矩陣：x、y、-z


def two_bone(root, mid0, end0, target, pole):
    """回傳 (上段世界矩陣, 下段世界矩陣) 相對靜置的變換"""
    l1, l2 = (mid0 - root[0]).length, (end0 - mid0).length
    a = root[1]
    d = target - a
    dist = max(1e-4, min(d.length, (l1 + l2) * 0.999))
    u = d.normalized()
    x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(0, l1 * l1 - x * x))
    side = pole - a
    side = (side - u * side.dot(u)).normalized()
    mid = a + u * x + side * h
    end = a + u * dist

    def limb(p0, q0, r0, p1, q1, r1):
        # 用骨方向＋彎曲平面決定旋轉，避免扭轉亂跳
        def frame(p, q, r):
            y = (q - p).normalized()
            z = r - y * r.dot(y)
            z.normalize()
            return Matrix((y.cross(z), y, z)).transposed()

        R = frame(p1, q1, r1) @ frame(p0, q0, r0).inverted()
        return Matrix.Translation(p1) @ R.to_4x4() @ Matrix.Translation(-p0)

    n0 = (mid0 - root[0]).cross(end0 - mid0)
    n1 = (mid - a).cross(end - mid)
    return limb(root[0], mid0, n0, a, mid, n1), limb(mid0, end0, n0, mid, end, n1)


def B(n, i=0):
    return V(BONES[n][i])


def solve(P):
    """回傳 {骨: 世界變換（作用於靜置座標）}"""
    M = {}
    h = V(P["hips"])
    M["Hips"] = Matrix.Translation(h) @ about(B("Hips"), rot(P["hrot"]))
    M["Spine"] = M["Hips"] @ about(B("Spine"), rot(P["spine"]))
    M["Chest"] = M["Spine"] @ about(B("Chest"), rot(P["chest"]))
    M["Neck"] = M["Chest"] @ about(B("Neck"), rot([a * 0.4 for a in P["head"]]))
    M["Head"] = M["Neck"] @ about(B("Head"), rot([a * 0.6 for a in P["head"]]))
    hand = V(P["hand"])
    W = weapon_basis(P["blade"], P["back"]).to_4x4()
    shoulder = {}
    # 肩膀跟著手抬
    for s, n in ((1, "Left"), (-1, "Right")):
        up = max(-6, min(26, (hand.z - (M["Chest"] @ B(n + "UpperArm")).z + 0.1) * 45))
        M[n + "Shoulder"] = M["Chest"] @ about(B(n + "Shoulder"), rot((0, -up * s, 0)))
        shoulder[n] = M[n + "Shoulder"] @ B(n + "UpperArm")
    over = 0.0
    for _ in range(12):
        T = Matrix.Translation(hand) @ W @ Matrix.Translation(-GRIP)
        worst = 0
        for n in ("Left", "Right"):
            reach = (B(n + "LowerArm") - B(n + "UpperArm")).length + (B(n + "LowerArm", 1) - B(n + "LowerArm")).length
            d = T @ B(n + "LowerArm", 1) - shoulder[n]
            ex = d.length - reach * 0.985
            if ex > 0:
                hand -= d.normalized() * ex * 0.6
                worst = max(worst, ex)
        over = max(over, worst)
        if worst < 0.002:
            break
    T = Matrix.Translation(hand) @ W @ Matrix.Translation(-GRIP)
    M["Weapon"] = T
    chest_r = M["Chest"].to_3x3()
    for s, n in ((1, "Left"), (-1, "Right")):
        pole = shoulder[n] + chest_r @ V((0.55 * s, 0.12, -0.45))
        M[n + "UpperArm"], M[n + "LowerArm"] = two_bone(
            (B(n + "UpperArm"), shoulder[n]), B(n + "LowerArm"), B(n + "LowerArm", 1), T @ B(n + "LowerArm", 1), pole)
        f = P["foot" + n[0]]
        ankle = B(n + "Foot") + V(f[:3])
        # 第五個數（可省略）是腳尖抬起的角度
        F = Matrix.Translation(ankle) @ Matrix.Rotation(math.radians(f[3]), 4, "Z") @ Matrix.Rotation(math.radians(-f[4] if len(f) > 4 else 0), 4, "X") @ Matrix.Translation(-B(n + "Foot"))
        hip = M["Hips"] @ B(n + "UpperLeg")
        fwd = Matrix.Rotation(math.radians(f[3]), 3, "Z") @ V((0.25 * s, -1, 0))
        M[n + "UpperLeg"], M[n + "LowerLeg"] = two_bone(
            (B(n + "UpperLeg"), hip), B(n + "LowerLeg"), B(n + "Foot"), ankle, hip + fwd * 2 + V((0, 0, -0.4)))
        M[n + "Foot"] = F
    lift, sway = P["cape"]
    for c in "LMR":
        m = M["Chest"] @ about(B(f"Cape{c}1"), Matrix.Identity(4))
        # 披風自然下垂：抵掉大半軀幹俯仰
        pit = m.to_euler("XYZ")
        fix = Matrix.Rotation(-pit.x * 0.7 + math.radians(lift * 0.35), 4, "X") @ Matrix.Rotation(-pit.y * 0.7 + math.radians(sway * 0.35), 4, "Y")
        root = m @ B(f"Cape{c}1")
        m = about(root, fix) @ m
        M[f"Cape{c}1"] = m
        for i in (2, 3):
            j = m @ B(f"Cape{c}{i}")
            m = about(j, Matrix.Rotation(math.radians(lift * 0.33), 4, "X") @ Matrix.Rotation(math.radians(sway * 0.33), 4, "Y")) @ m
            M[f"Cape{c}{i}"] = m
    if P["turn"]:
        R = Matrix.Rotation(math.radians(P["turn"]), 4, "Z")
        M = {n: R @ m for n, m in M.items()}
    return M, over


def apply(arm, M):
    """世界變換 → 各骨的區域旋轉（與根位移）"""
    out = {}
    for name, (_, _, par) in BONES.items():
        rest = arm.data.bones[name].matrix_local
        pose = M[name] @ rest
        if par:
            pr = arm.data.bones[par].matrix_local
            basis = (pr.inverted() @ rest).inverted() @ (M[par] @ pr).inverted() @ pose
        else:
            basis = rest.inverted() @ pose
        out[name] = basis
    return out


def set_pose(arm, P):
    M, over = solve({**REST, **P})
    for n, b in apply(arm, M).items():
        pb = arm.pose.bones[n]
        pb.rotation_mode = "QUATERNION"
        loc, q, _ = b.decompose()
        pb.location, pb.rotation_quaternion = loc, q
    bpy.context.view_layer.update()
    return over


# ── 預覽 ──
def studio():
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "TEXTURE"
    sc.display.shading.show_cavity = True
    sc.view_settings.exposure = 1.6
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.color = (0.16, 0.15, 0.2)
    sc.render.resolution_x, sc.render.resolution_y = 560, 560
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 42
    return cam


def shoot(cam, path, view, at=(0, -0.05, 1.12), far=4.6):
    # back＝遊戲越肩視角，front／side 用來檢查破面
    d = {"back": V((0.45, 1, 0.22)), "front": V((-0.35, -1, 0.15)), "side": V((1, -0.1, 0.15))}[view].normalized()
    cam.location = V(at) + d * far
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def stretch(mesh, limit=2.5):
    """被拉長超過 limit 倍、且絕對長度明顯的邊"""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = mesh.evaluated_get(dg).data
    bad = []
    for e in mesh.data.edges:
        a, b = e.vertices
        r = (mesh.data.vertices[a].co - mesh.data.vertices[b].co).length
        n = (ev.vertices[a].co - ev.vertices[b].co).length
        if r > 1e-4 and n > r * limit and n - r > 0.05:
            bad.append((round(n / r, 1), round(n, 2), tuple(round(c, 2) for c in mesh.data.vertices[a].co)))
    return sorted(bad, key=lambda x: -x[1])


STRESS = {
    "rest": {},
    "overhead": {"chest": (-10, 0, 0), "hand": (0, -0.2, 1.9), "blade": (0, 0.55, 1), "back": (0, 1, -0.5)},
    "shoulder": {"spine": (0, 0, -20), "chest": (0, 0, -20), "hand": (-0.3, -0.18, 1.45), "blade": (-0.45, 0.7, 0.75), "back": (0.6, 0.6, 0)},
    "sideguard": {"hrot": (0, 0, -20), "chest": (6, 0, -20), "hand": (-0.3, -0.22, 1.15), "blade": (-0.8, 0.35, -0.35), "back": (0.3, 0.6, 0.6)},
    "thrust": {"hips": (0, -0.12, -0.14), "chest": (10, 0, 20), "hand": (0.05, -0.55, 1.35), "blade": (0, -1, 0.1), "back": (0, 0.2, -1), "footL": (0.02, -0.35, 0, 0), "footR": (-0.05, 0.3, 0, -30)},
    "twist": {"spine": (0, 0, 30), "chest": (10, 0, 35), "hand": (0.3, -0.25, 1.1), "blade": (0.85, 0.2, -0.4), "back": (0, 0.6, 0.7), "hips": (0, 0, -0.12)},
}


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    mesh, arm = build(a[0])
    if a[1] == "stress":
        cam = studio()
        for n, P in STRESS.items():
            over = set_pose(arm, P)
            bad = stretch(mesh)
            print("STRESS", n, "over", round(over, 3), "bad", len(bad), bad[:5])
            for v in ("back", "front", "side"):
                shoot(cam, f"{a[2]}/s_{n}_{v}.png", v)
        return
    from knight_moves import bake_all  # noqa: PLC0415

    bake_all(sys.modules[__name__], mesh, arm, a)


if __name__ == "__main__":
    main()
