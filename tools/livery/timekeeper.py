"""計時者：第 18～22 層議會派來封死坑道的石造執行者。
瘦長、僵直、精準；外覆嚴肅建築石雕立柱長袍裙、高領護頸與脛甲（完全消除裸體人偶感），
胸口有停住的報時鉛錘機構（無黃銅、無齒輪），背後有八角倒角上發條石柄，
手持長柄石夯（非劍非鐮）。第三階段剝落平滑曲面石殼板（Shell0..Shell7），鉛錘掉落。
用法：python3 tools/livery/timekeeper.py <slim-male-base-mesh.glb> <battered-sledgehammer.glb> assets/models/boss_timekeeper.glb [tk_handle_track.json]"""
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
from parts import normals, shell, tube
from riser import Riser
from stance import Clip, Pose, Rig, Stand, Stride, haft, perform, turn, walking
from steps import noise, rgb, smooth
from swell import Bend, Dye, Fade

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
    # 手指以下加寬哨兵列，避免下半身／大腿被誤綁到手骨（消除右手下方尖刺拉絲）
    armpit=(
        (0.80, 0.58),
        (0.88, 0.37),
        (0.96, 0.34),
        (1.03, 0.31),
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
    smooth(0.04, 0.01, abs(Y(p) - 1.15)),
    smooth(0.035, 0.01, abs(Y(p) - 0.52)) * smooth(0.20, 0.15, abs(X(p))),
    smooth(0.035, 0.01, abs(Y(p) - 1.28)) * BODY.arms(p),
    smooth(0.035, 0.01, abs(Y(p) - 1.56)) * BODY.arms(p),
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
    """削平頭臉與胸腔凹槽，撫平人體曲線並刻出冷硬石像質感。"""

    def apply(self, riser):
        p = riser.pos
        r = riser.rest
        cavity = (
            smooth(1.24, 1.28, Y(r))
            * smooth(1.56, 1.52, Y(r))
            * smooth(0.088, 0.058, abs(X(r)))
            * smooth(0.04, 0.10, Z(r))
        )
        p[:, 2] -= cavity * 0.115
        face = (
            smooth(1.74, 1.79, Y(r))
            * smooth(1.94, 1.89, Y(r))
            * smooth(0.09, 0.05, abs(X(r)))
            * smooth(0.03, 0.08, Z(r))
        )
        p[:, 2] = p[:, 2] * (1 - face * 0.72) + 0.082 * (face * 0.72)
        sh = smooth(1.50, 1.57, Y(r)) * smooth(1.66, 1.60, Y(r)) * smooth(0.09, 0.18, abs(X(r)))
        p[:, 1] += sh * 0.025
        waist = smooth(1.06, 1.18, Y(r)) * smooth(1.32, 1.20, Y(r)) * (1 - BODY.arms(r))
        p[:, 0] *= 1 - waist * 0.14
        p[:, 2] *= 1 - waist * 0.10
        # 撫平臀溝與腹股溝，再由石雕護裙徹底遮覆
        tunic = smooth(0.74, 0.86, Y(r)) * smooth(1.16, 1.04, Y(r)) * (1 - BODY.arms(r))
        p[:, 2] += smooth(0.0, -0.05, Z(r)) * tunic * 0.055
        groin = smooth(0.76, 0.86, Y(r)) * smooth(1.06, 0.96, Y(r)) * smooth(0.15, 0.04, abs(X(r)))
        p[:, 2] = p[:, 2] * (1 - groin * 0.45) + np.sign(p[:, 2]) * 0.105 * (groin * 0.45)

        key, weld = np.unique((r * 2e4).round().astype("i8"), axis=0, return_inverse=True)
        out = np.zeros((len(key), 3))
        np.add.at(out, weld.ravel(), riser.nrm)
        out = (out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6))[weld.ravel()]
        chisel = (noise(r, 18, 31) - 0.5) * 0.007 + (noise(r, 42, 32) - 0.5) * 0.003
        seam = smooth(0.012, 0.0, np.abs(((Y(r) * 4.5) % 1.0) - 0.5)) * 0.008
        p += out * (chisel - seam)[:, None]
        a, b, c = (p[riser.tris[:, i]] for i in range(3))
        flat, fresh = np.cross(b - a, c - a), np.zeros((len(key), 3))
        for i in range(3):
            np.add.at(fresh, weld.ravel()[riser.tris[:, i]], flat)
        fresh = (fresh / np.maximum(np.linalg.norm(fresh, axis=1, keepdims=True), 1e-9))[weld.ravel()]
        riser.nrm = fresh
        riser.pos = p


class FlattenStoneNormal(Bend):
    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][0]
        if "normalTexture" not in mat:
            return
        tex = glb.json["textures"][mat["normalTexture"]["index"]]
        src = tex["source"]
        img = np.asarray(Image.open(io.BytesIO(glb.image(src))).convert("RGB"), "f4")
        flat = np.array([128.0, 128.0, 255.0], "f4")
        out = flat + (img - flat) * 0.25
        buf = io.BytesIO()
        Image.fromarray(out.clip(0, 255).astype("u1")).save(buf, "JPEG", quality=90)
        glb.set_image(src, buf.getvalue())


class StoneSurface(Bend):
    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][0]
        pbr = mat["pbrMetallicRoughness"]
        pbr["metallicFactor"] = 0.0
        pbr["roughnessFactor"] = 1.0
        c_idx = glb.json["textures"][pbr["baseColorTexture"]["index"]]["source"]
        img = np.asarray(Image.open(io.BytesIO(glb.image(c_idx))).convert("RGB"), "f4") / 255
        at, used = riser.origin(img.shape[0])
        g = dressed_stone_noise(at, seed=17)
        tone = STONE_DARK * 1.15 * (0.86 + 0.28 * g[:, None])
        hseam = smooth(0.03, 0.004, np.abs(((Y(at) * 4.5) % 1.0) - 0.5)) * 0.35
        tone = tone * (1 - hseam[:, None]) + MORTAR_WET * hseam[:, None]
        dark = np.clip(np.maximum(CHEST_BOX(at) * 0.92, JOINTS_DARK(at) * 0.62), 0, 1)
        tone = tone * (1 - dark[:, None]) + (MORTAR_WET * 0.65) * dark[:, None]
        eye = EYES_RECESS(at) * smooth(0.015, 0.004, abs(Y(at) - 1.855))
        tone = tone * (1 - eye[:, None] * 0.85) + IRON_DARK * (eye[:, None] * 0.85)
        dust = smooth(0.55, 1.0, noise(at, 9, 23)) * smooth(1.40, 1.88, Y(at)) * 0.25
        tone = tone * (1 - dust[:, None]) + STONE_MID * dust[:, None]
        out = np.full_like(img, STONE_DARK)
        out[used] = tone
        buf = io.BytesIO()
        Image.fromarray((np.clip(out, 0, 1) * 255).astype("u1")).save(buf, "JPEG", quality=92)
        glb.set_image(c_idx, buf.getvalue())
        if "metallicRoughnessTexture" in pbr:
            r_idx = glb.json["textures"][pbr["metallicRoughnessTexture"]["index"]]["source"]
            orm = np.asarray(Image.open(io.BytesIO(glb.image(r_idx))).convert("RGB"), "f4") / 255
            o_out = orm.copy()
            o_out[used, 0] = 0.85 - dark * 0.35
            o_out[used, 1] = np.clip(0.88 + 0.09 * g, 0.84, 0.97)
            o_out[used, 2] = 0.0
            buf2 = io.BytesIO()
            Image.fromarray((np.clip(o_out, 0, 1) * 255).astype("u1")).save(buf2, "JPEG", quality=90)
            glb.set_image(r_idx, buf2.getvalue())


def fix_hand_spikes(riser):
    """確保手指低點完全歸屬 HandL/HandR，並消除 HandR 握柄下方的極端拉絲尖刺。"""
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
        hand_mask = (Y(pos) < 0.96) & (Y(pos) > 0.78) & (s * X(pos) > 0.34)
        jarr[hand_mask] = [j_idx[f"Hand{side[0]}"], 0, 0, 0]
        warr[hand_mask] = [1.0, 0.0, 0.0, 0.0]
        # 右／左手腕上方略收斂權重
        wrist_mask = (Y(pos) >= 0.96) & (Y(pos) < 1.04) & (s * X(pos) > 0.33)
        jarr[wrist_mask] = [j_idx[f"{side}LowerArm"], j_idx[f"Hand{side[0]}"], 0, 0]
        warr[wrist_mask] = [0.5, 0.5, 0.0, 0.0]
    at["JOINTS_0"] = glb.add(jarr.astype("u2"), "VEC4")
    at["WEIGHTS_0"] = glb.add(warr.astype("f4"), "VEC4")


BENDS = [
    ChiselPlanes(),
    *BODY.fist(0.895, 0.425, (0.435, 0.88), 38),
    FlattenStoneNormal(),
    Fade(ALL, 0.05, rgb("#6b6d72"), rough=0.92),
    Dye(ALL, STONE_DARK * 1.15, keep=0.06, rough=0.92, gain=0.95),
    StoneSurface(),
]


# ── 外殼骨頭（第三階段剝落）──
SHELL_BONES = [
    ("Shell0", "Chest", (0.0, 1.38, 0.08)),
    ("Shell1", "Chest", (0.11, 1.44, 0.12)),
    ("Shell2", "Chest", (-0.11, 1.44, 0.12)),
    ("Shell3", "Head", (0.0, 1.86, 0.10)),
    ("Shell4", "LeftUpperArm", (0.21, 1.56, 0.0)),
    ("Shell5", "RightUpperArm", (-0.21, 1.56, 0.0)),
    ("Shell6", "LeftLowerArm", (0.31, 1.24, 0.01)),
    ("Shell7", "RightLowerArm", (-0.31, 1.24, 0.01)),
]

HANDLE_LOCAL = np.array([0.0, 1.41, -0.22], "f8")


# ── 參數化平滑倒角曲面／建築石甲產生器（零浮空方塊、零鋸齒毛刺）──
def lathe_mesh(center, axis, profile, sides=8):
    """沿 axis 旋轉 profile=[(along, radius), ...] 產生規整倒角柱／法蘭盤。"""
    c = np.asarray(center, "f8")
    ax = np.asarray(axis, "f8")
    ax /= np.linalg.norm(ax)
    ref = np.array([0, 1, 0], "f8") if abs(ax[1]) < 0.9 else np.array([1, 0, 0], "f8")
    u = np.cross(ax, ref)
    u /= np.linalg.norm(u)
    v = np.cross(ax, u)
    ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)[:, None]
    rows = [c + ax * along + (np.cos(ang) * u + np.sin(ang) * v) * max(r, 1e-4) for along, r in profile]
    pos, tris = shell(rows, close=True)
    nrm = normals(pos, tris)
    mid = c + ax * np.mean([a for a, _ in profile])
    if ((pos - mid) * nrm).sum() < 0:
        tris, nrm = tris[:, ::-1], -nrm
    return pos, nrm, tris


def curved_armor_plate(center, rx, rz, y0, y1, ang0, ang1, thick=0.018, nu=12, nv=5):
    """規整平滑的弧形倒角石甲片（外凸圓弧＋倒角邊緣，貼合身體無鋸齒）。"""
    cx, _, cz = center
    us = np.linspace(ang0, ang1, nu)
    vs = np.linspace(0.0, 1.0, nv)
    # 建一圈外殼與一圈內殼
    ring_pts = []
    for t in vs:
        y = y0 + (y1 - y0) * t
        bevel_y = np.sin(np.pi * np.clip(t, 0.0, 1.0)) ** 0.35
        row_out = []
        row_in = []
        for k, a in enumerate(us):
            bt = k / (nu - 1)
            bevel_u = np.sin(np.pi * np.clip(bt, 0.0, 1.0)) ** 0.35
            off = thick * bevel_y * bevel_u
            nx, nz = np.sin(a), np.cos(a)
            row_out.append([cx + nx * (rx + off), y, cz + nz * (rz + off)])
            row_in.append([cx + nx * rx, y, cz + nz * rz])
        ring_pts.append(row_out + row_in[::-1])
    rows = [np.asarray(r, "f8") for r in ring_pts]
    pos, tris = shell(rows, close=True)
    # 上下端封蓋
    n = len(rows[0])
    extra = []
    for base in (0, (nv - 1) * n):
        for i in range(nu - 1):
            a, b = base + i, base + i + 1
            c, d = base + (n - 1 - i), base + (n - 2 - i)
            if base == 0:
                extra.extend([(a, c, b), (b, c, d)])
            else:
                extra.extend([(a, b, c), (b, d, c)])
    tris = np.concatenate([tris, np.asarray(extra, "u4")], axis=0)
    nrm = normals(pos, tris)
    mid = pos.mean(0)
    if ((pos - mid) * nrm).sum() < 0:
        tris, nrm = tris[:, ::-1], -nrm
    return pos, nrm, tris


def stone_tabard(z_face, y_top, y_bot, w_top, w_bot, thick=0.022, sign=1.0, curve=0.03):
    """硬朗建築風石雕垂片（自腰際垂至膝下，徹底包覆臀部／胯下／大腿）。"""
    rows = []
    vs = np.linspace(0, 1, 5)
    for t in vs:
        y = y_top + (y_bot - y_top) * t
        w = w_top + (w_bot - w_top) * t
        z = z_face + sign * (0.015 * t + curve * np.sin(np.pi * t * 0.5))
        # 八角扁截面（有倒角）
        hw = w * 0.5
        ht = thick * 0.5
        cham = min(ht * 0.5, 0.008)
        rows.append(np.array([
            [-hw + cham, y, z + ht],
            [hw - cham, y, z + ht],
            [hw, y, z + ht - cham],
            [hw, y, z - ht + cham],
            [hw - cham, y, z - ht],
            [-hw + cham, y, z - ht],
            [-hw, y, z - ht + cham],
            [-hw, y, z + ht - cham],
        ], "f8"))
    pos, tris = shell(rows, close=True)
    # 頂底封蓋
    n = 8
    caps = []
    for base, rev in ((0, True), ((len(rows) - 1) * n, False)):
        for i in range(1, n - 1):
            caps.append((base, base + i + 1, base + i) if rev else (base, base + i, base + i + 1))
    tris = np.concatenate([tris, np.asarray(caps, "u4")], axis=0)
    nrm = normals(pos, tris)
    mid = pos.mean(0)
    if ((pos - mid) * nrm).sum() < 0:
        tris, nrm = tris[:, ::-1], -nrm
    return pos, nrm, tris


class StoneTamper(Gear):
    """長柄石夯：借用 battered-sledgehammer.glb（stride-aware 讀取），SVD 對齊 +Z。"""

    def __init__(self, name, bone, path, grip):
        super().__init__(name, bone)
        self.path = path
        self.grip = np.asarray(grip, "f8")

    def build(self, glb):
        src = Glb(self.path)
        g = src.json
        prim = g["meshes"][0]["primitives"][0]
        at = prim["attributes"]
        raw_pos = read_accessor_strided(src, at["POSITION"]).astype("f8")
        raw_nrm = read_accessor_strided(src, at["NORMAL"]).astype("f8")
        centered = raw_pos - raw_pos.mean(0)
        _, _, vt = np.linalg.svd(centered, full_matrices=False)
        shaft_axis, head_axis = vt[0], vt[1]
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
        scale = 1.24 / max(pos[:, 2].max() - pos[:, 2].min(), 1e-6)
        pos *= scale
        z_mid = (pos[:, 2].min() + pos[:, 2].max()) * 0.5
        pos[:, 2] -= z_mid - 0.14
        head_mask = smooth(0.32, 0.52, pos[:, 2])[:, None]
        pos[:, 0] *= 1.0 + 0.28 * head_mask[:, 0]
        pos[:, 1] *= 1.0 + 0.15 * head_mask[:, 0]
        pos += self.grip
        tris = read_accessor_strided(src, prim["indices"]).reshape(-1, 3)
        mat = {
            "pbrMetallicRoughness": {
                "baseColorFactor": [*map(float, STONE_LIGHT ** 2.2), 1.0],
                "roughnessFactor": 0.88,
                "metallicFactor": 0.08,
            }
        }
        return pos, nrm, np.zeros((len(pos), 2)), tris, mat


def build_plumb_bob():
    line = np.array([[0.0, 1.54, 0.085], [0.0, 1.46, 0.085], [0.0, 1.385, 0.085]])
    rpos, rnrm, rtris, _ = tube(line, 0.008, sides=8)
    # 規整八角錐柱鉛錘
    prof = [(0.0, 0.002), (0.028, 0.028), (0.072, 0.028), (0.084, 0.012), (0.088, 0.002)]
    bpos, bnrm, btris = lathe_mesh((0.0, 1.298, 0.085), (0, 1, 0), prof, sides=8)
    return [(rpos, rnrm, rtris), (bpos, bnrm, btris)]


def build_chest_frame():
    return [
        box_mesh((0.0, 1.56, 0.095), (0.092, 0.016, 0.024)),
        box_mesh((0.0, 1.255, 0.095), (0.092, 0.016, 0.024)),
        box_mesh((-0.076, 1.41, 0.088), (0.013, 0.148, 0.020)),
        box_mesh((0.076, 1.41, 0.088), (0.013, 0.148, 0.020)),
        box_mesh((0.0, 1.45, 0.098), (0.056, 0.009, 0.009), turn=turn(0, 0, 22)),
    ]


def build_back_handle():
    """八角倒角一體化上發條石柄＋底座法蘭盤（無積木穿插鋸齒）。"""
    hx, hy, hz = HANDLE_LOCAL
    # 底座石法蘭盤（平滑貼合背脊）
    flange = lathe_mesh(
        (hx, hy, hz + 0.135),
        (0, 0, -1),
        [(0.0, 0.085), (0.018, 0.082), (0.036, 0.058), (0.052, 0.026)],
        sides=8,
    )
    # 圓柱石軸
    axle = lathe_mesh(
        (hx, hy, hz + 0.095),
        (0, 0, -1),
        [(0.0, 0.024), (0.115, 0.022), (0.125, 0.002)],
        sides=10,
    )
    # 八角倒角 T 字橫柄
    bar = lathe_mesh(
        (hx - 0.135, hy, hz - 0.018),
        (1, 0, 0),
        [(0.0, 0.002), (0.012, 0.038), (0.032, 0.038), (0.040, 0.024), (0.230, 0.024), (0.238, 0.038), (0.258, 0.038), (0.270, 0.002)],
        sides=8,
    )
    return [flange, axle, bar]


def gear(hammer_src):
    grip_r = BODY.mirror(BODY.grip, -1)
    # ── 嚴肅建築風石雕長護裙／高領／脛甲（完全包覆裸體曲線）──
    tabard_f = stone_tabard(0.112, 1.07, 0.44, 0.24, 0.17, thick=0.026, sign=1.0, curve=0.025)
    tabard_b = stone_tabard(-0.112, 1.07, 0.42, 0.25, 0.18, thick=0.028, sign=-1.0, curve=0.028)
    # 腰封石帶（連接前後垂片與兩側裙甲）
    belt = curved_armor_plate((0.0, 0.0, 0.0), 0.155, 0.122, 1.01, 1.11, -np.pi, np.pi, thick=0.022, nu=18, nv=4)
    # 左右腿側建築石裙片（Tassets）
    tasset_l = curved_armor_plate((0.085, 0.0, 0.0), 0.095, 0.118, 0.56, 1.03, 0.20, np.pi - 0.20, thick=0.022, nu=10, nv=4)
    tasset_r = curved_armor_plate((-0.085, 0.0, 0.0), 0.095, 0.118, 0.56, 1.03, -np.pi + 0.20, -0.20, thick=0.022, nu=10, nv=4)
    # 高領石雕護頸（Gorget）
    gorget = curved_armor_plate((0.0, 0.0, -0.015), 0.105, 0.105, 1.59, 1.71, -np.pi, np.pi, thick=0.020, nu=16, nv=3)
    # 雙腿脛甲（Greaves）
    greave_l = curved_armor_plate((0.108, 0.0, -0.032), 0.068, 0.082, 0.16, 0.52, -0.85, 2.25, thick=0.018, nu=10, nv=3)
    greave_r = curved_armor_plate((-0.108, 0.0, -0.032), 0.068, 0.082, 0.16, 0.52, -2.25, 0.85, thick=0.018, nu=10, nv=3)

    # ── 第三階段剝落件：平滑規整的曲面石殼板（零狗啃鋸齒）──
    sh_chest_l = curved_armor_plate((0.0, 0.0, -0.005), 0.148, 0.125, 1.24, 1.56, 0.55, 1.65, thick=0.022, nu=10, nv=4)
    sh_chest_r = curved_armor_plate((0.0, 0.0, -0.005), 0.148, 0.125, 1.24, 1.56, -1.65, -0.55, thick=0.022, nu=10, nv=4)
    sh_mask = curved_armor_plate((0.0, 0.0, 0.008), 0.082, 0.095, 1.79, 1.94, -0.85, 0.85, thick=0.020, nu=10, nv=4)
    sh_paul_l = curved_armor_plate((0.20, 0.0, -0.035), 0.082, 0.095, 1.48, 1.64, -0.25, np.pi + 0.25, thick=0.024, nu=10, nv=4)
    sh_paul_r = curved_armor_plate((-0.20, 0.0, -0.035), 0.082, 0.095, 1.48, 1.64, -np.pi - 0.25, 0.25, thick=0.024, nu=10, nv=4)
    sh_arm_l = curved_armor_plate((0.33, 0.0, -0.020), 0.056, 0.056, 1.12, 1.32, 0.0, np.pi * 1.4, thick=0.018, nu=9, nv=3)
    sh_arm_r = curved_armor_plate((-0.33, 0.0, -0.020), 0.056, 0.056, 1.12, 1.32, -np.pi * 1.4, 0.0, thick=0.018, nu=9, nv=3)

    return [
        StoneTamper("tamper", "HandR", hammer_src, grip_r),
        BlockCluster("chest_frame", "Chest", build_chest_frame(), IRON_DARK ** 2.2, rough=0.65, metal=0.35),
        BlockCluster("back_handle", "Chest", build_back_handle(), STONE_LIGHT ** 2.2, rough=0.88, metal=0.0),
        CouncilEmblem("emblem_chest", "Chest", (0.0, 1.60, 0.122), size=0.048, depth=0.010),
        # 常駐石雕護衣（包覆腰臀大腿頸脛）
        BlockCluster("robe_belt", "Hips", [belt, tabard_f, tabard_b], STONE_MID ** 2.2, rough=0.92, double_sided=True),
        BlockCluster("tasset_l", "LeftUpperLeg", [tasset_l], STONE_LIGHT ** 2.2, rough=0.92, double_sided=True),
        BlockCluster("tasset_r", "RightUpperLeg", [tasset_r], STONE_LIGHT ** 2.2, rough=0.92, double_sided=True),
        BlockCluster("gorget", "Chest", [gorget], STONE_LIGHT ** 2.2, rough=0.90, double_sided=True),
        BlockCluster("greave_l", "LeftLowerLeg", [greave_l], STONE_MID ** 2.2, rough=0.91, double_sided=True),
        BlockCluster("greave_r", "RightLowerLeg", [greave_r], STONE_MID ** 2.2, rough=0.91, double_sided=True),
        # 第三階段剝落件（平滑倒角石殼＋鉛錘）
        BlockCluster("plumb_bob", "Shell0", build_plumb_bob(), LEAD_DARK ** 2.2, rough=0.60, metal=0.35),
        BlockCluster("shell_chest_l", "Shell1", [sh_chest_l], STONE_LIGHT ** 2.2, rough=0.91, double_sided=True),
        BlockCluster("shell_chest_r", "Shell2", [sh_chest_r], STONE_LIGHT ** 2.2, rough=0.91, double_sided=True),
        BlockCluster("shell_mask", "Shell3", [sh_mask], STONE_LIGHT ** 2.2, rough=0.91, double_sided=True),
        BlockCluster("shell_sh_l", "Shell4", [sh_paul_l], STONE_LIGHT ** 2.2, rough=0.91, double_sided=True),
        BlockCluster("shell_sh_r", "Shell5", [sh_paul_r], STONE_LIGHT ** 2.2, rough=0.91, double_sided=True),
        BlockCluster("shell_arm_l", "Shell6", [sh_arm_l], STONE_DARK ** 2.2, rough=0.91, double_sided=True),
        BlockCluster("shell_arm_r", "Shell7", [sh_arm_r], STONE_DARK ** 2.2, rough=0.91, double_sided=True),
    ]


# ── 動作 ──
FEET = {
    "Left": Stand((0.13, 0.14, 0.04), (0.15, 0, 1), (0, 6, 0)),
    "Right": Stand((-0.13, 0.14, -0.04), (-0.15, 0, 1), (0, -6, 0)),
}
OUT_R, OUT_L = (-0.68, 1.22, -0.18), (0.68, 1.22, -0.18)


def pose(hips, spine, chest, head, right, way, span=0.28, er=OUT_R, el=OUT_L, **legs):
    trunk = {
        "Hips": spine,
        "Spine": spine,
        "Chest": chest,
        "Neck": tuple(v * 0.35 for v in head),
        "Head": tuple(v * 0.65 for v in head),
    }
    return Pose(trunk, haft(right, er, way, span, el), hips, {**FEET, **{k: Stand(*v) for k, v in legs.items()}})


IDLE = pose((0, -0.01, 0), (1, 0, 0), (2, 0, 0), (2, 0, 0), (-0.18, 1.06, 0.25), (0.04, 0.84, 0.54), 0.28)
TICK = pose((0, -0.016, 0.0), (1, 0, 0), (3, 0, 0), (1, 0, 0), (-0.18, 1.05, 0.26), (0.04, 0.85, 0.52), 0.28)

RAGE_A = pose((0, -0.05, 0.02), (6, -5, 4), (10, -4, -3), (8, 8, -5), (-0.22, 0.98, 0.28), (-0.10, 0.78, 0.62), 0.28)
RAGE_B = pose((0.02, -0.07, 0.04), (10, 4, -4), (12, 6, 4), (-4, -10, 6), (-0.18, 0.95, 0.31), (0.08, 0.76, 0.64), 0.28)
RAGE_C = pose((-0.02, -0.04, 0.01), (7, -2, 2), (9, -6, -4), (12, 4, -4), (-0.23, 1.01, 0.24), (-0.06, 0.80, 0.59), 0.28)

# 預設砸擊
WIND_DEF = pose((0, -0.02, -0.08), (-6, 0, 0), (-12, 0, 0), (14, 0, 0), (-0.08, 1.72, 0.02), (0.0, 0.52, -0.85), 0.26, (-0.65, 1.65, 0.2), (0.65, 1.65, 0.2))
HIT_DEF = pose((0, -0.24, 0.16), (18, 0, 0), (22, 0, 0), (-20, 0, 0), (-0.06, 0.82, 0.62), (0.0, -0.28, 0.96), 0.26, (-0.6, 1.0, 0.4), (0.6, 1.0, 0.4))

# Toll（夯地報時）：直豎舉高再筆直頓地
WIND_TOLL = pose((0, 0.02, -0.02), (-4, 0, 0), (-6, 0, 0), (6, 0, 0), (-0.12, 1.62, 0.26), (0.0, 0.98, 0.18), 0.28, (-0.62, 1.55, 0.15), (0.62, 1.55, 0.15))
HIT_TOLL = pose((0, -0.22, 0.04), (14, 0, 0), (16, 0, 0), (-10, 0, 0), (-0.10, 0.92, 0.36), (0.0, -0.96, 0.28), 0.26, (-0.62, 1.15, 0.1), (0.62, 1.15, 0.1))

# Fall（招式：極端高舉蓄勢 → 單膝弓步重砸地面，剪影與預設截然不同）
WIND_FALL = pose(
    (0, 0.12, -0.14), (-14, -8, 0), (-18, -8, 0), (20, 8, 0),
    (-0.22, 1.88, -0.06), (-0.08, 0.88, -0.46), 0.22,
    (-0.68, 1.78, 0.15), (0.65, 1.72, 0.18),
    Left=((0.14, 0.16, 0.18), (0.15, 0, 1), (-8, 6, 0)),
)
HIT_FALL = pose(
    (0, -0.38, 0.28), (28, 4, 0), (30, 4, 0), (-30, -4, 0),
    (-0.08, 0.62, 0.72), (0.0, -0.52, 0.85), 0.22,
    (-0.58, 0.86, 0.48), (0.58, 0.86, 0.48),
    Left=((0.14, 0.14, 0.34), (0.15, 0, 1), (0, 6, 0)),
    Right=((-0.14, 0.14, -0.24), (-0.15, 0, 1), (35, -6, 0)),
)

# Sweep（長柄橫掃）：右後拉滿 → 左前橫掃
WIND_SWEEP = pose((0, -0.06, -0.04), (2, -18, 0), (2, -26, 0), (2, 34, 0), (-0.36, 1.16, 0.02), (-0.72, 0.24, -0.65), 0.28, (-0.72, 1.2, -0.3), (0.35, 1.15, 0.4))
PASS_SWEEP = pose((0, -0.10, 0.08), (6, 0, 0), (6, 0, 0), (-4, 0, 0), (-0.08, 1.00, 0.56), (-0.15, -0.05, 0.98), 0.28, (-0.68, 1.15, 0.1), (0.68, 1.15, 0.1))
HIT_SWEEP = pose((0, -0.10, 0.10), (6, 18, 0), (6, 26, 0), (-4, -32, 0), (0.30, 1.04, 0.52), (0.82, 0.0, 0.57), 0.28, (-0.45, 1.18, 0.45), (0.72, 1.1, -0.25))

# Seal（往前推出一堵牆）：石夯橫舉拉回胸側蓄力（雙肘大張）→ 雙臂完全前推封牆
WIND_SEAL = pose(
    (0, -0.08, -0.14), (-4, -12, 0), (-4, -14, 0), (4, 18, 0),
    (-0.34, 1.24, 0.06), (0.58, 0.22, 0.78), 0.28,
    (-0.78, 1.28, -0.18), (0.56, 1.18, 0.04),
)
HIT_SEAL = pose(
    (0, -0.14, 0.26), (18, 0, 0), (20, 0, 0), (-20, 0, 0),
    (-0.18, 1.14, 0.64), (0.48, 0.14, 0.86), 0.28,
    (-0.68, 1.20, 0.22), (0.60, 1.16, 0.22),
)

FLINCH = pose((0, -0.05, -0.08), (-5, 6, 2), (-8, 8, 3), (-4, -10, 3), (-0.24, 1.12, 0.20), (0.04, 0.88, 0.46), 0.28)
KNEEL = pose(
    (0, -0.44, 0.04), (16, 0, 0), (18, 0, 0), (14, 0, 0),
    (-0.18, 0.72, 0.36), (0.06, 0.75, 0.66), 0.28,
    Left=((0.14, 0.14, 0.16), (0.15, 0, 1), (0, 6, 0)),
    Right=((-0.14, 0.14, -0.26), (-0.15, 0, 0.8), (65, -6, 0)),
)
DOWN = pose(
    (0, -0.62, 0.12), (46, 0, 0), (36, 0, 0), (10, 0, 0),
    (-0.22, 0.46, 0.52), (0.16, 0.22, 0.96), 0.28,
    (-0.62, 0.68, 0.20), (0.62, 0.68, 0.20),
    Left=((0.16, 0.14, -0.18), (0.15, -0.4, 1), (75, 6, 0)),
    Right=((-0.16, 0.14, -0.22), (-0.15, -0.4, 1), (75, -6, 0)),
)
# 假倒下中段的微弱停擺顫動（頭肩微微一震，首尾仍完全貼合 DOWN）
FEIGN_TWITCH = pose(
    (0, -0.61, 0.12), (44, 2, 1), (34, 2, -1), (14, -3, 2),
    (-0.22, 0.47, 0.52), (0.16, 0.24, 0.95), 0.28,
    (-0.62, 0.68, 0.20), (0.62, 0.68, 0.20),
    Left=((0.16, 0.14, -0.18), (0.15, -0.4, 1), (75, 6, 0)),
    Right=((-0.16, 0.14, -0.22), (-0.15, -0.4, 1), (75, -6, 0)),
)

# Wound（被轉緊發條，五格頓挫站起，3.0 秒）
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
    (-0.25, 0.88, 0.34), (-0.12, 0.86, 0.50), 0.28,
    Left=((0.14, 0.14, 0.06), (0.15, 0, 1), (6, 6, 0)),
    Right=((-0.14, 0.14, -0.06), (-0.15, 0, 1), (10, -6, 0)),
)
RISE_4 = pose(
    (-0.02, -0.10, 0.02), (10, 5, -3), (12, 5, 4), (2, -8, 5),
    (-0.22, 0.96, 0.28), (0.04, 0.84, 0.54), 0.28,
)


def raising(name, top):
    return Clip(name, (0, IDLE), (0.033, IDLE), (0.45, top), (0.733, top))


def striking(name, top, hit, *way, heavy=False):
    # 重招（Toll／Fall）蓄力停頓至 0.15s 再於 0.15→0.267s 末瞬加速砸下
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
    riser = Riser(glb, BODY.joints(), BODY.regions(), BENDS)
    riser.rise("timekeeper")
    fix_hand_spikes(riser)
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
