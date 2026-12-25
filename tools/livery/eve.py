"""靜默修女 伊芙：第 17 層孩子們待的坑道魔王。
未染色粗布長袍與頭巾、下襬煤灰、獨立子網格的小煤灰手印（供分身 hide）、蒼白安靜的臉、左手提熄掉的礦燈、右手食指舉在唇前。
用法：python3 tools/livery/eve.py <arab-woman-in-abaya.glb> <iron-lantern-low.glb> assets/models/boss_eve.glb"""
import io
import sys

import numpy as np
from PIL import Image

from apose import APose, X, Y, Z
from gear import Borrowed
from glb import Glb
from riser import Chain, Riser
from stance import Clip, Pose, Reach, Rig, Stand, perform
from steps import noise, rgb, smooth
from swell import Bend, Dye, Skin, Swell

# ── 骨架（正規化座標：高=2、底=0、面向 +Z、+X 為左手）──
BODY = APose(
    trunk=((1.00, 0.00), (1.16, 0.00), (1.38, 0.00), (1.64, 0.00), (1.72, 0.01)),
    shoulder=(0.20, 1.56, 0.00),
    elbow=(0.26, 1.29, 0.01),
    wrist=(0.28, 1.02, 0.03),
    thigh=(0.10, 0.94, 0.00),
    knee=(0.105, 0.50, 0.02),
    ankle=(0.105, 0.10, 0.02),
    grip=(0.27, 0.94, 0.05),
    # y < 0.85 的裙襬內緣拉出 0.55，徹底防止下半身裙襬被誤綁給 HandL／HandR；手腕與手臂在 y >= 0.85 獨立分離
    armpit=((0.83, 0.55), (0.86, 0.245), (0.98, 0.242), (1.10, 0.235), (1.25, 0.22), (1.42, 0.20), (1.58, 0.19)),
    soft=(0.08, 0.08, 0.06),
    crotch=(1.00, 0.82),
)

# 下襬只在中線與臀腿交界處柔和過渡，讓小腿以下能真正跟著 LowerLeg / Foot 跪折貼地
SKIRT_TOP = lambda p: smooth(0.94, 0.82, Y(p)) * smooth(0.64, 0.78, Y(p)) * (1.0 - BODY.arms(p))
SEAM = lambda p: smooth(0.08, 0.01, np.abs(X(p))) * smooth(0.86, 0.68, Y(p)) * smooth(0.18, 0.34, Y(p)) * (1.0 - BODY.arms(p))
REGIONS = [
    *BODY.regions(),
    Chain(["Hips"], [], Y, lambda p: SKIRT_TOP(p) * 0.65),
    Chain(["RightUpperLeg", "LeftUpperLeg"], [(0.0, 0.08)], X, lambda p: SEAM(p) * 0.55),
]

# ── 外觀遮罩 ──
ALL = lambda p: np.ones(len(p))
# 臉部：頭巾開窗處的立體五官（石灰般蒼白、不發亮、無元素色）
FACE = lambda p: (
    smooth(1.66, 1.71, Y(p))
    * smooth(1.94, 1.90, Y(p))
    * smooth(0.092, 0.062, np.abs(X(p)))
    * smooth(0.015, 0.060, Z(p))
)
# 手部皮膚（雙手露在袖口外）
HANDS = lambda p: (
    smooth(1.04, 0.99, Y(p))
    * smooth(0.84, 0.88, Y(p))
    * smooth(0.22, 0.255, np.abs(X(p)))
)
# 原模型袖口帶金色蕾絲邊：範圍涵蓋整圈袖口，全部壓平並轉成素面暗灰粗布
CUFFS = lambda p: smooth(0.88, 0.94, Y(p)) * smooth(1.26, 1.19, Y(p)) * smooth(0.19, 0.24, np.abs(X(p)))
# 下襬煤灰漸層（拉高並加深，像在暗坑道磨了多年）
SOOT = lambda p: smooth(0.76, 0.05, Y(p)) * (0.78 + 0.22 * noise(p, 7, 5))


class FlattenNormal(Bend):
    """壓平袖口原本高頻凸起的編織蕾絲法線貼圖，並柔化臉部寫實五官與眼眶凹痕。"""

    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][0]
        if "normalTexture" not in mat:
            return
        tex_idx = mat["normalTexture"]["index"]
        img_idx = glb.json["textures"][tex_idx]["source"]
        img = np.asarray(Image.open(io.BytesIO(glb.image(img_idx))).convert("RGB"), "f4")
        at, used = riser.origin(img.shape[0])
        k_cuff = np.clip(CUFFS(at), 0, 1)
        k_face = np.clip(FACE(at), 0, 1) * 0.45
        flat = np.array([128.0, 128.0, 255.0], "f4")
        blend = np.maximum(k_cuff, k_face)[:, None]
        out = img.copy()
        out[used] = out[used] * (1.0 - blend) + flat * blend
        buf = io.BytesIO()
        Image.fromarray(out.clip(0, 255).astype("u1")).save(buf, "PNG")
        glb.set_image(img_idx, buf.getvalue())
        glb.json["images"][img_idx]["mimeType"] = "image/png"


def _keep_largest_component(p, tris):
    """焊接重合頂點後做連通分量分析，只留下主體（最大連通分量），保證零殘骸破片。"""
    keys, weld = np.unique((p * 1e4).round().astype("i8"), axis=0, return_inverse=True)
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


class CutBag(Bend):
    """以左右鏡射對稱距離切除右側小包包與提把，並清除切口處混合權重的細長殘條，再保留最大連通分量。"""

    def apply(self, riser):
        p = riser.rest
        Lpts = p[p[:, 0] > 0.02]
        Ridx = np.where(
            (p[:, 0] < -0.18) & (p[:, 1] > 0.60) & (p[:, 1] < 0.96) & (p[:, 2] > -0.08) & (p[:, 2] < 0.21)
        )[0]
        Rmir = p[Ridx].copy()
        Rmir[:, 0] = -Rmir[:, 0]
        md = np.concatenate(
            [np.sqrt(((Rmir[i : i + 400, None, :] - Lpts[None, :, :]) ** 2).sum(2).min(1)) for i in range(0, len(Rmir), 400)]
        )
        gone = np.zeros(len(p), dtype=bool)
        gone[Ridx[md > 0.018]] = True
        # 額外切除右側切包開口處（x ∈ [-0.256, -0.220]、y ∈ [0.85, 1.015]）的混合權重窄條，杜絕舉手時垂直拉絲
        arm_r = BODY.arm(-1)(p)
        rim = (
            (p[:, 0] > -0.256)
            & (p[:, 0] < -0.220)
            & (p[:, 1] > 0.85)
            & (p[:, 1] < 1.015)
            & (p[:, 2] > -0.05)
            & (p[:, 2] < 0.13)
            & (arm_r > 0.08)
            & (arm_r < 0.92)
        )
        gone |= rim
        tris = riser.tris[~gone[riser.tris].any(1)]
        riser.tris = _keep_largest_component(p, tris)


class ClothDye(Dye):
    """未染色粗布：在 Dye 基礎上加入極細的縱向織紋與淡磨損，避免大面積像塑膠。"""

    def tint(self, p, old):
        base = super().tint(p, old)
        warp = noise(p * np.array([28.0, 3.0, 28.0]), 3, self.seed + 11)
        weft = noise(p * np.array([4.0, 36.0, 4.0]), 3, self.seed + 17)
        grain = 0.94 + 0.06 * (warp * 0.65 + weft * 0.35)
        return np.clip(base * grain[:, None], 0, 1)


class ClothFlatten(Skin):
    """完全覆蓋袖口原有高對比蕾絲色塊，不保留原亮紋理。"""

    def __init__(self, where, color, rough=0.94):
        self.where, self.color, self.rough = where, np.asarray(color, "f8"), rough

    def cover(self, p):
        return np.asarray(self.where(p), "f8")

    def rise(self, p):
        return np.zeros(len(p))

    def tint(self, p, old):
        weave = 0.92 + 0.14 * noise(p * np.array([24.0, 8.0, 24.0]), 3, 29)
        return np.clip(self.color[None, :] * weave[:, None], 0, 1)

    def dull(self, p, old):
        return np.stack([old[:, 0], np.full(len(p), self.rough), np.zeros(len(p))], 1)


BENDS = [
    # 拉成瘦長高挑的 4 公尺魔王比例（水平略收窄、保留頭部正常比例避免臉變形）
    Swell(lambda p: smooth(1.66, 1.56, Y(p)), (0.0, 0.90, 0.0), (0.90, 1.0, 0.92)),
    # 未染色粗布長袍與頭巾（低飽和暖灰米，帶細微縱向織紋）
    ClothDye(ALL, rgb("#9c9486"), keep=0.06, rough=0.92, gain=1.02, dust=(rgb("#585249"), 0.08), seed=3),
    # 袖口徹底抹平為素面暗灰粗布（顏色與法線雙重壓平）
    ClothFlatten(CUFFS, rgb("#6e6659"), rough=0.94),
    # 下襬煤灰漸層（拉高加深）
    Dye(SOOT, rgb("#191716"), keep=0.02, rough=0.96, gain=0.88, seed=9),
    # 臉與雙手：石灰般蒼白但不發亮，保留立體陰影，壓低眼白反差
    Dye(FACE, rgb("#c8c2b8"), keep=0.10, rough=0.84, gain=0.98, seed=11),
    Dye(HANDS, rgb("#bfb8ae"), keep=0.12, rough=0.84, gain=0.96, seed=13),
    # 壓平袖口蕾絲法線並柔化臉部寫實凹痕
    FlattenNormal(),
    # CutBag 放在所有貼圖改色之後，確保 Riser.origin() 讀到完整原始裙襬三角形
    CutBag(),
]


# ── 獨立子網格：孩童煤灰小手印（供 BossLook.shades.decoy.hide = ['handprints'] 隱藏）──
def _capsule_sdf(u, v, ax, ay, bx, by, r):
    abx, aby = bx - ax, by - ay
    t = np.clip(((u - ax) * abx + (v - ay) * aby) / (abx * abx + aby * aby + 1e-12), 0.0, 1.0)
    dx = u - (ax + abx * t)
    dy = v - (ay + aby * t)
    return np.hypot(dx, dy) - r


def _child_hand_alpha(u, v, mirrored=False):
    """真實人類孩童手印 SDF：梯形掌心＋相連四根細指＋側伸約 45° 的大拇指＋微微拖曳煤痕。"""
    su = -u if mirrored else u
    # 梯形掌心（手腕窄、指根寬）
    t_palm = np.clip((v + 0.30) / 0.36, 0.0, 1.0)
    half_w = 0.14 + 0.065 * t_palm
    palm_x = np.abs(su) - half_w
    palm_y = np.maximum(-0.30 - v, v - 0.06)
    palm_d = np.hypot(np.maximum(palm_x, 0.0), np.maximum(palm_y, 0.0)) + np.minimum(np.maximum(palm_x, palm_y), 0.0) - 0.032

    # 掌心中央輕微中空（真實印壓感，邊緣與指丘較深）
    hollow = 1.0 - 0.35 * np.exp(-((su / 0.095) ** 2 + ((v + 0.11) / 0.10) ** 2))

    # 四根手指從掌心上緣直接連出（略為扇形張開，指尖圓潤）
    f_idx = _capsule_sdf(su, v, -0.135, 0.02, -0.165, 0.35, 0.038)
    f_mid = _capsule_sdf(su, v, -0.045, 0.04, -0.055, 0.42, 0.040)
    f_rng = _capsule_sdf(su, v, 0.050, 0.03, 0.065, 0.39, 0.037)
    f_pnk = _capsule_sdf(su, v, 0.140, 0.00, 0.185, 0.30, 0.031)

    # 大拇指從掌側下方約 45° 斜向外伸出
    thumb = _capsule_sdf(su, v, -0.15, -0.18, -0.34, 0.03, 0.044)
    # 拇指根部虎口肉墊平滑連接掌心
    thenar = _capsule_sdf(su, v, -0.11, -0.19, -0.20, -0.07, 0.058)

    d = np.minimum.reduce([palm_d, thenar, f_idx, f_mid, f_rng, f_pnk, thumb])
    body = smooth(0.018, -0.006, d) * np.where(palm_d < 0.01, hollow, 1.0)

    # 指尖與掌跟輕微向下抓扯拖痕（低透明度）
    smudge = (
        np.exp(-((su / 0.16) ** 2))
        * smooth(-0.46, -0.16, v)
        * smooth(0.28, -0.10, v)
        * 0.18
    )
    return np.clip(np.maximum(body, smudge), 0.0, 1.0)


def _render_handprints_png(size=512):
    # UV 對應：u ∈ [0,1] -> x ∈ [-0.26, +0.26]；v ∈ [0,1] -> y ∈ [0.24, 0.74]
    xs = np.linspace(-0.26, 0.26, size)[None, :]
    # PNG 頂列對應 v=1 (y=0.74)，底列對應 v=0 (y=0.24)
    ys = np.linspace(0.74, 0.24, size)[:, None]
    alpha = np.zeros((size, size), "f4")

    # (x, y, 旋轉 rad, 縮放, 左右手鏡射, 透明度)
    prints = [
        (-0.085, 0.56, -0.22, 0.105, False, 0.82),
        (0.095, 0.61, 0.18, 0.096, True, 0.74),
        (-0.145, 0.44, -0.34, 0.112, False, 0.84),
        (0.025, 0.49, 0.08, 0.100, True, 0.68),
        (0.145, 0.45, 0.30, 0.108, True, 0.78),
        (-0.035, 0.36, -0.14, 0.092, False, 0.76),
        (0.075, 0.34, 0.22, 0.115, True, 0.64),
        (-0.110, 0.65, -0.12, 0.088, True, 0.54),
        (0.015, 0.62, -0.05, 0.094, False, 0.52),
    ]
    rng = np.random.default_rng(17)
    grain = 0.76 + 0.24 * rng.random((size // 4, size // 4), dtype="f4")
    grain = np.asarray(Image.fromarray((grain * 255).astype("u1")).resize((size, size), Image.BILINEAR), "f4") / 255.0

    for cx, cy, ang, sc, mirror, opac in prints:
        dx = (xs - cx) / sc
        dy = (ys - cy) / sc
        ca, sa = np.cos(ang), np.sin(ang)
        u = dx * ca - dy * sa
        v = dx * sa + dy * ca
        h = _child_hand_alpha(u, v, mirrored=mirror) * opac
        alpha = np.maximum(alpha, h)

    alpha = np.clip(alpha * grain, 0.0, 1.0)
    rgba = np.zeros((size, size, 4), "u1")
    rgba[..., 0] = 24
    rgba[..., 1] = 22
    rgba[..., 2] = 20
    rgba[..., 3] = (alpha * 255).astype("u1")
    buf = io.BytesIO()
    Image.fromarray(rgba, "RGBA").save(buf, "PNG")
    return buf.getvalue()


def build_handprints(glb, riser):
    """從清理後的裙襬前側抽出貼花子網格 'handprints'，共用法線與骨架權重，外推 3mm 防 Z-fighting。"""
    g = glb.json
    prim0 = g["meshes"][0]["primitives"][0]
    at0 = prim0["attributes"]
    pos, nrm, tris = riser.pos, riser.nrm, riser.tris

    # 挑選裙襬前側三角形（孩子高度 y=0.24..0.74）
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    fn = np.cross(b - a, c - a)
    fn_len = np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9)
    fn = fn / fn_len
    in_y = (pos[tris, 1] > 0.24).all(1) & (pos[tris, 1] < 0.74).all(1)
    in_z = (pos[tris, 2] > 0.06).all(1)
    front = fn[:, 2] > 0.22
    sub_tris = tris[in_y & in_z & front]
    if len(sub_tris) == 0:
        raise RuntimeError("handprints sub-mesh has no front skirt triangles")

    uniq, inv = np.unique(sub_tris.reshape(-1), return_inverse=True)
    sub_tris = inv.reshape(-1, 3).astype("u4")
    sub_nrm = nrm[uniq].astype("f4")
    sub_pos = (pos[uniq] + sub_nrm * 0.003).astype("f4")
    # 以靜置前側投影產生乾淨連續的平面 UV（flip v 對齊 glTF 左上原點）
    rest_u = riser.rest[uniq]
    u = np.clip((rest_u[:, 0] + 0.26) / 0.52, 0.0, 1.0)
    v = np.clip(1.0 - (rest_u[:, 1] - 0.24) / 0.50, 0.0, 1.0)
    sub_uv = np.stack([u, v], axis=1).astype("f4")

    j0 = glb.read(at0["JOINTS_0"])[uniq].astype("u2")
    w0 = glb.read(at0["WEIGHTS_0"])[uniq].astype("f4")

    png_bytes = _render_handprints_png(512)
    g["images"].append({"bufferView": glb.view(png_bytes), "mimeType": "image/png", "name": "handprints_rgba"})
    g["textures"].append({"sampler": 0, "source": len(g["images"]) - 1})
    tex_idx = len(g["textures"]) - 1
    g["materials"].append(
        {
            "name": "handprints",
            "alphaMode": "BLEND",
            "doubleSided": False,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": tex_idx},
                "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                "roughnessFactor": 0.96,
                "metallicFactor": 0.0,
            },
        }
    )
    prim = {
        "attributes": {
            "POSITION": glb.add(sub_pos, "VEC3", True),
            "NORMAL": glb.add(sub_nrm, "VEC3"),
            "TEXCOORD_0": glb.add(sub_uv, "VEC2"),
            "JOINTS_0": glb.add(j0, "VEC4"),
            "WEIGHTS_0": glb.add(w0, "VEC4"),
        },
        "indices": glb.add(sub_tris.reshape(-1, 1), "SCALAR"),
        "material": len(g["materials"]) - 1,
    }
    g["meshes"].append({"name": "handprints", "primitives": [prim]})
    g["nodes"].append({"name": "handprints", "mesh": len(g["meshes"]) - 1, "skin": 0})
    g["scenes"][0]["nodes"].append(len(g["nodes"]) - 1)


class ExtinguishedLantern(Borrowed):
    """熄掉的鐵製礦燈：掛在左手，壓掉燭火與金屬亮光（無黃銅、無亮焰）。"""

    def repaint(self, image):
        luma = image.mean(2, keepdims=True)
        dark = np.where(luma > 0.55, 0.22 + (luma - 0.55) * 0.20, luma * 0.52)
        return dark * np.array([0.92, 0.94, 0.98])


def gear(lantern_path):
    # 把提環放在左手握點 (0.27, 0.94, 0.05) 下方自然垂掛
    return [
        ExtinguishedLantern(
            "lantern",
            "HandL",
            lantern_path,
            grip=(0.0, 1.80, 0.0),
            at=(0.27, 0.94, 0.06),
            scale=0.16,
            shade=(0.32, 0.33, 0.35),
        )
    ]


# ── 動作資料表 ──
FEET = {
    "Left": Stand((0.11, 0.10, 0.02), (0.08, 0, 1), (0, 6, 0)),
    "Right": Stand((-0.11, 0.10, 0.02), (-0.08, 0, 1), (0, -6, 0)),
}
EL_L, EL_R = (0.56, 1.24, -0.06), (-0.56, 1.24, -0.06)


def eve_pose(
    hips=(0, 0, 0),
    spine=(0, 0, 0),
    chest=(0, 0, 0),
    neck=(0, 0, 0),
    head=(0, 0, 0),
    left=((0.28, 0.96, 0.16), EL_L, (0.0, -0.20, 0.98)),
    right=((-0.02, 1.69, 0.28), (-0.34, 1.38, 0.18), (0.0, 0.20, 0.98)),
    legs=None,
):
    trunk = {"Hips": spine, "Spine": spine, "Chest": chest, "Neck": neck, "Head": head}
    arms = {"Left": Reach(*left), "Right": Reach(*right)}
    return Pose(trunk, arms, hips, legs if legs is not None else FEET)


# 靜置：右手立掌在嘴唇正前方（保留明確間隙，不貼下巴與喉嚨），「噓」的手勢
IDLE_A = eve_pose(
    hips=(0, -0.02, 0),
    spine=(3, 0, 0),
    chest=(6, 0, 0),
    neck=(3, 4, 0),
    head=(4, 6, 0),
    left=((0.30, 0.96, 0.16), (0.54, 1.24, -0.06), (0.0, -0.18, 0.98)),
    right=((0.00, 1.67, 0.28), (-0.32, 1.38, 0.20), (-0.04, 0.74, 0.67)),
)
IDLE_B = eve_pose(
    hips=(0, -0.04, 0),
    spine=(4, 0, 0),
    chest=(8, 0, 0),
    neck=(2, -4, 0),
    head=(3, -6, 0),
    left=((0.30, 0.94, 0.18), (0.54, 1.22, -0.05), (0.0, -0.20, 0.98)),
    right=((0.00, 1.65, 0.28), (-0.32, 1.36, 0.20), (-0.04, 0.74, 0.67)),
)

# IdleRage：半血直起身子，挺拔高提熄掉的礦燈，威嚴逼人
RAGE_A = eve_pose(
    hips=(0, 0.02, 0),
    spine=(-2, 0, 0),
    chest=(-3, 0, 0),
    neck=(-2, 0, 0),
    head=(-4, 3, 0),
    left=((0.36, 1.32, 0.28), (0.56, 1.24, 0.04), (0.0, -0.10, 0.99)),
    right=((-0.30, 1.04, 0.14), (-0.54, 1.28, -0.04), (-0.12, -0.10, 0.99)),
)
RAGE_B = eve_pose(
    hips=(0, 0.0, 0),
    spine=(-1, 0, 0),
    chest=(-2, 0, 0),
    neck=(-3, 0, 0),
    head=(-5, -3, 0),
    left=((0.37, 1.35, 0.30), (0.56, 1.26, 0.06), (0.0, -0.08, 1.00)),
    right=((-0.31, 1.06, 0.16), (-0.54, 1.30, -0.03), (-0.12, -0.08, 0.99)),
)

# Walk：原地循環（1.2s），腳步 z=-0.25..+0.25（單步 0.50、一週期兩步 1.00 × 2.0 縮放 = stride 2.00m）
WALK_L = eve_pose(
    hips=(0, -0.03, 0),
    spine=(3, -4, 0),
    chest=(5, -5, 0),
    neck=(2, 4, 0),
    head=(3, 5, 0),
    left=((0.30, 0.96, 0.16), (0.54, 1.24, -0.06), (0.0, -0.18, 0.98)),
    right=((-0.02, 1.65, 0.26), (-0.32, 1.36, 0.20), (-0.06, 0.65, 0.76)),
    legs={
        "Left": Stand((0.11, 0.10, 0.25), (0.08, 0, 1), (-6, 4, 0)),
        "Right": Stand((-0.11, 0.14, -0.25), (-0.08, 0, 1), (18, -4, 0)),
    },
)
WALK_MID_A = eve_pose(
    hips=(0, -0.01, 0),
    spine=(3, 0, 0),
    chest=(5, 0, 0),
    neck=(2, 0, 0),
    head=(3, 0, 0),
    left=((0.30, 0.95, 0.18), (0.54, 1.23, -0.06), (0.0, -0.18, 0.98)),
    right=((-0.02, 1.66, 0.26), (-0.32, 1.37, 0.20), (-0.06, 0.65, 0.76)),
)
WALK_R = eve_pose(
    hips=(0, -0.03, 0),
    spine=(3, 4, 0),
    chest=(5, 5, 0),
    neck=(2, -4, 0),
    head=(3, -5, 0),
    left=((0.30, 0.96, 0.18), (0.54, 1.24, -0.04), (0.0, -0.18, 0.98)),
    right=((-0.02, 1.65, 0.26), (-0.32, 1.36, 0.20), (-0.06, 0.65, 0.76)),
    legs={
        "Left": Stand((0.11, 0.14, -0.25), (0.08, 0, 1), (18, 4, 0)),
        "Right": Stand((-0.11, 0.10, 0.25), (-0.08, 0, 1), (-6, -4, 0)),
    },
)

# 招式 1：Knock（高舉右拳 → 深蹲俯身以指節真正敲地三下，左手穩提礦燈於側）
KNOCK_TOP = eve_pose(
    hips=(0, -0.04, -0.04),
    spine=(4, -6, 0),
    chest=(6, -10, 0),
    neck=(0, 8, 0),
    head=(2, 10, 0),
    left=((0.40, 1.12, 0.12), (0.60, 1.30, -0.12), (0.0, -0.10, 0.99)),
    right=((-0.18, 1.78, 0.24), (-0.50, 1.60, 0.04), (-0.10, 0.45, 0.89)),
)
KNOCK_HIT = eve_pose(
    hips=(0, -0.28, 0.12),
    spine=(20, 0, 0),
    chest=(24, 0, 0),
    neck=(-20, 0, 0),
    head=(-14, 0, 0),
    left=((0.42, 0.94, 0.12), (0.58, 1.06, -0.12), (0.0, -0.20, 0.98)),
    right=((-0.16, 0.14, 0.48), (-0.44, 0.64, 0.24), (0.0, -0.92, 0.39)),
    legs={
        "Left": Stand((0.14, 0.10, -0.14), (0.12, 0, 1), (0, 6, 0)),
        "Right": Stand((-0.14, 0.10, 0.18), (-0.12, 0, 1), (0, -6, 0)),
    },
)
KNOCK_BOUNCE = eve_pose(
    hips=(0, -0.22, 0.10),
    spine=(16, 0, 0),
    chest=(20, 0, 0),
    neck=(-16, 0, 0),
    head=(-10, 0, 0),
    left=((0.42, 0.98, 0.12), (0.58, 1.10, -0.12), (0.0, -0.20, 0.98)),
    right=((-0.06, 0.42, 0.40), (-0.42, 0.84, 0.18), (0.0, -0.78, 0.62)),
    legs={
        "Left": Stand((0.14, 0.10, -0.14), (0.12, 0, 1), (0, 6, 0)),
        "Right": Stand((-0.14, 0.10, 0.18), (-0.12, 0, 1), (0, -6, 0)),
    },
)

# 招式 2：Lantern（提燈大弧橫掃：左後大扭身拉滿 → 身前遠離胸膛大弧甩掃＋拖尾）
LANTERN_TOP = eve_pose(
    hips=(0, -0.04, -0.04),
    spine=(2, 20, 0),
    chest=(6, 30, 0),
    neck=(-2, -22, 0),
    head=(-2, -28, 0),
    left=((0.56, 1.24, -0.22), (0.68, 1.34, -0.36), (0.65, 0.05, -0.76)),
    right=((-0.26, 1.14, 0.18), (-0.54, 1.28, -0.04), (-0.20, 0.10, 0.97)),
)
LANTERN_SWEEP = eve_pose(
    hips=(0, -0.10, 0.10),
    spine=(6, -14, 0),
    chest=(8, -24, 0),
    neck=(-4, 20, 0),
    head=(-2, 24, 0),
    left=((-0.22, 1.10, 0.54), (0.24, 1.22, 0.46), (-0.82, -0.10, 0.56)),
    right=((-0.38, 1.16, -0.14), (-0.60, 1.30, -0.22), (-0.42, 0.05, 0.90)),
)
LANTERN_TRAIL = eve_pose(
    hips=(0, -0.12, 0.10),
    spine=(8, -18, 0),
    chest=(10, -28, 0),
    neck=(-6, 22, 0),
    head=(-4, 26, 0),
    left=((-0.34, 1.04, 0.46), (0.14, 1.18, 0.36), (-0.88, -0.16, 0.44)),
    right=((-0.40, 1.12, -0.16), (-0.62, 1.28, -0.24), (-0.45, 0.02, 0.89)),
)

# 招式 3：Gather（雙臂大開後仰 → 向前寬距環抱，絕不穿胸、燈絕不穿背）
GATHER_TOP = eve_pose(
    hips=(0, -0.02, -0.08),
    spine=(-6, 0, 0),
    chest=(-10, 0, 0),
    neck=(8, 0, 0),
    head=(6, 0, 0),
    left=((0.62, 1.36, 0.06), (0.64, 1.30, -0.22), (0.86, 0.08, 0.50)),
    right=((-0.62, 1.36, 0.06), (-0.64, 1.30, -0.22), (-0.86, 0.08, 0.50)),
)
GATHER_CLASP = eve_pose(
    hips=(0, -0.12, 0.10),
    spine=(12, 0, 0),
    chest=(14, 0, 0),
    neck=(-8, 0, 0),
    head=(6, 0, 0),
    left=((0.18, 1.12, 0.48), (0.48, 1.04, 0.28), (-0.48, -0.05, 0.87)),
    right=((-0.18, 1.12, 0.48), (-0.48, 1.04, 0.28), (0.48, -0.05, 0.87)),
)

# 招式 4：Hush（挺身舉指於唇前 → 整個人往前壓近，右手始終停在嘴唇正前方）
HUSH_TOP = eve_pose(
    hips=(0, 0.02, -0.06),
    spine=(-4, 0, 0),
    chest=(-4, 0, 0),
    neck=(2, 0, 0),
    head=(4, 0, 0),
    left=((0.36, 1.18, 0.18), (0.58, 1.24, -0.04), (0.0, -0.05, 0.99)),
    right=((0.00, 1.72, 0.26), (-0.32, 1.40, 0.18), (-0.04, 0.74, 0.67)),
)
HUSH_PRESS = eve_pose(
    hips=(0, -0.10, 0.14),
    spine=(10, 0, 0),
    chest=(12, 0, 0),
    neck=(-8, 0, 0),
    head=(-4, 0, 0),
    left=((0.36, 1.00, 0.24), (0.58, 1.22, 0.04), (0.0, -0.12, 0.99)),
    right=((0.00, 1.54, 0.50), (-0.28, 1.32, 0.36), (-0.04, 0.70, 0.71)),
)

# 受擊 / 真正跪下把燈輕輕放在地面 y=0（是放下了，不是慘死）
FLINCH = eve_pose(
    hips=(0, -0.05, -0.08),
    spine=(-6, 6, 2),
    chest=(-8, 8, 2),
    neck=(6, -6, 0),
    head=(8, -8, 2),
    left=((0.38, 1.06, 0.08), (0.60, 1.26, -0.12), (0.12, -0.25, 0.96)),
    right=((-0.26, 1.34, 0.16), (-0.54, 1.34, -0.04), (-0.15, 0.30, 0.94)),
)
KNEEL = eve_pose(
    hips=(0, -0.22, 0.02),
    spine=(10, 0, 0),
    chest=(12, 0, 0),
    neck=(8, 0, 0),
    head=(10, 0, 0),
    left=((0.26, 0.52, 0.34), (0.48, 0.86, 0.18), (0.0, -0.15, 0.99)),
    right=((-0.22, 0.76, 0.20), (-0.48, 1.02, 0.06), (0.0, -0.35, 0.94)),
    legs={
        "Left": Stand((0.14, 0.10, -0.28), (0.12, -0.10, 1), (36, 4, 0)),
        "Right": Stand((-0.14, 0.10, -0.12), (-0.12, -0.10, 1), (22, -4, 0)),
    },
)
DOWN = eve_pose(
    hips=(0, -0.42, 0.02),
    spine=(18, 0, 0),
    chest=(20, 0, 0),
    neck=(8, 0, 0),
    head=(12, 0, 0),
    # 左手輕輕放下，讓熄掉的礦燈垂直平落在地面 y=0
    left=((0.28, 0.06, 0.42), (0.50, 0.48, 0.22), (0.0, -0.05, 1.00)),
    right=((-0.22, 0.44, 0.26), (-0.46, 0.78, 0.08), (0.0, -0.48, 0.88)),
    legs={
        "Left": Stand((0.14, 0.10, -0.36), (0.14, -0.10, 1), (56, 4, 0)),
        "Right": Stand((-0.14, 0.10, -0.36), (-0.14, -0.10, 1), (56, -4, 0)),
    },
)


def raising(name, top):
    return Clip(name, (0, IDLE_A), (0.033, IDLE_A), (0.45, top), (0.733, top))


def striking(name, top, hit, end=IDLE_A, *way):
    return Clip(name, (0, top), (0.033, top), *way, (0.267, hit), (0.42, hit), (0.667, end))


CLIPS = [
    Clip("Idle", (0, IDLE_A), (1.4, IDLE_B), (2.8, IDLE_A)),
    Clip("IdleRage", (0, RAGE_A), (1.2, RAGE_B), (2.4, RAGE_A)),
    Clip("Walk", (0, WALK_L), (0.3, WALK_MID_A), (0.6, WALK_R), (0.9, WALK_MID_A), (1.2, WALK_L)),
    # 預設組（對齊 Lantern）
    raising("Windup", LANTERN_TOP),
    Clip(
        "Strike",
        (0, LANTERN_TOP),
        (0.033, LANTERN_TOP),
        (0.18, LANTERN_TOP),
        (0.267, LANTERN_SWEEP),
        (0.42, LANTERN_TRAIL),
        (0.667, IDLE_A),
    ),
    # 四招具名動作
    raising("WindupKnock", KNOCK_TOP),
    Clip(
        "StrikeKnock",
        (0, KNOCK_TOP),
        (0.033, KNOCK_TOP),
        (0.20, KNOCK_HIT),
        (0.27, KNOCK_BOUNCE),
        (0.34, KNOCK_HIT),
        (0.41, KNOCK_BOUNCE),
        (0.48, KNOCK_HIT),
        (0.667, IDLE_A),
    ),
    raising("WindupLantern", LANTERN_TOP),
    Clip(
        "StrikeLantern",
        (0, LANTERN_TOP),
        (0.033, LANTERN_TOP),
        (0.18, LANTERN_TOP),
        (0.267, LANTERN_SWEEP),
        (0.42, LANTERN_TRAIL),
        (0.667, IDLE_A),
    ),
    raising("WindupGather", GATHER_TOP),
    striking("StrikeGather", GATHER_TOP, GATHER_CLASP, IDLE_A, (0.15, GATHER_TOP)),
    raising("WindupHush", HUSH_TOP),
    striking("StrikeHush", HUSH_TOP, HUSH_PRESS, IDLE_A, (0.15, HUSH_TOP)),
    Clip("Hit", (0, IDLE_A), (0.133, FLINCH), (0.267, FLINCH), (0.6, IDLE_A)),
    Clip("Fall", (0, FLINCH), (0.35, FLINCH), (0.85, KNEEL), (1.25, DOWN), (1.5, DOWN)),
    Clip("Down", (0, DOWN), (1.0, DOWN)),
]


def report(glb):
    j = glb.json
    tris = sum(j["accessors"][p["indices"]]["count"] // 3 for m in j["meshes"] for p in m["primitives"])
    print(f"Triangles: {tris}")
    print(f"Meshes ({len(j['meshes'])}): {[m.get('name', '<unnamed>') for m in j['meshes']]}")
    print(f"Animations ({len(j['animations'])}):")
    for a in j["animations"]:
        inp = j["accessors"][a["samplers"][0]["input"]]
        print(f"  - {a['name']:15s}: {inp['max'][0]:.3f} s")


def main(src, lantern, out):
    glb = Glb(src)
    riser = Riser(glb, BODY.joints(), REGIONS, BENDS)
    riser.rise("eve")
    # 補齊 samplers 預設項，避免部分 glTF 匯入器在沒有 samplers 時讀到 None
    if not glb.json.get("samplers"):
        glb.json["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    build_handprints(glb, riser)
    for piece in gear(lantern):
        piece.hang(glb)
    perform(Rig(glb, BODY.holds(), bend=68, ease=0.10), CLIPS)
    glb.save(out)
    print("OK", out)
    report(Glb(out))


if __name__ == "__main__":
    main(*sys.argv[1:])
