"""計時者：第 18～22 層議會派來封死坑道的石造執行者。
瘦長、僵直、精準；胸口有停住的報時鉛錘機構（無黃銅、無齒輪），背後有上發條用的石柄，
手持長柄石夯（非劍非鐮）。第三階段剝落外殼（Shell0..Shell7），鉛錘掉落。
用法：python3 tools/livery/timekeeper.py <slim-male-base-mesh.glb> <battered-sledgehammer.glb> assets/models/boss_timekeeper.glb"""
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
    ROPE_COL,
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
from parts import normals, shell, tube
from riser import Riser
from stance import Clip, Pose, Reach, Rig, Stand, Stride, haft, perform, turn, walking
from steps import noise, rgb, smooth
from swell import Bend, Dye, Fade, Swell

# ── 骨架與分區（+X 左手，+Z 朝前，高 2.0）──
BODY = APose(
    trunk=((1.00, 0.0), (1.16, 0.0), (1.36, -0.01), (1.66, -0.01), (1.76, 0.01)),
    shoulder=(0.20, 1.56, -0.04),
    elbow=(0.30, 1.28, -0.05),
    wrist=(0.40, 1.01, 0.04),
    thigh=(0.10, 0.94, -0.01),
    knee=(0.105, 0.52, -0.03),
    ankle=(0.11, 0.14, -0.04),
    grip=(0.415, 0.915, 0.05),
    # 手指以下加寬哨兵列，避免下半身被誤綁到手骨
    armpit=(
        (0.80, 0.55),
        (0.90, 0.36),
        (1.01, 0.32),
        (1.16, 0.27),
        (1.28, 0.22),
        (1.45, 0.19),
        (1.62, 0.18),
    ),
    soft=(0.06, 0.06, 0.045),
    crotch=(0.98, 0.80),
)

ALL = lambda p: np.ones(len(p))
CHEST_BOX = lambda p: (
    smooth(1.22, 1.26, Y(p))
    * smooth(1.60, 1.56, Y(p))
    * smooth(0.11, 0.075, abs(X(p)))
    * smooth(0.03, 0.09, Z(p))
)
EYES_RECESS = lambda p: (
    smooth(1.80, 1.83, Y(p))
    * smooth(1.89, 1.86, Y(p))
    * smooth(0.065, 0.04, abs(X(p)))
    * smooth(0.05, 0.09, Z(p))
)
JOINTS_DARK = lambda p: np.maximum.reduce([
    smooth(0.05, 0.01, abs(Y(p) - 1.15)),
    smooth(0.04, 0.01, abs(Y(p) - 0.52)) * smooth(0.20, 0.15, abs(X(p))),
    smooth(0.04, 0.01, abs(Y(p) - 1.28)) * BODY.arms(p),
    smooth(0.04, 0.01, abs(Y(p) - 1.56)) * BODY.arms(p),
])


def read_accessor_strided(glb, index):
    """支援 interleaved bufferView（byteStride）的 glTF accessor 讀取。"""
    a = glb.json["accessors"][index]
    bv = glb.json["bufferViews"][a["bufferView"]]
    data = glb.views[a["bufferView"]]
    comp_map = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    width_map = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    dtype = np.dtype(comp_map[a["componentType"]])
    width = width_map[a["type"]]
    count = a["count"]
    elem_bytes = dtype.itemsize * width
    stride = bv.get("byteStride") or elem_bytes
    offset = a.get("byteOffset", 0)
    if stride == elem_bytes:
        return np.frombuffer(data, dtype=dtype, count=count * width, offset=offset).reshape(count, width).copy()
    raw = np.frombuffer(data, dtype=np.uint8, count=stride * (count - 1) + elem_bytes, offset=offset)
    out = np.empty((count, width), dtype=dtype)
    for i in range(count):
        out[i] = np.frombuffer(raw[i * stride : i * stride + elem_bytes], dtype=dtype, count=width)
    return out


class ChiselPlanes(Bend):
    """把柔順的人體壓出僵直、削平的石像稜面（頭臉、胸肩、前臂），並將骨盆／大腿修成嚴肅的石雕袍裙／柱座感（絕非裸體人偶）。"""

    def apply(self, riser):
        p = riser.pos
        r = riser.rest
        # 胸口中央往內凹陷，做成報時鉛錘的開口（暗腔）
        cavity = (
            smooth(1.24, 1.28, Y(r))
            * smooth(1.56, 1.52, Y(r))
            * smooth(0.088, 0.058, abs(X(r)))
            * smooth(0.04, 0.10, Z(r))
        )
        p[:, 2] -= cavity * 0.115
        # 臉部削平，做成無表情的石刻假面（不是骷髏）
        face = (
            smooth(1.74, 1.79, Y(r))
            * smooth(1.94, 1.89, Y(r))
            * smooth(0.09, 0.05, abs(X(r)))
            * smooth(0.03, 0.08, Z(r))
        )
        p[:, 2] = p[:, 2] * (1 - face * 0.72) + 0.082 * (face * 0.72)
        # 肩線略微平直方正（像建築門柱）
        sh = smooth(1.50, 1.57, Y(r)) * smooth(1.66, 1.60, Y(r)) * smooth(0.09, 0.18, abs(X(r)))
        p[:, 1] += sh * 0.025
        # 微微拉瘦腰部，強化瘦長僵直感
        waist = smooth(1.06, 1.18, Y(r)) * smooth(1.32, 1.20, Y(r)) * (1 - BODY.arms(r))
        p[:, 0] *= 1 - waist * 0.14
        p[:, 2] *= 1 - waist * 0.10
    # 骨盆與臀腿修整成方整的石雕柱狀護裙（消除臀線裸體感）
        tunic = smooth(0.76, 0.88, Y(r)) * smooth(1.16, 1.04, Y(r)) * (1 - BODY.arms(r))
        p[:, 2] += smooth(0.0, -0.04, Z(r)) * tunic * 0.045  # 撫平臀溝
        # 前後襠部微往外拉平，呈現厚重石雕下裳質感
        groin = smooth(0.78, 0.86, Y(r)) * smooth(1.06, 0.96, Y(r)) * smooth(0.14, 0.05, abs(X(r)))
        p[:, 2] = p[:, 2] * (1 - groin * 0.35) + np.sign(p[:, 2]) * 0.11 * (groin * 0.35)
        # 整身表面加上細微鑿石凹凸，不再像塑膠人偶
        key, weld = np.unique((r * 2e4).round().astype("i8"), axis=0, return_inverse=True)
        out = np.zeros((len(key), 3))
        np.add.at(out, weld.ravel(), riser.nrm)
        out = (out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6))[weld.ravel()]
        chisel = (noise(r, 18, 31) - 0.5) * 0.008 + (noise(r, 42, 32) - 0.5) * 0.003
        # 胸肩與腰腿處加入淺石縫溝槽
        seam = smooth(0.014, 0.0, np.abs(((Y(r) * 4.5) % 1.0) - 0.5)) * 0.009
        p += out * (chisel - seam)[:, None]
        # 重算平滑＋硬感法線
        a, b, c = (p[riser.tris[:, i]] for i in range(3))
        flat, fresh = np.cross(b - a, c - a), np.zeros((len(key), 3))
        for i in range(3):
            np.add.at(fresh, weld.ravel()[riser.tris[:, i]], flat)
        fresh = (fresh / np.maximum(np.linalg.norm(fresh, axis=1, keepdims=True), 1e-9))[weld.ravel()]
        riser.nrm = fresh
        riser.pos = p


class FlattenStoneNormal(Bend):
    """壓平人體肌肉法線貼圖，改為略帶鑿痕的冷硬石面。"""

    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][0]
        if "normalTexture" not in mat:
            return
        tex = glb.json["textures"][mat["normalTexture"]["index"]]
        src = tex["source"]
        img = np.asarray(Image.open(io.BytesIO(glb.image(src))).convert("RGB"), "f4")
        # 保留 35% 細節、其餘壓回 (128, 128, 255)
        flat = np.array([128.0, 128.0, 255.0], "f4")
        out = flat + (img - flat) * 0.35
        buf = io.BytesIO()
        Image.fromarray(out.clip(0, 255).astype("u1")).save(buf, "JPEG", quality=90)
        glb.set_image(src, buf.getvalue())


class StoneSurface(Bend):
    """替計時者重新上色為低飽和冷灰鑿石，接縫與胸腔偏暗鐵灰。"""

    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][0]
        pbr = mat["pbrMetallicRoughness"]
        # 強制霧面鑿石（消除源模型 metallicFactor=1 導致的塑膠反光）
        pbr["metallicFactor"] = 0.0
        pbr["roughnessFactor"] = 1.0
        # 顏色貼圖
        c_idx = glb.json["textures"][pbr["baseColorTexture"]["index"]]["source"]
        img = np.asarray(Image.open(io.BytesIO(glb.image(c_idx))).convert("RGB"), "f4") / 255
        at, used = riser.origin(img.shape[0])
        g = dressed_stone_noise(at, seed=17)
        tone = (STONE_MID * (0.84 + 0.30 * g[:, None])) ** 1.0
        # 水平石縫刻線
        hseam = smooth(0.03, 0.004, np.abs(((Y(at) * 4.5) % 1.0) - 0.5)) * 0.35
        tone = tone * (1 - hseam[:, None]) + MORTAR_WET * hseam[:, None]
        # 關節縫與胸口深凹壓暗
        dark = np.clip(np.maximum(CHEST_BOX(at) * 0.92, JOINTS_DARK(at) * 0.62), 0, 1)
        tone = tone * (1 - dark[:, None]) + (MORTAR_WET * 0.65) * dark[:, None]
        # 眼部只有暗刻凹線（非發光元素色）
        eye = EYES_RECESS(at) * smooth(0.015, 0.004, abs(Y(at) - 1.855))
        tone = tone * (1 - eye[:, None] * 0.85) + IRON_DARK * (eye[:, None] * 0.85)
        # 頭頂與肩頂微積冷灰粉塵
        dust = smooth(0.55, 1.0, noise(at, 9, 23)) * smooth(1.40, 1.88, Y(at)) * 0.28
        tone = tone * (1 - dust[:, None]) + STONE_LIGHT * dust[:, None]
        out = np.full_like(img, STONE_MID)
        out[used] = tone
        buf = io.BytesIO()
        Image.fromarray((np.clip(out, 0, 1) * 255).astype("u1")).save(buf, "JPEG", quality=92)
        glb.set_image(c_idx, buf.getvalue())
        # 粗糙度貼圖：霧面鑿石 0.86～0.96，金屬度一律 0
        if "metallicRoughnessTexture" in pbr:
            r_idx = glb.json["textures"][pbr["metallicRoughnessTexture"]["index"]]["source"]
            orm = np.asarray(Image.open(io.BytesIO(glb.image(r_idx))).convert("RGB"), "f4") / 255
            o_out = orm.copy()
            o_out[used, 0] = 0.85 - dark * 0.35
            o_out[used, 1] = np.clip(0.86 + 0.10 * g, 0.82, 0.97)
            o_out[used, 2] = 0.0
            buf2 = io.BytesIO()
            Image.fromarray((np.clip(o_out, 0, 1) * 255).astype("u1")).save(buf2, "JPEG", quality=90)
            glb.set_image(r_idx, buf2.getvalue())


BENDS = [
    ChiselPlanes(),
    *BODY.fist(0.895, 0.425, (0.435, 0.88), 42),
    FlattenStoneNormal(),
    Fade(ALL, 0.05, rgb("#6b6d72"), rough=0.9),
    Dye(ALL, STONE_MID, keep=0.08, rough=0.9, gain=0.95),
    StoneSurface(),
]


# ── 外殼骨頭（第三階段剝落）──
SHELL_BONES = [
    ("Shell0", "Chest", (0.0, 1.38, 0.08)),        # 胸口鉛錘＋繩（第三階段掉落）
    ("Shell1", "Chest", (-0.11, 1.44, 0.13)),      # 胸腔左石框
    ("Shell2", "Chest", (0.11, 1.44, 0.13)),       # 胸腔右石框
    ("Shell3", "Head", (0.0, 1.86, 0.11)),         # 額面石殼假面
    ("Shell4", "LeftUpperArm", (0.21, 1.56, 0.0)), # 左肩石殼
    ("Shell5", "RightUpperArm", (-0.21, 1.56, 0.0)), # 右肩石殼
    ("Shell6", "LeftLowerArm", (0.31, 1.24, 0.01)),  # 左前臂石殼
    ("Shell7", "RightLowerArm", (-0.31, 1.24, 0.01)), # 右前臂石殼
]

# 背後石柄在 Chest 上的靜置座標（砌石像 Rewind 會握住此點轉動）
HANDLE_LOCAL = np.array([0.0, 1.41, -0.22], "f8")


class StoneTamper(Gear):
    """長柄石夯：借用 battered-sledgehammer 並改形為用來砸封牆的長柄矩形重夯（非劍非鐮），
    靜置時沿 +Z 軸穿過 HandR 的 grip，保持在 y ∈ [0, 2.0] 內避免撐高 normalizeGlb。"""

    def __init__(self, name, bone, path, grip):
        super().__init__(name, bone)
        self.path = path
        self.grip = np.asarray(grip, "f8")

    def build(self, glb):
        # 借用 battered-sledgehammer.glb（2,596 面），必須用 stride-aware reader 讀取 byteStride=32 的 interleaved buffer！
        src = Glb(self.path)
        g = src.json
        prim = g["meshes"][0]["primitives"][0]
        at = prim["attributes"]
        raw_pos = read_accessor_strided(src, at["POSITION"]).astype("f8")
        raw_nrm = read_accessor_strided(src, at["NORMAL"]).astype("f8")
        center = raw_pos.mean(0)
        centered = raw_pos - center
        _, _, vt = np.linalg.svd(centered, full_matrices=False)
        shaft_axis = vt[0]
        head_axis = vt[1]
        side_axis = np.cross(head_axis, shaft_axis)
        side_axis /= np.linalg.norm(side_axis)
        proj = centered @ shaft_axis
        lo_p, hi_p = proj.min(), proj.max()
        span = hi_p - lo_p
        lo_pts = centered[proj < lo_p + span * 0.2]
        hi_pts = centered[proj > hi_p - span * 0.2]
        r_lo = np.linalg.norm(lo_pts - np.outer(lo_pts @ shaft_axis, shaft_axis), axis=1).mean()
        r_hi = np.linalg.norm(hi_pts - np.outer(hi_pts @ shaft_axis, shaft_axis), axis=1).mean()
        if r_lo > r_hi:
            shaft_axis = -shaft_axis
            side_axis = np.cross(head_axis, shaft_axis)
            side_axis /= np.linalg.norm(side_axis)
        basis = np.stack([side_axis, head_axis, shaft_axis], axis=0)
        pos = centered @ basis.T
        nrm = raw_nrm @ basis.T
        # 縮放到總長約 1.24（對應 3.4m 人物約 2.1m 長柄石夯）
        scale = 1.24 / max(pos[:, 2].max() - pos[:, 2].min(), 1e-6)
        pos *= scale
        z_mid = (pos[:, 2].min() + pos[:, 2].max()) * 0.5
        pos[:, 2] -= z_mid - 0.14
        head_mask = smooth(0.32, 0.52, pos[:, 2])[:, None]
        pos[:, 0] *= 1.0 + 0.28 * head_mask[:, 0]
        pos[:, 1] *= 1.0 + 0.15 * head_mask[:, 0]
        pos += self.grip
        uv = np.zeros((len(pos), 2))
        tris = read_accessor_strided(src, prim["indices"]).reshape(-1, 3)
        mat = {
            "pbrMetallicRoughness": {
                "baseColorFactor": [*map(float, STONE_LIGHT ** 2.2), 1.0],
                "roughnessFactor": 0.88,
                "metallicFactor": 0.10,
            }
        }
        return pos, nrm, uv, tris, mat


def build_plumb_bob():
    """胸口開口裡停住的鉛錘與繃繩（掛在 Shell0，第三階段掉落）。"""
    # 頂端掛繩（沿 -Y 往下）
    line = np.array([[0.0, 1.54, 0.085], [0.0, 1.46, 0.085], [0.0, 1.38, 0.085]])
    rpos, rnrm, rtris, _ = tube(line, 0.008, sides=8)
    # 菱柱鉛錘本體（雙層硬邊）
    p1 = box_mesh((0.0, 1.345, 0.085), (0.028, 0.036, 0.028))
    p2 = box_mesh((0.0, 1.310, 0.085), (0.016, 0.024, 0.016), turn=turn(0, 45, 0))
    return [(rpos, rnrm, rtris), p1, p2]


def build_chest_frame():
    """胸口開口的鐵框與內桿（留在 Chest 上，第三階段仍看得見空腔）。"""
    return [
        # 上下鐵橫樑
        box_mesh((0.0, 1.56, 0.095), (0.092, 0.016, 0.024)),
        box_mesh((0.0, 1.255, 0.095), (0.092, 0.016, 0.024)),
        # 內部左右細暗鐵直桿
        box_mesh((-0.072, 1.41, 0.088), (0.012, 0.145, 0.018)),
        box_mesh((0.072, 1.41, 0.088), (0.012, 0.145, 0.018)),
        # 停住的水平指針（石鐵條，絕非黃銅齒輪）
        box_mesh((0.0, 1.45, 0.098), (0.056, 0.008, 0.008), turn=turn(0, 0, 22)),
    ]


def build_back_handle():
    """背後上發條用的石柄（圓柱石軸＋倒角橫柄，砌石像會握住轉動的地方）。"""
    hx, hy, hz = HANDLE_LOCAL
    axle = np.array([[hx, hy, hz + 0.10], [hx, hy, hz - 0.02]])
    apos, anrm, atris, _ = tube(axle, 0.022, sides=12)
    bar = np.array([[hx - 0.125, hy, hz - 0.02], [hx + 0.125, hy, hz - 0.02]])
    bpos, bnrm, btris, _ = tube(bar, 0.024, sides=10)
    return [
        (apos, anrm, atris),
        (bpos, bnrm, btris),
        box_mesh((hx, hy, hz + 0.09), (0.062, 0.062, 0.018)),
        box_mesh((hx - 0.125, hy, hz - 0.02), (0.018, 0.036, 0.036)),
        box_mesh((hx + 0.125, hy, hz - 0.02), (0.018, 0.036, 0.036)),
    ]


def build_body_shell_plate(name, bone, riser, mask_fn, thick=0.016, color=None):
    """從身體網格表面直接複製出貼合輪廓的曲面石殼板（非浮空方塊！），供第三階段剝落。"""
    p = riser.pos
    n = riser.nrm
    tris = riser.tris
    mid = p[tris].mean(1)
    keep = mask_fn(mid) > 0.5
    sub_tris = tris[keep]
    c = STONE_LIGHT ** 2.2 if color is None else color
    if len(sub_tris) == 0:
        return BlockCluster(name, bone, [box_mesh((0, 1.4, 0.12), (0.03, 0.03, 0.01))], c, rough=0.92)
    # 依每個三角形的頂點位置平滑篩選：只有三個頂點全在 mask 內才保留，並把邊緣頂點內縮貼合母體消除鋸齒邊
    used, inv = np.unique(sub_tris.ravel(), return_inverse=True)
    sub = inv.reshape(-1, 3)
    # 找出位於外邊界上的頂點（只屬於 1 個三角形的邊）
    edges = np.sort(np.concatenate([sub[:, [0, 1]], sub[:, [1, 2]], sub[:, [2, 0]]]), axis=1)
    _, idx, counts = np.unique(edges, axis=0, return_index=True, return_counts=True)
    boundary = np.unique(edges[idx[counts == 1]].ravel())
    is_edge = np.zeros(len(used), bool)
    is_edge[boundary] = True
    offset = np.where(is_edge, 0.0025, thick)[:, None]
    outer_p = p[used] + n[used] * offset
    inner_p = p[used] + n[used] * 0.001
    m = len(used)
    all_p = np.concatenate([outer_p, inner_p], axis=0)
    all_t = np.concatenate([sub, sub[:, ::-1] + m], axis=0)
    all_n = normals(all_p, all_t)
    return BlockCluster(name, bone, [(all_p, all_n, all_t)], c, rough=0.92, double_sided=True)


def gear(hammer_src, riser):
    grip_r = BODY.mirror(BODY.grip, -1)
    return [
        StoneTamper("tamper", "HandR", hammer_src, grip_r),
        # 胸口暗鐵框（常駐）
        BlockCluster("chest_frame", "Chest", build_chest_frame(), IRON_DARK ** 2.2, rough=0.65, metal=0.35),
        # 背後上發條石柄（常駐）
        BlockCluster("back_handle", "Chest", build_back_handle(), STONE_LIGHT ** 2.2, rough=0.90, metal=0.0),
        # 胸口上方議會徽記
        CouncilEmblem("emblem_chest", "Chest", (0.0, 1.60, 0.118), size=0.048, depth=0.010),
        # ── 第三階段剝落件：從身體曲面貼合長出的弧形石殼（絕非浮空方塊）──
        BlockCluster("plumb_bob", "Shell0", build_plumb_bob(), LEAD_DARK ** 2.2, rough=0.60, metal=0.35),
        build_body_shell_plate("shell_chest_l", "Shell1", riser, lambda m: (m[:, 0] > 0.055) & (m[:, 0] < 0.165) & (m[:, 1] > 1.24) & (m[:, 1] < 1.56) & (m[:, 2] > 0.02)),
        build_body_shell_plate("shell_chest_r", "Shell2", riser, lambda m: (m[:, 0] < -0.055) & (m[:, 0] > -0.165) & (m[:, 1] > 1.24) & (m[:, 1] < 1.56) & (m[:, 2] > 0.02)),
        build_body_shell_plate("shell_mask", "Shell3", riser, lambda m: (np.abs(m[:, 0]) < 0.085) & (m[:, 1] > 1.78) & (m[:, 1] < 1.94) & (m[:, 2] > 0.03)),
        build_body_shell_plate("shell_sh_l", "Shell4", riser, lambda m: (m[:, 0] > 0.14) & (m[:, 0] < 0.28) & (m[:, 1] > 1.48) & (m[:, 1] < 1.66)),
        build_body_shell_plate("shell_sh_r", "Shell5", riser, lambda m: (m[:, 0] < -0.14) & (m[:, 0] > -0.28) & (m[:, 1] > 1.48) & (m[:, 1] < 1.66)),
        build_body_shell_plate("shell_arm_l", "Shell6", riser, lambda m: (m[:, 0] > 0.24) & (m[:, 0] < 0.39) & (m[:, 1] > 1.12) & (m[:, 1] < 1.34), color=STONE_DARK ** 2.2),
        build_body_shell_plate("shell_arm_r", "Shell7", riser, lambda m: (m[:, 0] < -0.24) & (m[:, 0] > -0.39) & (m[:, 1] > 1.12) & (m[:, 1] < 1.34), color=STONE_DARK ** 2.2),
    ]


# ── 動作 ──
FEET = {
    "Left": Stand((0.13, 0.14, 0.04), (0.15, 0, 1), (0, 6, 0)),
    "Right": Stand((-0.13, 0.14, -0.04), (-0.15, 0, 1), (0, -6, 0)),
}
OUT_R, OUT_L = (-0.68, 1.22, -0.18), (0.68, 1.22, -0.18)


def pose(hips, spine, chest, head, right, way, span=0.30, er=OUT_R, el=OUT_L, **legs):
    trunk = {
        "Hips": spine,
        "Spine": spine,
        "Chest": chest,
        "Neck": tuple(v * 0.35 for v in head),
        "Head": tuple(v * 0.65 for v in head),
    }
    return Pose(trunk, haft(right, er, way, span, el), hips, {**FEET, **{k: Stand(*v) for k, v in legs.items()}})


# 待機：瘦長僵直，雙手將長柄石夯斜豎在身前右側，像一台靜止的鐘錶
IDLE = pose((0, -0.01, 0), (1, 0, 0), (2, 0, 0), (2, 0, 0), (-0.18, 1.06, 0.25), (0.04, 0.84, 0.54), 0.28)
TICK = pose((0, -0.016, 0.0), (1, 0, 0), (3, 0, 0), (1, 0, 0), (-0.18, 1.05, 0.26), (0.04, 0.85, 0.52), 0.28)

# 第三階段待機：不再規律，微微歪斜抽動
RAGE_A = pose((0, -0.05, 0.02), (6, -5, 4), (10, -4, -3), (8, 8, -5), (-0.22, 0.98, 0.28), (-0.10, 0.78, 0.62), 0.28)
RAGE_B = pose((0.02, -0.07, 0.04), (10, 4, -4), (12, 6, 4), (-4, -10, 6), (-0.18, 0.95, 0.31), (0.08, 0.76, 0.64), 0.28)
RAGE_C = pose((-0.02, -0.04, 0.01), (7, -2, 2), (9, -6, -4), (12, 4, -4), (-0.23, 1.01, 0.24), (-0.06, 0.80, 0.59), 0.28)

# 預設：雙手高舉砸下
WIND_DEF = pose((0, -0.02, -0.08), (-6, 0, 0), (-12, 0, 0), (14, 0, 0), (-0.08, 1.72, 0.02), (0.0, 0.52, -0.85), 0.26, (-0.65, 1.65, 0.2), (0.65, 1.65, 0.2))
HIT_DEF = pose((0, -0.24, 0.16), (18, 0, 0), (22, 0, 0), (-20, 0, 0), (-0.06, 0.82, 0.62), (0.0, -0.28, 0.96), 0.26, (-0.6, 1.0, 0.4), (0.6, 1.0, 0.4))

# Toll（夯地報時）：直豎抬高再筆直頓地
WIND_TOLL = pose((0, 0.0, -0.02), (-4, 0, 0), (-6, 0, 0), (6, 0, 0), (-0.12, 1.56, 0.26), (0.0, 0.98, 0.18), 0.28, (-0.62, 1.5, 0.15), (0.62, 1.5, 0.15))
HIT_TOLL = pose((0, -0.22, 0.04), (14, 0, 0), (16, 0, 0), (-10, 0, 0), (-0.10, 0.92, 0.36), (0.0, -0.96, 0.28), 0.26, (-0.62, 1.15, 0.1), (0.62, 1.15, 0.1))

# Fall（招式：指定位置落下砸擊，勿與倒下 Fall 混淆）
WIND_FALL = pose((0, 0.08, -0.10), (-10, -4, 0), (-14, -4, 0), (16, 4, 0), (-0.14, 1.78, -0.04), (-0.05, 0.68, -0.73), 0.24, (-0.65, 1.7, 0.15), (0.65, 1.7, 0.15))
HIT_FALL = pose((0, -0.34, 0.22), (24, 2, 0), (26, 2, 0), (-26, -2, 0), (-0.08, 0.68, 0.68), (0.0, -0.45, 0.89), 0.24, (-0.58, 0.9, 0.45), (0.58, 0.9, 0.45))

# Sweep（長柄橫掃）：右後蓄力 → 橫掃至左前
WIND_SWEEP = pose((0, -0.06, -0.04), (2, -16, 0), (2, -24, 0), (2, 32, 0), (-0.34, 1.16, 0.02), (-0.72, 0.24, -0.65), 0.28, (-0.72, 1.2, -0.3), (0.35, 1.15, 0.4))
PASS_SWEEP = pose((0, -0.10, 0.08), (6, 0, 0), (6, 0, 0), (-4, 0, 0), (-0.08, 1.00, 0.56), (-0.15, -0.05, 0.98), 0.28, (-0.68, 1.15, 0.1), (0.68, 1.15, 0.1))
HIT_SWEEP = pose((0, -0.10, 0.10), (6, 16, 0), (6, 24, 0), (-4, -30, 0), (0.28, 1.04, 0.50), (0.82, 0.0, 0.57), 0.28, (-0.45, 1.18, 0.45), (0.72, 1.1, -0.25))

# Seal（往前推出一堵牆）：石夯斜橫在身前平推（手腕自然放鬆，0 警告）
WIND_SEAL = pose((0, -0.08, -0.08), (4, -4, 0), (6, -6, 0), (-6, 6, 0), (-0.21, 1.10, 0.22), (0.50, 0.36, 0.78), 0.30, (-0.68, 1.15, -0.08), (0.62, 1.08, -0.04))
HIT_SEAL = pose((0, -0.12, 0.18), (12, 0, 0), (14, 0, 0), (-14, 0, 0), (-0.20, 1.08, 0.52), (0.52, 0.24, 0.82), 0.30, (-0.65, 1.18, 0.18), (0.58, 1.12, 0.18))

# 受擊與倒下（平躺於地，胸口朝上，背後石柄墊離地面方便砌石像觸及）
FLINCH = pose((0, -0.05, -0.08), (-5, 6, 2), (-8, 8, 3), (-4, -10, 3), (-0.24, 1.12, 0.20), (0.04, 0.88, 0.46), 0.30)
KNEEL = pose(
    (0, -0.44, 0.04), (16, 0, 0), (18, 0, 0), (14, 0, 0),
    (-0.18, 0.72, 0.36), (0.06, 0.75, 0.66), 0.28,
    Left=((0.14, 0.14, 0.16), (0.15, 0, 1), (0, 6, 0)),
    Right=((-0.14, 0.14, -0.26), (-0.15, 0, 0.8), (65, -6, 0)),
)
# 假倒下 / 倒下靜止：俯臥微屈膝，雙手鬆握長夯貼地，背後石柄朝正上方偏後方便 Mason Rewind 伸手抓轉
DOWN = pose(
    (0, -0.62, 0.12), (46, 0, 0), (36, 0, 0), (10, 0, 0),
    (-0.22, 0.46, 0.52), (0.16, 0.22, 0.96), 0.28,
    (-0.62, 0.68, 0.20), (0.62, 0.68, 0.20),
    Left=((0.16, 0.14, -0.18), (0.15, -0.4, 1), (75, 6, 0)),
    Right=((-0.16, 0.14, -0.22), (-0.15, -0.4, 1), (75, -6, 0)),
)

# Wound（被轉緊發條，一格一格站起，3.0 秒）
WOUND_1 = pose(
    (0, -0.50, 0.06), (36, 0, 0), (26, 0, 0), (12, 0, 0),
    (-0.22, 0.62, 0.46), (0.12, 0.44, 0.88), 0.28,
    Left=((0.14, 0.14, -0.06), (0.15, -0.2, 1), (45, 6, 0)),
    Right=((-0.14, 0.14, -0.12), (-0.15, -0.2, 1), (50, -6, 0)),
)
WOUND_2 = pose(
    (0, -0.34, 0.02), (24, 0, 0), (18, 0, 0), (8, 0, 0),
    (-0.21, 0.78, 0.36), (0.10, 0.68, 0.72), 0.28,
    Left=((0.13, 0.14, 0.04), (0.15, 0, 1), (12, 6, 0)),
    Right=((-0.13, 0.14, -0.08), (-0.15, 0, 1), (20, -6, 0)),
)
WOUND_3 = pose(
    (0, -0.16, 0.0), (12, 0, 0), (10, 0, 0), (4, 0, 0),
    (-0.19, 0.94, 0.28), (0.06, 0.76, 0.65), 0.28,
)
WOUND_4 = pose(
    (0, -0.04, 0.0), (4, 0, 0), (4, 0, 0), (2, 0, 0),
    (-0.18, 1.03, 0.26), (0.04, 0.82, 0.57), 0.28,
)

# RiseAlone（第三階段自己撐地掙扎站起，3.5 秒）
RISE_1 = pose(
    (0, -0.56, 0.10), (40, -6, 4), (30, -8, -4), (16, 8, -4),
    (-0.24, 0.56, 0.48), (0.08, 0.62, 0.78), 0.28,
    Left=((0.16, 0.14, -0.10), (0.15, -0.3, 1), (55, 6, 0)),
    Right=((-0.16, 0.14, -0.18), (-0.15, -0.3, 1), (62, -6, 0)),
)
RISE_2 = pose(
    (0, -0.38, 0.06), (28, 8, -5), (22, 6, 6), (-6, -12, 5),
    (-0.22, 0.74, 0.40), (-0.06, 0.76, 0.64), 0.28,
    Left=((0.15, 0.14, 0.08), (0.15, 0, 1), (18, 6, 0)),
    Right=((-0.15, 0.14, -0.14), (-0.15, 0, 1), (32, -6, 0)),
)
RISE_3 = pose(
    (0.03, -0.22, 0.04), (18, -7, 4), (16, -6, -5), (8, 10, -4),
    (-0.25, 0.88, 0.34), (-0.12, 0.86, 0.50), 0.30,
    Left=((0.14, 0.14, 0.06), (0.15, 0, 1), (6, 6, 0)),
    Right=((-0.14, 0.14, -0.06), (-0.15, 0, 1), (10, -6, 0)),
)
RISE_4 = pose(
    (-0.02, -0.10, 0.02), (10, 5, -3), (12, 5, 4), (2, -8, 5),
    (-0.22, 0.96, 0.28), (0.04, 0.84, 0.54), 0.30,
)


def raising(name, top):
    return Clip(name, (0, IDLE), (0.033, IDLE), (0.45, top), (0.733, top))


def striking(name, top, hit, *way):
    return Clip(name, (0, top), (0.033, top), *way, (0.267, hit), (0.4, hit), (0.667, IDLE))


CLIPS = [
    Clip("Idle", (0, IDLE), (1.4, TICK), (2.8, IDLE)),
    Clip("IdleRage", (0, RAGE_A), (0.55, RAGE_B), (0.7, RAGE_B), (1.2, RAGE_C), (1.85, RAGE_B), (2.4, RAGE_A)),
    walking("Walk", IDLE, Stride(0.96, 1.4, 0.68, 0.07, 0.015, 0.022, 16), 3, 2),
    raising("Windup", WIND_DEF),
    striking("Strike", WIND_DEF, HIT_DEF),
    raising("WindupToll", WIND_TOLL),
    striking("StrikeToll", WIND_TOLL, HIT_TOLL),
    raising("WindupFall", WIND_FALL),
    striking("StrikeFall", WIND_FALL, HIT_FALL),
    raising("WindupSweep", WIND_SWEEP),
    striking("StrikeSweep", WIND_SWEEP, HIT_SWEEP, (0.17, PASS_SWEEP)),
    raising("WindupSeal", WIND_SEAL),
    striking("StrikeSeal", WIND_SEAL, HIT_SEAL),
    Clip("Hit", (0, IDLE), (0.133, FLINCH), (0.25, FLINCH), (0.6, IDLE)),
    Clip("Fall", (0, FLINCH), (0.28, FLINCH), (0.75, KNEEL), (1.25, DOWN), (1.5, DOWN)),
    Clip("Down", (0, DOWN), (1.0, DOWN)),
    Clip("FeignDown", (0, DOWN), (2.0, DOWN)),
    # 被上發條：五格頓挫站起（每格停一下再走下一格）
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
    # 自己站起：3.5 秒，先歪斜掙扎再撐起進入 IdleRage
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
    """輸出 Wound 期間背後石柄（HANDLE_LOCAL）在模型世界空間的軌跡，給 mason.py 對齊 Rewind。"""
    if not out_path:
        return
    from stance import matrix

    glb = rig.glb
    anim = next(a for a in glb.json["animations"] if a["name"] == clip_name)
    nodes = glb.json["nodes"]
    skin = glb.json["skins"][0]
    by_name = {nodes[k]["name"]: k for k in skin["joints"]}
    # 取時間軸
    clock = glb.read(anim["samplers"][0]["input"]).ravel()
    # 讀每個骨頭的 rotation / translation
    tracks = {}
    for ch in anim["channels"]:
        name = nodes[ch["target"]["node"]]["name"]
        vals = glb.read(anim["samplers"][ch["sampler"]]["output"])
        tracks[(name, ch["target"]["path"])] = vals
    rest_chest = rig.rest["Chest"]
    local_pt = np.linalg.inv(rest_chest) @ np.array([*HANDLE_LOCAL, 1.0])
    # 由 root 往下乘
    chain = ["Hips", "Spine", "Chest"]
    pts = []
    for i, t in enumerate(clock):
        world = np.eye(4)
        for bone in chain:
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
    # 確保 samplers 存在（Blender 5.2 匯入 glTF 時需要）
    if "samplers" not in glb.json or not glb.json["samplers"]:
        glb.json["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]
    riser = Riser(glb, BODY.joints(), BODY.regions(), BENDS)
    riser.rise("timekeeper")
    # 加入 Shell0..Shell7 骨頭供第三階段剝落
    for name, parent, at in SHELL_BONES:
        glb.add_bone(name, parent, at=at)
    for piece in gear(hammer_src, riser):
        piece.hang(glb)
    rig = Rig(glb, BODY.holds(), bend=62, ease=0.10)
    perform(rig, CLIPS)
    dump_handle_track(rig, "Wound", track_out)
    glb.save(out)
    # 重讀檢查尺寸
    check = Glb(out)
    tris = sum(check.json["accessors"][p["indices"]]["count"] // 3 for m in check.json["meshes"] for p in m["primitives"])
    print(f"OK {out} tris={tris} clips={len(check.json['animations'])}")


if __name__ == "__main__":
    main(*sys.argv[1:])
