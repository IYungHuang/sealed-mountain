"""鑄弦議會石造機構共用工具（黑暗靈魂等級 PBR 版）：
- 共用 1024×1024 程序化 PBR 石材＋氧化鍛鐵貼圖圖集（baseColor、ORM 含 AO／roughness／metalness、tangent-space normalTexture）
- 三平面投影 UV（triplanar_uv），杜絕任何無貼圖 uv=(0,0) 純色積木
- 倒角方柱（beveled_box）、八角法蘭盤（octagonal_flange）、鑿面條石（carved_ashlar_block）
- 鑿刻融入石面的議會徽記（CouncilEmblem：開口倒梯形門楣＋兩道平行弦＋橫向封楔，絕不像十字）
"""
import io

import numpy as np
from PIL import Image

from gear import Gear
from parts import normals
from steps import noise, rgb, smooth

# ── 色票（25 層前嚴禁黃銅、齒輪與元素色）──
STONE_PALE = rgb("#757670")   # 外層剝落石殼（淺風化石灰岩）
STONE_LIGHT = rgb("#646664")  # 雕塑石面／徽記
STONE_MID = rgb("#505254")    # 中調冷灰砌石
STONE_DARK = rgb("#34373c")   # 深玄武岩內骨／第三階段暴露面
MORTAR_WET = rgb("#24262a")   # 未乾深灰灰漿
IRON_DARK = rgb("#24272c")    # 氧化鍛鐵
LEAD_DARK = rgb("#484b50")    # 鉛錘冷灰鉛石
ROPE_COL = rgb("#5c5243")     # 舊麻繩

# 圖集四象限：(u0, v0, u1, v1)
QUAD_LIMESTONE = (0.02, 0.02, 0.48, 0.48)
QUAD_BASALT = (0.52, 0.02, 0.98, 0.48)
QUAD_IRON = (0.02, 0.52, 0.48, 0.98)
QUAD_RELIC = (0.52, 0.52, 0.98, 0.98)


def _fbm_2d(h, w, freqs, seed=11):
    """快速可無縫重複的 2D 多頻噪訊（用於 PBR 貼圖圖集）。"""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), "f4")
    wt = 0.0
    for f, amp in freqs:
        gh, gw = max(2, f), max(2, f)
        grid = rng.random((gh, gw), dtype="f4")
        # 雙線性放大
        ys = np.linspace(0, gh, h, endpoint=False)
        xs = np.linspace(0, gw, w, endpoint=False)
        y0 = np.floor(ys).astype(int) % gh
        x0 = np.floor(xs).astype(int) % gw
        y1 = (y0 + 1) % gh
        x1 = (x0 + 1) % gw
        fy = (ys - np.floor(ys)).astype("f4")[:, None]
        fx = (xs - np.floor(xs)).astype("f4")[None, :]
        sy = fy * fy * (3 - 2 * fy)
        sx = fx * fx * (3 - 2 * fx)
        val = (
            grid[y0[:, None], x0[None, :]] * (1 - sy) * (1 - sx)
            + grid[y0[:, None], x1[None, :]] * (1 - sy) * sx
            + grid[y1[:, None], x0[None, :]] * sy * (1 - sx)
            + grid[y1[:, None], x1[None, :]] * sy * sx
        )
        acc += val * amp
        wt += amp
    return acc / max(wt, 1e-6)


def _height_to_normal(height, strength=4.0):
    """由高度場轉切線空間法線圖（RGB 0～255）。"""
    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    out = np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, nz / ln * 0.5 + 0.5], axis=-1)
    return (np.clip(out, 0, 1) * 255).astype("u1")


def _encode_img(arr_u8, fmt="JPEG", quality=92):
    buf = io.BytesIO()
    Image.fromarray(arr_u8).save(buf, fmt, quality=quality)
    return buf.getvalue(), ("image/jpeg" if fmt == "JPEG" else "image/png")


def build_council_atlas(size=1024):
    """建立 1024×1024 四象限 PBR 貼圖：(color_u8, orm_u8, normal_u8)。"""
    half = size // 2
    col = np.zeros((size, size, 3), "f4")
    orm = np.zeros((size, size, 3), "f4")
    hgt = np.zeros((size, size), "f4")

    # 1. 左上：冷灰風化教堂石材（無黑色塗鴉細線，改以自然微孔＋直向鑿痕＋淺邊緣磨損）
    n1 = _fbm_2d(half, half, [(6, 0.45), (16, 0.30), (42, 0.16), (96, 0.09)], seed=101)
    pits = np.clip((0.35 - _fbm_2d(half, half, [(26, 0.6), (68, 0.4)], seed=102)) * 2.8, 0, 1)
    chisel1 = np.sin(np.linspace(0, 48 * np.pi, half))[None, :] * 0.035 * (0.5 + 0.5 * n1)
    g1 = np.clip(n1 + chisel1, 0, 1)
    c1 = STONE_PALE[None, None, :] * (0.80 + 0.36 * g1[..., None])
    c1 = c1 * (1.0 - 0.24 * pits[..., None])
    col[:half, :half] = c1
    orm[:half, :half, 0] = np.clip(0.95 - 0.32 * pits, 0.42, 1.0)
    orm[:half, :half, 1] = np.clip(0.88 + 0.09 * g1 + 0.05 * pits, 0.80, 0.98)
    orm[:half, :half, 2] = 0.02
    hgt[:half, :half] = g1 * 0.65 - pits * 0.30

    # 2. 右上：深玄武岩／濕灰漿石面（無塗鴉線）
    n2 = _fbm_2d(half, half, [(8, 0.45), (22, 0.30), (54, 0.16), (110, 0.09)], seed=201)
    chisel2 = np.sin(np.linspace(0, 62 * np.pi, half))[None, :] * 0.05
    g2 = np.clip(n2 + chisel2 * (n2 > 0.35), 0, 1)
    pits2 = np.clip((0.34 - _fbm_2d(half, half, [(24, 0.65), (60, 0.35)], seed=202)) * 2.6, 0, 1)
    c2 = STONE_DARK[None, None, :] * (0.78 + 0.48 * g2[..., None]) * (1.0 - 0.26 * pits2[..., None])
    col[:half, half:] = c2
    orm[:half, half:, 0] = np.clip(0.92 - 0.34 * pits2, 0.38, 1.0)
    orm[:half, half:, 1] = np.clip(0.84 + 0.12 * g2, 0.74, 0.96)
    orm[:half, half:, 2] = 0.06
    hgt[:half, half:] = g2 * 0.70 - pits2 * 0.32

    # 3. 左下：氧化鍛鐵（錘紋凹坑、邊緣微光澤）
    n3 = _fbm_2d(half, half, [(10, 0.40), (26, 0.35), (64, 0.25)], seed=301)
    hammer = _fbm_2d(half, half, [(20, 0.7), (44, 0.3)], seed=302)
    c3 = IRON_DARK[None, None, :] * (0.72 + 0.72 * n3[..., None])
    col[half:, :half] = c3
    orm[half:, :half, 0] = np.clip(0.86 + 0.14 * hammer - 0.25 * (1.0 - n3), 0.35, 1.0)
    orm[half:, :half, 1] = np.clip(0.46 + 0.26 * (1.0 - hammer), 0.38, 0.76)
    orm[half:, :half, 2] = np.clip(0.62 + 0.22 * n3, 0.50, 0.88)
    hgt[half:, :half] = hammer * 0.55 + n3 * 0.25

    # 4. 右下：古鑿石徽記／遺物石材（深縫 AO、低明度）
    n4 = _fbm_2d(half, half, [(8, 0.45), (20, 0.30), (48, 0.15), (96, 0.10)], seed=401)
    scuff = np.clip(_fbm_2d(half, half, [(6, 0.6), (18, 0.4)], seed=402) - 0.52, 0, 1) * 1.4
    c4 = STONE_MID[None, None, :] * (0.70 + 0.50 * n4[..., None])
    c4 = c4 * (1.0 - 0.25 * scuff[..., None]) + STONE_LIGHT[None, None, :] * (0.25 * scuff[..., None])
    col[half:, half:] = c4
    orm[half:, half:, 0] = np.clip(0.88 - 0.24 * (1.0 - n4), 0.38, 1.0)
    orm[half:, half:, 1] = np.clip(0.86 + 0.12 * n4, 0.78, 0.98)
    orm[half:, half:, 2] = 0.04
    hgt[half:, half:] = n4 * 0.65 - scuff * 0.2

    col_u8 = (np.clip(col, 0, 1) * 255).astype("u1")
    orm_u8 = (np.clip(orm, 0, 1) * 255).astype("u1")
    nrm_u8 = _height_to_normal(hgt, strength=5.5)
    return col_u8, orm_u8, nrm_u8


def ensure_council_material(glb, name="council_atlas", rough_mult=1.0, metal_mult=1.0, tint=(1.0, 1.0, 1.0), double_sided=False):
    """把共用的 1024×1024 PBR 圖集只寫入 GLB 一次，並回傳材質字典。"""
    g = glb.json
    cache_key = "_council_atlas_tex"
    if not hasattr(glb, cache_key):
        col_u8, orm_u8, nrm_u8 = build_council_atlas(1024)
        tex_ids = {}
        for slot, arr, fmt in (("color", col_u8, "JPEG"), ("orm", orm_u8, "JPEG"), ("normal", nrm_u8, "PNG")):
            raw, mime = _encode_img(arr, fmt=fmt, quality=92)
            g["images"].append({"bufferView": glb.view(raw), "mimeType": mime, "name": f"council_atlas_{slot}"})
            g["textures"].append({"sampler": 0, "source": len(g["images"]) - 1})
            tex_ids[slot] = len(g["textures"]) - 1
        setattr(glb, cache_key, tex_ids)
    tex_ids = getattr(glb, cache_key)
    mat = {
        "pbrMetallicRoughness": {
            "baseColorTexture": {"index": tex_ids["color"]},
            "metallicRoughnessTexture": {"index": tex_ids["orm"]},
            "baseColorFactor": [*map(float, tint), 1.0],
            "roughnessFactor": float(rough_mult),
            "metallicFactor": float(metal_mult),
        },
        "occlusionTexture": {"index": tex_ids["orm"], "strength": 0.9},
        "normalTexture": {"index": tex_ids["normal"], "scale": 1.35},
    }
    if double_sided:
        mat["doubleSided"] = True
    return mat


def triplanar_uv(pos, nrm, quad=QUAD_LIMESTONE, scale=2.2):
    """依頂點法線主軸做三平面投影並映射到指定圖集象限，避免拉伸與純色塊。"""
    u0, v0, u1, v1 = quad
    an = np.abs(nrm)
    use_x = (an[:, 0] >= an[:, 1]) & (an[:, 0] >= an[:, 2])
    use_y = (an[:, 1] > an[:, 0]) & (an[:, 1] >= an[:, 2])
    u = np.where(use_x, pos[:, 2], np.where(use_y, pos[:, 0], pos[:, 0]))
    v = np.where(use_x, pos[:, 1], np.where(use_y, pos[:, 2], pos[:, 1]))
    uu = (u * scale) % 1.0
    vv = (v * scale) % 1.0
    return np.stack([u0 + uu * (u1 - u0), v0 + vv * (v1 - v0)], axis=-1).astype("f4")


def box_mesh(center, half, turn=None):
    """舊相容介面：內部已自動轉為帶倒角的 beveled_box，絕不輸出尖銳純方塊。"""
    b = min(half) * 0.22
    return beveled_box(center, half, bevel=b, turn=turn)


def beveled_box(center, half, bevel=None, turn=None, chisel=0.0, seed=7):
    """帶真正斜角倒角的封閉方體（抓得到邊緣高光，取代 raw cube）。→ (pos, nrm, tris)"""
    hx, hy, hz = (float(v) for v in half)
    b = min(hx, hy, hz) * 0.24 if bevel is None else min(float(bevel), min(hx, hy, hz) * 0.45)
    # 沿三軸建立 24 個倒角外殼頂點（±(h-b) 與 ±h 的組合）
    ix, iy, iz = max(hx - b, 1e-5), max(hy - b, 1e-5), max(hz - b, 1e-5)
    # 用細分網格包絡 cube-to-chamfered-box 並封閉，保證零破洞與正確捲繞
    n_seg = 4 if chisel > 0 else 2
    grid = np.linspace(-1.0, 1.0, n_seg + 1)
    verts, faces = [], []
    # 6 個面的軸向定義
    face_defs = [
        (2, 1.0, 0, 1),   # +Z
        (2, -1.0, 1, 0),  # -Z
        (0, 1.0, 1, 2),   # +X
        (0, -1.0, 2, 1),  # -X
        (1, 1.0, 2, 0),   # +Y
        (1, -1.0, 0, 2),  # -Y
    ]
    hvec = np.array([hx, hy, hz], "f8")
    ivec = np.array([ix, iy, iz], "f8")
    for axis, sgn, uax, vax in face_defs:
        base = len(verts)
        for j in range(n_seg + 1):
            for i in range(n_seg + 1):
                p = np.zeros(3, "f8")
                p[axis] = sgn
                p[uax] = grid[i]
                p[vax] = grid[j]
                # 倒角映射：從單位立方體投影至圓鈍倒角盒體
                raw = p * hvec
                clamped = np.clip(raw, -ivec, ivec)
                diff = raw - clamped
                dn = np.linalg.norm(diff)
                if dn > 1e-8:
                    raw = clamped + (diff / dn) * b
                verts.append(raw)
        for j in range(n_seg):
            for i in range(n_seg):
                a = base + j * (n_seg + 1) + i
                c1 = a + 1
                c2 = a + (n_seg + 1) + 1
                c3 = a + (n_seg + 1)
                faces.append((a, c1, c2))
                faces.append((a, c2, c3))
    pos = np.asarray(verts, "f8")
    tris = np.asarray(faces, "u4")
    if chisel > 0:
        disp = (noise(pos, 18.0, seed) - 0.5) * 2.0 * chisel + (noise(pos, 42.0, seed + 1) - 0.5) * 0.7 * chisel
        radial = pos / np.maximum(np.linalg.norm(pos, axis=1, keepdims=True), 1e-6)
        pos = pos + radial * disp[:, None]
    # 確認朝外捲繞
    a, c1, c2 = (pos[tris[:, i]] for i in range(3))
    if (np.cross(c1 - a, c2 - a) * a).sum() < 0:
        tris = tris[:, ::-1]
    if turn is not None:
        pos = pos @ np.asarray(turn, "f8").T
    pos = pos + np.asarray(center, "f8")
    return pos, normals(pos, tris), tris


def carved_ashlar_block(center, half, bevel=None, turn=None, seed=17, rough_amt=0.018):
    """厚實、封閉、帶鑿痕與微裂邊的建築條石（專供砌石像石牆首與計時者外殼）。"""
    b = min(half) * 0.16 if bevel is None else bevel
    return beveled_box(center, half, bevel=b, turn=turn, chisel=rough_amt, seed=seed)


def octagonal_flange(center, radius, thick, sides=8, axis="z", bevel=0.14):
    """八角倒角鍛鐵／石造法蘭盤（用於絞柄底座、胸框鉚環）。"""
    ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    r_in = radius * (1.0 - bevel)
    z0, z1 = -thick * 0.5, thick * 0.5
    zb = thick * bevel * 0.8
    rings = [
        (r_in, z0),
        (radius, z0 + zb),
        (radius, z1 - zb),
        (r_in, z1),
    ]
    verts = [[0.0, 0.0, z0]]
    for rr, zz in rings:
        for a in ang:
            verts.append([np.cos(a) * rr, np.sin(a) * rr, zz])
    verts.append([0.0, 0.0, z1])
    pos = np.asarray(verts, "f8")
    tris = []
    # 底蓋
    for k in range(sides):
        tris.append((0, 1 + (k + 1) % sides, 1 + k))
    # 側帶
    for r_i in range(len(rings) - 1):
        b0 = 1 + r_i * sides
        b1 = b0 + sides
        for k in range(sides):
            kn = (k + 1) % sides
            tris.append((b0 + k, b0 + kn, b1 + kn))
            tris.append((b0 + k, b1 + kn, b1 + k))
    # 頂蓋
    top_c = len(verts) - 1
    bt = 1 + (len(rings) - 1) * sides
    for k in range(sides):
        tris.append((top_c, bt + k, bt + (k + 1) % sides))
    tris = np.asarray(tris, "u4")
    if axis == "y":
        rot = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], "f8")
        pos = pos @ rot.T
    elif axis == "x":
        rot = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], "f8")
        pos = pos @ rot.T
    pos = pos + np.asarray(center, "f8")
    return pos, normals(pos, tris), tris


def merge_parts(parts):
    """把多組 (pos, nrm, tris) 合併成一組。"""
    ps, ns, ts = [], [], []
    off = 0
    for p, n, t in parts:
        ps.append(p)
        ns.append(n)
        ts.append(t + off)
        off += len(p)
    return np.concatenate(ps), np.concatenate(ns), np.concatenate(ts)


def stone_block_pbr(color, rough=0.9, metal=0.0):
    return {
        "pbrMetallicRoughness": {
            "baseColorFactor": [*map(float, np.asarray(color) ** 2.2), 1.0],
            "roughnessFactor": float(rough),
            "metallicFactor": float(metal),
        }
    }


def flat_pbr(linear_rgb, rough=0.9, metal=0.0):
    return {
        "pbrMetallicRoughness": {
            "baseColorFactor": [*map(float, linear_rgb), 1.0],
            "roughnessFactor": float(rough),
            "metallicFactor": float(metal),
        }
    }


class CouncilEmblem(Gear):
    """議會徽記：倒角鑿刻石浮雕（附暗縫底座與完整 PBR 石材法線貼圖）。
    外框為上寬下窄的開口倒梯形門楣，內部是兩道平行垂直弦線與底部橫向封楔——像被壓住的弦，絕不像十字。"""

    def __init__(self, name, bone, at, size=0.14, depth=0.016, turn=None, color=None, rough=0.90, quad=QUAD_RELIC):
        super().__init__(name, bone)
        self.at = np.asarray(at, "f8")
        self.size = size
        self.depth = depth
        self.turn = np.eye(3) if turn is None else np.asarray(turn, "f8")
        self.color = STONE_LIGHT ** 2.2 if color is None else color
        self.rough = rough
        self.quad = quad

    def build(self, glb):
        s = self.size
        d = self.depth * 0.5
        t = s * 0.14
        parts = [
            # 上橫樑（倒角門楣）
            beveled_box((0, s * 0.72, 0), (s * 0.85, t * 0.88, d), bevel=t * 0.25),
            # 左斜柱
            beveled_box((-s * 0.62, 0, 0), (t * 0.66, s * 0.72, d), bevel=t * 0.22, turn=self._rot_z(-0.22)),
            # 右斜柱
            beveled_box((s * 0.62, 0, 0), (t * 0.66, s * 0.72, d), bevel=t * 0.22, turn=self._rot_z(0.22)),
            # 兩道平行垂直弦線
            beveled_box((-s * 0.22, s * 0.04, d * 0.32), (t * 0.36, s * 0.58, d * 0.78), bevel=t * 0.14),
            beveled_box((s * 0.22, s * 0.04, d * 0.32), (t * 0.36, s * 0.58, d * 0.78), bevel=t * 0.14),
            # 底部橫向封楔（不與弦線形成十字）
            beveled_box((0, -s * 0.68, d * 0.22), (s * 0.52, t * 0.74, d * 0.88), bevel=t * 0.20),
        ]
        pos, nrm, tris = merge_parts(parts)
        pos = pos @ self.turn.T + self.at
        nrm = nrm @ self.turn.T
        uv = triplanar_uv(pos, nrm, self.quad, scale=5.5)
        mat = ensure_council_material(glb, tint=(0.82, 0.82, 0.80), rough_mult=self.rough, metal_mult=0.15)
        return pos, nrm, uv, tris, mat

    @staticmethod
    def _rot_z(rad):
        c, s = np.cos(rad), np.sin(rad)
        return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


class BlockCluster(Gear):
    """一組石塊／機構零件掛在單一骨頭上（自動投影三平面 UV 並套用共用 PBR 石材／鍛鐵圖集）。"""

    def __init__(
        self,
        name,
        bone,
        parts,
        color=None,
        rough=0.90,
        metal=0.0,
        double_sided=False,
        quad=QUAD_LIMESTONE,
        uv_scale=2.4,
        tint=None,
    ):
        super().__init__(name, bone)
        self.parts = parts
        self.color = color
        self.rough = rough
        self.metal = metal
        self.double_sided = double_sided
        self.quad = quad
        self.uv_scale = uv_scale
        self.tint = tint

    def build(self, glb):
        pos, nrm, tris = merge_parts(self.parts)
        uv = triplanar_uv(pos, nrm, self.quad, scale=self.uv_scale)
        if self.tint is not None:
            tint = self.tint
        elif self.color is not None:
            # 把線性顏色壓到合理的圖集乘法範圍，避免過亮或過黑
            c = np.asarray(self.color, "f8")
            lum = max(float(c.mean()), 1e-4)
            scale = np.clip(0.88 / max(lum, 0.16), 0.35, 1.35)
            tint = tuple(float(v) for v in np.clip(c * scale * 2.2, 0.18, 1.15))
        else:
            tint = (1.0, 1.0, 1.0)
        mat = ensure_council_material(
            glb,
            rough_mult=np.clip(self.rough / 0.88, 0.5, 1.15),
            metal_mult=1.0 if self.metal > 0.2 else 0.15,
            tint=tint,
            double_sided=self.double_sided,
        )
        return pos, nrm, uv, tris, mat


def dressed_stone_noise(p, seed=11):
    """低飽和冷灰鑿石紋理遮罩 0～1。"""
    return 0.55 * noise(p, 14, seed) + 0.3 * noise(p, 38, seed + 1) + 0.15 * smooth(0.45, 0.55, noise(p, 8, seed + 2))


def _unit_vec(v):
    a = np.asarray(v, dtype="f8")
    n = float(np.linalg.norm(a))
    return a / n if n > 1e-12 else np.array([0.0, 1.0, 0.0], dtype="f8")


def _axis_angle_mat(axis, angle_rad):
    u = _unit_vec(axis)
    c, s = float(np.cos(angle_rad)), float(np.sin(angle_rad))
    ux, uy, uz = u
    k = np.array([[0.0, -uz, uy], [uz, 0.0, -ux], [-uy, ux, 0.0]], dtype="f8")
    return np.eye(3, dtype="f8") * c + k * s + np.outer(u, u) * (1.0 - c)


from stance import Hold, between as _between, matrix as _quat_to_mat, quat as _mat_to_quat


class BiomechanicalHold(Hold):
    """符合真實握持解剖學的手腕／手背朝向求解器（繼承 stance.Hold）：
    同時對齊握柄軸線（rest -> way）與前臂旋前／旋後後的手背法線（dorsal_rest），
    避免持錘／持刀時手背反折或 180° 翻轉，並將手腕彎角壓在安全範圍內。"""

    def __init__(
        self,
        bone,
        at,
        rest,
        roll=130.0,
        dorsal_rest=(1.0, 0.0, 0.0),
        forearm_axis=None,
        forearm_dorsal=None,
        dorsal_hint=None,
        hint_weight=0.25,
        pronation_deg=0.0,
        max_bend_deg=56.0,
    ):
        super().__init__(bone, at, rest, roll=roll)
        self.dorsal_rest = _unit_vec(dorsal_rest)
        self.forearm_axis = None if forearm_axis is None else _unit_vec(forearm_axis)
        self.forearm_dorsal = _unit_vec(dorsal_rest if forearm_dorsal is None else forearm_dorsal)
        self.dorsal_hint = dorsal_hint
        self.hint_weight = float(np.clip(hint_weight, 0.0, 1.0))
        self.pronation_rad = float(np.radians(pronation_deg))
        self.max_bend_rad = float(np.radians(max_bend_deg))

    def _post_roll_bend(self, arm, hand):
        if self.forearm_axis is None:
            part = hand @ arm.T
            return float(np.arccos(np.clip((np.trace(part) - 1.0) * 0.5, -1.0, 1.0))), arm
        fw = arm @ self.forearm_axis
        q = _mat_to_quat(hand @ arm.T)
        roll = float(2.0 * np.arctan2(q[:3] @ fw, q[3]))
        roll = float(np.clip((roll + np.pi) % (2.0 * np.pi) - np.pi, -self.roll, self.roll))
        arm_t = _quat_to_mat([*(fw * np.sin(roll * 0.5)), np.cos(roll * 0.5)]) @ arm
        part = hand @ arm_t.T
        return float(np.arccos(np.clip((np.trace(part) - 1.0) * 0.5, -1.0, 1.0))), arm_t

    def aim(self, arm, way):
        w = _unit_vec(way)
        base_hand = _between(arm @ self.rest, w) @ arm
        hint_vec = None
        if self.dorsal_hint is not None and self.hint_weight > 0.0:
            raw_hint = self.dorsal_hint(arm, w) if callable(self.dorsal_hint) else self.dorsal_hint
            hint_vec = _unit_vec(raw_hint)

        def score(phi):
            cand = _axis_angle_mat(w, phi) @ base_hand
            bend, arm_t = self._post_roll_bend(arm, cand)
            d_hand = cand @ self.dorsal_rest
            d_fore = arm_t @ self.forearm_dorsal
            d_err = float(np.arccos(np.clip(d_hand @ d_fore, -1.0, 1.0)))
            cost = bend + 0.22 * d_err
            if hint_vec is not None:
                cost += self.hint_weight * float(np.arccos(np.clip(d_hand @ hint_vec, -1.0, 1.0)))
            if bend > self.max_bend_rad:
                cost += 8.0 * (bend - self.max_bend_rad)
            dp = (phi - self.pronation_rad + np.pi) % (2.0 * np.pi) - np.pi
            cost += 0.02 * (dp * dp)
            return cost, cand

        phis = np.linspace(-np.pi, np.pi, 37, endpoint=False)
        best_phi = min(phis, key=lambda p: score(float(p))[0])
        step = float(2.0 * np.pi / 37.0)
        lo, hi = float(best_phi) - step, float(best_phi) + step
        for _ in range(7):
            m1 = lo + (hi - lo) * 0.381966
            m2 = lo + (hi - lo) * 0.618034
            if score(m1)[0] <= score(m2)[0]:
                hi = m2
            else:
                lo = m1
        return score(0.5 * (lo + hi))[1]


def smooth_wrist_skinning(glb, mesh_idx=0, prim_idx=0, sides=("Left", "Right"), blend_start=0.45, blend_end=1.08, radius=0.14):
    """將手腕單環突變權重平滑化為 LowerArm -> Hand 的漸進過渡，消除持武時糖果紙扭折。"""
    g = glb.json
    prim = g["meshes"][mesh_idx]["primitives"][prim_idx]
    at = prim["attributes"]
    pos = glb.read(at["POSITION"]).astype("f8")
    jarr = glb.read(at["JOINTS_0"]).copy()
    warr = glb.read(at["WEIGHTS_0"]).copy()
    nodes = g["nodes"]
    skin = g["skins"][0]
    joints = skin["joints"]
    ibm = glb.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype("f8")
    j_idx = {nodes[k]["name"]: i for i, k in enumerate(joints)}
    rest_pos = {nodes[k]["name"]: np.linalg.inv(m)[:3, 3] for k, m in zip(joints, ibm)}

    for side in sides:
        lo_name, ha_name, up_name = f"{side}LowerArm", f"Hand{side[0]}", f"{side}UpperArm"
        if lo_name not in j_idx or ha_name not in j_idx:
            continue
        j_lo, j_ha, j_up = j_idx[lo_name], j_idx[ha_name], j_idx.get(up_name, -1)
        p_lo, p_ha = rest_pos[lo_name], rest_pos[ha_name]
        v_fore = p_ha - p_lo
        len2 = float(v_fore @ v_fore)
        if len2 < 1e-8:
            continue
        s = ((pos - p_lo) @ v_fore) / len2
        proj = p_lo + np.clip(s, -0.05, 1.45)[:, None] * v_fore
        d_perp = np.linalg.norm(pos - proj, axis=1)
        arm_wt = np.zeros(len(pos), dtype="f8")
        for jb in {j_lo, j_ha, j_up} - {-1}:
            arm_wt += np.where(jarr == jb, warr, 0.0).sum(axis=1)
        mask = (s >= blend_start) & (s <= 1.45) & (d_perp <= radius) & (arm_wt >= 0.45)
        if not mask.any():
            continue
        w_hand = smooth(blend_start, blend_end, s[mask]).astype("f4")
        jarr[mask] = [j_lo, j_ha, 0, 0]
        warr[mask, 0] = 1.0 - w_hand
        warr[mask, 1] = w_hand
        warr[mask, 2:] = 0.0

    at["JOINTS_0"] = glb.add(jarr.astype("u2"), "VEC4")
    at["WEIGHTS_0"] = glb.add(warr.astype("f4"), "VEC4")
