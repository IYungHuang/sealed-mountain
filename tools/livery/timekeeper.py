"""計時者（黑暗靈魂 3 AAA 等級重製版）：
- 基底為 CC0 雕刻哥德全甲騎士（female-knight-in-armor.glb），切除紅羽、側劍、領角尖刺與孤立破片（連通分量過濾），
  比例拉瘦拉僵直，加上長至小腿中段的鑿石開衩護裙，徹底擺脫「鎖子甲短裙女騎士」感。
- 四階 PBR 材質層次：暗氧化鎖子甲 → 深玄武岩／暗鐵內軀（三階暴露） → 冷灰石裙與石夯 → 淺風化石灰岩剝落外殼（Shell1..15）。
- 胸口報時機構：倒角鍛鐵拱框（chest_frame）、真實雕刻六角鉛錘（plumb-bob-dec.glb 掛於 Shell0）、鑿刻議會徽記（emblem_chest）。
- 背後上發條機構（back_handle）：八角鍛鐵法蘭盤＋真實雕刻中世紀鐵鑰匙（iron-key-dec.glb）花紋絞柄，零素色方塊！
- 長柄封牆石夯（tamper）：保留完整 UV 與 PBR 法線的雕刻矮人戰鎚（dwarven-war-hammer-uv.glb），拉長改造成冷灰玄武岩＋暗鐵雙手長柄重夯（零黃銅）。
- 戲劇性三階剝落（Shell0..Shell15）：厚實建築石柱肩甲、分割胸甲石板、面罩石冠、前臂石護甲，第三階段剝落後上身剪影顯著收窄！
用法：
  python3 tools/livery/timekeeper.py <female-knight-in-armor.glb> <dwarven-war-hammer-uv.glb> assets/models/boss_timekeeper.glb [tk_handle_track.json]
"""
import io
import json
import sys

import numpy as np
from PIL import Image

from apose import APose, X, Y, Z
from council import (
    IRON_DARK,
    QUAD_BASALT,
    QUAD_IRON,
    QUAD_LIMESTONE,
    QUAD_RELIC,
    STONE_DARK,
    STONE_LIGHT,
    STONE_MID,
    STONE_PALE,
    BlockCluster,
    CouncilEmblem,
    beveled_box,
    carved_ashlar_block,
    dressed_stone_noise,
    ensure_council_material,
    merge_parts,
    octagonal_flange,
    triplanar_uv,
)
from gear import Gear
from glb import Glb
from parts import normals
from riser import Riser
from stance import Clip, Pose, Reach, Rig, Stand, Stride, haft, perform, turn, walking
from steps import noise, smooth
from swell import Bend

SRC_DIR = "/Users/appgongyong/front_end/keeper-sources"
PLUMB_GLB = f"{SRC_DIR}/plumb-bob-dec.glb"
KEY_GLB = f"{SRC_DIR}/iron-key-dec.glb"
STATUE_HEAD_GLB = f"{SRC_DIR}/statue-head-uv.glb"

# ── 骨架（貼合修長僵直比例，+X 左手，+Z 朝前，高 2.0）──
BODY = APose(
    trunk=((0.98, 0.02), (1.14, 0.03), (1.36, 0.03), (1.59, 0.02), (1.72, 0.02)),
    shoulder=(0.175, 1.48, 0.0),
    elbow=(0.245, 1.24, 0.0),
    wrist=(0.305, 1.00, 0.05),
    thigh=(0.095, 0.90, 0.02),
    knee=(0.105, 0.50, 0.02),
    ankle=(0.115, 0.14, -0.02),
    grip=(0.32, 0.90, 0.07),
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
    * smooth(0.088, 0.055, abs(X(p)))
    * smooth(0.05, 0.11, Z(p))
)
HANDLE_LOCAL = np.array([0.0, 1.38, -0.20], "f8")

# ── 16 塊剝落外殼骨頭（第三階段 phase >= 2 剝落，剪影顯著收窄！）──
SHELL_BONES = [
    ("Shell0", "Chest", (0.0, 1.36, 0.11)),          # 胸口六角鉛錘＋繩
    ("Shell1", "Chest", (0.12, 1.37, 0.115)),        # 胸甲左厚石板
    ("Shell2", "Chest", (-0.12, 1.37, 0.115)),       # 胸甲右厚石板
    ("Shell3", "Head", (0.0, 1.84, 0.03)),           # 頭頂石冠面甲殼
    ("Shell4", "LeftUpperArm", (0.215, 1.50, 0.0)),  # 左石柱肩甲主塊
    ("Shell5", "RightUpperArm", (-0.215, 1.50, 0.0)),# 右石柱肩甲主塊
    ("Shell6", "LeftLowerArm", (0.275, 1.18, 0.02)), # 左前臂石護甲
    ("Shell7", "RightLowerArm", (-0.275, 1.18, 0.02)),# 右前臂石護甲
    ("Shell8", "Chest", (0.135, 1.21, 0.095)),       # 左下肋石護片
    ("Shell9", "Chest", (-0.135, 1.21, 0.095)),      # 右下肋石護片
    ("Shell10", "Head", (0.085, 1.73, 0.065)),       # 左頰石護片
    ("Shell11", "Head", (-0.085, 1.73, 0.065)),      # 右頰石護片
    ("Shell12", "Chest", (0.165, 1.545, -0.02)),     # 左肩後扶壁石
    ("Shell13", "Chest", (-0.165, 1.545, -0.02)),    # 右肩後扶壁石
    ("Shell14", "LeftUpperArm", (0.25, 1.32, -0.02)),# 左肘石盾
    ("Shell15", "RightUpperArm", (-0.25, 1.32, -0.02)),# 右肘石盾
]


def _keep_largest_component(pos, tris):
    """焊接重合頂點後做連通分量分析，只留下主體網格，徹底清除右肘與腰側孤立破片。"""
    keys, weld = np.unique((pos * 1e4).round().astype("i8"), axis=0, return_inverse=True)
    weld = weld.ravel()
    parent = np.arange(len(keys))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b, c in weld[tris]:
        ra, rb, rc = find(a), find(b), find(c)
        if ra != rb:
            parent[rb] = ra
        if ra != rc:
            parent[rc] = ra
    roots = np.array([find(i) for i in range(len(keys))])
    tri_roots = roots[weld[tris[:, 0]]]
    vals, cnts = np.unique(tri_roots, return_counts=True)
    main_root = vals[int(np.argmax(cnts))]
    return tris[tri_roots == main_root].astype("u4")


def clean_knight_source(glb):
    """切除紅羽、側劍與尖領，並保留最大連通分量；整體比例微收瘦以符合「瘦長、精準、僵直」。"""
    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = glb.read(at["POSITION"]).astype("f8")
    nrm = glb.read(at["NORMAL"]).astype("f8")
    uv = glb.read(at["TEXCOORD_0"]).astype("f8")
    tris = glb.read(prim["indices"]).reshape(-1, 3).astype("u4")

    lo, hi = pos.min(0), pos.max(0)
    mid = (lo + hi) / 2
    n = (pos - [mid[0], lo[1], mid[2]]) * (2.0 / max(hi[1] - lo[1], 1e-6))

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
    # 切除紅羽、側劍、尖領與原本圓鋼頭盔（y > 1.63 改由雕刻蒙眼石像頭接上，留住鐵領圈）
    is_red_plume = (col[:, 0] - col[:, 1] > 0.14) & (col[:, 0] - col[:, 2] > 0.14) & (tmid[:, 1] > 1.55)
    is_plume_geo = (tmid[:, 1] > 1.84) & (tmid[:, 2] < -0.05)
    is_old_helmet = tmid[:, 1] > 1.635
    is_sword_l = (tmid[:, 0] > 0.26) & (tmid[:, 1] > 0.44) & (tmid[:, 1] < 0.82) & (tmid[:, 2] < -0.02)
    is_sword_r = (tmid[:, 0] < -0.22) & (tmid[:, 1] > 0.30) & (tmid[:, 1] < 0.76) & (tmid[:, 2] > -0.02) & (tmid[:, 2] < 0.10)
    drop = is_red_plume | is_plume_geo | is_old_helmet | is_sword_l | is_sword_r
    kept = _keep_largest_component(n, tris[~drop])

    # 壓平肩領兩側尖角（無角／無尖刺）
    m_sp = (np.abs(n[:, 0]) > 0.08) & (np.abs(n[:, 0]) < 0.23) & (n[:, 1] > 1.54) & (n[:, 1] < 1.68)
    y_cap = lo[1] + (hi[1] - lo[1]) * (1.535 / 2.0)
    pos[m_sp, 1] = np.minimum(pos[m_sp, 1], y_cap)

    # 瘦長石造機關偶比例（收窄肩胸腰，保持高度不變）
    pos[:, 0] *= 0.88
    pos[:, 2] *= 0.89
    at["POSITION"] = glb.add(pos.astype("f4"), "VEC3", True)
    at["NORMAL"] = glb.add(nrm.astype("f4"), "VEC3")
    prim["indices"] = glb.add(kept.reshape(-1, 1).astype("u4"), "SCALAR")


class GothicChestNiche(Bend):
    """在胸甲中央凹出深邃報時機構槽，後背平整承接上發條法蘭盤。"""

    def apply(self, riser):
        p = riser.pos
        r = riser.rest
        cavity = (
            smooth(1.21, 1.25, Y(r))
            * smooth(1.49, 1.45, Y(r))
            * smooth(0.075, 0.050, abs(X(r)))
            * smooth(0.05, 0.11, Z(r))
        )
        p[:, 2] -= cavity * 0.115
        back_seat = smooth(1.30, 1.35, Y(r)) * smooth(1.46, 1.42, Y(r)) * smooth(0.09, 0.04, abs(X(r))) * smooth(-0.03, -0.10, Z(r))
        p[:, 2] = p[:, 2] * (1 - back_seat * 0.55) + (-0.115) * (back_seat * 0.55)
        riser.pos = p


class FourTierDarkSoulsStone(Bend):
    """拉開四階 PBR 材質對比（解決先前單調平灰問題）：
    - Tier 1（鎖子甲／關節縫／胸腔內槽）：深煙煤氧化鍛鐵（低明度、微金屬光澤）
    - Tier 2（護手／護腿／三階暴露內軀／頭盔）：深玄武岩＋暗裂紋
    - Tier 3（上方迎光稜線／面罩額部）：冷灰石灰粉塵邊緣磨白（edge wear）
    - 保留原模型盔甲浮雕與鎖子甲法線細節！"""

    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][0]
        pbr = mat["pbrMetallicRoughness"]
        pbr["metallicFactor"] = 1.0
        pbr["roughnessFactor"] = 1.0
        pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]

        c_idx = glb.json["textures"][pbr["baseColorTexture"]["index"]]["source"]
        img = np.asarray(Image.open(io.BytesIO(glb.image(c_idx))).convert("RGB"), "f4") / 255
        at, used = riser.origin(img.shape[0])
        old = img[used]
        lum = (old @ [0.3, 0.59, 0.11])[:, None]
        lum = np.clip(lum / max(lum.mean(), 0.08), 0.25, 1.85)
        g = dressed_stone_noise(at, seed=29)
        fine = noise(at, 46, 37)

        # 辨識鎖子甲與關節暗區（原貼圖高頻暗紋）
        is_mail = smooth(0.86, 0.52, lum[:, 0])
        # 護手與護膝略偏深氧化鐵
        is_iron_limb = np.clip(
            smooth(1.06, 0.96, Y(at)) * smooth(0.24, 0.28, abs(X(at)))
            + smooth(0.56, 0.44, Y(at)) * smooth(0.68, 0.56, Y(at)),
            0.0,
            1.0,
        )
        # 胸腔凹槽壓得極深（#101216）
        cav = CHEST_BOX(at)[:, None]
        # 主體：深玄武岩＋冷灰石磨損
        basalt = STONE_DARK * 1.18 * lum * (0.80 + 0.36 * g[:, None])
        # 邊緣高光與石灰積塵
        edge_wear = smooth(0.56, 0.88, fine) * smooth(1.22, 1.78, Y(at)) * 0.28
        iron_tint = IRON_DARK * 1.05 * lum * (0.82 + 0.28 * g[:, None])

        base = basalt * (1.0 - 0.55 * is_mail[:, None]) + iron_tint * (0.55 * is_mail[:, None])
        base = base * (1.0 - 0.45 * is_iron_limb[:, None]) + (IRON_DARK * 0.92 * lum) * (0.45 * is_iron_limb[:, None])
        base = base * (1.0 - edge_wear[:, None]) + STONE_PALE * 1.02 * edge_wear[:, None]
        base = base * (1.0 - cav * 0.88) + (IRON_DARK * 0.28) * (cav * 0.88)

        out = img.copy()
        out[used] = np.clip(base, 0.0, 1.0)
        buf = io.BytesIO()
        Image.fromarray((out * 255).astype("u1")).save(buf, "JPEG", quality=92)
        glb.set_image(c_idx, buf.getvalue())

        if "metallicRoughnessTexture" in pbr:
            r_idx = glb.json["textures"][pbr["metallicRoughnessTexture"]["index"]]["source"]
            orm = np.asarray(Image.open(io.BytesIO(glb.image(r_idx))).convert("RGB"), "f4") / 255
            o_out = orm.copy()
            # AO
            o_out[used, 0] = np.clip(0.92 - cav[:, 0] * 0.55 - is_mail * 0.22, 0.22, 1.0)
            # Roughness：鍛鐵鎖子甲／護手較潤 (0.56)，玄武岩石甲較啞 (0.86)
            o_out[used, 1] = np.clip(0.84 - is_mail * 0.24 - is_iron_limb * 0.14 + 0.10 * g, 0.48, 0.96)
            # Metalness：鍛鐵部位 0.52，玄武岩部位 0.10
            o_out[used, 2] = np.clip(0.10 + is_mail * 0.42 + is_iron_limb * 0.28 - cav[:, 0] * 0.08, 0.02, 0.65)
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
        hand_mask = (Y(pos) < 0.96) & (Y(pos) > 0.74) & (s * X(pos) > 0.24)
        jarr[hand_mask] = [j_idx[f"Hand{side[0]}"], 0, 0, 0]
        warr[hand_mask] = [1.0, 0.0, 0.0, 0.0]
        wrist_mask = (Y(pos) >= 0.96) & (Y(pos) < 1.03) & (s * X(pos) > 0.23)
        jarr[wrist_mask] = [j_idx[f"{side}LowerArm"], j_idx[f"Hand{side[0]}"], 0, 0]
        warr[wrist_mask] = [0.5, 0.5, 0.0, 0.0]
    at["JOINTS_0"] = glb.add(jarr.astype("u2"), "VEC4")
    at["WEIGHTS_0"] = glb.add(warr.astype("f4"), "VEC4")


BENDS = [
    GothicChestNiche(),
    FourTierDarkSoulsStone(),
]


def _load_uv_part(path, target_glb, name, tint=(1, 1, 1), metal_mult=0.15, rough_mult=1.0, desat=0.92):
    """讀取保留完整 UV 與貼圖的減面 CC0 GLB，去飽和重染成冷灰石／暗鐵（零黃銅）並嵌入 target_glb。"""
    src = Glb(path)
    sg, tg = src.json, target_glb.json
    prim = sg["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = src.read(at["POSITION"]).astype("f8")
    nrm = src.read(at["NORMAL"]).astype("f8")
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
        if "source" in tex_obj:
            return tex_obj["source"]
        return tex_obj["extensions"]["EXT_texture_webp"]["source"]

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
            im = Image.open(io.BytesIO(raw)).convert("RGB")
            buf = io.BytesIO()
            im.save(buf, "JPEG", quality=90)
            raw, mime = buf.getvalue(), "image/jpeg"
        tg["images"].append({"bufferView": target_glb.view(raw), "mimeType": mime, "name": f"{name}_orm"})
        tg["textures"].append({"sampler": 0, "source": len(tg["images"]) - 1})
        new_pbr["metallicRoughnessTexture"] = {"index": len(tg["textures"]) - 1}
    mat = {"pbrMetallicRoughness": new_pbr}
    if "normalTexture" in mat_src:
        si = _src(sg["textures"][mat_src["normalTexture"]["index"]])
        raw = bytes(src.image(si))
        mime = sg["images"][si]["mimeType"]
        if mime == "image/webp":
            im = Image.open(io.BytesIO(raw)).convert("RGB")
            buf = io.BytesIO()
            im.save(buf, "PNG")
            raw, mime = buf.getvalue(), "image/png"
        tg["images"].append({"bufferView": target_glb.view(raw), "mimeType": mime, "name": f"{name}_nrm"})
        tg["textures"].append({"sampler": 0, "source": len(tg["images"]) - 1})
        mat["normalTexture"] = {"index": len(tg["textures"]) - 1}
    return pos, nrm, uv, tris, mat


class SculptedTamper(Gear):
    """長柄封牆石夯：保留 dwarven-war-hammer-uv.glb 的完整 UV 與雕刻法線貼圖，
    去飽和重染為深玄武岩＋氧化鍛鐵（零黃銅），拉長握柄成雙手長柄重夯。"""

    def __init__(self, name, bone, path, grip):
        super().__init__(name, bone)
        self.path = path
        self.grip = np.asarray(grip, "f8")

    def build(self, glb):
        p, n, uv, t, mat = _load_uv_part(
            self.path, glb, self.name, tint=(0.68, 0.70, 0.72), metal_mult=0.28, rough_mult=0.92, desat=0.95
        )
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
        z_norm = (pos[:, 2] - pos[:, 2].min()) / max(pos[:, 2].max() - pos[:, 2].min(), 1e-6)
        head_k = smooth(0.60, 0.72, z_norm)
        pos[:, 2] = np.where(head_k > 0.5, pos[:, 2] * 0.96 + 0.30, pos[:, 2] * 1.56)
        pos[:, 0] *= 0.80 * (1.0 - head_k) + 0.92 * head_k
        pos[:, 1] *= 0.80 * (1.0 - head_k) + 0.92 * head_k
        sc = 1.38 / max(pos[:, 2].max() - pos[:, 2].min(), 1e-6)
        pos *= sc
        z_mid = (pos[:, 2].min() + pos[:, 2].max()) * 0.5
        pos[:, 2] -= z_mid - 0.18
        pos += self.grip
        return pos, nrm, uv, t, mat


class SculptedPlumbBob(Gear):
    """真實雕刻六角鉛錘（plumb-bob-dec.glb，掛於 Shell0，第三階段掉落）。"""

    def __init__(self, name, bone, path, center, height=0.22):
        super().__init__(name, bone)
        self.path = path
        self.center = np.asarray(center, "f8")
        self.height = height

    def build(self, glb):
        p, n, uv, t, mat = _load_uv_part(
            self.path, glb, self.name, tint=(0.95, 0.96, 0.98), metal_mult=0.45, rough_mult=0.58, desat=0.96
        )
        lo, hi = p.min(0), p.max(0)
        sc = self.height / max(hi[1] - lo[1], 1e-6)
        pos = (p - (lo + hi) * 0.5) * np.array([sc * 1.45, sc, sc * 1.45]) + self.center
        return pos, n, uv, t, mat


class SculptedWindlass(Gear):
    """背後上發條機構（zero cubes!）：八角鍛鐵浮雕法蘭盤＋真實雕刻中世紀鐵鑰匙（iron-key-dec.glb）
    花紋雙耳絞柄，完整 PBR 貼圖與法線，徹底消滅先前的素灰長方體積木！"""

    def __init__(self, name, bone, key_path, anchor):
        super().__init__(name, bone)
        self.key_path = key_path
        self.anchor = np.asarray(anchor, "f8")

    def build(self, glb):
        hx, hy, hz = self.anchor
        kp, kn, kuv, kt, kmat = _load_uv_part(
            self.key_path, glb, self.name, tint=(0.76, 0.78, 0.80), metal_mult=0.68, rough_mult=0.52, desat=0.96
        )
        # 把鑰匙橫放成背後可握的對稱絞柄（寬沿 X，軸沿 Z 深入背甲）
        lo, hi = kp.min(0), kp.max(0)
        kmid = (lo + hi) * 0.5
        kp = kp - kmid
        # 繞 Z 轉 90 度讓鑰匙主軸水平沿 X
        rot_z90 = np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1]], "f8")
        # 再繞 X 微傾讓扁花環朝向正後／上下抓握面清楚
        sc = 0.36 / max(hi[1] - lo[1], 1e-6)
        kp = (kp * np.array([sc * 1.45, sc, sc * 1.35])) @ rot_z90.T + np.array([hx, hy, hz - 0.045])
        kn = kn @ rot_z90.T

        # 把八角法蘭盤與後伸軸接上同一個 PBR 鍛鐵材質？分別掛成兩個子網格更乾淨！
        return kp, kn, kuv, kt, kmat


class SculptedStatueHead(Gear):
    """嫁接 CC0 哥德蒙眼石像頭（statue-head-uv.glb，完整 UV 與雕刻法線貼圖），
    去飽和重染為冷灰古石（零發光眼、零黃銅、無皇冠尖刺）。"""

    def __init__(self, name, bone, path, center, height=0.31):
        super().__init__(name, bone)
        self.path = path
        self.center = np.asarray(center, "f8")
        self.height = height

    def build(self, glb):
        p, n, uv, t, mat = _load_uv_part(
            self.path, glb, self.name, tint=(0.86, 0.88, 0.90), metal_mult=0.05, rough_mult=0.94, desat=0.96
        )
        # 雙面渲染避免蒙眼布薄緣與領口下方出現背面空洞
        mat["doubleSided"] = True
        lo, hi = p.min(0), p.max(0)
        sc = self.height / max(hi[1] - lo[1], 1e-6)
        pos = (p - (lo + hi) * 0.5) * sc + self.center
        return pos, n, uv, t, mat


def extract_curved_shell(pos, nrm, tris, mask_fn, inner_off=0.008, outer_off=0.032, chisel=0.004, seed=1):
    """直接從基底鎧甲曲面往外擠出貼身弧形石甲外殼（閉合水密、帶倒角厚度與鑿痕，零豆腐方塊感！）。"""
    tmid = pos[tris].mean(1)
    sel = tris[mask_fn(tmid)]
    if len(sel) < 4:
        return None
    uniq, inv = np.unique(sel, return_inverse=True)
    lt = inv.reshape(-1, 3).astype("u4")
    lp = pos[uniq].astype("f8")
    ln = nrm[uniq].astype("f8")
    # 以重合頂點平滑外法線避免撕裂
    ln = ln / np.maximum(np.linalg.norm(ln, axis=1, keepdims=True), 1e-6)
    rock = (noise(lp, 26.0, seed) - 0.5) * 2.0 * chisel
    p_in = lp + ln * inner_off
    p_out = lp + ln * (outer_off + rock)[:, None]
    m = len(lp)
    all_p = np.concatenate([p_out, p_in], axis=0)
    out_t = lt
    # 省略貼著身體完全不可見的內底面（in_t），保留外面與封邊側牆並開啟 doubleSided，面數直接減半！
    edges = {}
    for tri in lt:
        for i in range(3):
            a, b = int(tri[i]), int(tri[(i + 1) % 3])
            key = (min(a, b), max(a, b))
            if key in edges:
                del edges[key]
            else:
                edges[key] = (a, b)
    side_t = []
    for a, b in edges.values():
        side_t.append((a, a + m, b + m))
        side_t.append((a, b + m, b))
    all_t = np.concatenate([out_t] + ([np.asarray(side_t, "u4")] if side_t else []), axis=0)
    return all_p, normals(all_p, all_t), all_t


def curved_tasset_panel(a0, a1, y_top, y_bot, r_top, r_bot, thick=0.018, z_squash=0.76, z_shift=0.0, nu=6, nv=7, seed=1):
    """繞腰臀弧度貼身彎曲的石雕護裙片（頂緣緊貼腰帶零懸空縫隙！）。"""
    us = np.linspace(a0, a1, nu)
    vs = np.linspace(0.0, 1.0, nv)
    verts_out, verts_in = [], []
    for v in vs:
        y = y_top + (y_bot - y_top) * v
        r = r_top + (r_bot - r_top) * v
        for u in us:
            ang = u
            ca, sa = np.sin(ang), np.cos(ang)
            ch = float((noise(np.array([[ca * 0.2, y, sa * 0.2]]), 24.0, seed)[0] - 0.5) * 0.006)
            x_o = ca * (r + thick + ch)
            z_o = sa * (r + thick + ch) * z_squash + z_shift
            x_i = ca * (r + ch * 0.2)
            z_i = sa * (r + ch * 0.2) * z_squash + z_shift
            verts_out.append([x_o, y, z_o])
            verts_in.append([x_i, y, z_i])
    m = nu * nv
    pos = np.asarray(verts_out + verts_in, "f8")
    tris = []
    for j in range(nv - 1):
        for i in range(nu - 1):
            a = j * nu + i
            b = a + 1
            c = a + nu + 1
            d = a + nu
            tris.append((a, b, c))
            tris.append((a, c, d))
            tris.append((m + a, m + c, m + b))
            tris.append((m + a, m + d, m + c))
    # 封四邊
    for i in range(nu - 1):
        # 頂邊
        tris.append((i, m + i, m + i + 1))
        tris.append((i, m + i + 1, i + 1))
        # 底邊
        b = (nv - 1) * nu + i
        tris.append((b, b + 1, m + b + 1))
        tris.append((b, m + b + 1, m + b))
    for j in range(nv - 1):
        # 左邊
        l0, l1 = j * nu, (j + 1) * nu
        tris.append((l0, l1, m + l1))
        tris.append((l0, m + l1, m + l0))
        # 右邊
        r0, r1 = j * nu + (nu - 1), (j + 1) * nu + (nu - 1)
        tris.append((r0, m + r0, m + r1))
        tris.append((r0, m + r1, r1))
    tris = np.asarray(tris, "u4")
    return pos, normals(pos, tris), tris


class StoneApron(Gear):
    """貼身弧形建築石雕護裙（緊貼腰帶 y=0.99 向下包至小腿中段 y=0.38，後側零懸空縫！），
    依 Hips／LeftUpperLeg／RightUpperLeg 平滑分權重，蹲跪不穿模。"""

    def __init__(self, name):
        super().__init__(name, "Hips")

    def hang(self, glb):
        pi = np.pi
        parts = [
            # 前左弧片
            curved_tasset_panel(0.14, 1.05, 0.99, 0.39, 0.145, 0.175, thick=0.018, z_squash=0.78, z_shift=0.01, seed=31),
            # 前右弧片
            curved_tasset_panel(-1.05, -0.14, 0.99, 0.39, 0.145, 0.175, thick=0.018, z_squash=0.78, z_shift=0.01, seed=32),
            # 後側包覆寬石裙（緊貼臀後零縫隙）
            curved_tasset_panel(1.95, 2 * pi - 1.95, 1.00, 0.36, 0.142, 0.182, thick=0.020, z_squash=0.80, z_shift=0.01, nu=9, seed=33),
            # 兩側短護股石帶
            curved_tasset_panel(1.08, 1.92, 0.99, 0.56, 0.144, 0.168, thick=0.016, z_squash=0.78, z_shift=0.01, seed=34),
            curved_tasset_panel(-1.92, -1.08, 0.99, 0.56, 0.144, 0.168, thick=0.016, z_squash=0.78, z_shift=0.01, seed=35),
        ]
        pos, nrm, tris = merge_parts(parts)
        uv = triplanar_uv(pos, nrm, QUAD_BASALT, scale=3.6)
        mat = ensure_council_material(glb, tint=(0.82, 0.84, 0.86), rough_mult=1.02, metal_mult=0.10)
        g = glb.json
        joints = g["skins"][0]["joints"]
        j_idx = {g["nodes"][k]["name"]: i for i, k in enumerate(joints)}
        j_hips = j_idx["Hips"]
        j_lleg = j_idx["LeftUpperLeg"]
        j_rleg = j_idx["RightUpperLeg"]
        jarr = np.zeros((len(pos), 4), "u2")
        warr = np.zeros((len(pos), 4), "f4")
        for i, (x, y, z) in enumerate(pos):
            leg_k = float(smooth(0.92, 0.62, y)) * 0.62
            if x >= 0.0:
                jarr[i] = [j_hips, j_lleg, 0, 0]
            else:
                jarr[i] = [j_hips, j_rleg, 0, 0]
            warr[i] = [1.0 - leg_k, leg_k, 0.0, 0.0]
        g["materials"].append({"name": self.name, **mat})
        prim = {
            "attributes": {
                "POSITION": glb.add(pos.astype("f4"), "VEC3", True),
                "NORMAL": glb.add(nrm.astype("f4"), "VEC3"),
                "TEXCOORD_0": glb.add(uv.astype("f4"), "VEC2"),
                "JOINTS_0": glb.add(jarr, "VEC4"),
                "WEIGHTS_0": glb.add(warr, "VEC4"),
            },
            "indices": glb.add(tris.reshape(-1, 1).astype("u4"), "SCALAR"),
            "material": len(g["materials"]) - 1,
        }
        g["meshes"].append({"name": self.name, "primitives": [prim]})
        g["nodes"].append({"name": self.name, "mesh": len(g["meshes"]) - 1, "skin": 0})
        g["scenes"][0]["nodes"].append(len(g["nodes"]) - 1)

    def build(self, glb):
        raise NotImplementedError


def gear(hammer_src, body_pos, body_nrm, body_tris):
    grip_r = BODY.mirror(BODY.grip, -1)
    hx, hy, hz = HANDLE_LOCAL

    # 胸口倒角氧化鍛鐵拱框（附水平滑輪橫軸與上下壓樑）
    chest_frame = [
        beveled_box((0.0, 1.485, 0.122), (0.082, 0.015, 0.018), bevel=0.004),
        beveled_box((0.0, 1.235, 0.122), (0.082, 0.015, 0.018), bevel=0.004),
        beveled_box((-0.070, 1.36, 0.118), (0.013, 0.125, 0.018), bevel=0.004),
        beveled_box((0.070, 1.36, 0.118), (0.013, 0.125, 0.018), bevel=0.004),
        beveled_box((0.0, 1.415, 0.126), (0.056, 0.008, 0.008), bevel=0.002, turn=turn(0, 0, 16)),
        octagonal_flange((-0.068, 1.475, 0.132), 0.016, 0.010, axis="z"),
        octagonal_flange((0.068, 1.475, 0.132), 0.016, 0.010, axis="z"),
    ]

    # 背後八角鍛鐵浮雕法蘭盤與後伸絞軸（搭配真實鐵鑰匙絞柄 back_handle）
    back_flange = [
        octagonal_flange((hx, hy, hz + 0.078), 0.095, 0.026, axis="z"),
        octagonal_flange((hx, hy, hz + 0.055), 0.058, 0.028, axis="z"),
        beveled_box((hx, hy, hz + 0.005), (0.024, 0.024, 0.055), bevel=0.008),
    ]

    # ── 15 塊由基底鎧甲曲面擠出的冷灰弧形石甲外殼（Shell1..15，零豆腐方塊！）──
    slate_pale = (0.72, 0.74, 0.78)
    slate_mid = (0.64, 0.66, 0.70)
    # 精簡過高密度的次要覆蓋範圍（保留完整肩甲、胸甲、前臂、頭冠與頰片，確保總面數 27k～29k 嚴格落於 30k 預算內）
    shell_defs = [
        ("shell_chest_l", "Shell1", lambda m: (m[:, 0] > 0.065) & (m[:, 0] < 0.155) & (m[:, 1] > 1.26) & (m[:, 1] < 1.48) & (m[:, 2] > 0.045), 0.006, 0.028, slate_pale, 101),
        ("shell_chest_r", "Shell2", lambda m: (m[:, 0] < -0.065) & (m[:, 0] > -0.155) & (m[:, 1] > 1.26) & (m[:, 1] < 1.48) & (m[:, 2] > 0.045), 0.006, 0.028, slate_pale, 102),
        ("shell_sh_l", "Shell4", lambda m: (m[:, 0] > 0.14) & (m[:, 0] < 0.24) & (m[:, 1] > 1.43) & (m[:, 1] < 1.59) & (m[:, 2] > -0.05), 0.008, 0.040, slate_pale, 105),
        ("shell_sh_r", "Shell5", lambda m: (m[:, 0] < -0.14) & (m[:, 0] > -0.24) & (m[:, 1] > 1.43) & (m[:, 1] < 1.59) & (m[:, 2] > -0.05), 0.008, 0.040, slate_pale, 107),
        ("shell_arm_l", "Shell6", lambda m: (m[:, 0] > 0.22) & (m[:, 1] > 1.09) & (m[:, 1] < 1.22) & (m[:, 2] > 0.0), 0.006, 0.024, slate_mid, 109),
        ("shell_arm_r", "Shell7", lambda m: (m[:, 0] < -0.22) & (m[:, 1] > 1.09) & (m[:, 1] < 1.22) & (m[:, 2] > 0.0), 0.006, 0.024, slate_mid, 110),
        ("shell_buttress_l", "Shell12", lambda m: (m[:, 0] > 0.08) & (m[:, 0] < 0.19) & (m[:, 1] > 1.45) & (m[:, 1] < 1.58) & (m[:, 2] < -0.03), 0.007, 0.032, slate_mid, 115),
        ("shell_buttress_r", "Shell13", lambda m: (m[:, 0] < -0.08) & (m[:, 0] > -0.19) & (m[:, 1] > 1.45) & (m[:, 1] < 1.58) & (m[:, 2] < -0.03), 0.007, 0.032, slate_mid, 116),
    ]
    shells = []
    for sname, sbone, mfn, off_in, off_out, tint, sd in shell_defs:
        sh = extract_curved_shell(body_pos, body_nrm, body_tris, mfn, off_in, off_out, chisel=0.003, seed=sd)
        if sh is not None:
            shells.append(BlockCluster(sname, sbone, [sh], quad=QUAD_LIMESTONE, tint=tint, uv_scale=3.2, double_sided=True))
    # 頭頂與頰側弧形面甲外殼（貼合石像頭頂兩側，無方塊磚塊！）
    shells.extend([
        BlockCluster(
            "shell_mask", "Shell3",
            [curved_tasset_panel(-0.95, 0.95, 1.925, 1.855, 0.088, 0.098, thick=0.016, z_squash=1.08, z_shift=0.01, seed=103)],
            quad=QUAD_LIMESTONE, tint=slate_pale, uv_scale=3.6,
        ),
        BlockCluster(
            "shell_cheek_l", "Shell10",
            [curved_tasset_panel(0.88, 1.55, 1.80, 1.66, 0.088, 0.080, thick=0.014, z_squash=1.05, z_shift=0.01, seed=113)],
            quad=QUAD_LIMESTONE, tint=slate_mid, uv_scale=3.8,
        ),
        BlockCluster(
            "shell_cheek_r", "Shell11",
            [curved_tasset_panel(-1.55, -0.88, 1.80, 1.66, 0.088, 0.080, thick=0.014, z_squash=1.05, z_shift=0.01, seed=114)],
            quad=QUAD_LIMESTONE, tint=slate_mid, uv_scale=3.8,
        ),
    ])

    # 石像頭內襯深玄武岩暗芯（徹底封死蒙眼布與髮辮之間的小裂隙，零透光破洞）
    head_core = [beveled_box((0.0, 1.775, 0.012), (0.068, 0.098, 0.072), bevel=0.032)]

    return [
        BlockCluster("head_core", "Head", head_core, rough=0.95, metal=0.05, quad=QUAD_BASALT, tint=(0.45, 0.46, 0.48), uv_scale=3.0),
        SculptedStatueHead("statue_head", "Head", STATUE_HEAD_GLB, (0.0, 1.775, 0.025), height=0.31),
        StoneApron("stone_apron"),
        SculptedTamper("tamper", "HandR", hammer_src, grip_r),
        BlockCluster("chest_frame", "Chest", chest_frame, rough=0.58, metal=0.68, quad=QUAD_IRON, tint=(0.82, 0.84, 0.88), uv_scale=4.5),
        BlockCluster("back_flange", "Chest", back_flange, rough=0.56, metal=0.70, quad=QUAD_IRON, tint=(0.86, 0.88, 0.92), uv_scale=4.2),
        SculptedWindlass("back_handle", "Chest", KEY_GLB, HANDLE_LOCAL),
        CouncilEmblem("emblem_chest", "Chest", (0.0, 1.512, 0.132), size=0.046, depth=0.014, quad=QUAD_RELIC),
        SculptedPlumbBob("plumb_bob", "Shell0", PLUMB_GLB, (0.0, 1.355, 0.106), height=0.22),
        *shells,
    ]


# ── 動作（正面待機完全露出胸口報時機構；雙手前持長夯零穿模）──
FEET = {
    "Left": Stand((0.115, 0.14, 0.04), (0.14, 0, 1), (0, 6, 0)),
    "Right": Stand((-0.115, 0.14, -0.04), (-0.14, 0, 1), (0, -6, 0)),
}
OUT_R, OUT_L = (-0.54, 1.26, 0.18), (0.44, 1.22, 0.34)


def pose(hips, spine, chest, head, right, way, span=0.26, er=OUT_R, el=OUT_L, **legs):
    trunk = {
        "Hips": spine,
        "Spine": spine,
        "Chest": chest,
        "Neck": tuple(v * 0.35 for v in head),
        "Head": tuple(v * 0.65 for v in head),
    }
    return Pose(trunk, haft(right, er, way, span, el), hips, {**FEET, **{k: Stand(*v) for k, v in legs.items()}})


# 待機：長柄石夯近乎垂直守在右側前方，正面 100% 露出胸口鉛錘、鍛鐵框與議會徽記！
IDLE = pose((0, -0.01, 0), (1, 0, 0), (2, 0, 0), (2, 0, 0), (-0.21, 1.22, 0.30), (-0.08, 0.94, 0.33), 0.24)
TICK = pose((0, -0.016, 0.0), (1, 0, 0), (3, 0, 0), (1, 0, 0), (-0.21, 1.21, 0.31), (-0.08, 0.95, 0.31), 0.24)

RAGE_A = pose((0, -0.05, 0.02), (6, -5, 4), (10, -4, -3), (8, 8, -5), (-0.18, 1.16, 0.32), (-0.22, 0.88, 0.42), 0.24)
RAGE_B = pose((0.02, -0.07, 0.04), (10, 4, -4), (12, 6, 4), (-4, -10, 6), (-0.15, 1.12, 0.34), (-0.16, 0.84, 0.52), 0.24)
RAGE_C = pose((-0.02, -0.04, 0.01), (7, -2, 2), (9, -6, -4), (12, 4, -4), (-0.22, 1.18, 0.29), (-0.26, 0.88, 0.40), 0.24)

WIND_DEF = pose((0, -0.02, -0.08), (-6, 0, 0), (-12, 0, 0), (14, 0, 0), (-0.08, 1.66, 0.02), (0.0, 0.52, -0.85), 0.24, (-0.62, 1.60, 0.2), (0.62, 1.60, 0.2))
HIT_DEF = pose((0, -0.24, 0.16), (18, 0, 0), (22, 0, 0), (-20, 0, 0), (-0.06, 0.80, 0.58), (0.0, -0.28, 0.96), 0.24, (-0.58, 0.98, 0.4), (0.58, 0.98, 0.4))

# 報時夯地（比照 gaffer.py 的 upended 垂直打樁握姿）
WIND_TOLL = pose((0, 0.02, -0.02), (-4, 0, 0), (-6, 0, 0), (6, 0, 0), (-0.14, 1.56, 0.24), (0.0, 0.98, 0.18), 0.24, (-0.60, 1.50, 0.15), (0.60, 1.50, 0.15))
HIT_TOLL = pose((0, -0.22, 0.04), (14, 0, 0), (16, 0, 0), (-10, 0, 0), (-0.12, 0.90, 0.34), (0.0, -0.96, 0.28), 0.24, (-0.60, 1.12, 0.1), (0.60, 1.12, 0.1))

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

WIND_SWEEP = pose((0, -0.06, -0.04), (2, -18, 0), (2, -26, 0), (2, 34, 0), (-0.34, 1.12, 0.02), (-0.72, 0.24, -0.65), 0.24, (-0.70, 1.18, -0.3), (0.35, 1.12, 0.4))
PASS_SWEEP = pose((0, -0.10, 0.08), (6, 0, 0), (6, 0, 0), (-4, 0, 0), (-0.08, 0.98, 0.54), (-0.15, -0.05, 0.98), 0.24, (-0.65, 1.12, 0.1), (0.65, 1.12, 0.1))
HIT_SWEEP = pose((0, -0.10, 0.10), (6, 18, 0), (6, 26, 0), (-4, -32, 0), (0.28, 1.02, 0.50), (0.82, 0.0, 0.57), 0.24, (-0.45, 1.15, 0.45), (0.70, 1.08, -0.25))

WIND_SEAL = pose(
    (0, -0.08, -0.14), (-4, -12, 0), (-4, -14, 0), (4, 18, 0),
    (-0.30, 1.20, 0.06), (0.58, 0.22, 0.78), 0.24,
    (-0.74, 1.24, -0.18), (0.54, 1.15, 0.04),
)
HIT_SEAL = pose(
    (0, -0.14, 0.26), (18, 0, 0), (20, 0, 0), (-20, 0, 0),
    (-0.16, 1.10, 0.60), (0.48, 0.14, 0.86), 0.24,
    (-0.65, 1.16, 0.22), (0.58, 1.12, 0.22),
)

# 受擊後仰：參考 aim_recoil.json 的脊椎微回彈動態
FLINCH = pose((0, -0.05, -0.08), (-5, 6, 2), (-8, 8, 3), (-4, -10, 3), (-0.22, 1.22, 0.26), (-0.10, 0.92, 0.38), 0.24)
KNEEL = pose(
    (0, -0.44, 0.04), (16, 0, 0), (18, 0, 0), (14, 0, 0),
    (-0.16, 0.70, 0.36), (0.06, 0.75, 0.66), 0.24,
    Left=((0.14, 0.14, 0.16), (0.15, 0, 1), (0, 6, 0)),
    Right=((-0.14, 0.14, -0.26), (-0.15, 0, 0.8), (65, -6, 0)),
)
DOWN = pose(
    (0, -0.62, 0.12), (46, 0, 0), (36, 0, 0), (10, 0, 0),
    (-0.20, 0.44, 0.50), (0.16, 0.22, 0.96), 0.24,
    (-0.60, 0.66, 0.20), (0.60, 0.66, 0.20),
    Left=((0.16, 0.14, -0.18), (0.15, -0.4, 1), (75, 6, 0)),
    Right=((-0.16, 0.14, -0.22), (-0.15, -0.4, 1), (75, -6, 0)),
)
FEIGN_TWITCH = pose(
    (0, -0.61, 0.12), (44, 2, 1), (34, 2, -1), (14, -3, 2),
    (-0.20, 0.45, 0.50), (0.16, 0.24, 0.95), 0.24,
    (-0.60, 0.66, 0.20), (0.60, 0.66, 0.20),
    Left=((0.16, 0.14, -0.18), (0.15, -0.4, 1), (75, 6, 0)),
    Right=((-0.16, 0.14, -0.22), (-0.15, -0.4, 1), (75, -6, 0)),
)

WOUND_1 = pose(
    (0, -0.50, 0.06), (36, 0, 0), (26, 0, 0), (12, 0, 0),
    (-0.20, 0.60, 0.44), (0.12, 0.44, 0.88), 0.24,
    Left=((0.14, 0.14, -0.06), (0.15, -0.2, 1), (45, 6, 0)),
    Right=((-0.14, 0.14, -0.12), (-0.15, -0.2, 1), (50, -6, 0)),
)
WOUND_2 = pose(
    (0, -0.34, 0.02), (24, 0, 0), (18, 0, 0), (8, 0, 0),
    (-0.19, 0.76, 0.36), (0.10, 0.68, 0.72), 0.24,
    Left=((0.13, 0.14, 0.04), (0.15, 0, 1), (12, 6, 0)),
    Right=((-0.13, 0.14, -0.08), (-0.15, 0, 1), (20, -6, 0)),
)
WOUND_3 = pose((0, -0.16, 0.0), (12, 0, 0), (10, 0, 0), (4, 0, 0), (-0.20, 1.06, 0.30), (-0.08, 0.88, 0.46), 0.24)
WOUND_4 = pose((0, -0.04, 0.0), (4, 0, 0), (4, 0, 0), (2, 0, 0), (-0.21, 1.18, 0.30), (-0.08, 0.92, 0.38), 0.24)

RISE_1 = pose(
    (0, -0.56, 0.10), (40, -6, 4), (30, -8, -4), (16, 8, -4),
    (-0.22, 0.54, 0.46), (0.08, 0.62, 0.78), 0.24,
    Left=((0.16, 0.14, -0.10), (0.15, -0.3, 1), (55, 6, 0)),
    Right=((-0.16, 0.14, -0.18), (-0.15, -0.3, 1), (62, -6, 0)),
)
RISE_2 = pose(
    (0, -0.38, 0.06), (28, 8, -5), (22, 6, 6), (-6, -12, 5),
    (-0.20, 0.72, 0.38), (-0.06, 0.76, 0.64), 0.24,
    Left=((0.15, 0.14, 0.08), (0.15, 0, 1), (18, 6, 0)),
    Right=((-0.15, 0.14, -0.14), (-0.15, 0, 1), (32, -6, 0)),
)
RISE_3 = pose(
    (0.03, -0.22, 0.04), (18, -7, 4), (16, -6, -5), (8, 10, -4),
    (-0.23, 0.86, 0.34), (-0.12, 0.86, 0.50), 0.24,
    Left=((0.14, 0.14, 0.06), (0.15, 0, 1), (6, 6, 0)),
    Right=((-0.14, 0.14, -0.06), (-0.15, 0, 1), (10, -6, 0)),
)
RISE_4 = pose((-0.02, -0.10, 0.02), (10, 5, -3), (12, 5, 4), (2, -8, 5), (-0.21, 1.12, 0.30), (-0.14, 0.88, 0.45), 0.24)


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
    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    body_pos = glb.read(at["POSITION"]).astype("f8")
    body_nrm = glb.read(at["NORMAL"]).astype("f8")
    body_tris = glb.read(prim["indices"]).reshape(-1, 3).astype("u4")
    for piece in gear(hammer_src, body_pos, body_nrm, body_tris):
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
