"""鑄弦議會石造機構共用工具：議會徽記（開口倒梯形門楣＋兩道平行弦＋橫向封楔，絕不像十字）、
冷灰石材／未乾深灰灰漿／暗鐵的標準色票，以及產生純幾何網格的小工具。"""
import numpy as np

from gear import Gear
from parts import normals
from steps import noise, rgb, smooth

# ── 色票（25 層前嚴禁黃銅、齒輪與元素色）──
STONE_LIGHT = rgb("#6f7175")
STONE_MID = rgb("#56585c")
STONE_DARK = rgb("#3d3f44")
MORTAR_WET = rgb("#2e3034")
IRON_DARK = rgb("#282a2e")
LEAD_DARK = rgb("#36383d")
ROPE_COL = rgb("#635847")


def box_mesh(center, half, turn=None):
    """建立一個硬邊方塊（每面獨立頂點，稜角銳利）。→ (pos, nrm, tris)"""
    cx, cy, cz = center
    hx, hy, hz = half
    corners = np.array(
        [
            [-hx, -hy, -hz],
            [hx, -hy, -hz],
            [hx, hy, -hz],
            [-hx, hy, -hz],
            [-hx, -hy, hz],
            [hx, -hy, hz],
            [hx, hy, hz],
            [-hx, hy, hz],
        ],
        "f8",
    )
    if turn is not None:
        corners = corners @ np.asarray(turn, "f8").T
    corners += np.array([cx, cy, cz])
    quads = [
        (0, 3, 2, 1),  # -Z
        (4, 5, 6, 7),  # +Z
        (0, 1, 5, 4),  # -Y
        (2, 3, 7, 6),  # +Y
        (0, 4, 7, 3),  # -X
        (1, 2, 6, 5),  # +X
    ]
    pos, tris = [], []
    for a, b, c, d in quads:
        base = len(pos)
        pos.extend([corners[a], corners[b], corners[c], corners[d]])
        tris.extend([(base, base + 1, base + 2), (base, base + 2, base + 3)])
    pos = np.asarray(pos, "f8")
    tris = np.asarray(tris, "u4")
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
    """議會徽記：石刻浮雕。
    外框為上寬下窄的開口倒梯形門楣，內部是兩道平行垂直弦線與底部橫向封楔——像被壓住的弦，絕不像十字。"""

    def __init__(self, name, bone, at, size=0.14, depth=0.014, turn=None, color=None, rough=0.86):
        super().__init__(name, bone)
        self.at = np.asarray(at, "f8")
        self.size = size
        self.depth = depth
        self.turn = np.eye(3) if turn is None else np.asarray(turn, "f8")
        self.color = STONE_LIGHT ** 2.2 if color is None else color
        self.rough = rough

    def build(self, glb):
        s = self.size
        d = self.depth * 0.5
        t = s * 0.14
        parts = [
            # 上橫樑（門楣）
            box_mesh((0, s * 0.72, 0), (s * 0.85, t * 0.85, d)),
            # 左斜柱
            box_mesh((-s * 0.62, 0, 0), (t * 0.65, s * 0.72, d), turn=self._rot_z(-0.22)),
            # 右斜柱
            box_mesh((s * 0.62, 0, 0), (t * 0.65, s * 0.72, d), turn=self._rot_z(0.22)),
            # 兩道平行垂直弦線
            box_mesh((-s * 0.22, s * 0.04, d * 0.35), (t * 0.35, s * 0.58, d * 0.8)),
            box_mesh((s * 0.22, s * 0.04, d * 0.35), (t * 0.35, s * 0.58, d * 0.8)),
            # 底部橫向封楔（不與弦線形成十字）
            box_mesh((0, -s * 0.68, d * 0.25), (s * 0.52, t * 0.72, d * 0.9)),
        ]
        pos, nrm, tris = merge_parts(parts)
        pos = pos @ self.turn.T + self.at
        nrm = nrm @ self.turn.T
        uv = np.zeros((len(pos), 2))
        return pos, nrm, uv, tris, flat_pbr(self.color, rough=self.rough, metal=0.0)

    @staticmethod
    def _rot_z(rad):
        c, s = np.cos(rad), np.sin(rad)
        return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


class BlockCluster(Gear):
    """一組石塊／機構零件掛在單一骨頭上（用來做殼板、鉛錘、背後石柄等獨立子網格）。"""

    def __init__(self, name, bone, parts, color, rough=0.88, metal=0.0, double_sided=False):
        super().__init__(name, bone)
        self.parts = parts
        self.color = color
        self.rough = rough
        self.metal = metal
        self.double_sided = double_sided

    def build(self, glb):
        pos, nrm, tris = merge_parts(self.parts)
        mat = flat_pbr(self.color, rough=self.rough, metal=self.metal)
        if self.double_sided:
            mat["doubleSided"] = True
        return pos, nrm, np.zeros((len(pos), 2)), tris, mat


def dressed_stone_noise(p, seed=11):
    """低飽和冷灰鑿石紋理遮罩 0～1。"""
    return 0.55 * noise(p, 14, seed) + 0.3 * noise(p, 38, seed + 1) + 0.15 * smooth(0.45, 0.55, noise(p, 8, seed + 2))
