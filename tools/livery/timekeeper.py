"""計時者（黑暗靈魂等級重製版）：
基底為真實雕刻的哥德全甲騎士（female-knight-in-armor.glb），切除紅色頭羽與側劍，
重染為風化深灰石造／氧化鍛鐵盔甲（零圓柱、零 PVC 管、零裸體人偶感）；
武器為減面後的雕刻矮人戰鎚（dwarven-war-hammer-dec.glb）加長改造成長柄封牆石夯；
胸口鉛錘（Shell0）採真實花崗岩碎塊（granite-cliff-rock-dec.glb）；
第三階段剝落外殼（Shell1..Shell7）採真實裂層板岩（flat-slate-rock-dec.glb）；
背後上發條石柄採真實鑿石橫槓（flat-slate-rock-dec.glb），徹底擺脫幾何積木與圓柱啞鈴。
用法：
  python3 tools/livery/timekeeper.py <female-knight-in-armor.glb> <dwarven-war-hammer-dec.glb> assets/models/boss_timekeeper.glb [tk_handle_track.json]
"""
import io
import json
import sys

import numpy as np
from PIL import Image

from apose import APose, X, Y, Z
from council import (
    IRON_DARK,
    LEAD_DARK,
    MORTAR_WET,
    STONE_DARK,
    STONE_LIGHT,
    STONE_MID,
    BlockCluster,
    CouncilEmblem,
    box_mesh,
    dressed_stone_noise,
)
from gear import Gear
from glb import Glb
from parts import normals, tube
from riser import Riser
from stance import Clip, Pose, Rig, Stand, Stride, haft, perform, turn, walking
from steps import noise, rgb, smooth
from swell import Bend

SRC_DIR = "/Users/appgongyong/front_end/keeper-sources"
SLATE_GLB = f"{SRC_DIR}/flat-slate-rock-dec.glb"
GRANITE_GLB = f"{SRC_DIR}/granite-cliff-rock-dec.glb"

# ── 骨架（貼合 female-knight-in-armor.glb 的瘦長比例，+X 左手，+Z 朝前，高 2.0）──
BODY = APose(
    trunk=((0.98, 0.02), (1.14, 0.03), (1.36, 0.03), (1.59, 0.02), (1.72, 0.02)),
    shoulder=(0.18, 1.48, 0.0),
    elbow=(0.25, 1.24, 0.0),
    wrist=(0.31, 1.00, 0.05),
    thigh=(0.10, 0.90, 0.02),
    knee=(0.11, 0.50, 0.02),
    ankle=(0.12, 0.14, -0.02),
    grip=(0.325, 0.90, 0.07),
    armpit=(
        (0.76, 0.58),
        (0.84, 0.25),
        (0.95, 0.22),
        (1.06, 0.21),
        (1.20, 0.20),
        (1.34, 0.19),
        (1.48, 0.18),
    ),
    soft=(0.06, 0.06, 0.045),
    crotch=(0.94, 0.78),
)

CHEST_BOX = lambda p: (
    smooth(1.22, 1.26, Y(p))
    * smooth(1.50, 1.46, Y(p))
    * smooth(0.085, 0.055, abs(X(p)))
    * smooth(0.06, 0.12, Z(p))
)
HANDLE_LOCAL = np.array([0.0, 1.38, -0.20], "f8")

# ── 外殼骨頭（第三階段剝落）──
SHELL_BONES = [
    ("Shell0", "Chest", (0.0, 1.36, 0.11)),          # 胸口粗鑿花崗岩鉛錘＋繩
    ("Shell1", "Chest", (0.12, 1.38, 0.12)),         # 胸甲左側板岩殼
    ("Shell2", "Chest", (-0.12, 1.38, 0.12)),        # 胸甲右側板岩殼
    ("Shell3", "Head", (0.0, 1.76, 0.08)),           # 面罩額部板岩殼
    ("Shell4", "LeftUpperArm", (0.21, 1.49, 0.0)),   # 左肩板岩殼
    ("Shell5", "RightUpperArm", (-0.21, 1.49, 0.0)), # 右肩板岩殼
    ("Shell6", "LeftLowerArm", (0.27, 1.18, 0.02)),  # 左前臂板岩殼
    ("Shell7", "RightLowerArm", (-0.27, 1.18, 0.02)), # 右前臂板岩殼
]


def load_dec_mesh(path):
    """讀取 Blender 匯出的簡單三角形 GLB → (pos, nrm, tris)。
    以 flat face normals 重新計算法線並確保外向捲繞（解決減面 GLB 破面反光問題）。"""
    s = Glb(path)
    prim = s.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = s.read(at["POSITION"]).astype("f8")
    tris = s.read(prim["indices"]).reshape(-1, 3).astype("u4")
    lo, hi = pos.min(0), pos.max(0)
    pos = (pos - (lo + hi) * 0.5) / max((hi - lo).max(), 1e-6)
    # 若平均法線指向內部則翻轉捲繞
    nrm = normals(pos, tris)
    if ((pos - pos.mean(0)) * nrm).sum() < 0:
        tris = tris[:, ::-1]
        nrm = -nrm
    return pos, nrm, tris


def place_rock(base_pos, base_nrm, base_tris, center, scale, rot=None):
    """把真實雕刻岩塊縮放旋轉擺到指定位置（自動處理負縮放／重算法線）。"""
    p = base_pos * np.asarray(scale, "f8")
    if rot is not None:
        p = p @ np.asarray(rot, "f8").T
    p = p + np.asarray(center, "f8")
    n = normals(p, base_tris)
    return p, n, base_tris.copy()


def clean_knight_source(glb):
    """切除紅色頭羽與腰側細劍，避免任何尖刺或非規定物件，並把整體拉修長（Dark Souls 比例）。"""
    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = glb.read(at["POSITION"]).astype("f8")
    nrm = glb.read(at["NORMAL"]).astype("f8")
    uv = glb.read(at["TEXCOORD_0"]).astype("f8")
    tris = glb.read(prim["indices"]).reshape(-1, 3).astype("u4")

    lo, hi = pos.min(0), pos.max(0)
    mid = (lo + hi) / 2
    n = (pos - [mid[0], lo[1], mid[2]]) * (2.0 / max(hi[1] - lo[1], 1e-6))

    # 1. 只切除紅色頭羽（靠貼圖紅色判斷）與腰側劍柄，絕對不切到左臂或左肩甲！
    tmid = n[tris].mean(1)
    mat = glb.json["materials"][0]
    pbr = mat["pbrMetallicRoughness"]
    c_idx = glb.json["textures"][pbr["baseColorTexture"]["index"]]["source"]
    img = np.asarray(Image.open(io.BytesIO(glb.image(c_idx))).convert("RGB"), "f4") / 255
    h, w, _ = img.shape
    tuv = uv[tris].mean(1)
    px = np.clip((tuv[:, 0] * w).astype(int), 0, w - 1)
    py = np.clip((tuv[:, 1] * h).astype(int), 0, h - 1)
    col = img[py, px]
    is_red_plume = (col[:, 0] - col[:, 1] > 0.14) & (col[:, 0] - col[:, 2] > 0.14) & (tmid[:, 1] > 1.55)
    # 頭頂後方高羽根（z < -0.05 且 y > 1.84）
    is_plume_geo = (tmid[:, 1] > 1.84) & (tmid[:, 2] < -0.05)
    # 切除腰側極細垂劍劍刃（左側 x > 0.26 與右側 x < -0.22，完全避開 y > 0.76 的雙手）
    is_sword_l = (tmid[:, 0] > 0.26) & (tmid[:, 1] > 0.44) & (tmid[:, 1] < 0.82) & (tmid[:, 2] < -0.02)
    is_sword_r = (tmid[:, 0] < -0.22) & (tmid[:, 1] > 0.30) & (tmid[:, 1] < 0.76) & (tmid[:, 2] > -0.02) & (tmid[:, 2] < 0.10)
    is_sword = is_sword_l | is_sword_r
    drop = is_red_plume | is_plume_geo | is_sword
    kept = tris[~drop]
    # 把肩領上方兩個小尖角壓平至領線下方（無角／無尖刺）
    m_sp = (np.abs(n[:, 0]) > 0.08) & (np.abs(n[:, 0]) < 0.23) & (n[:, 1] > 1.55) & (n[:, 1] < 1.68)
    y_cap = lo[1] + (hi[1] - lo[1]) * (1.545 / 2.0)
    pos[m_sp, 1] = np.minimum(pos[m_sp, 1], y_cap)
    # 微微拉瘦比例
    pos[:, 0] *= 0.94
    pos[:, 2] *= 0.94
    at["POSITION"] = glb.add(pos.astype("f4"), "VEC3", True)
    at["NORMAL"] = glb.add(nrm.astype("f4"), "VEC3")
    prim["indices"] = glb.add(kept.reshape(-1, 1).astype("u4"), "SCALAR")


class GothicChestNiche(Bend):
    """在哥德胸甲中央凹出深邃報時機構槽，不破壞周圍鎧甲雕刻細節。"""

    def apply(self, riser):
        p = riser.pos
        r = riser.rest
        cavity = (
            smooth(1.22, 1.26, Y(r))
            * smooth(1.48, 1.44, Y(r))
            * smooth(0.072, 0.048, abs(X(r)))
            * smooth(0.06, 0.12, Z(r))
        )
        p[:, 2] -= cavity * 0.105
        # 輕微削平後背中央，讓上發條石柄座穩穩嵌入背甲
        back_seat = smooth(1.30, 1.35, Y(r)) * smooth(1.46, 1.42, Y(r)) * smooth(0.08, 0.04, abs(X(r))) * smooth(-0.04, -0.10, Z(r))
        p[:, 2] = p[:, 2] * (1 - back_seat * 0.5) + (-0.115) * (back_seat * 0.5)
        riser.pos = p


class WeatheredGothicStone(Bend):
    """把亮面銀鋼甲重染為《黑暗靈魂》風格的風化灰石＋氧化鍛鐵盔甲，
    保留原有盔甲法線與褶皺陰影，高處微積冷灰石灰塵（無黃銅、無亮紅）。"""

    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][0]
        pbr = mat["pbrMetallicRoughness"]
        # 暗啞風化鐵石：保留一點微金屬光澤 (0.18)，粗糙度 0.78～0.95
        pbr["metallicFactor"] = 0.18
        pbr["roughnessFactor"] = 1.0
        pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]

        c_idx = glb.json["textures"][pbr["baseColorTexture"]["index"]]["source"]
        img = np.asarray(Image.open(io.BytesIO(glb.image(c_idx))).convert("RGB"), "f4") / 255
        at, used = riser.origin(img.shape[0])
        old = img[used]
        # 保留原盔甲的明暗層次（陰影縫、鐵環、浮雕亮邊）
        lum = (old @ [0.3, 0.59, 0.11])[:, None]
        lum = np.clip(lum / max(lum.mean(), 0.08), 0.32, 1.75)
        g = dressed_stone_noise(at, seed=29)
        base = STONE_DARK * 1.32 * lum * (0.85 + 0.30 * g[:, None])
        # 胸腔凹槽壓得極深
        cav = CHEST_BOX(at)[:, None]
        base = base * (1.0 - cav * 0.85) + (MORTAR_WET * 0.45) * (cav * 0.85)
        # 肩背與頭盔頂部風化石灰粉塵
        dust = smooth(0.45, 0.95, noise(at, 10, 43)) * smooth(1.25, 1.80, Y(at)) * 0.32
        base = base * (1.0 - dust[:, None]) + STONE_LIGHT * 1.08 * (dust[:, None])
        out = img.copy()
        out[used] = np.clip(base, 0.0, 1.0)
        buf = io.BytesIO()
        Image.fromarray((out * 255).astype("u1")).save(buf, "JPEG", quality=92)
        glb.set_image(c_idx, buf.getvalue())

        if "metallicRoughnessTexture" in pbr:
            r_idx = glb.json["textures"][pbr["metallicRoughnessTexture"]["index"]]["source"]
            orm = np.asarray(Image.open(io.BytesIO(glb.image(r_idx))).convert("RGB"), "f4") / 255
            o_out = orm.copy()
            o_out[used, 0] = np.clip(0.88 - cav[:, 0] * 0.45, 0.25, 1.0)
            o_out[used, 1] = np.clip(0.78 + 0.18 * g, 0.72, 0.96)
            o_out[used, 2] = 0.22 * (1.0 - cav[:, 0])
            buf2 = io.BytesIO()
            Image.fromarray((np.clip(o_out, 0, 1) * 255).astype("u1")).save(buf2, "JPEG", quality=90)
            glb.set_image(r_idx, buf2.getvalue())


def fix_hand_weights(riser):
    glb = riser.glb
    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    joints = glb.json["skins"][0]["joints"]
    nodes = glb.json["nodes"]
    j_idx = {nodes[k]["name"]: i for i, k in enumerate(joints)}
    jarr = glb.read(at["JOINTS_0"]).copy()
    warr = glb.read(at["WEIGHTS_0"]).copy()
    pos = riser.rest
    for side, s in (("Left", 1), ("Right", -1)):
        hand_mask = (Y(pos) < 0.96) & (Y(pos) > 0.74) & (s * X(pos) > 0.26)
        jarr[hand_mask] = [j_idx[f"Hand{side[0]}"], 0, 0, 0]
        warr[hand_mask] = [1.0, 0.0, 0.0, 0.0]
        wrist_mask = (Y(pos) >= 0.96) & (Y(pos) < 1.03) & (s * X(pos) > 0.25)
        jarr[wrist_mask] = [j_idx[f"{side}LowerArm"], j_idx[f"Hand{side[0]}"], 0, 0]
        warr[wrist_mask] = [0.5, 0.5, 0.0, 0.0]
    at["JOINTS_0"] = glb.add(jarr.astype("u2"), "VEC4")
    at["WEIGHTS_0"] = glb.add(warr.astype("f4"), "VEC4")


BENDS = [
    GothicChestNiche(),
    WeatheredGothicStone(),
]


class SculptedTamper(Gear):
    """長柄封牆石夯：使用真實雕刻矮人戰鎚（dwarven-war-hammer-dec.glb），
    拉長握柄成為雙手長柄重夯，SVD 對齊 +Z，重染為冷灰鑿石＋暗鐵色（零黃銅）。"""

    def __init__(self, name, bone, path, grip):
        super().__init__(name, bone)
        self.path = path
        self.grip = np.asarray(grip, "f8")

    def build(self, glb):
        p, n, t = load_dec_mesh(self.path)
        centered = p - p.mean(0)
        _, _, vt = np.linalg.svd(centered, full_matrices=False)
        shaft_axis, head_axis = vt[0], vt[1]
        side_axis = np.cross(head_axis, shaft_axis)
        side_axis /= np.linalg.norm(side_axis)
        proj = centered @ shaft_axis
        lo_p, hi_p = proj.min(), proj.max()
        span = hi_p - lo_p
        lo_pts = centered[proj < lo_p + span * 0.22]
        hi_pts = centered[proj > hi_p - span * 0.22]
        r_lo = np.linalg.norm(lo_pts - np.outer(lo_pts @ shaft_axis, shaft_axis), axis=1).mean()
        r_hi = np.linalg.norm(hi_pts - np.outer(hi_pts @ shaft_axis, shaft_axis), axis=1).mean()
        if r_lo > r_hi:
            shaft_axis = -shaft_axis
            side_axis = np.cross(head_axis, shaft_axis)
            side_axis /= np.linalg.norm(side_axis)
        basis = np.stack([side_axis, head_axis, shaft_axis], axis=0)
        pos = centered @ basis.T
        nrm = n @ basis.T
        # 把握柄段拉長（+Z 端鎚頭保持厚實比例，柄段拉長成 1.32 長柄石夯）
        z_norm = (pos[:, 2] - pos[:, 2].min()) / max(pos[:, 2].max() - pos[:, 2].min(), 1e-6)
        head_k = smooth(0.60, 0.72, z_norm)
        pos[:, 2] = np.where(head_k > 0.5, pos[:, 2] * 0.95 + 0.28, pos[:, 2] * 1.52)
        pos[:, 0] *= 0.85 * (1.0 - head_k) + 0.95 * head_k
        pos[:, 1] *= 0.85 * (1.0 - head_k) + 0.95 * head_k
        sc = 1.32 / max(pos[:, 2].max() - pos[:, 2].min(), 1e-6)
        pos *= sc
        z_mid = (pos[:, 2].min() + pos[:, 2].max()) * 0.5
        pos[:, 2] -= z_mid - 0.18
        pos += self.grip
        return (
            pos,
            nrm,
            np.zeros((len(pos), 2)),
            t,
            {
                "pbrMetallicRoughness": {
                    "baseColorFactor": [*map(float, STONE_LIGHT ** 2.2), 1.0],
                    "roughnessFactor": 0.76,
                    "metallicFactor": 0.22,
                }
            },
        )


def gear(hammer_src):
    grip_r = BODY.mirror(BODY.grip, -1)
    slate_p, slate_n, slate_t = load_dec_mesh(SLATE_GLB)
    gran_p, gran_n, gran_t = load_dec_mesh(GRANITE_GLB)

    # 胸口暗鐵垂直細欄框（輕盈不笨重）
    chest_frame = [
        box_mesh((0.0, 1.48, 0.12), (0.078, 0.011, 0.016)),
        box_mesh((0.0, 1.24, 0.12), (0.078, 0.011, 0.016)),
        box_mesh((-0.066, 1.36, 0.115), (0.009, 0.12, 0.014)),
        box_mesh((0.066, 1.36, 0.115), (0.009, 0.12, 0.014)),
        box_mesh((0.0, 1.40, 0.124), (0.048, 0.006, 0.006), turn=turn(0, 0, 22)),
    ]

    # 粗鑿花崗岩鉛錘＋細繃繩（Shell0，第三階段掉落）
    cord_p, cord_n, cord_t, _ = tube(np.array([[0.0, 1.47, 0.112], [0.0, 1.36, 0.112]]), 0.006, sides=6)
    plumb_rock = place_rock(gran_p, gran_n, gran_t, (0.0, 1.32, 0.112), (0.055, 0.095, 0.055), turn(180, 15, 0))

    # 背後古石刻上發條橫柄（T 字形鑿石絞柄：底座＋後伸圓軸＋水平橫槓＋端鈕，俐落清楚可握）
    hx, hy, hz = HANDLE_LOCAL
    handle_parts = [
        box_mesh((hx, hy, hz + 0.085), (0.075, 0.075, 0.022)),
        box_mesh((hx, hy, hz + 0.01), (0.028, 0.028, 0.075)),
        box_mesh((hx, hy, hz - 0.065), (0.175, 0.026, 0.026)),
        box_mesh((hx - 0.165, hy, hz - 0.065), (0.024, 0.042, 0.036)),
        box_mesh((hx + 0.165, hy, hz - 0.065), (0.024, 0.042, 0.036)),
    ]

    # 第三階段剝落外殼（Shell1..7）：貼合胸甲弧度，不橫向凸出
    sh_cl = place_rock(slate_p, slate_n, slate_t, (0.115, 1.36, 0.105), (0.09, 0.16, 0.045), turn(0, 24, 0))
    sh_cr = place_rock(slate_p, slate_n, slate_t, (-0.115, 1.36, 0.105), (0.09, 0.16, 0.045), turn(0, -24, 0))
    sh_mk = place_rock(slate_p, slate_n, slate_t, (0.0, 1.77, 0.095), (0.13, 0.09, 0.12), turn(80, 0, 8))
    sh_sl = place_rock(slate_p, slate_n, slate_t, (0.215, 1.50, -0.01), (0.15, 0.14, 0.12), turn(22, 12, -32))
    sh_sr = place_rock(slate_p, slate_n, slate_t, (-0.215, 1.50, -0.01), (0.15, 0.14, 0.12), turn(22, -12, 32))
    sh_al = place_rock(slate_p, slate_n, slate_t, (0.285, 1.18, 0.025), (0.09, 0.19, 0.12), turn(78, 20, -14))
    sh_ar = place_rock(slate_p, slate_n, slate_t, (-0.285, 1.18, 0.025), (0.09, 0.19, 0.12), turn(78, -20, 14))

    return [
        SculptedTamper("tamper", "HandR", hammer_src, grip_r),
        BlockCluster("chest_frame", "Chest", chest_frame, IRON_DARK ** 2.2, rough=0.62, metal=0.42),
        BlockCluster("back_handle", "Chest", handle_parts, STONE_LIGHT ** 2.2, rough=0.90, metal=0.04),
        CouncilEmblem("emblem_chest", "Chest", (0.0, 1.495, 0.135), size=0.045, depth=0.010),
        BlockCluster("plumb_bob", "Shell0", [(cord_p, cord_n, cord_t), plumb_rock], np.array([0.48, 0.50, 0.53]) ** 2.2, rough=0.62, metal=0.25),
        BlockCluster("shell_chest_l", "Shell1", [sh_cl], STONE_LIGHT ** 2.2, rough=0.93),
        BlockCluster("shell_chest_r", "Shell2", [sh_cr], STONE_LIGHT ** 2.2, rough=0.93),
        BlockCluster("shell_mask", "Shell3", [sh_mk], STONE_LIGHT ** 2.2, rough=0.93),
        BlockCluster("shell_sh_l", "Shell4", [sh_sl], STONE_MID ** 2.2, rough=0.93),
        BlockCluster("shell_sh_r", "Shell5", [sh_sr], STONE_MID ** 2.2, rough=0.93),
        BlockCluster("shell_arm_l", "Shell6", [sh_al], STONE_DARK ** 2.2, rough=0.93),
        BlockCluster("shell_arm_r", "Shell7", [sh_ar], STONE_DARK ** 2.2, rough=0.93),
    ]


# ── 動作 ──
FEET = {
    "Left": Stand((0.12, 0.14, 0.04), (0.14, 0, 1), (0, 6, 0)),
    "Right": Stand((-0.12, 0.14, -0.04), (-0.14, 0, 1), (0, -6, 0)),
}
OUT_R, OUT_L = (-0.52, 1.28, 0.22), (0.48, 1.24, 0.26)


def pose(hips, spine, chest, head, right, way, span=0.26, er=OUT_R, el=OUT_L, **legs):
    trunk = {
        "Hips": spine,
        "Spine": spine,
        "Chest": chest,
        "Neck": tuple(v * 0.35 for v in head),
        "Head": tuple(v * 0.65 for v in head),
    }
    return Pose(trunk, haft(right, er, way, span, el), hips, {**FEET, **{k: Stand(*v) for k, v in legs.items()}})


IDLE = pose((0, -0.01, 0), (1, 0, 0), (2, 0, 0), (2, 0, 0), (-0.06, 1.24, 0.34), (-0.42, 0.78, 0.46), 0.25)
TICK = pose((0, -0.016, 0.0), (1, 0, 0), (3, 0, 0), (1, 0, 0), (-0.06, 1.23, 0.35), (-0.40, 0.80, 0.44), 0.25)

RAGE_A = pose((0, -0.05, 0.02), (6, -5, 4), (10, -4, -3), (8, 8, -5), (-0.08, 1.18, 0.34), (-0.44, 0.72, 0.53), 0.25)
RAGE_B = pose((0.02, -0.07, 0.04), (10, 4, -4), (12, 6, 4), (-4, -10, 6), (-0.04, 1.15, 0.36), (-0.32, 0.70, 0.64), 0.25)
RAGE_C = pose((-0.02, -0.04, 0.01), (7, -2, 2), (9, -6, -4), (12, 4, -4), (-0.10, 1.21, 0.32), (-0.46, 0.74, 0.49), 0.25)

WIND_DEF = pose((0, -0.02, -0.08), (-6, 0, 0), (-12, 0, 0), (14, 0, 0), (-0.08, 1.66, 0.02), (0.0, 0.52, -0.85), 0.24, (-0.62, 1.60, 0.2), (0.62, 1.60, 0.2))
HIT_DEF = pose((0, -0.24, 0.16), (18, 0, 0), (22, 0, 0), (-20, 0, 0), (-0.06, 0.80, 0.58), (0.0, -0.28, 0.96), 0.24, (-0.58, 0.98, 0.4), (0.58, 0.98, 0.4))

WIND_TOLL = pose((0, 0.02, -0.02), (-4, 0, 0), (-6, 0, 0), (6, 0, 0), (-0.12, 1.56, 0.24), (0.0, 0.98, 0.18), 0.26, (-0.60, 1.50, 0.15), (0.60, 1.50, 0.15))
HIT_TOLL = pose((0, -0.22, 0.04), (14, 0, 0), (16, 0, 0), (-10, 0, 0), (-0.10, 0.90, 0.34), (0.0, -0.96, 0.28), 0.24, (-0.60, 1.12, 0.1), (0.60, 1.12, 0.1))

WIND_FALL = pose(
    (0, 0.12, -0.14), (-14, -8, 0), (-18, -8, 0), (20, 8, 0),
    (-0.20, 1.80, -0.06), (-0.08, 0.88, -0.46), 0.22,
    (-0.65, 1.72, 0.15), (0.62, 1.68, 0.18),
    Left=((0.14, 0.16, 0.18), (0.15, 0, 1), (-8, 6, 0)),
)
HIT_FALL = pose(
    (0, -0.38, 0.28), (28, 4, 0), (30, 4, 0), (-30, -4, 0),
    (-0.08, 0.60, 0.68), (0.0, -0.52, 0.85), 0.22,
    (-0.56, 0.84, 0.48), (0.56, 0.84, 0.48),
    Left=((0.14, 0.14, 0.34), (0.15, 0, 1), (0, 6, 0)),
    Right=((-0.14, 0.14, -0.24), (-0.15, 0, 1), (35, -6, 0)),
)

WIND_SWEEP = pose((0, -0.06, -0.04), (2, -18, 0), (2, -26, 0), (2, 34, 0), (-0.34, 1.12, 0.02), (-0.72, 0.24, -0.65), 0.26, (-0.70, 1.18, -0.3), (0.35, 1.12, 0.4))
PASS_SWEEP = pose((0, -0.10, 0.08), (6, 0, 0), (6, 0, 0), (-4, 0, 0), (-0.08, 0.98, 0.54), (-0.15, -0.05, 0.98), 0.26, (-0.65, 1.12, 0.1), (0.65, 1.12, 0.1))
HIT_SWEEP = pose((0, -0.10, 0.10), (6, 18, 0), (6, 26, 0), (-4, -32, 0), (0.28, 1.02, 0.50), (0.82, 0.0, 0.57), 0.26, (-0.45, 1.15, 0.45), (0.70, 1.08, -0.25))

WIND_SEAL = pose(
    (0, -0.08, -0.14), (-4, -12, 0), (-4, -14, 0), (4, 18, 0),
    (-0.30, 1.20, 0.06), (0.58, 0.22, 0.78), 0.26,
    (-0.74, 1.24, -0.18), (0.54, 1.15, 0.04),
)
HIT_SEAL = pose(
    (0, -0.14, 0.26), (18, 0, 0), (20, 0, 0), (-20, 0, 0),
    (-0.16, 1.10, 0.60), (0.48, 0.14, 0.86), 0.26,
    (-0.65, 1.16, 0.22), (0.58, 1.12, 0.22),
)

FLINCH = pose((0, -0.05, -0.08), (-5, 6, 2), (-8, 8, 3), (-4, -10, 3), (-0.08, 1.26, 0.30), (-0.40, 0.78, 0.48), 0.25)
KNEEL = pose(
    (0, -0.44, 0.04), (16, 0, 0), (18, 0, 0), (14, 0, 0),
    (-0.16, 0.70, 0.36), (0.06, 0.75, 0.66), 0.26,
    Left=((0.14, 0.14, 0.16), (0.15, 0, 1), (0, 6, 0)),
    Right=((-0.14, 0.14, -0.26), (-0.15, 0, 0.8), (65, -6, 0)),
)
DOWN = pose(
    (0, -0.62, 0.12), (46, 0, 0), (36, 0, 0), (10, 0, 0),
    (-0.20, 0.44, 0.50), (0.16, 0.22, 0.96), 0.26,
    (-0.60, 0.66, 0.20), (0.60, 0.66, 0.20),
    Left=((0.16, 0.14, -0.18), (0.15, -0.4, 1), (75, 6, 0)),
    Right=((-0.16, 0.14, -0.22), (-0.15, -0.4, 1), (75, -6, 0)),
)
FEIGN_TWITCH = pose(
    (0, -0.61, 0.12), (44, 2, 1), (34, 2, -1), (14, -3, 2),
    (-0.20, 0.45, 0.50), (0.16, 0.24, 0.95), 0.26,
    (-0.60, 0.66, 0.20), (0.60, 0.66, 0.20),
    Left=((0.16, 0.14, -0.18), (0.15, -0.4, 1), (75, 6, 0)),
    Right=((-0.16, 0.14, -0.22), (-0.15, -0.4, 1), (75, -6, 0)),
)

WOUND_1 = pose(
    (0, -0.50, 0.06), (36, 0, 0), (26, 0, 0), (12, 0, 0),
    (-0.20, 0.60, 0.44), (0.12, 0.44, 0.88), 0.26,
    Left=((0.14, 0.14, -0.06), (0.15, -0.2, 1), (45, 6, 0)),
    Right=((-0.14, 0.14, -0.12), (-0.15, -0.2, 1), (50, -6, 0)),
)
WOUND_2 = pose(
    (0, -0.34, 0.02), (24, 0, 0), (18, 0, 0), (8, 0, 0),
    (-0.19, 0.76, 0.36), (0.10, 0.68, 0.72), 0.26,
    Left=((0.13, 0.14, 0.04), (0.15, 0, 1), (12, 6, 0)),
    Right=((-0.13, 0.14, -0.08), (-0.15, 0, 1), (20, -6, 0)),
)
WOUND_3 = pose((0, -0.16, 0.0), (12, 0, 0), (10, 0, 0), (4, 0, 0), (-0.07, 1.10, 0.34), (-0.38, 0.74, 0.55), 0.25)
WOUND_4 = pose((0, -0.04, 0.0), (4, 0, 0), (4, 0, 0), (2, 0, 0), (-0.06, 1.20, 0.34), (-0.40, 0.78, 0.48), 0.25)

RISE_1 = pose(
    (0, -0.56, 0.10), (40, -6, 4), (30, -8, -4), (16, 8, -4),
    (-0.22, 0.54, 0.46), (0.08, 0.62, 0.78), 0.26,
    Left=((0.16, 0.14, -0.10), (0.15, -0.3, 1), (55, 6, 0)),
    Right=((-0.16, 0.14, -0.18), (-0.15, -0.3, 1), (62, -6, 0)),
)
RISE_2 = pose(
    (0, -0.38, 0.06), (28, 8, -5), (22, 6, 6), (-6, -12, 5),
    (-0.20, 0.72, 0.38), (-0.06, 0.76, 0.64), 0.26,
    Left=((0.15, 0.14, 0.08), (0.15, 0, 1), (18, 6, 0)),
    Right=((-0.15, 0.14, -0.14), (-0.15, 0, 1), (32, -6, 0)),
)
RISE_3 = pose(
    (0.03, -0.22, 0.04), (18, -7, 4), (16, -6, -5), (8, 10, -4),
    (-0.23, 0.86, 0.34), (-0.12, 0.86, 0.50), 0.26,
    Left=((0.14, 0.14, 0.06), (0.15, 0, 1), (6, 6, 0)),
    Right=((-0.14, 0.14, -0.06), (-0.15, 0, 1), (10, -6, 0)),
)
RISE_4 = pose((-0.02, -0.10, 0.02), (10, 5, -3), (12, 5, 4), (2, -8, 5), (-0.07, 1.14, 0.34), (-0.42, 0.76, 0.49), 0.25)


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


def main(src, hammer_src, out, track_out=None):
    glb = Glb(src)
    if "samplers" not in glb.json or not glb.json["samplers"]:
        glb.json["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]
    clean_knight_source(glb)
    riser = Riser(glb, BODY.joints(), BODY.regions(), BENDS)
    riser.rise("timekeeper")
    fix_hand_weights(riser)
    for name, parent, at in SHELL_BONES:
        glb.add_bone(name, parent, at=at)
    for piece in gear(hammer_src):
        piece.hang(glb)
    rig = Rig(glb, BODY.holds(), bend=62, ease=0.10)
    perform(rig, CLIPS)
    dump_handle_track(rig, "Wound", track_out)
    glb.save(out)
    check = Glb(out)
    tris = sum(check.json["accessors"][p["indices"]]["count"] // 3 for m in check.json["meshes"] for p in m["primitives"])
    print(f"OK {out} tris={tris} clips={len(check.json['animations'])}")


if __name__ == "__main__":
    main(*sys.argv[1:])
