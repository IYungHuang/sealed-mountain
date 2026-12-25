"""砌石像：第 18～22 層塞滿坑道、伏地爬行的巨人。
背被坑頂磨平，肩和手肘有刮痕；身體由封坑石塊與未乾灰漿砌成（直接雕刻於身體表面，零浮空積木），
頭壓得很低，臉削平雕刻成沒砌完的石牆（無黃銅、齒輪、尖刺、角、元素眼，100% 霧面石材）。
用法：python3 tools/livery/mason.py <silverback-gorilla.glb> assets/models/boss_mason.glb [tk_handle_track.json]"""
import io
import json
import sys

import numpy as np
from PIL import Image

from council import (
    IRON_DARK,
    MORTAR_WET,
    STONE_DARK,
    STONE_LIGHT,
    STONE_MID,
    BlockCluster,
    CouncilEmblem,
    dressed_stone_noise,
)
from crawler import CrawlSteps, CrawlStride, CrawlerRig
from glb import Glb
from riser import Chain, Joint, Riser
from stance import Clip, Hold, Pose, perform, turn
from steps import noise, smooth
from swell import Bend

SRC_DIR = "/Users/appgongyong/front_end/keeper-sources"
SLATE_GLB = f"{SRC_DIR}/flat-slate-rock-dec.glb"
GRANITE_GLB = f"{SRC_DIR}/granite-cliff-rock-dec.glb"


def load_dec_mesh(path):
    from parts import normals

    s = Glb(path)
    prim = s.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = s.read(at["POSITION"]).astype("f8")
    tris = s.read(prim["indices"]).reshape(-1, 3).astype("u4")
    lo, hi = pos.min(0), pos.max(0)
    pos = (pos - (lo + hi) * 0.5) / max((hi - lo).max(), 1e-6)
    nrm = normals(pos, tris)
    if ((pos - pos.mean(0)) * nrm).sum() < 0:
        tris = tris[:, ::-1]
        nrm = -nrm
    return pos, nrm, tris


def place_rock(base_pos, base_nrm, base_tris, center, scale, rot=None):
    from parts import normals

    p = base_pos * np.asarray(scale, "f8")
    if rot is not None:
        p = p @ np.asarray(rot, "f8").T
    p = p + np.asarray(center, "f8")
    return p, normals(p, base_tris), base_tris.copy()

X, Y, Z = (lambda p, i=i: p[:, i] for i in range(3))

# ── 骨架（伏地爬行姿態；+X 左手，+Z 朝前，高 2.0，配合 pre_stretch 後的 ~5m×4m×9m 比例）──
JOINTS = {
    "Hips": Joint((0.0, 0.92, -1.55)),
    "Spine": Joint((0.0, 1.15, -0.45), "Hips"),
    "Chest": Joint((0.0, 1.38, 0.58), "Spine"),
    "Neck": Joint((0.0, 1.50, 1.25), "Chest"),
    "Head": Joint((0.0, 1.48, 1.72), "Neck"),
    "LeftShoulder": Joint((0.36, 1.44, 0.78), "Chest"),
    "LeftUpperArm": Joint((0.76, 1.36, 0.82), "LeftShoulder"),
    "LeftLowerArm": Joint((0.86, 0.74, 0.90), "LeftUpperArm"),
    "HandL": Joint((0.78, 0.20, 1.04), "LeftLowerArm"),
    "RightShoulder": Joint((-0.36, 1.44, 0.78), "Chest"),
    "RightUpperArm": Joint((-0.76, 1.36, 0.82), "RightShoulder"),
    "RightLowerArm": Joint((-0.86, 0.74, 0.90), "RightUpperArm"),
    "HandR": Joint((-0.78, 0.20, 1.04), "RightLowerArm"),
    "LeftUpperLeg": Joint((0.42, 0.84, -1.48), "Hips"),
    "LeftLowerLeg": Joint((0.48, 0.42, -1.28), "LeftUpperLeg"),
    "LeftFoot": Joint((0.48, 0.14, -1.40), "LeftLowerLeg"),
    "RightUpperLeg": Joint((-0.42, 0.84, -1.48), "Hips"),
    "RightLowerLeg": Joint((-0.48, 0.42, -1.28), "RightUpperLeg"),
    "RightFoot": Joint((-0.48, 0.14, -1.40), "RightLowerLeg"),
}

STEPS = CrawlSteps(
    hand_l=(0.78, 0.20, 1.04),
    hand_r=(-0.78, 0.20, 1.04),
    elbow_l=(1.08, 0.72, 0.62),
    elbow_r=(-1.08, 0.72, 0.62),
    foot_l=(0.48, 0.14, -1.40),
    foot_r=(-0.48, 0.14, -1.40),
    knee_way=(0, 0.25, 1),
)

front_arm = lambda s: lambda p: smooth(0.15, 0.45, Z(p)) * smooth(0.32, 0.48, s * X(p)) * smooth(1.68, 1.54, Y(p))
hind_leg = lambda s: lambda p: smooth(-0.28, -0.62, Z(p)) * smooth(0.05, 0.22, s * X(p)) * smooth(1.06, 0.90, Y(p))
head_mask = lambda p: smooth(1.05, 1.42, Z(p)) * smooth(1.18, 1.38, Y(p)) * smooth(0.46, 0.30, abs(X(p)))

REGIONS = [
    Chain(["Hips", "Spine", "Chest"], [(-1.02, 0.36), (0.08, 0.36)], Z),
    Chain(["Chest", "Neck", "Head"], [(0.98, 0.22), (1.50, 0.18)], Z, head_mask),
    Chain(["LeftUpperArm", "LeftLowerArm", "HandL"], [(-0.74, 0.12), (-0.24, 0.08)], lambda p: -Y(p), front_arm(1)),
    Chain(["RightUpperArm", "RightLowerArm", "HandR"], [(-0.74, 0.12), (-0.24, 0.08)], lambda p: -Y(p), front_arm(-1)),
    Chain(["LeftUpperLeg", "LeftLowerLeg", "LeftFoot"], [(-0.44, 0.10), (-0.16, 0.06)], lambda p: -Y(p), hind_leg(1)),
    Chain(["RightUpperLeg", "RightLowerLeg", "RightFoot"], [(-0.44, 0.10), (-0.16, 0.06)], lambda p: -Y(p), hind_leg(-1)),
]


def masonry_pattern(p):
    """計算錯縫封坑石磚與凹入灰漿縫遮罩（回傳 mortar 0～1, block_id）。"""
    row = np.floor(p[:, 1] * 4.2)
    stagger = (row % 2) * 0.5
    u = ((p[:, 0] * 1.15 + p[:, 2] * 0.85) * 2.2 + stagger) % 1.0
    v = (p[:, 1] * 4.2) % 1.0
    w = ((p[:, 2] * 1.65) + (row % 2) * 0.35) % 1.0
    # 頂部平背改用 XZ 網格砌石
    on_top = smooth(1.62, 1.78, p[:, 1])
    z_row = np.floor(p[:, 2] * 2.3)
    top_u = (p[:, 0] * 2.0 + (z_row % 2) * 0.5) % 1.0
    top_v = (p[:, 2] * 2.3) % 1.0
    seam_side = np.maximum(
        smooth(0.11, 0.03, np.minimum(v, 1.0 - v)),
        smooth(0.10, 0.025, np.minimum(u, 1.0 - u)),
    )
    seam_side = np.maximum(seam_side, smooth(0.09, 0.02, np.minimum(w, 1.0 - w)) * 0.55)
    seam_top = np.maximum(
        smooth(0.11, 0.03, np.minimum(top_u, 1.0 - top_u)),
        smooth(0.11, 0.03, np.minimum(top_v, 1.0 - top_v)),
    )
    mortar = seam_side * (1.0 - on_top) + seam_top * on_top
    return np.clip(mortar, 0.0, 1.0)


def pre_stretch_and_subdiv(glb):
    """先將網格拉成 5m×4m×9m 的伏地比例，磨平背頂，削平臉部成未砌完石牆，
    並對上部／背部做一次選擇性細分（保持總面數在 30,000～40,000 面）。"""
    prim = glb.json["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = glb.read(at["POSITION"]).astype("f8")
    nrm = glb.read(at["NORMAL"]).astype("f8")
    uv = glb.read(at["TEXCOORD_0"]).astype("f8")
    tris = glb.read(prim["indices"]).reshape(-1, 3).astype("u4")

    lo, hi = pos.min(0), pos.max(0)
    mid = (lo + hi) / 2
    scale_h = 2.0 / max(hi[1] - lo[1], 1e-6)
    pos = (pos - [mid[0], lo[1], mid[2]]) * scale_h
    pos[:, 0] *= 1.48
    pos[:, 2] *= 2.28
    # 背被坑頂磨平
    over = pos[:, 1] > 1.56
    pos[over, 1] = 1.56 + (pos[over, 1] - 1.56) * 0.34
    pos[:, 1] = np.minimum(pos[:, 1], 1.94)
    # 徹底斬首：刪除猩猩口鼻／下顎／眼睛三角形（改由真實雕刻岩牆石塊替換為未砌完石牆頭！）
    tmid = pos[tris].mean(1)
    is_gorilla_face = (tmid[:, 2] > 1.56) & (tmid[:, 1] > 0.92) & (np.abs(tmid[:, 0]) < 0.72)
    tris = tris[~is_gorilla_face]

    # 選擇性 1-to-4 中點細分上半身（y > 1.08），保留足夠面數給雕刻石磚與真實板岩（目標 32k～39k）
    mids = pos[tris].mean(1)
    to_split = mids[:, 1] > 1.08
    split_idx = np.flatnonzero(to_split)
    if len(split_idx) > 4200:
        split_idx = split_idx[:4200]
    keep_mask = np.ones(len(tris), bool)
    keep_mask[split_idx] = False

    new_pos, new_nrm, new_uv = [pos], [nrm], [uv]
    new_tris = [tris[keep_mask]]
    v_off = len(pos)
    st = tris[split_idx]
    a, b, c = st[:, 0], st[:, 1], st[:, 2]
    pa, pb, pc = pos[a], pos[b], pos[c]
    na, nb, nc = nrm[a], nrm[b], nrm[c]
    ua, ub, uc = uv[a], uv[b], uv[c]
    pab, pbc, pca = (pa + pb) * 0.5, (pb + pc) * 0.5, (pc + pa) * 0.5
    nab = na + nb
    nab /= np.maximum(np.linalg.norm(nab, axis=1, keepdims=True), 1e-6)
    nbc = nb + nc
    nbc /= np.maximum(np.linalg.norm(nbc, axis=1, keepdims=True), 1e-6)
    nca = nc + na
    nca /= np.maximum(np.linalg.norm(nca, axis=1, keepdims=True), 1e-6)
    uab, ubc, uca = (ua + ub) * 0.5, (ub + uc) * 0.5, (uc + ua) * 0.5
    k = len(split_idx)
    iab = np.arange(v_off, v_off + k, dtype="u4")
    ibc = np.arange(v_off + k, v_off + 2 * k, dtype="u4")
    ica = np.arange(v_off + 2 * k, v_off + 3 * k, dtype="u4")
    new_pos.extend([pab, pbc, pca])
    new_nrm.extend([nab, nbc, nca])
    new_uv.extend([uab, ubc, uca])
    t1 = np.stack([a, iab, ica], 1)
    t2 = np.stack([iab, b, ibc], 1)
    t3 = np.stack([ica, ibc, c], 1)
    t4 = np.stack([iab, ibc, ica], 1)
    new_tris.extend([t1, t2, t3, t4])

    pos = np.concatenate(new_pos, axis=0)
    nrm = np.concatenate(new_nrm, axis=0)
    uv = np.concatenate(new_uv, axis=0)
    tris = np.concatenate(new_tris, axis=0)

    at["POSITION"] = glb.add(pos.astype("f4"), "VEC3", True)
    at["NORMAL"] = glb.add(nrm.astype("f4"), "VEC3")
    at["TEXCOORD_0"] = glb.add(uv.astype("f4"), "VEC2")
    prim["indices"] = glb.add(tris.reshape(-1, 1).astype("u4"), "SCALAR")


class MasonrySculpt(Bend):
    """直接在身體網格上刻出交錯石塊凹凸、凹陷未乾灰縫與坑頂刮痕，並重算銳利石面法線。"""

    def apply(self, riser):
        rest = riser.rest
        p = riser.pos.copy()
        key, weld = np.unique((rest * 2e4).round().astype("i8"), axis=0, return_inverse=True)
        out = np.zeros((len(key), 3))
        np.add.at(out, weld.ravel(), riser.nrm)
        out = (out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6))[weld.ravel()]

        mortar = masonry_pattern(rest)
        grain = (noise(rest, 14, 41) - 0.5) * 0.022 + (noise(rest, 32, 42) - 0.5) * 0.010
        # 石塊向外鼓起、灰縫向內凹陷
        disp = (1.0 - mortar) * 0.028 - mortar * 0.024 + grain
        # 頂背被坑頂磨平：不再往上鼓，只刻出縱向刮痕溝
        on_top = smooth(1.66, 1.84, rest[:, 1])
        scrape = (noise(np.c_[rest[:, 0] * 18, rest[:, 1] * 2, rest[:, 2] * 1.3], 5, 67) - 0.5) * 0.026
        disp = disp * (1.0 - on_top) + (scrape - mortar * 0.020) * on_top
        p += out * disp[:, None]
        # 確保頂背保持齊平且腳底貼地
        p[:, 1] = np.clip(p[:, 1], 0.0, 1.98)

        # 重算法線（讓每塊石頭接得到硬光）
        a, b, c = (p[riser.tris[:, i]] for i in range(3))
        flat = np.cross(b - a, c - a)
        fresh = np.zeros((len(key), 3))
        for i in range(3):
            np.add.at(fresh, weld.ravel()[riser.tris[:, i]], flat)
        fresh = (fresh / np.maximum(np.linalg.norm(fresh, axis=1, keepdims=True), 1e-9))[weld.ravel()]
        riser.pos = p
        riser.nrm = fresh


class MasonryPaint(Bend):
    """重繪 100% 霧面冷灰封坑石塊、濕潤深灰未乾灰漿、以及坑頂／肩肘摩擦刮痕（徹底消除黑橡膠反光）。"""

    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][0]
        pbr = mat["pbrMetallicRoughness"]
        # 關鍵：源模型 metallicFactor=1.0 必須清零，否則會變成黑塑膠猩猩！
        pbr["metallicFactor"] = 0.0
        pbr["roughnessFactor"] = 1.0
        pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]

        c_idx = glb.json["textures"][pbr["baseColorTexture"]["index"]]["source"]
        img = np.asarray(Image.open(io.BytesIO(glb.image(c_idx))).convert("RGB"), "f4") / 255
        at, used = riser.origin(img.shape[0])
        g = dressed_stone_noise(at, seed=41)
        mortar = masonry_pattern(at)
        block_var = 0.80 + 0.36 * noise(np.floor(at * 3.0) / 3.0, 6, 53)
        stone = STONE_MID * (0.95 + 0.35 * g[:, None]) * block_var[:, None]
        tone = stone * (1.0 - mortar[:, None]) + (MORTAR_WET * 0.72) * mortar[:, None]

        # 背部與肩肘摩擦刮痕（淡灰石粉條紋）
        back_zone = smooth(1.50, 1.74, at[:, 1])
        shoulder_zone = smooth(0.55, 0.90, abs(at[:, 0])) * smooth(0.95, 1.42, at[:, 1]) * smooth(0.25, 0.85, at[:, 2])
        scrape_mask = np.clip(np.maximum(back_zone, shoulder_zone), 0, 1)
        stripes = smooth(0.58, 0.82, noise(np.c_[at[:, 0] * 18, at[:, 1] * 3, at[:, 2] * 1.4], 4, 67))
        scrape = scrape_mask * stripes
        tone = tone * (1.0 - scrape[:, None] * 0.65) + STONE_LIGHT * 1.18 * (scrape[:, None] * 0.65)

        # 未砌完牆臉的中央淺暗凹縫（避免下顎形成黑嘴橫塊，絕無發光眼）
        face_gap = (
            smooth(1.78, 1.96, at[:, 2])
            * smooth(1.36, 1.44, at[:, 1])
            * smooth(1.60, 1.50, at[:, 1])
            * smooth(0.24, 0.12, abs(at[:, 0]))
        )
        tone = tone * (1.0 - face_gap[:, None] * 0.65) + STONE_DARK * 0.45 * (face_gap[:, None] * 0.65)

        out = np.full_like(img, STONE_MID)
        out[used] = tone
        buf = io.BytesIO()
        Image.fromarray((np.clip(out, 0, 1) * 255).astype("u1")).save(buf, "JPEG", quality=92)
        glb.set_image(c_idx, buf.getvalue())

        if "metallicRoughnessTexture" in pbr:
            r_idx = glb.json["textures"][pbr["metallicRoughnessTexture"]["index"]]["source"]
            orm = np.asarray(Image.open(io.BytesIO(glb.image(r_idx))).convert("RGB"), "f4") / 255
            o_out = orm.copy()
            o_out[used, 0] = 0.88 - mortar * 0.30
            # 石塊高霧面 (0.94)，未乾灰漿微潤霧面 (0.72)，徹底消除背部油亮高光
            o_out[used, 1] = np.clip(0.94 * (1.0 - mortar) + 0.72 * mortar, 0.68, 0.98)
            o_out[used, 2] = 0.0
            buf2 = io.BytesIO()
            Image.fromarray((np.clip(o_out, 0, 1) * 255).astype("u1")).save(buf2, "JPEG", quality=90)
            glb.set_image(r_idx, buf2.getvalue())


class FlattenFurNormal(Bend):
    """完全壓平猩猩毛皮法線貼圖，只留下雕刻出來的冷硬砌石。"""

    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][0]
        if "normalTexture" not in mat:
            return
        tex = glb.json["textures"][mat["normalTexture"]["index"]]
        src = tex["source"]
        img = np.asarray(Image.open(io.BytesIO(glb.image(src))).convert("RGB"), "f4")
        flat = np.array([128.0, 128.0, 255.0], "f4")
        out = flat + (img - flat) * 0.08
        buf = io.BytesIO()
        Image.fromarray(out.clip(0, 255).astype("u1")).save(buf, "JPEG", quality=90)
        glb.set_image(src, buf.getvalue())


BENDS = [
    FlattenFurNormal(),
    MasonrySculpt(),
    MasonryPaint(),
]


def gear():
    gran_p, gran_n, gran_t = load_dec_mesh(GRANITE_GLB)
    # 水平砌疊的厚實花崗岩石牆首（旋轉 90° 消除直立石筍尖刺，加上寬大頂梁封住切口邊緣）
    wall_head_parts = [
        place_rock(gran_p, gran_n, gran_t, (0.34, 1.38, 1.90), (0.58, 0.52, 0.56), turn(0, 8, 88)),
        place_rock(gran_p, gran_n, gran_t, (-0.34, 1.38, 1.90), (0.58, 0.52, 0.56), turn(0, -10, -88)),
        place_rock(gran_p, gran_n, gran_t, (0.0, 1.14, 1.92), (0.98, 0.44, 0.62), turn(90, 0, 0)),
        place_rock(gran_p, gran_n, gran_t, (0.0, 1.66, 1.84), (1.06, 0.40, 0.58), turn(88, 4, 2)),
        place_rock(gran_p, gran_n, gran_t, (0.0, 1.80, 1.64), (1.16, 0.42, 0.72), turn(92, 0, 0)),
        place_rock(gran_p, gran_n, gran_t, (0.0, 1.44, 1.62), (1.08, 0.72, 0.58), turn(0, 0, 86)),
    ]
    return [
        BlockCluster("wall_head", "Head", wall_head_parts, STONE_MID ** 2.2, rough=0.92, double_sided=True),
        CouncilEmblem(
            "emblem_back",
            "Chest",
            (0.0, 1.995, 0.72),
            size=0.28,
            depth=0.032,
            turn=np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], "f8"),
            color=np.clip(STONE_LIGHT * 1.28, 0, 1) ** 2.2,
            rough=0.84,
        ),
    ]


# ── 動作 ──
def pose(hips=(0, 0, 0), back=0, head=0, yaw=0, roll=0, arms=None, legs=None):
    trunk = {
        "Hips": (back * 0.4, yaw * 0.4, roll * 0.4),
        "Spine": (back * 0.4, yaw * 0.4, roll * 0.4),
        "Chest": (back * 0.2, yaw * 0.2, roll * 0.2),
        "Neck": (head * 0.4, -yaw * 0.3, 0),
        "Head": (head * 0.6, -yaw * 0.3, 0),
    }
    return Pose(trunk, STEPS.arms(**(arms or {})), hips, STEPS.legs(**(legs or {})))


IDLE = pose((0, 0, 0), back=0, head=2)
BREATH = pose((0, -0.04, 0.02), back=3, head=-2)

RAGE_A = pose((0, -0.06, 0.06), back=5, head=-8, yaw=3)
RAGE_B = pose((0.02, -0.09, 0.08), back=7, head=-4, yaw=-4)

STRIDE = CrawlStride(long=1.10, seconds=2.0, planted=0.60, lift_arm=0.16, lift_leg=0.10, bob=0.03, sway=0.05)


def crawl_pose(phase):
    la_z, la_y = STRIDE.point(phase + 0.0, STRIDE.lift_arm)
    rk_z, rk_y = STRIDE.point(phase + 0.0, STRIDE.lift_leg)
    ra_z, ra_y = STRIDE.point(phase + 0.5, STRIDE.lift_arm)
    lk_z, lk_y = STRIDE.point(phase + 0.5, STRIDE.lift_leg)
    a = 2 * np.pi * phase
    return pose(
        (STRIDE.sway * float(np.sin(a)), -STRIDE.bob * float(np.cos(2 * a)), 0),
        back=2.0 * float(np.cos(2 * a)),
        head=2.5 * float(np.sin(2 * a)),
        yaw=4.0 * float(np.sin(a)),
        arms={
            "Left": ((0, la_y, la_z), (0, la_y * 0.5, la_z * 0.4), (0, -0.15, 1)),
            "Right": ((0, ra_y, ra_z), (0, ra_y * 0.5, ra_z * 0.4), (0, -0.15, 1)),
        },
        legs={
            "Left": ((0, lk_y, lk_z), (0, 0, 0)),
            "Right": ((0, rk_y, rk_z), (0, 0, 0)),
        },
    )


WIND_DEF = pose((0, 0.10, -0.14), back=-10, yaw=-12, arms={"Right": ((0.08, 0.88, 0.18), (0.06, 0.50, 0.08), (0, 0.35, 0.94))})
HIT_DEF = pose((0, -0.18, 0.22), back=14, yaw=8, arms={"Right": ((0.04, -0.04, 0.46), (0.02, -0.04, 0.26), (0, -0.22, 0.97))})

# Lay（砌牆）：雙前臂高舉內聚抱石 → 雙掌重壓鋪地
WIND_LAY = pose(
    (0, 0.12, -0.18), back=-12, head=-10,
    arms={
        "Left": ((-0.22, 0.72, 0.10), (-0.06, 0.42, 0.02), (-0.25, 0.22, 0.94)),
        "Right": ((0.22, 0.72, 0.10), (0.06, 0.42, 0.02), (0.25, 0.22, 0.94)),
    },
)
HIT_LAY = pose(
    (0, -0.16, 0.30), back=14, head=8,
    arms={
        "Left": ((-0.12, 0.08, 0.62), (0.0, 0.02, 0.34), (0, -0.25, 0.96)),
        "Right": ((0.12, 0.08, 0.62), (0.0, 0.02, 0.34), (0, -0.25, 0.96)),
    },
)

# Push（肩撞）：大角度側身壓低蓄力瞄準 → 猛力前頂急煞
WIND_PUSH = pose((0.14, -0.10, -0.32), back=6, yaw=-28, roll=-14, head=14)
HIT_PUSH = pose((-0.10, -0.10, 0.42), back=12, yaw=16, roll=12, head=-8)

# Rake（橫掃）：右巨臂大幅外展超出軀幹輪廓 → 貼地橫掃過身前
WIND_RAKE = pose((0, -0.04, -0.08), back=2, yaw=-24, arms={"Right": ((-0.75, 0.22, 0.04), (-0.42, 0.12, -0.14), (-0.55, -0.08, 0.82))})
HIT_RAKE = pose((0, -0.08, 0.18), back=8, yaw=20, arms={"Right": ((0.58, 0.06, 0.52), (0.22, 0.02, 0.26), (0.58, -0.10, 0.80))})

WIND_BREATH = pose((0, 0.08, -0.14), back=-10, head=-16)
HIT_BREATH = pose((0, -0.12, 0.14), back=14, head=20)

FLINCH = pose((0.04, -0.08, -0.14), back=-6, head=-10, yaw=8)
DOWN = pose(
    (0, -0.52, 0.0), back=10, head=14,
    arms={
        "Left": ((0.18, -0.04, 0.18), (0.22, -0.18, 0.06), (0.2, -0.2, 0.96)),
        "Right": ((-0.18, -0.04, 0.18), (-0.22, -0.18, 0.06), (-0.2, -0.2, 0.96)),
    },
    legs={
        "Left": ((0.10, -0.06, -0.14), (0, 0, 0)),
        "Right": ((-0.10, -0.06, -0.14), (0, 0, 0)),
    },
)

BURST_0 = pose((0, -0.18, -0.65), back=8, head=12, arms={"Left": ((-0.08, 0.56, 0.16), (0, 0.28, 0), (0, 0.1, 0.99)), "Right": ((0.08, 0.56, 0.16), (0, 0.28, 0), (0, 0.1, 0.99))})
BURST_1 = pose((0, -0.06, -0.32), back=4, head=-6, arms={"Left": ((0, 0.34, 0.32), (0, 0.16, 0.12), (0, -0.1, 0.99)), "Right": ((0, 0.34, 0.32), (0, 0.16, 0.12), (0, -0.1, 0.99))})
BURST_2 = pose((0, 0.02, -0.10), back=-2, head=-2, arms={"Left": ((0, 0.08, 0.18), (0, 0.04, 0.08), (0, -0.15, 0.98)), "Right": ((0, 0.08, 0.18), (0, 0.04, 0.08), (0, -0.15, 0.98))})


def build_rewind_clip(track_path):
    """Rewind（3.0 秒）：砌石像側後方站位伸右手握住並轉動計時者背後的石柄，首尾皆平滑接回 IDLE。
    兩隻相對站位（世界座標，單位公尺，文碼一致）：
      - 計時者 Timekeeper：(0, 0, 0)，朝向 +Z（yaw = 0），scale = 1.7（高 3.4m）
      - 砌石像 Mason：     (1.95, 0, -4.10)，朝向 +Z（yaw = 0），scale = 2.0（背高 4.0m）
    """
    TK_SCALE = 1.7
    MS_SCALE = 2.0
    OFFSET_X = 1.95
    OFFSET_Z = 4.10
    if track_path:
        pts = json.load(open(track_path))
    else:
        pts = [
            {"t": 0.00, "p": [0.0, 0.629, 0.604]},
            {"t": 0.45, "p": [0.0, 0.893, 0.427]},
            {"t": 1.00, "p": [0.0, 1.160, 0.187]},
            {"t": 1.62, "p": [0.0, 1.342, -0.041]},
            {"t": 2.28, "p": [0.0, 1.411, -0.164]},
            {"t": 3.00, "p": [0.0, 1.415, -0.206]},
        ]

    def sample(t):
        row = min(pts, key=lambda r: abs(r["t"] - t))["p"]
        return np.array(
            [
                (row[0] * TK_SCALE - OFFSET_X) / MS_SCALE,
                (row[1] * TK_SCALE) / MS_SCALE,
                (row[2] * TK_SCALE + OFFSET_Z) / MS_SCALE,
            ],
            "f8",
        )

    def rewind_pose(t, twist_deg):
        target = sample(t)
        h0 = np.array(STEPS.hand_r, "f8")
        delta = target - h0
        lean_z = float(np.clip(delta[2] - 0.50, 0.0, 0.65))
        hips = (0.0, 0.04, lean_z)
        ang = np.radians(twist_deg)
        way = (float(np.sin(ang) * 0.18), float(0.12 + delta[1] * 0.35), 0.90)
        de = (0.14, 0.36 + delta[1] * 0.45, lean_z * 0.72)
        return pose(
            hips,
            back=8 - t * 2.5,
            head=-4,
            yaw=6,
            arms={
                "Right": (tuple(delta), de, way),
                "Left": ((0.0, 0.0, lean_z * 0.3), (0.0, 0.0, lean_z * 0.2), (0, -0.15, 0.98)),
            },
        )

    return Clip(
        "Rewind",
        (0.00, IDLE),
        (0.30, rewind_pose(0.30, 0)),
        (0.45, rewind_pose(0.45, 38)),
        (0.85, rewind_pose(0.85, 38)),
        (1.00, rewind_pose(1.00, 0)),
        (1.45, rewind_pose(1.45, 0)),
        (1.62, rewind_pose(1.62, 42)),
        (2.10, rewind_pose(2.10, 42)),
        (2.28, rewind_pose(2.28, 0)),
        (2.60, rewind_pose(2.60, 0)),
        (3.00, IDLE),
    )


def raising(name, top):
    return Clip(name, (0, IDLE), (0.033, IDLE), (0.45, top), (0.733, top))


def striking(name, top, hit, heavy=False):
    # 重招（預設／Lay／Push）蓄力停頓至 0.15s 再末瞬加速砸下
    hold = [(0.15, top)] if heavy else []
    return Clip(name, (0, top), (0.033, top), *hold, (0.267, hit), (0.4, hit), (0.667, IDLE))


def make_clips(track_path):
    return [
        Clip("Idle", (0, IDLE), (1.4, BREATH), (2.8, IDLE)),
        Clip("IdleRage", (0, RAGE_A), (0.8, RAGE_B), (1.6, RAGE_A), (2.4, RAGE_A)),
        STRIDE.clip("Crawl", crawl_pose, steps=16),
        raising("Windup", WIND_DEF),
        striking("Strike", WIND_DEF, HIT_DEF, heavy=True),
        raising("WindupLay", WIND_LAY),
        striking("StrikeLay", WIND_LAY, HIT_LAY, heavy=True),
        raising("WindupPush", WIND_PUSH),
        striking("StrikePush", WIND_PUSH, HIT_PUSH, heavy=True),
        raising("WindupRake", WIND_RAKE),
        striking("StrikeRake", WIND_RAKE, HIT_RAKE),
        raising("WindupBreath", WIND_BREATH),
        striking("StrikeBreath", WIND_BREATH, HIT_BREATH),
        Clip("Hit", (0, IDLE), (0.133, FLINCH), (0.25, FLINCH), (0.6, IDLE)),
        Clip("Fall", (0, FLINCH), (0.3, FLINCH), (0.95, DOWN), (1.5, DOWN)),
        Clip("Down", (0, DOWN), (1.0, DOWN)),
        Clip("Burst", (0.0, BURST_0), (0.9, BURST_1), (1.9, BURST_2), (3.0, IDLE)),
        build_rewind_clip(track_path),
    ]


def main(src, out, track_path=None):
    glb = Glb(src)
    if "samplers" not in glb.json or not glb.json["samplers"]:
        glb.json["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]
    pre_stretch_and_subdiv(glb)
    riser = Riser(glb, JOINTS, REGIONS, BENDS)
    riser.rise("mason")
    for piece in gear():
        piece.hang(glb)
    holds = {
        "Left": Hold("HandL", JOINTS["HandL"].at, (0, -0.15, 1), roll=90),
        "Right": Hold("HandR", JOINTS["HandR"].at, (0, -0.15, 1), roll=90),
    }
    rig = CrawlerRig(glb, holds, bend=62, ease=0.10)
    perform(rig, make_clips(track_path))
    glb.save(out)
    check = Glb(out)
    tris = sum(check.json["accessors"][p["indices"]]["count"] // 3 for m in check.json["meshes"] for p in m["primitives"])
    print(f"OK {out} tris={tris} clips={len(check.json['animations'])}")


if __name__ == "__main__":
    main(*sys.argv[1:])
