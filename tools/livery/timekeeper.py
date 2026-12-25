"""計時者（Hunyuan 雕刻素體無損整合版）：
- 基底為 Hunyuan3D 多視圖雕刻並經無損保 UV 減面之 `tk_base.glb`（19.2k 面，2048×2048 Body+Head PBR 圖集，100% 保留原始盲眼石雕、聖堂石柱肩甲與五層板岩裙甲，零程序化方塊拼貼）。
- 背後發條曲柄（back_handle）直接使用同套建模的 `tk_crank.glb` 非十字八角單側絞柄。
- 胸口報時機構：保留原模型凹陷暗窗、框線（chest_frame）與倒梯形議會石刻徽記（emblem_chest），內懸獨立 3D 六角鉛錘與麻繩（plumb_bob，綁於 Shell0）。
- 三階段剝落（Shell0..Shell15）：以 1.0mm 法線貼合複製原模型自身的外層石灰岩甲片（100% 原 UV 與貼圖），並僅將被覆蓋的底層網格像素壓深為氧化暗鐵色；P1–P2 外觀與原雕刻完全一致，P3 脫殼後自然露出無破洞的瘦削暗鐵機關內軀與空胸窗。
- 雙手握持長柄封牆石夯（tamper）採用 BiomechanicalHold + smooth_wrist_skinning，手背與前臂自然對齊（0 wrist warnings）。
用法：
  python3 tools/livery/timekeeper.py [assets/models/boss_timekeeper.glb] [tk_handle_track.json]
"""
import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from apose import APose, X, Y, Z
from council import (
    QUAD_IRON,
    BiomechanicalHold,
    beveled_box,
    ensure_council_material,
    merge_parts,
    smooth_wrist_skinning,
    triplanar_uv,
)
from gear import Gear
from glb import Glb
from heat_skin import apply_blender_heat_weights
from parts import normals
from riser import Chain, Riser
from stance import Clip, Pose, Rig, Stand, Stride, haft, perform, walking
from steps import smooth

# 原始檔放在 repo 旁邊的資料夾，不進版控
SRC_DIR = str(Path(__file__).resolve().parents[3] / "keeper-sources")
DEFAULT_TK_BASE = f"{SRC_DIR}/hunyuan/tk_base.glb"
DEFAULT_CRANK = f"{SRC_DIR}/hunyuan/tk_crank.glb"
DEFAULT_HAMMER = f"{SRC_DIR}/dwarven-war-hammer-uv.glb"
PLUMB_GLB = f"{SRC_DIR}/plumb-bob-dec.glb"

# ── 骨架（對齊英雄比例變形後的 tk_base.glb；Chest 維持 (0, 1.36, -0.01) 對齊雙王 Rewind/Wound 測試）──
BODY = APose(
    trunk=((0.98, -0.01), (1.14, -0.01), (1.36, -0.01), (1.58, -0.01), (1.72, 0.0)),
    shoulder=(0.245, 1.48, -0.025),
    elbow=(0.352, 1.25, -0.030),
    wrist=(0.438, 0.992, 0.022),
    thigh=(0.125, 0.90, -0.020),
    knee=(0.130, 0.52, -0.035),
    ankle=(0.142, 0.13, -0.065),
    grip=(0.438, 0.876, 0.052),
    # 嚴格走在裙甲與手腕／手掌之間的真空縫中央，隨寬肩外移 +0.025，零拉皮！
    armpit=(
        (0.68, 0.305),
        (0.85, 0.310),
        (1.00, 0.295),
        (1.16, 0.240),
        (1.32, 0.230),
        (1.48, 0.225),
    ),
    soft=(0.055, 0.055, 0.045),
    crotch=(0.92, 0.76),
)

# 五層板岩護裙平滑跟隨大腿擺動（同 gaffer.py COAT 做法，邁步蹲跪不撕裂）
TASSET = lambda p: smooth(0.64, 0.68, Y(p)) * smooth(1.04, 0.98, Y(p)) * (1.0 - BODY.arms(p))
REGIONS = [
    *BODY.regions(),
    Chain(["Hips"], [], Y, lambda p: TASSET(p) * smooth(0.90, 0.98, Y(p))),
    Chain(["RightUpperLeg", "LeftUpperLeg"], [(0.0, 0.09)], X, lambda p: TASSET(p) * smooth(0.96, 0.70, Y(p)) * 0.76),
]

# 與 test/mason.spec.ts Rewind 測試完全對齊的背後發條柄錨點
HANDLE_LOCAL = np.array([0.0, 1.41, -0.22], "f8")

# ── 16 塊剝落骨頭（Shell0 為胸口鉛錘，Shell1..15 為無損複製之原模型石灰岩外甲片）──
SHELL_BONES = [
    ("Shell0", "Chest", (0.0, 1.35, 0.145)),           # 胸口六角鉛錘＋懸繩
    ("Shell1", "Chest", (0.11, 1.36, 0.14)),           # 左胸石甲板
    ("Shell2", "Chest", (-0.11, 1.36, 0.14)),          # 右胸石甲板
    ("Shell3", "Neck", (0.0, 1.56, 0.11)),             # 前頸石領甲緣
    ("Shell4", "LeftUpperArm", (0.27, 1.49, -0.01)),   # 左聖堂石柱肩甲上層
    ("Shell5", "RightUpperArm", (-0.27, 1.49, -0.01)), # 右聖堂石柱肩甲上層
    ("Shell6", "LeftLowerArm", (0.39, 1.11, 0.01)),    # 左前臂石護腕
    ("Shell7", "RightLowerArm", (-0.39, 1.11, 0.01)),  # 右前臂石護腕
    ("Shell8", "LeftUpperLeg", (0.16, 0.88, 0.10)),    # 左前上層板岩裙甲
    ("Shell9", "RightUpperLeg", (-0.16, 0.88, 0.10)),  # 右前上層板岩裙甲
    ("Shell10", "LeftUpperLeg", (0.17, 0.74, 0.10)),   # 左前下層板岩裙甲
    ("Shell11", "RightUpperLeg", (-0.17, 0.74, 0.10)), # 右前下層板岩裙甲
    ("Shell12", "Chest", (0.12, 1.42, -0.13)),         # 左背上石甲板
    ("Shell13", "Chest", (-0.12, 1.42, -0.13)),        # 右背上石甲板
    ("Shell14", "LeftUpperArm", (0.31, 1.36, -0.02)),  # 左肩甲下層疊片
    ("Shell15", "RightUpperArm", (-0.31, 1.36, -0.02)),# 右肩甲下層疊片
]


def _load_uv_part(path, target_glb, name, tint=(1, 1, 1), metal_mult=0.15, rough_mult=1.0, desat=0.92):
    src = Glb(path)
    sg, tg = src.json, target_glb.json
    prim = sg["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = src.read(at["POSITION"]).astype("f8")
    nrm = src.read(at["NORMAL"]).astype("f8") if "NORMAL" in at else normals(pos, src.read(prim["indices"]).reshape(-1, 3))
    uv = src.read(at["TEXCOORD_0"]).astype("f4")
    tris = src.read(prim["indices"]).reshape(-1, 3).astype("u4")
    mat_src = sg["materials"][prim["material"]]
    pbr = dict(mat_src["pbrMetallicRoughness"])
    new_pbr = {
        "baseColorFactor": [*map(float, tint), 1.0],
        "roughnessFactor": float(rough_mult),
        "metallicFactor": float(metal_mult),
    }

    def _src(tex_obj):
        return tex_obj["source"] if "source" in tex_obj else tex_obj["extensions"]["EXT_texture_webp"]["source"]

    if "baseColorTexture" in pbr:
        si = _src(sg["textures"][pbr["baseColorTexture"]["index"]])
        im = np.asarray(Image.open(io.BytesIO(src.image(si))).convert("RGB"), "f4") / 255
        lum = (im @ [0.3, 0.59, 0.11])[..., None]
        im = im * (1.0 - desat) + lum * desat
        buf = io.BytesIO()
        Image.fromarray((np.clip(im, 0, 1) * 255).astype("u1")).save(buf, "JPEG", quality=92)
        tg["images"].append({"bufferView": target_glb.view(buf.getvalue()), "mimeType": "image/jpeg", "name": f"{name}_col"})
        tg["textures"].append({"sampler": 0, "source": len(tg["images"]) - 1})
        new_pbr["baseColorTexture"] = {"index": len(tg["textures"]) - 1}
    if "metallicRoughnessTexture" in pbr:
        si = _src(sg["textures"][pbr["metallicRoughnessTexture"]["index"]])
        raw = bytes(src.image(si))
        mime = sg["images"][si]["mimeType"]
        if mime == "image/webp":
            buf = io.BytesIO()
            Image.open(io.BytesIO(raw)).convert("RGB").save(buf, "JPEG", quality=90)
            raw, mime = buf.getvalue(), "image/jpeg"
        tg["images"].append({"bufferView": target_glb.view(raw), "mimeType": mime, "name": f"{name}_orm"})
        tg["textures"].append({"sampler": 0, "source": len(tg["textures"]) - 1})
        new_pbr["metallicRoughnessTexture"] = {"index": len(tg["textures"]) - 1}
    mat = {"pbrMetallicRoughness": new_pbr}
    if "normalTexture" in mat_src:
        si = _src(sg["textures"][mat_src["normalTexture"]["index"]])
        raw = bytes(src.image(si))
        mime = sg["images"][si]["mimeType"]
        if mime == "image/webp":
            buf = io.BytesIO()
            Image.open(io.BytesIO(raw)).convert("RGB").save(buf, "PNG")
            raw, mime = buf.getvalue(), "image/png"
        tg["images"].append({"bufferView": target_glb.view(raw), "mimeType": mime, "name": f"{name}_nrm"})
        tg["textures"].append({"sampler": 0, "source": len(tg["textures"]) - 1})
        mat["normalTexture"] = {"index": len(tg["textures"]) - 1}
    return pos, nrm, uv, tris, mat


class HunyuanSurfacePiece(Gear):
    """直接從 Hunyuan 原生雕刻網格無損抽取指定區域三角面（保留 100% 原始 UV 與 2048 PBR 貼圖，零雜訊變形！）。
    用於 chest_frame、emblem_chest 以及 Shell1..Shell15 三階剝落甲片。"""

    def __init__(self, name, bone, pos, nrm, uv, tris, mat_dict, offset=0.0008):
        super().__init__(name, bone)
        self.pos = pos
        self.nrm = nrm
        self.uv = uv
        self.tris = tris
        self.mat_dict = mat_dict
        self.offset = offset

    def build(self, glb):
        n_unit = self.nrm / np.maximum(np.linalg.norm(self.nrm, axis=1, keepdims=True), 1e-6)
        p_out = self.pos + n_unit * self.offset
        mat = {**self.mat_dict, "doubleSided": True}
        return p_out, n_unit, self.uv, self.tris, mat


def extract_hunyuan_piece(body_pos, body_nrm, body_uv, body_tris, mask_fn):
    tmid = body_pos[body_tris].mean(1)
    sel = body_tris[mask_fn(tmid)]
    if len(sel) == 0:
        return None
    uniq, inv = np.unique(sel.ravel(), return_inverse=True)
    return (
        body_pos[uniq].copy(),
        body_nrm[uniq].copy(),
        body_uv[uniq].copy(),
        inv.reshape(-1, 3).astype("u4"),
        sel,
    )


def clone_unmodified_body_material(glb):
    """複製一份未壓暗的原始 Hunyuan 石甲材質給剝落外殼（Shell1..15），確保 P1–P2 與原雕刻 100% 一致！"""
    g = glb.json
    orig_mat = g["materials"][0]
    pbr = orig_mat["pbrMetallicRoughness"]
    c_tex = pbr["baseColorTexture"]["index"]
    c_src = g["textures"][c_tex]["source"]
    raw_bytes = bytes(glb.image(c_src))
    mime = g["images"][c_src].get("mimeType", "image/jpeg")
    g["images"].append({"bufferView": glb.view(raw_bytes), "mimeType": mime, "name": "TK_Shell_OrigCol"})
    g["textures"].append({"sampler": 0, "source": len(g["images"]) - 1})
    new_pbr = {
        **pbr,
        "baseColorTexture": {"index": len(g["textures"]) - 1},
    }
    out = {"pbrMetallicRoughness": new_pbr}
    if "normalTexture" in orig_mat:
        out["normalTexture"] = dict(orig_mat["normalTexture"])
    return out


def apply_heroic_proportions(glb):
    """不重新生成 3D 模型，直接以 C1 連續空間形變將 ~6.7 頭身重塑為 ~8.8 頭身的巍峨暗魂哨兵比例：
    縮頭（~0.79×）、加寬聖堂石柱肩甲與胸廓、微收腰、拉長下肢，完整保留 4K/2K PBR 貼圖與法線。"""
    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = glb.read(at["POSITION"]).astype("f8").copy()
    tris = glb.read(prim["indices"]).reshape(-1, 3)

    lo, hi = pos.min(0), pos.max(0)
    mid = (lo + hi) * 0.5
    orig_h = max(hi[1] - lo[1], 1e-6)
    sc = 2.0 / orig_h
    p = (pos - [mid[0], lo[1], mid[2]]) * sc
    x, y, z = p[:, 0].copy(), p[:, 1].copy(), p[:, 2].copy()

    # 1. 頭部與上頸平滑縮小至 ~0.79×（繞領口樞軸 y=1.60 縮放，無接縫）
    w_head = smooth(1.56, 1.72, y)
    s_head = 1.0 - 0.21 * w_head
    x = x * s_head
    z = z * s_head
    y = 1.60 + (y - 1.60) * s_head

    # 2. 聖堂石柱肩甲與胸廓加寬加厚（V 字威武倒三角）
    w_sh = smooth(1.16, 1.48, y) * smooth(1.70, 1.56, y)
    x = x * (1.0 + 0.16 * w_sh)
    z = z * (1.0 + 0.12 * w_sh)

    # 3. 微收腰線強化胸肩寬厚感
    w_waist = smooth(0.84, 1.02, y) * smooth(1.22, 1.06, y)
    x = x * (1.0 - 0.05 * w_waist)

    # 4. 手臂隨寬肩平滑外移，保持手腕與裙甲間距
    w_arm = smooth(0.22, 0.34, np.abs(x)) * smooth(0.82, 1.30, y)
    x = x + np.sign(x) * 0.032 * w_arm

    # 5. 微幅拉長下肢，整體更顯高挑震懾
    y = y + 0.075 * np.minimum(y, 1.00)
    y_min, y_max = y.min(), y.max()
    y = (y - y_min) * (2.0 / max(y_max - y_min, 1e-6))

    p_out = np.stack([x, y, z], axis=1)
    pos_out = (p_out / sc + [mid[0], lo[1], mid[2]]).astype("f4")
    at["POSITION"] = glb.add(pos_out, "VEC3")
    if "NORMAL" in at:
        at["NORMAL"] = glb.add(normals(pos_out.astype("f8"), tris).astype("f4"), "VEC3")


def carve_empty_chest_niche(glb):
    """在綁定前將素體胸窗內原有的鉛錘凸起平滑內推為深邃平坦暗腔，
    讓第一階段懸掛獨立 3D 六角鉛錘（Shell0），第三階段脫落後呈現真正中空的空胸窗。"""
    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = glb.read(at["POSITION"]).astype("f8").copy()
    lo, hi = pos.min(0), pos.max(0)
    mid = (lo + hi) * 0.5
    sc = 2.0 / max(hi[1] - lo[1], 1e-6)
    p_norm = (pos - [mid[0], lo[1], mid[2]]) * sc
    w = (
        smooth(0.056, 0.038, np.abs(p_norm[:, 0]))
        * smooth(1.242, 1.268, p_norm[:, 1])
        * smooth(1.438, 1.412, p_norm[:, 1])
        * smooth(0.08, 0.12, p_norm[:, 2])
    )
    target_z = np.minimum(p_norm[:, 2], 0.126)
    p_norm[:, 2] = p_norm[:, 2] * (1.0 - w) + target_z * w
    pos_out = p_norm / sc + [mid[0], lo[1], mid[2]]
    at["POSITION"] = glb.add(pos_out.astype("f4"), "VEC3")


class WornFrame:
    """石殼底下的軀架：殼蓋住的地方往骨頭收細、染成舊鐵色。殼掛著時完全看不到，脫落後人瘦一圈。

    蓋住的三角面另有自己的一份頂點，顏色才不會滲到旁邊沒蓋住的面；只有四周都被蓋住的點會往裡收，邊緣接得回去。
    """

    IRON = (0.30, 0.31, 0.34)
    NICHE = (0.12, 0.13, 0.16)
    #: 收到離骨頭多近、超出的部分留多少
    ARM = (0.045, 0.30)
    LEG = (0.092, 0.12)
    TRUNK = (0.80, 0.78)

    def __init__(self, pos, tris, covered):
        self.pos, self.tris = pos, tris
        self.inside = np.zeros(len(tris), bool)
        self.inside[covered] = True

    @staticmethod
    def _toward(p, axis, keep):
        """往骨頭的方向收"""
        core, rest = keep
        out = p - axis
        r = np.linalg.norm(out, axis=1, keepdims=True)
        want = np.where(r > core, core + (r - core) * rest, r)
        return axis + out * want / np.maximum(r, 1e-6)

    def shrunk(self):
        p, y = self.pos, self.pos[:, 1]
        side = np.where(p[:, 0] < 0, -1.0, 1.0)

        def along(knots):
            k = np.array(knots, "f8")
            k = k[np.argsort(k[:, 1])]
            return np.stack([np.interp(y, k[:, 1], k[:, 0]) * side, y, np.interp(y, k[:, 1], k[:, 2])], 1)

        trunk = p.copy()
        trunk[:, 0] *= self.TRUNK[0]
        trunk[:, 2] = -0.01 + (p[:, 2] + 0.01) * self.TRUNK[1]
        arm = self._toward(p, along([BODY.shoulder, BODY.elbow, BODY.wrist]), self.ARM)
        leg = self._toward(p, along([BODY.thigh, BODY.knee]), self.LEG)
        k = BODY.arms(p)[:, None]
        body = np.where((y < 1.05)[:, None], leg, trunk)
        return body * (1 - k) + arm * k

    def dress(self, glb):
        attrs = glb.json["meshes"][0]["primitives"][0]["attributes"]
        # 同一個位置可能因為貼圖接縫有好幾個頂點，要一起動才不會裂開
        _, spot = np.unique(self.pos.round(5), axis=0, return_inverse=True)
        spot = spot.ravel()
        open_ = np.zeros(spot.max() + 1, bool)
        open_[spot[self.tris[~self.inside]].ravel()] = True
        moved = np.where(open_[spot][:, None], self.pos, self.shrunk())

        own, inv = np.unique(self.tris[self.inside], return_inverse=True)
        tris = self.tris.copy()
        tris[self.inside] = inv.reshape(-1, 3) + len(self.pos)
        color = np.ones((len(self.pos) + len(own), 4), "f4")
        color[len(self.pos):, :3] = self.IRON
        p = self.pos
        niche = (
            smooth(0.050, 0.036, np.abs(p[:, 0]))
            * smooth(1.248, 1.272, p[:, 1])
            * smooth(1.432, 1.408, p[:, 1])
            * smooth(0.09, 0.118, p[:, 2])
        )[:, None]
        color[: len(p), :3] = color[: len(p), :3] * (1 - niche) + np.array(self.NICHE) * niche
        for name, kind in (("NORMAL", "VEC3"), ("TEXCOORD_0", "VEC2"), ("JOINTS_0", "VEC4"), ("WEIGHTS_0", "VEC4")):
            v = glb.read(attrs[name])
            attrs[name] = glb.add(np.concatenate([v, v[own]]), kind)
        attrs["POSITION"] = glb.add(np.concatenate([self.pos, moved[own]]).astype("f4"), "VEC3", True)
        attrs["COLOR_0"] = glb.add(color, "VEC4")
        glb.json["meshes"][0]["primitives"][0]["indices"] = glb.add(tris.ravel().astype("u4"), "SCALAR")


def plated(mid):
    """哪些三角面算石殼：軀幹、肩、前臂、裙甲。胸窗、徽記、腰帶、手肘、手、大腿留在身上"""
    x, y, z = np.abs(mid[:, 0]), mid[:, 1], mid[:, 2]
    arm = BODY.arms(mid) > 0.5
    window = (x < 0.088) & (y > 1.20) & (y < 1.70) & (z > 0.04)
    trunk = ~arm & (y > 1.17) & (y < 1.63) & ~window
    pauldron = arm & (y > 1.29) & (y < 1.63)
    bracer = arm & (y > 1.03) & (y < 1.21)
    leg = np.hypot(x - BODY.thigh[0], z - BODY.thigh[2])
    skirt = ~arm & (y > 0.62) & (y < 1.04) & (leg > 0.10)
    return trunk | pauldron | bracer | skirt


class SculptedTamper(Gear):
    """長柄封牆石夯：保留 dwarven-war-hammer-uv.glb 的完整 UV 與雕刻法線貼圖，
    錘頭收斂為修長建築重夯比例（不壓垮角色頭肩比），去飽和為冷灰玄武岩＋氧化鍛鐵。"""

    def __init__(self, name, bone, path, grip):
        super().__init__(name, bone)
        self.path = path
        self.grip = np.asarray(grip, "f8")

    def build(self, glb):
        p, n, uv, t, mat = _load_uv_part(
            self.path, glb, self.name, tint=(0.44, 0.46, 0.50), metal_mult=0.18, rough_mult=0.94, desat=0.96
        )
        centered = p - p.mean(0)
        _, _, vt = np.linalg.svd(centered, full_matrices=False)
        shaft_axis, head_axis = vt[0], vt[1]
        side_axis = np.cross(head_axis, shaft_axis)
        side_axis /= np.linalg.norm(side_axis)
        proj = centered @ shaft_axis
        lo_p, hi_p = proj.min(), proj.max()
        span = hi_p - lo_p
        r_lo = np.linalg.norm(centered[proj < lo_p + span * 0.22] - np.outer(centered[proj < lo_p + span * 0.22] @ shaft_axis, shaft_axis), axis=1).mean()
        r_hi = np.linalg.norm(centered[proj > hi_p - span * 0.22] - np.outer(centered[proj > hi_p - span * 0.22] @ shaft_axis, shaft_axis), axis=1).mean()
        if r_lo > r_hi:
            shaft_axis = -shaft_axis
            side_axis = np.cross(head_axis, shaft_axis)
            side_axis /= np.linalg.norm(side_axis)
        basis = np.stack([side_axis, head_axis, shaft_axis], axis=0)
        pos = centered @ basis.T
        nrm = n @ basis.T
        z_norm = (pos[:, 2] - pos[:, 2].min()) / max(pos[:, 2].max() - pos[:, 2].min(), 1e-6)
        head_k = smooth(0.60, 0.72, z_norm)
        pos[:, 2] = np.where(head_k > 0.5, pos[:, 2] * 0.92 + 0.32, pos[:, 2] * 1.62)
        # 修長建築石夯比例（縮小錘頭橫截面，避免巨型魔術方塊感）
        pos[:, 0] *= 0.68 * (1.0 - head_k) + 0.68 * head_k
        pos[:, 1] *= 0.68 * (1.0 - head_k) + 0.74 * head_k
        sc = 1.54 / max(pos[:, 2].max() - pos[:, 2].min(), 1e-6)
        pos *= sc
        z_mid = (pos[:, 2].min() + pos[:, 2].max()) * 0.5
        pos[:, 2] -= z_mid - 0.18
        pos += self.grip
        return pos, nrm, uv, t, mat


class SculptedPlumbBob(Gear):
    """胸窗內獨立懸吊的六角鉛錘＋舊麻繩（掛於 Shell0，第三階段脫落留出深邃空胸窗）。"""

    def __init__(self, name, bone, path, center, height=0.14):
        super().__init__(name, bone)
        self.path = path
        self.center = np.asarray(center, "f8")
        self.height = height

    def build(self, glb):
        p, n, uv, t, mat = _load_uv_part(
            self.path, glb, self.name, tint=(0.82, 0.84, 0.88), metal_mult=0.38, rough_mult=0.62, desat=0.96
        )
        lo, hi = p.min(0), p.max(0)
        sc = self.height / max(hi[1] - lo[1], 1e-6)
        pos = (p - (lo + hi) * 0.5) * np.array([sc * 1.25, sc, sc * 1.25]) + self.center
        # 加上上方垂直懸繩（共用貼圖中心冷灰暗調 UV）
        cord_p, cord_n, cord_t = beveled_box(
            (self.center[0], self.center[1] + self.height * 0.72, self.center[2]),
            (0.0032, self.height * 0.36, 0.0032),
            bevel=0.001,
        )
        cord_uv = np.full((len(cord_p), 2), 0.15, dtype="f4")
        all_p = np.concatenate([pos, cord_p], axis=0)
        all_n = np.concatenate([n, cord_n], axis=0)
        all_uv = np.concatenate([uv, cord_uv], axis=0)
        all_t = np.concatenate([t, cord_t + len(pos)], axis=0).astype("u4")
        return all_p, all_n, all_uv, all_t, mat


class HunyuanWindlassCrank(Gear):
    """直接使用 BlindfoldKnight_final.glb 內建的非十字八角單側發條曲柄（tk_crank.glb），
    對齊至 HANDLE_LOCAL 供砌石像 Rewind 精準握持轉動。"""

    def __init__(self, name, bone, crank_path, anchor):
        super().__init__(name, bone)
        self.crank_path = crank_path
        self.anchor = np.asarray(anchor, "f8")

    def build(self, glb):
        src = Glb(self.crank_path)
        ps, ns, ts = [], [], []
        off = 0
        for prim in src.json["meshes"][0]["primitives"]:
            at = prim["attributes"]
            p = src.read(at["POSITION"]).astype("f8")
            t = src.read(prim["indices"]).reshape(-1, 3).astype("u4")
            n = src.read(at["NORMAL"]).astype("f8") if "NORMAL" in at else normals(p, t)
            ps.append(p)
            ns.append(n)
            ts.append(t + off)
            off += len(p)
        pos = np.concatenate(ps, axis=0)
        nrm = np.concatenate(ns, axis=0)
        tris = np.concatenate(ts, axis=0).astype("u4")
        # 等比對齊至 2.0 身高比例並錨定於 HANDLE_LOCAL
        lo, hi = pos.min(0), pos.max(0)
        pos = (pos - (lo + hi) * 0.5) * (2.0 / 1.862) + self.anchor + np.array([0.03, -0.01, 0.02])
        uv = triplanar_uv(pos, nrm, QUAD_IRON, scale=4.5)
        mat = ensure_council_material(glb, tint=(0.80, 0.83, 0.88), rough_mult=0.62, metal_mult=0.78)
        return pos, nrm, uv, tris, mat


def build_gear(glb, crank_src, hammer_src, body_pos, body_nrm, body_uv, body_tris):
    grip_r = BODY.mirror(BODY.grip, -1)
    shell_mat = clone_unmodified_body_material(glb)

    pieces = [
        SculptedTamper("tamper", "HandR", hammer_src, grip_r),
        HunyuanWindlassCrank("back_handle", "Chest", crank_src, HANDLE_LOCAL),
        SculptedPlumbBob("plumb_bob", "Shell0", PLUMB_GLB, (0.0, 1.335, 0.156), height=0.132),
    ]

    # 無損抽取 Hunyuan 原生胸框與胸口倒梯形徽記（0.4mm 貼合，零突兀外加積木！）
    cf = extract_hunyuan_piece(
        body_pos, body_nrm, body_uv, body_tris,
        lambda m: (np.abs(m[:, 0]) < 0.088) & (m[:, 1] > 1.21) & (m[:, 1] < 1.47) & (m[:, 2] > 0.13)
        & ((np.abs(m[:, 0]) > 0.048) | (m[:, 1] < 1.26) | (m[:, 1] > 1.42)),
    )
    if cf is not None:
        pieces.append(HunyuanSurfacePiece("chest_frame", "Chest", *cf[:4], shell_mat, offset=0.0004))

    em = extract_hunyuan_piece(
        body_pos, body_nrm, body_uv, body_tris,
        lambda m: (np.abs(m[:, 0]) < 0.055) & (m[:, 1] >= 1.47) & (m[:, 1] < 1.545) & (m[:, 2] > 0.12),
    )
    if em is not None:
        pieces.append(HunyuanSurfacePiece("emblem_chest", "Chest", *em[:4], shell_mat, offset=0.0004))

    # 石殼整片取自原本的雕刻，每一面歸給最近的那一塊（左右不互借），掛著時跟原樣一致
    mid = body_pos[body_tris].mean(1)
    covered = np.flatnonzero(plated(mid))
    at = np.array([p for _, _, p in SHELL_BONES[1:]])
    gap = np.linalg.norm(mid[covered][:, None] - at[None], axis=2)
    gap += 9.0 * (np.sign(mid[covered][:, None, 0]) * at[None, :, 0] < -0.01)
    # 手臂上的面只歸手臂的殼，身上的面只歸身上的殼
    on_arm = BODY.arms(mid[covered]) > 0.5
    arm_shell = np.array(["Arm" in parent for _, parent, _ in SHELL_BONES[1:]])
    gap += 9.0 * (on_arm[:, None] != arm_shell[None])
    owner = gap.argmin(1)
    for k, (bone, _, _) in enumerate(SHELL_BONES[1:]):
        mine = np.zeros(len(body_tris), bool)
        mine[covered[owner == k]] = True
        ex = extract_hunyuan_piece(body_pos, body_nrm, body_uv, body_tris, lambda _, mine=mine: mine)
        if ex is not None:
            pieces.append(HunyuanSurfacePiece(f"shell_{bone[5:]}", bone, *ex[:4], shell_mat, offset=0.0010))

    WornFrame(body_pos, body_tris, covered).dress(glb)
    return pieces


def biomechanical_holds():
    """以 BiomechanicalHold 取代無方向約束之單純旋轉，讓雙手手背與前臂軸線自然對齊。"""
    holds = {}
    for side, s in (("Left", 1.0), ("Right", -1.0)):
        wrist = np.array([s * BODY.wrist[0], BODY.wrist[1], BODY.wrist[2]], "f8")
        elbow = np.array([s * BODY.elbow[0], BODY.elbow[1], BODY.elbow[2]], "f8")
        grip = np.array([s * BODY.grip[0], BODY.grip[1], BODY.grip[2]], "f8")
        fore_axis = wrist - elbow
        fore_axis /= np.linalg.norm(fore_axis)
        holds[side] = BiomechanicalHold(
            f"Hand{side[0]}",
            grip,
            (0.0, 0.0, 1.0),
            roll=130.0,
            dorsal_rest=(s, 0.15, 0.0),
            forearm_axis=fore_axis,
            forearm_dorsal=(s, 0.15, 0.0),
            max_bend_deg=56.0,
        )
    return holds


# ── 19 段動作（正面待機完整露出胸口鉛錘與徽記；雙手握柄手腕自然對齊）──
FEET = {
    "Left": Stand((0.142, 0.13, 0.03), (0.14, 0, 1), (0, 6, 0)),
    "Right": Stand((-0.142, 0.13, -0.05), (-0.14, 0, 1), (0, -6, 0)),
}
OUT_R, OUT_L = (-0.62, 1.24, 0.16), (0.50, 1.10, 0.30)


def pose(hips, spine, chest, head, right, way, span=0.26, er=OUT_R, el=OUT_L, **legs):
    trunk = {
        "Hips": spine,
        "Spine": spine,
        "Chest": chest,
        "Neck": tuple(v * 0.35 for v in head),
        "Head": tuple(v * 0.65 for v in head),
    }
    return Pose(trunk, haft(right, er, way, span, el), hips, {**FEET, **{k: Stand(*v) for k, v in legs.items()}})


# 待機：雙手自然共握長柄石夯斜立於身側（零肩塌、零左手懸空、零手腕超限），正面 100% 露出胸口鉛錘與議會徽記
IDLE = pose((0, -0.015, 0), (2, 0, 0), (2, 0, 0), (1, 0, 0), (-0.19, 0.94, 0.36), (0.14, 0.96, 0.24), 0.25, (-0.60, 1.08, 0.22), (0.40, 1.18, 0.28))
TICK = pose((0, -0.022, 0.0), (2, 0, 0), (3, 0, 0), (0, 0, 0), (-0.19, 0.93, 0.37), (0.14, 0.97, 0.22), 0.25, (-0.60, 1.07, 0.22), (0.40, 1.17, 0.28))

RAGE_A = pose((0, -0.05, 0.02), (6, -5, 4), (10, -4, -3), (8, 8, -5), (-0.22, 1.10, 0.32), (-0.18, 0.88, 0.44), 0.24)
RAGE_B = pose((0.02, -0.07, 0.04), (10, 4, -4), (12, 6, 4), (-4, -10, 6), (-0.19, 1.06, 0.34), (-0.14, 0.84, 0.52), 0.24)
RAGE_C = pose((-0.02, -0.04, 0.01), (7, -2, 2), (9, -6, -4), (12, 4, -4), (-0.25, 1.12, 0.29), (-0.22, 0.88, 0.42), 0.24)

WIND_DEF = pose((0, -0.02, -0.08), (-6, 0, 0), (-12, 0, 0), (14, 0, 0), (-0.10, 1.64, 0.04), (0.0, 0.52, -0.85), 0.24, (-0.66, 1.58, 0.2), (0.66, 1.58, 0.2))
HIT_DEF = pose((0, -0.24, 0.16), (18, 0, 0), (22, 0, 0), (-20, 0, 0), (-0.08, 0.80, 0.56), (0.0, -0.28, 0.96), 0.24, (-0.62, 0.98, 0.4), (0.62, 0.98, 0.4))

WIND_TOLL = pose((0, 0.03, -0.04), (-6, 0, 0), (-12, 0, 0), (10, 0, 0), (-0.12, 1.62, 0.20), (0.04, 0.96, 0.26), 0.24, (-0.62, 1.54, 0.14), (0.62, 1.54, 0.14))
HIT_TOLL = pose((0, -0.28, 0.08), (18, 0, 0), (22, 0, 0), (-14, 0, 0), (-0.10, 0.80, 0.42), (0.02, -0.94, 0.34), 0.24, (-0.62, 1.06, 0.16), (0.62, 1.06, 0.16))

WIND_FALL = pose(
    (0, 0.12, -0.14), (-14, -8, 0), (-18, -8, 0), (20, 8, 0),
    (-0.22, 1.76, -0.04), (-0.08, 0.88, -0.46), 0.24,
    (-0.68, 1.68, 0.15), (0.64, 1.64, 0.18),
    Left=((0.15, 0.15, 0.18), (0.15, 0, 1), (-8, 6, 0)),
)
HIT_FALL = pose(
    (0, -0.36, 0.26), (28, 4, 0), (30, 4, 0), (-30, -4, 0),
    (-0.10, 0.62, 0.66), (0.0, -0.52, 0.85), 0.24,
    (-0.60, 0.84, 0.48), (0.60, 0.84, 0.48),
    Left=((0.15, 0.13, 0.32), (0.15, 0, 1), (0, 6, 0)),
    Right=((-0.15, 0.13, -0.24), (-0.15, 0, 1), (35, -6, 0)),
)

WIND_SWEEP = pose(
    (0, -0.08, -0.06), (4, -22, 0), (4, -32, 0), (2, 36, 0),
    (-0.34, 1.08, 0.04), (-0.70, 0.20, -0.68), 0.24,
    (-0.74, 1.18, -0.28), (0.38, 1.08, 0.38),
    Left=((0.16, 0.13, 0.16), (0.16, 0, 1), (0, 8, 0)),
    Right=((-0.16, 0.13, -0.18), (-0.16, 0, 1), (18, -8, 0)),
)
PASS_SWEEP = pose(
    (0, -0.12, 0.08), (8, 0, 0), (8, 0, 0), (-6, 0, 0),
    (-0.08, 0.94, 0.54), (-0.10, -0.06, 0.99), 0.24,
    (-0.66, 1.10, 0.12), (0.66, 1.10, 0.12),
    Left=((0.16, 0.13, 0.20), (0.16, 0, 1), (0, 8, 0)),
    Right=((-0.16, 0.13, -0.16), (-0.16, 0, 1), (16, -8, 0)),
)
HIT_SWEEP = pose(
    (0, -0.12, 0.12), (8, 22, 0), (8, 32, 0), (-4, -34, 0),
    (0.28, 0.98, 0.50), (0.82, -0.06, 0.57), 0.24,
    (-0.42, 1.12, 0.44), (0.72, 1.06, -0.22),
    Left=((0.16, 0.13, 0.24), (0.16, 0, 1), (0, 8, 0)),
    Right=((-0.16, 0.13, -0.20), (-0.16, 0, 1), (22, -8, 0)),
)

WIND_SEAL = pose(
    (0, -0.08, -0.14), (-4, -12, 0), (-4, -14, 0), (4, 18, 0),
    (-0.32, 1.18, 0.08), (0.58, 0.22, 0.78), 0.24,
    (-0.76, 1.24, -0.18), (0.56, 1.14, 0.04),
)
HIT_SEAL = pose(
    (0, -0.14, 0.26), (18, 0, 0), (20, 0, 0), (-20, 0, 0),
    (-0.18, 1.08, 0.58), (0.48, 0.14, 0.86), 0.24,
    (-0.68, 1.16, 0.22), (0.60, 1.12, 0.22),
)

FLINCH = pose((0, -0.05, -0.08), (-5, 6, 2), (-8, 8, 3), (-4, -10, 3), (-0.26, 1.08, 0.26), (-0.08, 0.94, 0.34), 0.24)
KNEEL = pose(
    (0, -0.44, 0.04), (16, 0, 0), (18, 0, 0), (14, 0, 0),
    (-0.20, 0.68, 0.36), (0.06, 0.75, 0.66), 0.24,
    Left=((0.15, 0.13, 0.16), (0.15, 0, 1), (0, 6, 0)),
    Right=((-0.15, 0.13, -0.26), (-0.15, 0, 0.8), (65, -6, 0)),
)
DOWN = pose(
    (0, -0.56, 0.10), (24, 0, 0), (22, 0, 0), (16, 0, 0),
    (-0.22, 0.46, 0.44), (0.26, 0.14, 0.96), 0.24,
    (-0.62, 0.72, 0.22), (0.62, 0.72, 0.22),
    Left=((0.16, 0.13, -0.14), (0.15, -0.35, 1), (62, 6, 0)),
    Right=((-0.16, 0.13, -0.18), (-0.15, -0.35, 1), (66, -6, 0)),
)
FEIGN_TWITCH = pose(
    (0, -0.55, 0.10), (22, 2, 1), (20, 2, -1), (18, -3, 2),
    (-0.22, 0.47, 0.44), (0.26, 0.16, 0.95), 0.24,
    (-0.62, 0.72, 0.22), (0.62, 0.72, 0.22),
    Left=((0.16, 0.13, -0.14), (0.15, -0.35, 1), (62, 6, 0)),
    Right=((-0.16, 0.13, -0.18), (-0.15, -0.35, 1), (66, -6, 0)),
)

WOUND_1 = pose(
    (0, -0.48, 0.06), (36, 0, 0), (26, 0, 0), (12, 0, 0),
    (-0.22, 0.60, 0.42), (0.12, 0.44, 0.88), 0.24,
    Left=((0.15, 0.13, -0.06), (0.15, -0.2, 1), (45, 6, 0)),
    Right=((-0.15, 0.13, -0.12), (-0.15, -0.2, 1), (50, -6, 0)),
)
WOUND_2 = pose(
    (0, -0.32, 0.02), (24, 0, 0), (18, 0, 0), (8, 0, 0),
    (-0.23, 0.76, 0.36), (0.08, 0.68, 0.72), 0.24,
    Left=((0.14, 0.13, 0.03), (0.15, 0, 1), (12, 6, 0)),
    Right=((-0.14, 0.13, -0.08), (-0.15, 0, 1), (20, -6, 0)),
)
WOUND_3 = pose((0, -0.15, 0.0), (12, 0, 0), (10, 0, 0), (4, 0, 0), (-0.24, 0.96, 0.30), (-0.05, 0.90, 0.42), 0.24)
WOUND_4 = pose((0, -0.04, 0.0), (4, 0, 0), (4, 0, 0), (2, 0, 0), (-0.25, 1.03, 0.30), (-0.05, 0.94, 0.33), 0.24)

RISE_1 = pose(
    (0, -0.54, 0.10), (40, -6, 4), (30, -8, -4), (16, 8, -4),
    (-0.24, 0.54, 0.46), (0.08, 0.62, 0.78), 0.24,
    Left=((0.16, 0.13, -0.10), (0.15, -0.3, 1), (55, 6, 0)),
    Right=((-0.16, 0.13, -0.18), (-0.15, -0.3, 1), (62, -6, 0)),
)
RISE_2 = pose(
    (0, -0.36, 0.06), (28, 8, -5), (22, 6, 6), (-6, -12, 5),
    (-0.23, 0.72, 0.38), (-0.06, 0.76, 0.64), 0.24,
    Left=((0.15, 0.13, 0.06), (0.15, 0, 1), (18, 6, 0)),
    Right=((-0.15, 0.13, -0.14), (-0.15, 0, 1), (32, -6, 0)),
)
RISE_3 = pose(
    (0.03, -0.20, 0.04), (18, -7, 4), (16, -6, -5), (8, 10, -4),
    (-0.25, 0.86, 0.34), (-0.12, 0.86, 0.50), 0.24,
    Left=((0.145, 0.13, 0.05), (0.15, 0, 1), (6, 6, 0)),
    Right=((-0.145, 0.13, -0.06), (-0.15, 0, 1), (10, -6, 0)),
)
RISE_4 = pose((-0.02, -0.10, 0.02), (10, 5, -3), (12, 5, 4), (2, -8, 5), (-0.23, 1.04, 0.30), (-0.14, 0.88, 0.45), 0.24)


def raising(name, top):
    return Clip(name, (0, IDLE), (0.033, IDLE), (0.45, top), (0.733, top))


def striking(name, top, hit, *way, heavy=False):
    hold = [(0.15, top)] if heavy else []
    return Clip(name, (0, top), (0.033, top), *hold, *way, (0.267, hit), (0.4, hit), (0.667, IDLE))


CLIPS = [
    Clip("Idle", (0, IDLE), (1.4, TICK), (2.8, IDLE)),
    Clip("IdleRage", (0, RAGE_A), (0.55, RAGE_B), (0.7, RAGE_B), (1.2, RAGE_C), (1.85, RAGE_B), (2.4, RAGE_A)),
    walking("Walk", IDLE, Stride(0.96, 1.4, 0.68, 0.07, 0.015, 0.022, 16), 3, 2),
    raising("Windup", WIND_DEF),
    striking("Strike", WIND_DEF, HIT_DEF),
    raising("WindupToll", WIND_TOLL),
    striking("StrikeToll", WIND_TOLL, HIT_TOLL, heavy=True),
    raising("WindupFall", WIND_FALL),
    striking("StrikeFall", WIND_FALL, HIT_FALL, heavy=True),
    raising("WindupSweep", WIND_SWEEP),
    striking("StrikeSweep", WIND_SWEEP, HIT_SWEEP, (0.17, PASS_SWEEP)),
    raising("WindupSeal", WIND_SEAL),
    striking("StrikeSeal", WIND_SEAL, HIT_SEAL),
    Clip("Hit", (0, IDLE), (0.133, FLINCH), (0.25, FLINCH), (0.6, IDLE)),
    Clip("Fall", (0, FLINCH), (0.28, FLINCH), (0.75, KNEEL), (1.25, DOWN), (1.5, DOWN)),
    Clip("Down", (0, DOWN), (1.0, DOWN)),
    Clip("FeignDown", (0, DOWN), (0.65, DOWN), (0.75, FEIGN_TWITCH), (0.88, DOWN), (2.0, DOWN)),
    Clip(
        "Wound",
        (0.0, DOWN),
        (0.30, DOWN),
        (0.45, WOUND_1),
        (0.85, WOUND_1),
        (1.00, WOUND_2),
        (1.45, WOUND_2),
        (1.62, WOUND_3),
        (2.10, WOUND_3),
        (2.28, WOUND_4),
        (2.70, WOUND_4),
        (3.00, IDLE),
    ),
    Clip(
        "RiseAlone",
        (0.0, DOWN),
        (0.45, RISE_1),
        (0.90, DOWN),
        (1.40, RISE_1),
        (1.90, RISE_2),
        (2.35, RISE_3),
        (2.85, RISE_4),
        (3.25, RAGE_B),
        (3.50, RAGE_A),
    ),
]


def dump_handle_track(rig, clip_name="Wound", out_path=None):
    if not out_path:
        return
    from stance import matrix

    glb = rig.glb
    anim = next(a for a in glb.json["animations"] if a["name"] == clip_name)
    nodes = glb.json["nodes"]
    skin = glb.json["skins"][0]
    by_name = {nodes[k]["name"]: k for k in skin["joints"]}
    clock = glb.read(anim["samplers"][0]["input"]).ravel()
    tracks = {}
    for ch in anim["channels"]:
        name = nodes[ch["target"]["node"]]["name"]
        vals = glb.read(anim["samplers"][ch["sampler"]]["output"])
        tracks[(name, ch["target"]["path"])] = vals
    rest_chest = rig.rest["Chest"]
    local_pt = np.linalg.inv(rest_chest) @ np.array([*HANDLE_LOCAL, 1.0])
    pts = []
    for i, t in enumerate(clock):
        world = np.eye(4)
        for bone in ("Hips", "Spine", "Chest"):
            n = nodes[by_name[bone]]
            tr = tracks.get((bone, "translation"))
            ro = tracks.get((bone, "rotation"))
            pos = tr[i] if tr is not None else np.array(n.get("translation", [0, 0, 0]), "f8")
            q = ro[i] if ro is not None else np.array(n.get("rotation", [0, 0, 0, 1]), "f8")
            m = np.eye(4)
            m[:3, :3] = matrix(q)
            m[:3, 3] = pos
            world = world @ m
        wpt = (world @ local_pt)[:3]
        pts.append({"t": float(t), "p": [float(v) for v in wpt]})
    with open(out_path, "w") as f:
        json.dump(pts, f)
    print("HANDLE_TRACK", out_path, len(pts))


def main(*args):
    if len(args) == 0:
        src, hammer_src, out, track_out = DEFAULT_TK_BASE, DEFAULT_HAMMER, "assets/models/boss_timekeeper.glb", None
    elif len(args) == 1:
        src, hammer_src, out, track_out = DEFAULT_TK_BASE, DEFAULT_HAMMER, args[0], None
    elif len(args) == 2:
        src, hammer_src, out, track_out = DEFAULT_TK_BASE, DEFAULT_HAMMER, args[0], args[1]
    else:
        # 相容舊式 3～4 參數 CLI；若傳入舊 female-knight 則自動導向無損 Hunyuan tk_base.glb
        raw_src = args[0]
        src = DEFAULT_TK_BASE if "female-knight" in raw_src else raw_src
        hammer_src = args[1]
        out = args[2]
        track_out = args[3] if len(args) > 3 else None

    glb = Glb(src)
    if "samplers" not in glb.json or not glb.json["samplers"]:
        glb.json["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]

    apply_heroic_proportions(glb)
    carve_empty_chest_niche(glb)
    riser = Riser(glb, BODY.joints(), REGIONS, ())
    riser.rise("timekeeper")
    apply_blender_heat_weights(glb, BODY.joints(), smooth_iters=3)
    smooth_wrist_skinning(glb, blend_start=0.42, blend_end=1.08, radius=0.13)

    for name, parent, at in SHELL_BONES:
        glb.add_bone(name, parent, at=at)

    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    body_pos = glb.read(at["POSITION"]).astype("f8")
    body_nrm = glb.read(at["NORMAL"]).astype("f8")
    body_uv = glb.read(at["TEXCOORD_0"]).astype("f4")
    body_tris = glb.read(prim["indices"]).reshape(-1, 3).astype("u4")

    for piece in build_gear(glb, DEFAULT_CRANK, hammer_src, body_pos, body_nrm, body_uv, body_tris):
        piece.hang(glb)

    rig = Rig(glb, biomechanical_holds(), bend=62, ease=0.10)
    perform(rig, CLIPS)
    dump_handle_track(rig, "Wound", track_out)
    glb.save(out)
    check = Glb(out)
    tris = sum(check.json["accessors"][p["indices"]]["count"] // 3 for m in check.json["meshes"] for p in m["primitives"])
    print(f"OK {out} tris={tris} clips={len(check.json['animations'])}")


if __name__ == "__main__":
    main(*sys.argv[1:])
