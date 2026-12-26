"""騎士：當年的王室信使。blender -b -P tools/livery/knight.py -- 原模型 輸出"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

from body import Body
from crest import bar, gate, larger
from glb import Glb
from hands import Cuff, Grasp, Transplant, Wrap, Wrist
from mage import gloved
from steps import Badge, Blank, CalmHem, CutAway, Drip, Drop, Lining, Paint, Swatch, noise, rgb, smooth

IRON, WORN, SOOT = rgb("#2c2f34"), rgb("#8b9097"), rgb("#16171a")
FELT, DUST = rgb("#515157"), rgb("#857a6b")
SPARE_IRON, SPARE_WAX = (0.485, 0.52), (0.485, 0.4)


def iron(at, facing, old):
    """金邊改鐵：凸起的邊磨亮，凹處積煙灰；原本的明暗留著"""
    lum = old @ [0.3, 0.59, 0.11]
    top, low = old.max(1), old.min(1)
    warm = smooth(0.18, 0.4, (top - low) / (top + 1e-4)) * (old[:, 0] > old[:, 2])
    glow = smooth(0.55, 0.8, (top - low) / (top + 1e-4)) * (old[:, 0] > old[:, 1] * 1.6)
    shade = np.clip(0.55 + lum * 2.2, 0.5, 1.7)[:, None]
    grain = (0.86 + 0.28 * noise(at, 45))[:, None]
    color = IRON * shade * grain
    edge = WORN * np.clip(0.35 + lum * 1.5, 0.3, 1.1)[:, None] * grain
    color = color + (edge - color) * (warm * 0.85)[:, None]
    color = color + (SOOT - color) * glow[:, None]
    bright = smooth(0.42, 0.7, lum) * (1 - warm)
    color = color + (WORN * 0.95 - color) * (bright * 0.6)[:, None]
    return color, np.clip(0.62 - warm * 0.2 - bright * 0.15, 0.3, 1), 0.75


def felt(at, facing, old):
    """二十年的厚氈：褪色，下襬是走路揚起的灰"""
    fibre = noise(at * [1, 0.35, 1], 170, 1) * 0.55 + noise(at, 12, 2) * 0.45
    color = FELT * (0.84 + 0.26 * fibre)[:, None]
    dust = smooth(0.72, 0.3, at[:, 1] + 0.16 * noise(at, 9, 4)) * 0.6
    return color + (DUST * (0.7 + 0.4 * fibre)[:, None] - color) * dust[:, None], 0.95, 0


def cape(b):
    """披風：布料骨頭的，加上背後還黏在胸甲上的那一截"""
    x, y, z = np.moveaxis(b.at, -1, 0)
    back = b.texels("Chest", "Spine", "LeftShoulder", "RightShoulder") & (z < -0.1) & (y > 1.0) & (y < 1.62) & (np.abs(x) < 0.4)
    collar = b.texels("Chest", "Neck", "LeftShoulder", "RightShoulder") & (z < -0.065) & (y >= 1.6) & (np.abs(x) < 0.17)
    return b.texels("Cape*") | back | collar


def shield(x, y):
    """信使的盾形底"""
    half = np.where(y > 0, 0.115, 0.115 * np.sqrt(np.clip(1 - (np.minimum(y, 0) / -0.19) ** 2, 0, 1)))
    return np.maximum(np.maximum(np.abs(x) - half, y - 0.12), -0.19 - y)


def horn(p):
    x, y = np.abs(p[:, 0]), p[:, 1]
    dome = 0.098 * np.sqrt(np.clip(1 - ((y - 1.79) / 0.145) ** 2, 0, 1))
    return (y > 1.765) & (x > dome + 0.004)


def mitts(p):
    """原本兩拳黏成一塊，整個換掉；1.235 以下是劍"""
    return p[:, 1] > 1.235


def hold(side, x, y):
    return Grasp(side, (0, y, 0.42), (0, 1, 0), (x, y + 0.01, 0.355))


# 靜置時劍尖朝下，1.23 附近是護手：右手在前（靠護手），左手在後（靠柄尾），前臂才不會交叉
HOLDS = (hold("Left", 0.1, 1.392), hold("Right", -0.1, 1.29))
GLOVE = gloved()


STEPS = [
    Blank(SPARE_IRON, 0.05, "#34373c", 0.6, 0.75),
    Blank(SPARE_WAX, 0.05, "#6a1822", 0.5, 0),
    Paint(lambda b: (b.bone >= 0) & ~cape(b), iron),
    Paint(cape, felt),
    Lining(lambda b: b.texels("Cape*") & (b.facing[..., 2] > 0.25), "#3d434c"),
    Badge(cape, (0, 1.24, 0), [larger(f) for f in (shield, gate, bar)], "#121a30", "#c4bcab", dot=0.005),
    CutAway("Head", horn, (0, 1.78, 0.085), (0.1, 0.15, 0.115), SPARE_IRON),
    CalmHem("Cape*", 0.5, 0.55),
    Swatch("strap", "#2b2522", 0.85),
    Swatch("plate", "#2c2f34", 0.55, 0.7),
    Swatch("edge", "#565b62", 0.5, 0.8),
    Drop(("Weapon",), mitts),
    Wrist("Left", "Weapon", (0.1, 1.362, 0.355), mitts, (0, 1.392, 0.42), 0),
    Wrist("Right", "Weapon", (-0.1, 1.32, 0.355), mitts, (0, 1.29, 0.42), 0),
    *(Transplant(GLOVE, h, 1.04) for h in HOLDS),
    Wrap("Weapon", ((0, 1.18, 0.42), (0, 1.5, 0.42)), 0.026, "strap", 14),
    *(Cuff("Fist" + h.side[0], h.seat, [(-0.06, 0.058), (-0.03, 0.05), (0.0, 0.047), (0.018, 0.05)], "plate", "edge") for h in HOLDS),
    Drip("FistL", (0.06, 1.44, 0.7), (0.3, 0.1, 1), 0.024, SPARE_WAX),
]

if __name__ == "__main__":
    source, out = sys.argv[-2:]
    body = Body(source)
    before = Glb(out) if os.path.exists(out) else None
    for step in STEPS:
        step.apply(body)
    # 走路是改裝之後才加的，重做時從上一版帶過來
    if before:
        body.glb.adopt_clips(before)
    body.save(out)
    print("寫出", out, len(body.tris), "面")
