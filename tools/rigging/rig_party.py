"""重建法師、弓手、聖騎士的骨架：左右手各有一根握持骨（武器與拳頭固定在一起），手腳由 IK 解算後烘成逐格動作。

用法：blender -b -P scripts/rig_party.py -- <mage|archer|paladin> <來源.glb> <輸出.glb> [預覽資料夾] [動作,動作]
      輸出填 stress 時只算極端姿勢，檢查破面。
來源固定用 git 1ede29c 的 hero_*.glb（舊骨架、頂點未動過）。弓手原本的弓與衣服、拳頭黏在一起，這裡拆掉後照原曲線重塑。
座標：Blender +X = 角色左手、-Y = 正面、+Z = 上。騎士請用 rig_knight.py。
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig_knight import RADIUS, about, rot, seg, shoot, sm, stretch, studio, two_bone, weapon_basis  # noqa: E402

FPS = 30
V = Vector
SIDES = ((1, "Left", "L"), (-1, "Right", "R"))


def lerp(a, b, k):
    return a + (b - a) * k


def interp(x, pts):
    if x <= pts[0][0]:
        return pts[0][1]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if x <= x1:
            return lerp(y0, y1, (x - x0) / (x1 - x0))
    return pts[-1][1]


def ring(cx, cy, top, mid, hem, n=8):
    """裙擺骨鏈：top/mid/hem = (z, 半徑x, 半徑y)"""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        u = V((math.sin(a), -math.cos(a), 0))
        out.append((u, [V((cx + u.x * rx, cy + u.y * ry, z)) for z, rx, ry in (top, mid, hem)]))
    return out


# ── 三人的尺寸與分區 ──
# hold：握持骨 (握點, 方向, 背向)；方向的意義：法杖／鎚＝朝頂端，手掌＝指尖，弓＝箭飛的方向，盾＝盾面朝外
def mage():
    return {
        "cx": 0.03, "shoulder": (0.17, 0.01, 1.52), "hip": (0.1, 0.02, 0.92), "knee": (0.11, 0.0, 0.5), "ankle": (0.13, 0.05, 0.12), "toe": (0.14, -0.1, 0.06),
        "elbowL": (0.295, 0.055, 1.28), "wristL": (0.36, 0.02, 1.03), "elbowR": (-0.24, 0.05, 1.29), "wristR": (-0.29, -0.215, 1.315),
        "hold": {"R": ((-0.322, -0.287, 1.29), (0, 0, 1), (0, 1, 0)), "L": ((0.365, 0.02, 0.95), (0.03, 0, -1), (-1, 0, 0))},
        "chains": ring(0.03, 0.05, (0.97, 0.18, 0.17), (0.55, 0.26, 0.25), (0.12, 0.32, 0.33)), "hem": 0.12,
    }


def mage_zone(p):
    if (p.x < -0.24 and p.y < -0.245) or (p.x < -0.245 and p.y < -0.2 and p.z > 1.235 and p.z < 1.375):
        return "HandR", None
    if p.x > 0.32 and 0.8 < p.z < 0.995:
        return "HandL", None
    if -0.24 < p.x < -0.08 and p.y < -0.04 and 0.93 < p.z < 1.165 and not (p.z > 1.1 and p.x < -0.215):
        return "Hips", None  # 腰包
    if 0.95 < p.z < 1.32 and p.x > interp(p.z, [(0.97, 0.265), (1.0, 0.235), (1.05, 0.216), (1.1, 0.208), (1.16, 0.195), (1.28, 0.18)]):
        return None, "Left"
    if 1.0 < p.z < 1.4 and p.x < interp(p.z, [(1.05, -0.24), (1.14, -0.225), (1.2, -0.195), (1.26, -0.157), (1.32, -0.13), (1.38, -0.12)]):
        return None, "Right"
    if p.z < 0.24 and math.hypot((p.x - 0.03) / 0.3, (p.y - 0.05) / 0.3) < 0.86:
        return None, "leg"
    if p.z < 0.97:
        return None, "cloth"
    return None, None


BOW_G, BOW_UP, BOW_F = V((0.275, -0.155, 0.9)), V((-0.942, 0, -0.336)), V((0.3, -0.415, -0.858))
BOW_F = (BOW_F - BOW_UP * BOW_F.dot(BOW_UP)).normalized()
BRACE = 0.3  # 弦到握把的距離
# 沿弓身的 (離握把距離, 往弦側彎的量, 粗細)：量自原模型
BOW_CURVE = [(0, 0, 0.022), (0.1, 0, 0.021), (0.2, 0.008, 0.02), (0.28, 0.03, 0.019), (0.36, 0.066, 0.018), (0.44, 0.125, 0.017), (0.52, 0.185, 0.0155),
             (0.6, 0.235, 0.014), (0.68, 0.268, 0.0125), (0.76, 0.298, 0.011), (0.82, 0.3, 0.009), (0.865, 0.285, 0.005)]


def archer():
    return {
        "cx": 0.0, "shoulder": (0.2, 0.02, 1.5), "hip": (0.12, 0.0, 0.92), "knee": (0.17, -0.02, 0.52), "ankle": (0.2, 0.05, 0.12), "toe": (0.22, -0.12, 0.05),
        "elbowL": (0.32, 0.03, 1.25), "wristL": (0.29, -0.09, 0.975), "elbowR": (-0.32, 0.03, 1.25), "wristR": (-0.29, -0.09, 0.975),
        "hold": {"L": (tuple(BOW_G), tuple(BOW_F), tuple(BOW_UP)), "R": ((-0.275, -0.155, 0.9), (-BOW_F.x, BOW_F.y, BOW_F.z), (0.942, 0, -0.336))},
        "chains": ring(0, 0.0, (0.99, 0.19, 0.14), (0.8, 0.24, 0.15), (0.63, 0.27, 0.17)), "hem": 0.63,
    }


def archer_zone(p):
    if p.y > 0.112 and p.z > 1.06:
        return "Chest", None  # 箭筒
    if abs(p.x) > 0.195 and p.y < -0.1 and 0.845 < p.z < 0.965:
        return ("HandL" if p.x > 0 else "HandR"), None
    if 0.93 < p.z < 1.33 and abs(p.x) > interp(p.z, [(1.0, 0.232), (1.08, 0.224), (1.16, 0.215), (1.24, 0.203), (1.33, 0.2)]) and (p.z > 1.03 or p.y < -0.08):
        return None, "Left" if p.x > 0 else "Right"
    if p.z < 0.63:
        return None, "leg"
    if p.z < 0.98:
        return None, "cloth"
    return None, None


SHIELD_FACE = [(-0.05, -0.38), (0.1, -0.37), (0.3, -0.32), (0.42, -0.25), (0.5, -0.17), (0.56, -0.08), (0.7, 0.05)]


def paladin():
    panels = [(V((0, -1, 0)), [V((x, -0.2, 0.96)), V((x * 1.15, -0.185, 0.62)), V((x * 1.25, -0.155, 0.26))]) for x in (-0.12, 0.12)]
    panels += [(V((0, 1, 0)), [V((x, 0.265, 0.97)), V((x * 1.2, 0.305, 0.58)), V((x * 1.3, 0.32, 0.18))]) for x in (-0.17, 0.17)]
    return {
        "cx": 0.0, "shoulder": (0.25, 0.0, 1.57), "hip": (0.14, 0.0, 0.94), "knee": (0.22, -0.02, 0.55), "ankle": (0.27, 0.06, 0.14), "toe": (0.3, -0.12, 0.06),
        "elbowL": (0.36, 0.08, 1.3), "wristL": (0.43, -0.17, 1.24), "elbowR": (-0.32, 0.09, 1.3), "wristR": (-0.41, -0.17, 1.275),
        "hold": {"R": ((-0.443, -0.245, 1.27), (0, 0, 1), (0, 1, 0)), "L": ((0.38, -0.26, 1.13), (0.37, -0.93, 0.05), (-0.44, 0, 0.9))},
        "chains": panels, "hem": 0.2,
    }


def paladin_zone(p):
    if (p.x < -0.385 and p.z > 1.645) or (p.x < -0.36 and p.y < -0.2 and p.z > 0.69):
        return "HandR", None
    if 0.65 < p.z < 1.475 and p.x > -0.03 and p.y < interp(p.x + (p.z - 1.0) * 0.25, SHIELD_FACE) + 0.065 and (p.x > 0.09 or p.y < -0.27):
        return "HandL", None
    if abs(p.x) > 0.32 and 1.1 < p.z < 1.5:
        return None, "Left" if p.x > 0 else "Right"
    if p.z < 0.97 and p.y > interp(p.z, [(0.85, 0.235), (0.97, 0.222)]):
        return None, "back"
    if p.z < 0.95 and abs(p.x) < 0.2 and p.y < -0.115:
        return None, "front"
    return None, None


HEROES = {"mage": (mage, mage_zone), "archer": (archer, archer_zone), "paladin": (paladin, paladin_zone)}


class Rig:
    def __init__(self, hero):
        self.hero = hero
        spec, self.zone = HEROES[hero]
        self.S = S = spec()
        self.patch = {}  # 補破口的新頂點 → 破口邊緣的座標（分區要跟著邊緣那一側）
        cx = S["cx"]
        self.BONES = B = {
            "Hips": ((cx, 0, 0.96), (cx, 0, 1.1), None), "Spine": ((cx, 0, 1.1), (cx, 0, 1.28), "Hips"), "Chest": ((cx, 0, 1.28), (cx, 0.02, 1.52), "Spine"),
            "Neck": ((cx, 0.01, 1.57), (cx, -0.01, 1.66), "Chest"), "Head": ((cx, -0.01, 1.66), (cx, -0.01, 1.95), "Neck"),
        }

        def m(key, s):
            x, y, z = S[key]
            return (cx + x * s, y, z)
        for s, n, k in SIDES:
            sh = m("shoulder", s)
            B[n + "Shoulder"] = ((cx + 0.06 * s, 0.02, sh[2] + 0.01), sh, "Chest")
            B[n + "UpperArm"] = (sh, S["elbow" + k], n + "Shoulder")
            B[n + "LowerArm"] = (S["elbow" + k], S["wrist" + k], n + "UpperArm")
            B[n + "UpperLeg"] = (m("hip", s), m("knee", s), "Hips")
            B[n + "LowerLeg"] = (m("knee", s), m("ankle", s), n + "UpperLeg")
            B[n + "Foot"] = (m("ankle", s), m("toe", s), n + "LowerLeg")
            g, d, _ = S["hold"][k]
            B["Hand" + k] = (g, tuple(V(g) + V(d).normalized() * 0.2), "Chest")
        for i, (_, pts) in enumerate(S["chains"]):
            B[f"Cloth{i}a"] = (tuple(pts[0]), tuple(pts[1]), "Hips")
            B[f"Cloth{i}b"] = (tuple(pts[1]), tuple(pts[2]), "Hips")
        if hero == "archer":
            nock = BOW_G - BOW_F * BRACE
            B["String"] = (tuple(nock), tuple(nock - BOW_F * 0.1), "HandL")
            B["Arrow"] = (tuple(nock), tuple(nock + BOW_F * 0.3), "HandL")
        self.REST = {
            "hips": (0, 0, 0), "hrot": (0, 0, 0), "spine": (0, 0, 0), "chest": (0, 0, 0), "head": (0, 0, 0), "footL": (0, 0, 0, 0), "footR": (0, 0, 0, 0),
            "cape": (0, 0), "turn": 0, "draw": 0, "lock": 0, "arrow": 0, "poleL": (0.55, 0.12, -0.45), "poleR": (-0.55, 0.12, -0.45),
        }
        for k in "LR":
            self.REST["hand" + k], self.REST["dir" + k], self.REST["back" + k] = S["hold"][k]

    # ── 權重 ──
    def body(self, p, only):
        res = []
        for name, (a, b, _) in self.BONES.items():
            key = name.replace("Left", "").replace("Right", "")
            if key not in RADIUS:
                continue
            side = 1 if name.startswith("Left") else -1 if name.startswith("Right") else 0
            if side and (p.x - self.S["cx"]) * side < -0.02:
                continue
            if only in ("Left", "Right") and not (name.startswith(only) and "Arm" in key):
                continue
            if only == "leg" and not ("Leg" in key or key == "Foot"):
                continue
            if only is None and "Arm" in key and p.z < {"mage": 1.32, "archer": 1.22, "paladin": 1.1}[self.hero]:
                continue
            d, _t = seg(p, V(a), V(b))
            res.append((d / RADIUS[key], name))
        res.sort()
        best = res[0][0]
        out = {n: 1 / (0.15 + max(0, d - best)) ** 4 for d, n in res[:4]}
        s = sum(out.values())
        return {n: w / s for n, w in out.items() if w / s > 0.02}

    def cloth(self, p, kind):
        ch = self.S["chains"]
        if kind == "cloth":
            c0, c1 = ch[0][1][0], ch[4][1][0]
            a = math.atan2(p.x - self.S["cx"], -(p.y - (c0.y + c1.y) / 2)) / (2 * math.pi) * 8 % 8
            i = int(a) % 8
            cols = {i: 1 - (a - int(a)), (i + 1) % 8: a - int(a)}
        else:
            i = 0 if kind == "front" else 2
            x = max(0, min(1, (p.x - ch[i][1][0].x) / (ch[i + 1][1][0].x - ch[i][1][0].x)))
            cols = {i: 1 - x, i + 1: x}
        z0, z1, z2 = (ch[i][1][j].z for j in range(3))
        hip = sm(z0 - 0.1, z0, p.z)
        low = 1 - sm(z1 - (z1 - z2) * 0.45, z1 + (z0 - z1) * 0.45, p.z)
        w = {"Hips": hip}
        for c, k in cols.items():
            w[f"Cloth{c}a"] = k * (1 - low) * (1 - hip)
            w[f"Cloth{c}b"] = k * low * (1 - hip)
        return {n: x for n, x in w.items() if x > 0.01}

    def skin(self, mesh, extra):
        me = mesh.data
        key, rep = {}, []
        for v in me.vertices:
            rep.append(key.setdefault(tuple(round(c, 5) for c in v.co), v.index))
        uniq = sorted(set(rep))
        nb = {i: set() for i in uniq}
        for e in me.edges:
            a, b = rep[e.vertices[0]], rep[e.vertices[1]]
            if a != b:
                nb[a].add(b)
                nb[b].add(a)
        kd = KDTree(len(self.patch))
        src = list(self.patch.items())
        for i, (k, _) in enumerate(src):
            kd.insert(V(k), i)
        kd.balance()

        def origin(p):  # 補過或抹平過的頂點用原本的位置分區；四捨五入會漏，改用最近點
            _, i, d = kd.find(p) if src else (None, None, 1)
            return src[i][1] if d is not None and d < 2e-4 else p

        W, rigid, count = {}, set(), {}
        for i in uniq:
            p = me.vertices[i].co
            if i in extra:
                W[i] = extra[i]
                rigid.add(i)
                continue
            bone, kind = self.zone(origin(p))
            count[bone or kind] = count.get(bone or kind, 0) + 1
            if bone:
                W[i] = {bone: 1.0}
                rigid.add(i)
            elif kind in ("cloth", "front", "back"):
                W[i] = self.cloth(p, kind)
            else:
                W[i] = self.body(p, kind)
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
        groups = {n: mesh.vertex_groups.new(name=n) for n in self.BONES}
        for v in me.vertices:
            top = sorted(W[rep[v.index]].items(), key=lambda x: -x[1])[:4]
            s = sum(x for _, x in top)
            for n, x in top:
                groups[n].add([v.index], x / s, "REPLACE")
        print("SKIN", self.hero, len(uniq), count)

    def build(self, src):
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
        extra = {}
        from bow_craft import cut_bridges, is_old_bow, replace_bow, weld_normals  # noqa: PLC0415

        if self.hero != "paladin":
            limit = {"mage": 1.29, "archer": 1.27}[self.hero]

            def limb(p):
                bone, kind = self.zone(p)
                if p.z > limit:
                    return None
                return bone in ("HandL", "HandR") or kind in ("Left", "Right")

            self.patch = cut_bridges(mesh, limb, is_old_bow if self.hero == "archer" else None)
        if self.hero == "archer":
            extra = replace_bow(mesh, BOW_G, BOW_UP, BOW_F, BRACE, BOW_CURVE)
        if self.hero != "paladin":
            weld_normals(mesh)
        name = f"hero_{self.hero}_Armature"
        data = bpy.data.armatures.new(name)
        arm = bpy.data.objects.new(name, data)
        bpy.context.scene.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="EDIT")
        for n, (h, t, par) in self.BONES.items():
            b = data.edit_bones.new(n)
            b.head, b.tail = h, t
            if par:
                b.parent = data.edit_bones[par]
        bpy.ops.object.mode_set(mode="OBJECT")
        self.skin(mesh, extra)
        mesh.parent = arm
        mesh.modifiers.new("Armature", "ARMATURE").object = arm
        return mesh, arm

    # ── 姿勢解算 ──
    def B(self, n, i=0):
        return V(self.BONES[n][i])

    def frame(self, k, d, b):
        """握持骨：靜置方向 → 目標方向的旋轉"""
        _, d0, b0 = self.S["hold"][k]
        return (weapon_basis(d, b) @ weapon_basis(d0, b0).inverted()).to_4x4()

    def solve(self, pose):
        P, B, M = {**self.REST, **pose}, self.B, {}
        M["Hips"] = Matrix.Translation(V(P["hips"])) @ about(B("Hips"), rot(P["hrot"]))
        M["Spine"] = M["Hips"] @ about(B("Spine"), rot(P["spine"]))
        M["Chest"] = M["Spine"] @ about(B("Chest"), rot(P["chest"]))
        M["Neck"] = M["Chest"] @ about(B("Neck"), rot([a * 0.4 for a in P["head"]]))
        M["Head"] = M["Neck"] @ about(B("Head"), rot([a * 0.6 for a in P["head"]]))
        chest, over, T = M["Chest"].to_3x3(), 0.0, {}
        for s, n, k in SIDES:  # 先解左手：拉弓時右手要跟著弓走
            hand, d, b = V(P["hand" + k]), V(P["dir" + k]), V(P["back" + k])
            if k == "R" and self.hero == "archer" and P["lock"] > 0:
                g = T["L"] @ B("HandL")
                f = (T["L"].to_3x3() @ BOW_F).normalized()
                up = (T["L"].to_3x3() @ BOW_UP).normalized()
                hand = hand.lerp(g - f * (BRACE + P["draw"]), P["lock"])
                q = self.frame(k, d, b).to_quaternion().slerp(self.frame(k, f, up).to_quaternion(), P["lock"])
                R = q.to_matrix().to_4x4()
            else:
                R = self.frame(k, d, b)
            up = max(-6, min(26, (hand.z - (M["Chest"] @ B(n + "UpperArm")).z + 0.1) * 45))
            M[n + "Shoulder"] = M["Chest"] @ about(B(n + "Shoulder"), rot((0, -up * s, 0)))
            sh = M[n + "Shoulder"] @ B(n + "UpperArm")
            reach = (B(n + "LowerArm") - B(n + "UpperArm")).length + (B(n + "LowerArm", 1) - B(n + "LowerArm")).length
            grip = B("Hand" + k)
            for _ in range(8):
                t = Matrix.Translation(hand) @ R @ Matrix.Translation(-grip)
                w = t @ B(n + "LowerArm", 1) - sh
                ex = w.length - reach * 0.985
                if ex <= 0.001:
                    break
                hand = hand - w.normalized() * ex
                over = max(over, ex)
            T[k] = M["Hand" + k] = t
            M[n + "UpperArm"], M[n + "LowerArm"] = two_bone(
                (B(n + "UpperArm"), sh), B(n + "LowerArm"), B(n + "LowerArm", 1), t @ B(n + "LowerArm", 1), sh + chest @ V(P["pole" + k]))
        for s, n, k in SIDES:
            f = P["foot" + k]
            ankle = B(n + "Foot") + V(f[:3])
            M[n + "Foot"] = Matrix.Translation(ankle) @ Matrix.Rotation(math.radians(f[3]), 4, "Z") @ Matrix.Rotation(math.radians(-f[4] if len(f) > 4 else 0), 4, "X") @ Matrix.Translation(-B(n + "Foot"))
            hip = M["Hips"] @ B(n + "UpperLeg")
            fwd = Matrix.Rotation(math.radians(f[3]), 3, "Z") @ V((0.25 * s, -1, 0))
            M[n + "UpperLeg"], M[n + "LowerLeg"] = two_bone(
                (B(n + "UpperLeg"), hip), B(n + "LowerLeg"), B(n + "Foot"), ankle, hip + fwd * 2 + V((0, 0, -0.4)))
        self.solve_cloth(P, M)
        if self.hero == "archer":
            nock = B("String")
            pull = Matrix.Translation(-(T["L"].to_3x3() @ BOW_F).normalized() * P["draw"])
            M["String"] = pull @ T["L"]
            held = Matrix.Translation(T["R"] @ B("HandR")) @ T["R"].to_3x3().to_4x4() @ self.frame("L", *self.S["hold"]["R"][1:]) @ Matrix.Translation(-nock)
            at, q = (pull @ T["L"] @ nock).lerp(held @ nock, 1 - P["lock"]), T["L"].to_quaternion().slerp(held.to_quaternion(), 1 - P["lock"])
            M["Arrow"] = Matrix.Translation(at) @ q.to_matrix().to_4x4() @ Matrix.Scale(max(0.001, P["arrow"]), 4) @ Matrix.Translation(-nock)
        if P["turn"]:
            R = about(V((self.S["cx"], 0, 0)), Matrix.Rotation(math.radians(P["turn"]), 4, "Z"))
            M = {n: R @ m for n, m in M.items()}
        return M, over

    def solve_cloth(self, P, M):
        """布料骨鏈：末端跟著同側的腿走，往外頂得多、往內收得少；再加上慣性（cape）"""
        hem = self.S["hem"]
        moved = {}
        for s, n, _ in SIDES:
            bone, a, b = (n + "UpperLeg", self.B(n + "UpperLeg"), self.B(n + "LowerLeg")) if hem > self.B(n + "LowerLeg").z else (n + "LowerLeg", self.B(n + "LowerLeg"), self.B(n + "Foot"))
            p = a.lerp(b, max(0, min(1, (a.z - hem) / (a.z - b.z))))
            moved[s] = M[bone] @ p - p
        hipm, lift, sway = M["Hips"], P["cape"][0], P["cape"][1]
        yaw = hipm.to_euler("XYZ").z
        for i, (u, pts) in enumerate(self.S["chains"]):
            out = Matrix.Rotation(yaw, 3, "Z") @ u
            root = hipm @ pts[0]
            # 垂墜：末端相對根部的位置只跟骨盆轉向，不跟前後傾
            hang = root + Matrix.Rotation(yaw, 3, "Z") @ (pts[2] - pts[0])
            d = V((0, 0, 0))
            side = (pts[2].x - self.S["cx"]) / 0.3
            for s in (1, -1):
                k = max(0.0, min(1.0, 0.5 + side * s))
                push = moved[s] - (hang - pts[2]) * 0.6
                along = push.dot(out)
                d += out * (along * (0.95 if along > 0 else 0.3) * k) + (push - out * along) * (0.35 * k)
            length = (pts[2] - pts[0]).length
            back = V((0, 1, 0)) * math.sin(math.radians(lift)) + V((-1, 0, 0)) * math.sin(math.radians(sway))
            tip = hang + d + back * length * 0.8
            low = pts[2].z - 0.02
            if tip.z < low:  # 蹲下時裙擺略為攤開，不沉到地面下
                tip += out * (low - tip.z) * 0.22
                tip.z = low
            tip.z += abs(math.sin(math.radians(lift))) * length * 0.25
            # 布料會起皺：根到末端變短時先縮短骨鏈，剩下的才往外鼓
            k = max(0.62, min(1.0, (tip - root).length / length * 1.015))
            fold = about(pts[0], Matrix.Scale(k, 4, (pts[2] - pts[0]).normalized()))
            A, C = two_bone((pts[0], root), fold @ pts[1], fold @ pts[2], tip, root + out * 3 + V((0, 0, -0.5)))
            M[f"Cloth{i}a"], M[f"Cloth{i}b"] = A @ fold, C @ fold

    def set_pose(self, arm, pose):
        M, over = self.solve(pose)
        for n, (_, _, par) in self.BONES.items():
            rest = arm.data.bones[n].matrix_local
            world = M[n] @ rest
            if par:
                pr = arm.data.bones[par].matrix_local
                basis = (pr.inverted() @ rest).inverted() @ (M[par] @ pr).inverted() @ world
            else:
                basis = rest.inverted() @ world
            pb = arm.pose.bones[n]
            pb.rotation_mode = "QUATERNION"
            pb.location, pb.rotation_quaternion, pb.scale = basis.decompose()
        bpy.context.view_layer.update()
        return over


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    R = Rig(a[0])
    mesh, arm = R.build(a[1])
    import party_moves  # noqa: PLC0415

    if a[2] == "stress":
        cam = studio()
        for n, P in {"rest": {}, **party_moves.STRESS[a[0]]}.items():
            over = R.set_pose(arm, P)
            bad = stretch(mesh)
            print("STRESS", n, "over", round(over, 3), "bad", len(bad), bad[:4])
            for v in ("back", "front", "side"):
                shoot(cam, f"{a[3]}/{a[0]}_{n}_{v}.png", v)
        return
    party_moves.bake(R, mesh, arm, a[2], a[3] if len(a) > 3 else None, a[4].split(",") if len(a) > 4 else None)


if __name__ == "__main__":
    main()
