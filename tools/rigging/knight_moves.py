"""騎士動作表與烘焙。時間單位為秒；接觸點（contact）要與 h5-boss-cinematics.ts 的 MOVES 表一致。

關鍵格：(秒, 緩動, 姿勢)。緩動描述「到達這一格」的方式：io 平滑、in 加速、out 減速、lin 等速。
姿勢採角色座標：-Y 正面、-X 右手邊。blade 為劍尖方向，back 為手腕所在側。
"""
import math

import bpy
from mathutils import Matrix, Quaternion, Vector

EASE = {
    "lin": lambda k: k,
    "io": lambda k: k * k * (3 - 2 * k),
    "in": lambda k: k * k * k * 0.6 + k * 0.4,
    "out": lambda k: 1 - (1 - k) ** 3,
}


def P(base=None, **kw):
    return {**(base or {}), **kw}


REST = P()
# ── 起手式（玩家看到的是背面：劍一定要露出披風外）──
STEADY = P(hips=(0, 0.02, -0.1), hrot=(4, 0, -22), spine=(4, 0, -8), chest=(4, 0, -12), head=(-6, 0, 38),
           hand=(-0.34, -0.2, 1.1), blade=(-0.86, 0.4, -0.3), back=(0.3, 0.6, 0.6), footL=(0.03, -0.24, 0, 0), footR=(-0.1, 0.2, 0, -35))
POWER = P(hips=(0, 0.04, -0.06), hrot=(0, 0, -16), spine=(-3, 0, -8), chest=(-5, 0, -10), head=(0, 0, 30),
          hand=(-0.27, -0.2, 1.56), blade=(-0.42, 0.62, 0.72), back=(0.5, 0.7, 0), footL=(0.03, -0.22, 0, 0), footR=(-0.1, 0.18, 0, -35))
SMASH = P(hips=(0, 0.02, -0.2), hrot=(10, 0, 30), spine=(6, 0, 14), chest=(8, 0, 18), head=(-12, 0, -52),
          hand=(0.33, -0.12, 0.98), blade=(0.78, 0.62, -0.1), back=(-0.4, 0.5, 0.6), footL=(0.1, 0.22, 0, 30), footR=(-0.05, -0.24, 0, 0))
# 旋身碎擊的架勢：劍尖拖在右後方，胸口朝 +x（選單鏡頭那一側），不拿背影對著玩家
DRAG = P(hips=(0, 0.05, -0.22), hrot=(12, 0, -28), spine=(6, 0, -10), chest=(4, 0, -16), head=(-16, 0, 48), hand=(-0.4, 0.0, 0.98), blade=(-0.55, 0.8, -0.2), back=(0.3, 0.6, 0.6), footL=(0.05, -0.28, 0, 0), footR=(-0.1, 0.28, 0, -35))
GUARD = P(hips=(0, 0.02, -0.09), hrot=(0, 0, -26), spine=(2, 0, -6), chest=(2, 0, -10), head=(0, 0, 36),
          hand=(-0.24, -0.4, 1.4), blade=(-0.2, 0.08, 1), back=(0, 1, 0), footL=(0.05, -0.2, 0, 0), footR=(-0.1, 0.14, 0, -30))
RALLY = P(hips=(0, 0, -0.02), hrot=(0, 0, -8), spine=(-5, 0, -4), chest=(-8, 0, -4), head=(-14, 0, 10),
          hand=(-0.24, -0.3, 1.72), blade=(-0.3, 0.1, 1), back=(0, 1, 0), footL=(0.05, -0.1, 0, 0), footR=(-0.06, 0.08, 0, -20))
DEFEND = P(hips=(0, 0.06, -0.12), hrot=(4, 0, -20), spine=(3, 0, -6), chest=(4, 0, -6), head=(-6, 0, 28),
           hand=(-0.3, -0.36, 1.42), blade=(0.74, -0.1, 0.62), back=(0, 1, 0.1), footL=(0.04, -0.24, 0, 0), footR=(-0.1, 0.2, 0, -35))


def breathe(p, amp=1.0, length=2.0):
    """起手式循環：重心起伏、劍尖微晃"""
    hx, hy, hz = p.get("hips", (0, 0, 0))
    a, b, c = p.get("chest", (0, 0, 0))
    u, v, w = p.get("hand", (0, -0.42, 1.34))
    up = P(p, hips=(hx, hy, hz - 0.018 * amp), chest=(a + 2.2 * amp, b, c + 1.5 * amp), hand=(u, v, w - 0.022 * amp), cape=(6 * amp, 3 * amp))
    return [(0, "io", p), (length / 2, "io", up), (length, "io", p)]


CLIPS = {
    "Idle": breathe(REST, 0.0, 1.6),
    "ReadySteady": breathe(STEADY),
    "ReadyPower": breathe(POWER),
    "ReadySmash": breathe(DRAG, 1.2),
    "ReadyGuard": breathe(GUARD),
    "ReadyRally": breathe(RALLY),
    "ReadyDefend": breathe(DEFEND, 1.0, 1.4),
    # 疾風連斬：右下起，橫掃，再反手拉回
    "Slash": [
        (0, "io", STEADY),
        (0.24, "out", P(STEADY, hips=(-0.02, 0.05, -0.16), hrot=(6, 0, -34), chest=(4, 0, -26), spine=(4, 0, -16), head=(-6, 0, 62), hand=(-0.4, -0.02, 1.22), blade=(-0.5, 0.85, 0.05), cape=(10, -14))),
        (0.31, "in", P(STEADY, hips=(0, -0.06, -0.12), hrot=(6, 0, -8), chest=(8, 0, -6), spine=(5, 0, -4), head=(-6, 0, 14), hand=(-0.3, -0.42, 1.32), blade=(-0.93, -0.3, 0.12), back=(0.2, 0.5, 0.8))),
        (0.36, "lin", P(STEADY, hips=(0, -0.12, -0.12), hrot=(6, 0, 14), chest=(8, 0, 14), spine=(5, 0, 8), head=(-6, 0, -20), hand=(-0.02, -0.55, 1.38), blade=(-0.12, -1, 0.2), back=(0.2, 0, 1), footL=(0.03, -0.34, 0, 0))),
        (0.46, "out", P(STEADY, hips=(0.03, -0.1, -0.14), hrot=(6, 0, 34), chest=(4, 0, 30), spine=(4, 0, 16), head=(-6, 0, -60), hand=(0.38, -0.14, 1.5), blade=(0.85, 0.35, 0.5), back=(0, 0.3, 1), footL=(0.03, -0.34, 0, 0), cape=(16, 22))),
        # 第二刀：右上反手橫斬回左下（接觸 0.61）
        (0.53, "io", P(STEADY, hips=(0.04, -0.04, -0.14), hrot=(4, 0, 38), chest=(2, 0, 32), spine=(2, 0, 16), head=(-6, 0, -66), hand=(0.42, 0.0, 1.62), blade=(0.6, 0.75, 0.3), back=(0, 0.3, 1), footL=(0.03, -0.34, 0, 0), cape=(12, 10))),
        (0.61, "in", P(STEADY, hips=(0, -0.14, -0.16), hrot=(8, 0, 8), chest=(10, 0, 4), spine=(6, 0, 4), head=(-8, 0, -8), hand=(0.02, -0.54, 1.24), blade=(0.1, -1, -0.12), back=(0.1, 0.3, 1), footL=(0.03, -0.34, 0, 0))),
        (0.71, "out", P(STEADY, hips=(-0.03, -0.06, -0.16), hrot=(6, 0, -28), chest=(4, 0, -24), spine=(4, 0, -12), head=(-8, 0, 54), hand=(-0.4, -0.24, 1.06), blade=(-0.85, 0.2, -0.45), footL=(0.03, -0.34, 0, 0), cape=(14, -22))),
        # 第三刀：後腳跟上，收劍於腰後直刺（接觸 0.86）
        (0.78, "io", P(STEADY, hips=(-0.04, 0.02, -0.18), hrot=(6, 0, -36), chest=(4, 0, -26), spine=(4, 0, -14), head=(-6, 0, 64), hand=(-0.36, -0.12, 1.16), blade=(-0.12, -1, 0.06), back=(0.1, 0.1, 1), footL=(0.03, -0.3, 0, 0), cape=(10, -10))),
        # 弓步側身，胸口朝鏡頭那側（+x），不用背影收尾
        (0.86, "in", P(STEADY, hips=(0, -0.26, -0.2), hrot=(10, 0, -20), chest=(6, 0, -14), spine=(6, 0, -8), head=(-14, 0, 38), hand=(-0.02, -0.7, 1.3), blade=(0.02, -1, 0.06), back=(0.1, 0.1, 1), footL=(0.03, -0.46, 0, 0), footR=(-0.04, 0.26, 0, -30), cape=(40, 8))),
        (1.06, "out", P(STEADY, hips=(0, -0.24, -0.21), hrot=(10, 0, -22), chest=(6, 0, -14), spine=(6, 0, -8), head=(-14, 0, 40), hand=(-0.02, -0.66, 1.28), blade=(0.02, -1, 0.1), back=(0.1, 0.1, 1), footL=(0.03, -0.46, 0, 0), footR=(-0.04, 0.26, 0, -30), cape=(14, 4))),
        (1.5, "io", STEADY),
    ],
    # 斷空斬：過頂靜止（玩家按住時停在 0.3），放開後一刀到底（接觸 0.43），弓步把刀壓在地上
    "Cleave": [
        (0, "io", POWER),
        (0.16, "in", P(POWER, hips=(0, 0.1, -0.16), hrot=(4, 0, -14), spine=(2, 0, -8), chest=(2, 0, -10), head=(-6, 0, 28), hand=(-0.3, -0.24, 1.3), blade=(-0.6, 0.6, 0.5), back=(0.5, 0.7, 0))),
        (0.3, "out", P(POWER, hips=(0, 0.1, 0.02), hrot=(-8, 0, -12), spine=(-10, 0, -8), chest=(-14, 0, -8), head=(6, 0, 24), hand=(-0.05, -0.16, 2.0), blade=(-0.1, 0.5, 0.86), back=(0.35, 0.6, -0.7), footL=(0.03, -0.26, 0, 0), footR=(-0.1, 0.24, 0, -35), cape=(18, 0))),
        (0.38, "in", P(POWER, hips=(0, -0.06, -0.04), hrot=(2, 0, 0), spine=(2, 0, 0), chest=(2, 0, 2), head=(0, 0, 0), hand=(-0.02, -0.42, 1.86), blade=(-0.05, -0.25, 1), back=(0.35, 0.9, 0.2), footL=(0.03, -0.34, 0.06, 0), cape=(50, 0))),
        (0.43, "lin", P(POWER, hips=(0, -0.18, -0.18), hrot=(12, 0, 2), spine=(12, 0, 0), chest=(16, 0, 0), head=(-20, 0, 0), hand=(0, -0.62, 1.32), blade=(0.02, -0.98, 0.05), back=(0.35, 0.1, 1), footL=(0.03, -0.46, 0, 0), footR=(-0.1, 0.3, 0, -35), cape=(56, 0))),
        # 收刀側身：胸口朝鏡頭那側（+x）
        (0.52, "out", P(POWER, hips=(0, -0.22, -0.34), hrot=(16, 0, -14), spine=(12, 0, -10), chest=(14, 0, -14), head=(-26, 0, 34), hand=(-0.08, -0.62, 0.74), blade=(-0.04, -0.86, -0.5), back=(0.35, 0.5, 0.8), footL=(0.03, -0.46, 0, 0), footR=(-0.1, 0.34, 0, -40), cape=(52, 8))),
        (1.02, "io", P(POWER, hips=(0, -0.2, -0.35), hrot=(16, 0, -16), spine=(10, 0, -10), chest=(12, 0, -14), head=(-26, 0, 38), hand=(-0.1, -0.6, 0.72), blade=(-0.06, -0.86, -0.5), back=(0.35, 0.5, 0.8), footL=(0.03, -0.46, 0, 0), footR=(-0.1, 0.34, 0, -40), cape=(14, 2))),
        (1.2, "io", P(STEADY)),
        (1.5, "io", POWER),
    ],
    # 旋身碎擊：劍拖在右後，壓低橫掃（接觸 0.54）→ 順勢往左轉一圈，胸口先轉向鏡頭（+x）→ 過頂重砸（接觸 1.02）
    "Crush": [
        (0, "io", DRAG),
        (0.2, "out", P(DRAG, hips=(0, 0.06, -0.3), hrot=(14, 0, -32), spine=(8, 0, -12), chest=(6, 0, -18), head=(-20, 0, 54), hand=(-0.42, 0.04, 0.92), blade=(-0.6, 0.8, -0.05), cape=(10, -18))),
        (0.42, "io", P(DRAG, hips=(0, 0.08, -0.34), hrot=(16, 0, -34), spine=(8, 0, -14), chest=(6, 0, -20), head=(-22, 0, 58), hand=(-0.42, 0.06, 0.88), blade=(-0.5, 0.86, -0.08), cape=(8, -12))),
        (0.49, "in", P(DRAG, hips=(0, -0.06, -0.32), hrot=(14, 0, -16), spine=(10, 0, -10), chest=(10, 0, -14), head=(-20, 0, 34), hand=(-0.4, -0.42, 0.94), blade=(-0.95, -0.25, 0.0), back=(0.1, 0.4, 0.9), cape=(30, -30))),
        (0.54, "lin", P(DRAG, hips=(0, -0.16, -0.3), hrot=(14, 0, 6), spine=(10, 0, 4), chest=(12, 0, 8), head=(-20, 0, -14), hand=(0.0, -0.62, 0.98), blade=(-0.1, -1, 0.04), back=(0.1, 0.1, 1), footL=(0.05, -0.36, 0, 0), cape=(36, -34))),
        (0.62, "out", P(DRAG, turn=40, hips=(0, -0.12, -0.26), hrot=(10, 0, 24), spine=(8, 0, 12), chest=(8, 0, 20), head=(-14, 0, -40), hand=(0.4, -0.32, 1.12), blade=(0.95, -0.2, 0.1), back=(0, 0.3, 1), footL=(0.05, -0.32, 0, 0), footR=(-0.08, 0.2, 0, -30), cape=(36, -34))),
        (0.76, "io", P(DRAG, turn=190, hips=(0, 0, -0.1), hrot=(4, 0, 10), spine=(2, 0, 6), chest=(2, 0, 8), head=(-6, 0, -10), hand=(0.3, -0.34, 1.45), blade=(0.8, 0.0, 0.5), back=(-0.1, 0.6, 0.8), footL=(0.04, -0.08, 0.02, 0), footR=(-0.04, 0.1, 0.12, -10), cape=(44, -34))),
        (0.9, "out", P(DRAG, turn=350, hips=(0, 0.06, 0.03), hrot=(-8, 0, -4), spine=(-10, 0, -4), chest=(-14, 0, -6), head=(6, 0, 12), hand=(-0.04, -0.14, 2.0), blade=(-0.05, 0.7, 0.7), back=(0.2, 0.6, -0.7), footL=(0.06, -0.16, 0, 0), footR=(-0.06, 0.02, 0.1, -10), cape=(36, -14))),
        (0.97, "in", P(DRAG, turn=360, hips=(0, -0.08, -0.06), hrot=(4, 0, 0), spine=(4, 0, 0), chest=(6, 0, 0), head=(-6, 0, 0), hand=(0.0, -0.44, 1.82), blade=(0.0, -0.3, 0.95), back=(0.2, 0.9, 0.3), footL=(0.05, -0.36, 0.04, 0), footR=(-0.06, 0.14, 0, -20))),
        (1.02, "lin", P(DRAG, turn=360, hips=(0, -0.18, -0.24), hrot=(14, 0, -4), spine=(12, 0, -2), chest=(16, 0, -4), head=(-22, 0, 6), hand=(0, -0.62, 1.2), blade=(0.0, -1, -0.05), back=(0.1, 0.1, 1), footL=(0.05, -0.44, 0, 0), footR=(-0.1, 0.26, 0, -30))),
        (1.1, "out", P(DRAG, turn=360, hips=(0, -0.2, -0.38), hrot=(18, 0, -18), spine=(12, 0, -8), chest=(14, 0, -14), head=(-30, 0, 36), hand=(-0.2, -0.56, 0.68), blade=(-0.2, -0.82, -0.52), back=(0.3, 0.4, 0.9), footL=(0.05, -0.46, 0, 0), footR=(-0.1, 0.3, 0, -30), cape=(54, 12))),
        (1.5, "io", P(DRAG, turn=360, hips=(0, -0.18, -0.38), hrot=(18, 0, -20), spine=(12, 0, -8), chest=(12, 0, -14), head=(-32, 0, 38), hand=(-0.22, -0.54, 0.67), blade=(-0.2, -0.82, -0.52), back=(0.3, 0.4, 0.9), footL=(0.05, -0.46, 0, 0), footR=(-0.1, 0.3, 0, -30), cape=(12, 0))),
        (1.9, "io", P(STEADY, turn=360)),
    ],
    # 鐵壁：舉劍後單膝插地，釘住不動
    "Ward": [
        (0, "io", GUARD),
        (0.3, "out", P(GUARD, hips=(0, 0.02, 0), chest=(-10, 0, 0), spine=(-6, 0, 0), head=(-10, 0, 0), hand=(-0.04, -0.34, 1.92), blade=(-0.1, 0.2, 1), cape=(10, 0))),
        (0.4, "in", P(GUARD, hips=(0, -0.02, -0.12), chest=(4, 0, 0), hand=(-0.24, -0.5, 1.6), blade=(-0.9, -0.2, 0.1), back=(0.1, 1, 0.2))),
        (0.48, "lin", P(hips=(0, 0.02, -0.34), hrot=(6, 0, 0), spine=(8, 0, 0), chest=(8, 0, 0), head=(6, 0, 0), hand=(0, -0.52, 1.14), blade=(0, 0, -1), footL=(0.06, -0.3, 0, 0), footR=(-0.04, 0.34, 0, -10), cape=(40, 0))),
        (1.2, "io", P(hips=(0, 0.02, -0.36), hrot=(6, 0, 0), spine=(8, 0, 0), chest=(10, 0, 0), head=(12, 0, 0), hand=(0, -0.52, 1.13), blade=(0, 0, -1), footL=(0.06, -0.3, 0, 0), footR=(-0.04, 0.34, 0, -10), cape=(12, 0))),
        (1.6, "io", REST),
    ],
    # 戰吼：劍指蒼穹
    "Roar": [
        (0, "io", RALLY),
        (0.28, "out", P(RALLY, hips=(0, 0.04, -0.2), hrot=(8, 0, -14), spine=(10, 0, -8), chest=(12, 0, -10), head=(8, 0, 10), hand=(-0.32, -0.26, 1.1), blade=(-0.8, 0.2, 0.3), back=(0.2, 0.9, 0.3))),
        (0.4, "in", P(RALLY, hips=(0, -0.03, 0.03), hrot=(-4, 0, 0), spine=(-10, 0, 0), chest=(-14, 0, 0), head=(-18, 0, 0), hand=(-0.08, -0.26, 2.0), blade=(-0.1, 0.02, 1), footL=(0.12, -0.04, 0, 10), footR=(-0.12, 0.04, 0, -10), cape=(50, 0))),
        (1.0, "io", P(RALLY, hips=(0, -0.03, 0.02), hrot=(-4, 0, 0), spine=(-10, 0, 0), chest=(-16, 0, 0), head=(-20, 0, 0), hand=(-0.08, -0.26, 1.98), blade=(-0.1, 0.06, 1), footL=(0.12, -0.04, 0, 10), footR=(-0.12, 0.04, 0, -10), cape=(26, 8))),
        (1.35, "io", REST),
    ],
    # 推柱：左肩衝撞
    "Ram": [
        (0, "io", STEADY),
        (0.24, "out", P(STEADY, hips=(0, 0.14, -0.2), hrot=(8, 0, -40), spine=(8, 0, -8), chest=(6, 0, -10), head=(-8, 0, 50), hand=(-0.36, -0.06, 1.05), blade=(-0.6, 0.75, -0.25))),
        (0.36, "in", P(STEADY, hips=(0, -0.24, -0.16), hrot=(22, 0, -58), spine=(10, 0, -8), chest=(12, 0, -8), head=(-10, 0, 62), hand=(-0.38, 0.0, 1.12), blade=(-0.55, 0.8, -0.2), footL=(0.0, -0.42, 0, -20), footR=(-0.05, 0.36, 0, -50), cape=(40, 0))),
        (0.62, "io", P(STEADY, hips=(0, -0.2, -0.2), hrot=(24, 0, -52), spine=(10, 0, -8), chest=(12, 0, -8), head=(-10, 0, 56), hand=(-0.38, -0.02, 1.08), blade=(-0.55, 0.8, -0.24), footL=(0.0, -0.42, 0, -20), footR=(-0.05, 0.36, 0, -50))),
        (1.05, "io", STEADY),
    ],
    # 左右格擋：前 0.1 秒撞上，之後被震回再站穩
    "ParryA": [
        (0, "io", DEFEND),
        (0.1, "out", P(DEFEND, hips=(0, -0.04, -0.12), hrot=(6, 0, 2), chest=(8, 0, 10), spine=(4, 0, 6), head=(-6, 0, -14), hand=(-0.16, -0.58, 1.56), blade=(0.86, -0.1, 0.5), back=(0, 1, 0.2), footL=(0.04, -0.34, 0, 0), cape=(24, 14))),
        (0.18, "out", P(DEFEND, hips=(0.03, 0.1, -0.22), hrot=(-2, 0, -26), chest=(-6, 0, -14), spine=(-4, 0, -10), head=(4, 0, 44), hand=(-0.34, -0.26, 1.5), blade=(0.5, 0.2, 0.85), back=(0, 1, 0), footR=(-0.12, 0.32, 0, -40), cape=(-6, -22))),
        (0.5, "io", DEFEND),
    ],
    "ParryB": [
        (0, "io", DEFEND),
        (0.1, "out", P(DEFEND, hips=(0, -0.05, -0.16), hrot=(6, 0, 20), chest=(8, 0, 20), spine=(4, 0, 10), head=(-6, 0, -46), hand=(0.26, -0.5, 1.36), blade=(-0.66, -0.12, 0.74), back=(0, 1, 0.1), footL=(0.04, -0.34, 0, 0), cape=(24, -16))),
        (0.18, "out", P(DEFEND, hips=(-0.03, 0.09, -0.24), hrot=(-2, 0, 34), chest=(-4, 0, 22), spine=(-2, 0, 12), head=(4, 0, -62), hand=(0.36, -0.24, 1.3), blade=(-0.2, 0.3, 0.95), back=(0, 1, 0), footR=(-0.12, 0.3, 0, -40), cape=(-6, 24))),
        (0.5, "io", DEFEND),
    ],
    # 反擊：沉身蓄力 → 騰空迴旋 → 交叉雙斬 → 收劍殘心
    "Counter": [
        (0, "io", DEFEND),
        (0.3, "out", P(SMASH, hips=(0, 0.1, -0.36), hrot=(16, 0, 36), spine=(10, 0, 14), chest=(10, 0, 20), head=(-20, 0, -60), hand=(0.34, -0.04, 0.92), blade=(0.72, 0.7, -0.06), cape=(12, 20))),
        (0.46, "in", P(SMASH, turn=-150, hips=(0, -0.04, 0.02), hrot=(0, 0, 10), spine=(2, 0, 6), chest=(2, 0, 10), head=(0, 0, -20), hand=(0.36, -0.3, 1.3), blade=(0.9, 0, 0.2), back=(0, 0.6, 0.8), footL=(0, 0.16, 0.22, 0), footR=(0, -0.02, 0.1, 0), cape=(44, 30))),
        (0.6, "lin", P(SMASH, turn=-360, hips=(0, 0.02, 0.05), hrot=(-10, 0, 8), spine=(-10, 0, 6), chest=(-12, 0, 8), head=(10, 0, -16), hand=(0.16, -0.14, 1.96), blade=(0.45, 0.85, 0.4), back=(-0.4, 0.4, 0.8), footL=(0.05, 0.24, 0.2, 10), footR=(-0.05, 0.02, 0.24, 0), cape=(50, 0))),
        (0.68, "in", P(SMASH, turn=-360, hips=(0, -0.1, -0.02), hrot=(4, 0, 0), spine=(6, 0, 0), chest=(8, 0, 0), head=(-6, 0, 0), hand=(0.12, -0.46, 1.74), blade=(0.55, -0.5, 0.75), back=(-0.4, 0.5, 0.7), footL=(0.05, 0.2, 0.12, 10), footR=(-0.05, -0.12, 0.16, 0))),
        (0.72, "lin", P(SMASH, turn=-360, hips=(0, -0.16, -0.1), hrot=(12, 0, -10), spine=(10, 0, -6), chest=(12, 0, -10), head=(-14, 0, 20), hand=(-0.02, -0.6, 1.34), blade=(0, -1, 0), back=(-0.6, 0.1, 0.9), footL=(0.05, 0.24, 0.06, 20), footR=(-0.05, -0.3, 0.06, 0))),
        # 第二刀反手由左往右拉開，收招時胸口朝鏡頭那一側（-x 握劍手在後）
        (0.79, "out", P(STEADY, turn=-360, hips=(0, -0.12, -0.14), hrot=(10, 0, 30), spine=(6, 0, 12), chest=(8, 0, 18), head=(-12, 0, -54), hand=(0.38, -0.3, 1.0), blade=(0.8, -0.1, -0.55), back=(-0.3, 0.5, 0.8), footL=(0.05, 0.2, 0.02, 20), footR=(-0.08, -0.3, 0, 0), cape=(30, 26))),
        (0.86, "in", P(STEADY, turn=-360, hips=(0, -0.16, -0.14), hrot=(10, 0, 0), spine=(6, 0, -2), chest=(10, 0, -4), head=(-12, 0, 4), hand=(-0.04, -0.6, 1.3), blade=(0.05, -1, 0.1), back=(-0.3, 0.1, 1), footL=(0.05, 0.26, 0, 20), footR=(-0.06, -0.3, 0, 0))),
        (0.95, "out", P(STEADY, turn=-360, hips=(-0.02, -0.12, -0.28), hrot=(12, 0, -34), spine=(6, 0, -14), chest=(4, 0, -24), head=(-16, 0, 60), hand=(-0.46, -0.02, 1.36), blade=(-0.86, 0.45, 0.3), back=(0, 0.3, 1), footL=(0.1, 0.36, 0, 35), footR=(-0.05, -0.36, 0, 0), cape=(40, -34))),
        (1.6, "io", P(STEADY, turn=-360, hips=(-0.02, -0.1, -0.3), hrot=(12, 0, -34), spine=(6, 0, -14), chest=(6, 0, -24), head=(-18, 0, 60), hand=(-0.46, -0.02, 1.34), blade=(-0.86, 0.45, 0.26), back=(0, 0.3, 1), footL=(0.1, 0.36, 0, 35), footR=(-0.05, -0.36, 0, 0), cape=(10, -4))),
        (2.0, "io", P(STEADY, turn=-360)),
    ],
    "Dodge": [
        (0, "io", DEFEND),
        (0.12, "out", P(DEFEND, hips=(0, 0.06, -0.3), hrot=(14, 0, -10), spine=(10, 0, 0), chest=(8, 0, 0), head=(-20, 0, 16), hand=(-0.34, -0.16, 1.02), blade=(-0.75, 0.6, -0.1), back=(0.3, 0.6, 0.6), footL=(0.08, -0.2, 0, 0), footR=(-0.12, 0.26, 0, -30), cape=(34, 0))),
        (0.3, "io", P(DEFEND, hips=(0, 0.04, -0.24), hrot=(10, 0, -14), hand=(-0.34, -0.2, 1.06), blade=(-0.78, 0.55, -0.1), back=(0.3, 0.6, 0.6), cape=(12, 0))),
        (0.55, "io", DEFEND),
    ],
    "Hit": [
        (0, "io", DEFEND),
        (0.1, "out", P(hips=(0.03, 0.16, -0.12), hrot=(-14, 4, -18), spine=(-14, 0, -8), chest=(-18, 0, -14), head=(-20, 0, 0), hand=(-0.34, -0.26, 1.3), blade=(-0.7, -0.3, 0.6), back=(0.2, 0.9, 0.3), footL=(0.05, -0.12, 0, 0), footR=(-0.1, 0.36, 0, -30), cape=(-20, 0))),
        (0.3, "io", P(hips=(0.02, 0.12, -0.26), hrot=(14, 0, -10), spine=(12, 0, -4), chest=(14, 0, -6), head=(10, 0, 0), hand=(-0.26, -0.4, 1.02), blade=(-0.4, -0.3, -0.75), back=(0.2, 0.9, 0), footL=(0.05, -0.12, 0, 0), footR=(-0.1, 0.36, 0, -30), cape=(20, 0))),
        (0.6, "io", DEFEND),
    ],
    # 倒地：拄劍跪倒、垂首
    "Down": [
        (0, "io", P(turn=-58, hips=(0, 0.12, -0.2), hrot=(10, 0, 0), chest=(10, 0, 0), head=(10, 0, 0), hand=(0, -0.42, 1.2))),
        (0.45, "in", P(turn=-58, hips=(0, 0.06, -0.44), hrot=(16, 0, 6), spine=(16, 0, 4), chest=(20, 0, 6), head=(34, 0, 0), hand=(0.02, -0.52, 0.98), blade=(0.08, -0.12, -1), footL=(0.02, 0.36, 0.02, 0), footR=(-0.04, 0.42, 0.02, 0), cape=(34, 0))),
        (0.7, "out", P(turn=-58, hips=(0, 0.06, -0.46), hrot=(18, 0, 6), spine=(18, 0, 4), chest=(24, 0, 6), head=(42, 0, 0), hand=(0.02, -0.52, 0.95), blade=(0.08, -0.12, -1), footL=(0.02, 0.36, 0.02, 0), footR=(-0.04, 0.42, 0.02, 0), cape=(8, 0))),
    ],
}


def mix(a, b, k):
    if isinstance(a, (int, float)):
        return a + (b - a) * k
    return tuple(x + (y - x) * k for x, y in zip(a, b))


def sample(R, keys, t):
    keys = [(kt, e, {**R.REST, **p}) for kt, e, p in keys]
    if t <= keys[0][0]:
        return dict(keys[0][2])
    for (t0, _, a), (t1, e, b) in zip(keys, keys[1:]):
        if t <= t1:
            k = EASE[e]((t - t0) / (t1 - t0))
            out = {n: mix(a[n], b[n], k) for n in a if n not in ("blade", "back")}
            qa, qb = (R.weapon_basis(x["blade"], x["back"]).to_quaternion() for x in (a, b))
            m = qa.slerp(qb, k).to_matrix()
            out["blade"], out["back"] = tuple(-m.col[2]), tuple(m.col[1])
            return out
    return dict(keys[-1][2])


def frames(R, keys):
    """取樣後替披風加上慣性：身體往前或轉身時，披風落後"""
    n = round(keys[-1][0] * R.FPS)
    seq = [sample(R, keys, i / R.FPS) for i in range(n + 1)]
    lift = sway = vl = vs = 0.0
    for i, p in enumerate(seq):
        q = seq[max(0, i - 1)]
        yaw = lambda s: s["hrot"][2] + s["spine"][2] + s["chest"][2] + s["turn"]  # noqa: E731
        fwd = (q["hips"][1] - p["hips"][1]) * R.FPS
        drop = (q["hips"][2] - p["hips"][2]) * R.FPS
        tl = max(-15, min(45, fwd * 14 + drop * 10))
        ts = max(-32, min(32, -(yaw(p) - yaw(q)) * R.FPS * 0.05))
        for _ in range(4):
            dt = 1 / R.FPS / 4
            vl += ((tl - lift) * 130 - vl * 13) * dt
            vs += ((ts - sway) * 130 - vs * 13) * dt
            lift += vl * dt
            sway += vs * dt
        # 首尾收回，循環與接續才不會跳
        edge = min(1, i / 3, (n - i) / 4)
        p["cape"] = (p["cape"][0] + lift * edge, p["cape"][1] + sway * edge)
    return seq


def bake_all(R, mesh, arm, args):
    out = args[1]
    prev = args[2] if len(args) > 2 else None
    only = args[3].split(",") if len(args) > 3 else None
    cam = None
    bpy.context.scene.render.fps = R.FPS
    arm.animation_data_create()
    baked = {}
    for name, keys in CLIPS.items():
        if only and name not in only:
            continue
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        worst = (0, 0)
        last = {}
        for i, p in enumerate(frames(R, keys)):
            over = R.set_pose(arm, p)
            if over > worst[0]:
                worst = (round(over, 3), round(i / R.FPS, 2))
            for n in R.BONES:
                pb = arm.pose.bones[n]
                if n in last and last[n].dot(pb.rotation_quaternion) < 0:
                    pb.rotation_quaternion = -pb.rotation_quaternion
                last[n] = pb.rotation_quaternion.copy()
                pb.keyframe_insert("rotation_quaternion", frame=i)
                if n in ("Hips", "Weapon"):
                    pb.keyframe_insert("location", frame=i)
        baked[name] = act
        print("CLIP", name, keys[-1][0], "over-reach", worst)
    arm.animation_data.action = None
    if prev:
        cam = R.studio()
        for name, act in baked.items():
            arm.animation_data.action = act
            ts = [k[0] for k in CLIPS[name]]
            if name.startswith("Ready") or name == "Idle":
                ts = ts[:1]
            for j, t in enumerate(ts):
                f = t * R.FPS
                bpy.context.scene.frame_set(int(f), subframe=f - int(f))
                R.shoot(cam, f"{prev}/m_{name}_{j:02d}.png", "back")
        arm.animation_data.action = None
    for name, act in baked.items():
        tr = arm.animation_data.nla_tracks.new()
        tr.name = name
        tr.strips.new(name, 0, act).name = name
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    arm.select_set(True)
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_animations=True,
                              export_nla_strips=True, export_yup=True, export_optimize_animation_size=True)
    print("EXPORT", out)
