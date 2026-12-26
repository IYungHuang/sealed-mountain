"""聖騎士：當年挨家告訴家屬「裡面沒有活人」的布告人。blender -b -P tools/livery/paladin.py -- 原模型 輸出"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

from body import Body
from crest import bar, gate, larger
from glb import Glb
from hands import Cuff, Grasp, Regrasp, Wrap, Wrist
from parts import MutedBell
from steps import Badge, Iron, Lining, Paint, Press, Swatch, noise, rgb, smooth

CHALK, GRIME, UNDYED = rgb("#bfb8a8"), rgb("#6d6151"), rgb("#8f8674")
STEEL, RUST, BRIGHT = rgb("#5b5a57"), rgb("#4b3a2f"), rgb("#8d8b86")


def shaft(y):
    """錘柄的中心：模型上略微傾斜"""
    return np.stack([-0.449 - (y - 1.1) * 0.04, y, y * 0 + 0.246], -1)


def grasp(p):
    away = np.hypot(*(p - shaft(p[:, 1]))[:, [0, 2]].T)
    return (p[:, 1] > 1.13) & (p[:, 1] < 1.39) & (away > 0.034) | (p[:, 1] > 1.2) & (p[:, 1] < 1.33)


def held(axis):
    return Grasp("Right", shaft(np.array(1.265)), axis, (-0.436, 1.268, 0.165))


# 拇指改朝柄尾：這位的動作都是鎚頭垂在下面拿的，照原本的方向前臂要擰一百多度
WAS, GRASP = held((0, 1, 0)), held((0, -1, 0))


def gauntlet(body):
    """自己的鐵手套：拳頭加一小截手腕，不含錘柄"""
    p = body.pos
    away = np.hypot(*(p - shaft(p[:, 1]))[:, [0, 2]].T)
    return (body.share("FistR", "RightLowerArm", "TwistR1", "TwistR2") > 0.9) & (p[:, 2] > 0.15) & (p[:, 1] > 1.13) & (p[:, 1] < 1.39) & (away > 0.03)


def spread(color):
    return color.max(-1) - color.min(-1)


def leather(b):
    c = b.origin
    return (b.bone >= 0) & (c[..., 0] > c[..., 1] * 1.55) & (c[..., 0] < 0.6) & ~b.texels("Head")


def flesh(b):
    c = b.origin
    return b.texels("Head", "Neck", "Chest") & (c[..., 0] > c[..., 1] * 1.35) & (c[..., 0] >= 0.35) & (b.at[..., 1] > 1.6) & (b.at[..., 2] > -0.02)


def front(b):
    """胸前那塊布：上緣順著領甲的弧線"""
    x, y, z = np.moveaxis(b.at, -1, 0)
    top = 1.572 + 0.07 * (x / 0.135) ** 2
    return b.texels("Chest", "Spine") & (z > 0.06) & (np.abs(x) < 0.132) & (y > 1.252) & (y < top) & (b.facing[..., 2] > 0.3)


def rear(b):
    """背上原本是一片光滑的胸甲，改成罩袍的後半；肩甲底下收窄"""
    x, y, z = np.moveaxis(b.at, -1, 0)
    half = 0.168 - 0.038 * smooth(1.36, 1.5, y)
    return b.texels("Chest", "Spine") & (b.facing[..., 2] < -0.25) & (z < -0.08) & (np.abs(x) < half) & (y > 1.252) & (y < 1.6 + 0.045 * (x / 0.13) ** 2)


def tips(b):
    """腰帶垂下來那兩條的鐵頭"""
    x, y, z = np.moveaxis(b.at, -1, 0)
    return b.texels("Cloth*") & (z > 0.1) & (np.abs(np.abs(x) - 0.082) < 0.024) & (y > 0.848) & (y < 0.893) & (spread(b.origin) > 0.12)


def skirt(b):
    x, y, z = np.moveaxis(b.at, -1, 0)
    c = b.origin
    # 布是暖白、甲是冷灰；上段有些點跟著大腿或脊椎走，靠顏色與位置認
    warm = (c[..., 0] > c[..., 2] - 0.005) & (c.min(-1) > 0.28) & (spread(c) < 0.3)
    high = b.texels("Hips") | (y > 0.93) | (z < -0.21)
    near = np.where(z > 0, (z > 0.122) & (y < 1.076) & (np.abs(x) < 0.132), (z < -0.19) & (y < 1.165)) & high
    hung = b.texels("Hips", "Spine", "LeftUpperLeg", "RightUpperLeg") & near & warm & (np.abs(b.facing[..., 2]) > 0.3)
    return (b.texels("Cloth*") | hung) & ~tips(b)


def cloth(b):
    return (front(b) | rear(b) | skirt(b)) & ~leather(b)


OUT = np.array([0.35, 0, 0.937])


def shield(b):
    """盾朝外的那一面；手臂也跟著同一根骨頭，靠位置分開"""
    return b.texels("HandL") & (b.at @ OUT > 0.29) & (b.facing @ OUT > 0.05)


def plate(b):
    return (b.bone >= 0) & ~cloth(b) & ~leather(b) & ~flesh(b) & ~shield(b)


def steel(at, facing, old, rust=1.0):
    """不再上油的甲：霧面，凹處生鏽，邊上磨出一點底色。原本的金邊改成鐵"""
    lum = old @ [0.3, 0.59, 0.11]
    gold = smooth(0.12, 0.3, spread(old))
    deep = smooth(0.62, 0.3, lum)
    grain = 0.84 + 0.2 * noise(at, 38) + 0.1 * noise(at, 130, 2)
    color = STEEL * grain[:, None]
    color = color + (BRIGHT * grain[:, None] - color) * (gold * 0.55 * noise(at, 22, 4))[:, None]
    stain = np.clip(deep * 0.75 + smooth(0.66, 0.85, noise(at, 13, 6)) * 0.4, 0, 0.8) * rust
    color = color + (RUST * grain[:, None] - color) * stain[:, None]
    return color, np.clip(0.56 + 0.3 * stain - gold * 0.08, 0, 1), 0.6


def wool(at, facing, old):
    """洗過很多次的白羊毛：泛黃，下襬吃了二十年的灰"""
    fibre = noise(at * [1, 0.4, 1], 150, 1) * 0.55 + noise(at, 11, 2) * 0.45
    color = CHALK * (0.86 + 0.22 * fibre)[:, None]
    hem = smooth(0.62, 0.2, at[:, 1] + 0.2 * noise(at, 8, 4)) * 0.7
    belt = smooth(0.1, 0.02, np.abs(at[:, 1] - 1.2)) * 0.3
    return color + (GRIME * (0.75 + 0.4 * fibre)[:, None] - color) * np.maximum(hem, belt)[:, None], 0.95, 0


def lime(at, facing, old):
    """盾面刷過石灰，蓋住原本的太陽紋；紋樣先被磨平，露出底下的鐵"""
    color, rough, metal = steel(at, facing, old, 0.5)
    sun = smooth(0.08, 0.24, spread(old)) * (np.hypot(at[:, 0] - 0.5, at[:, 1] - 1.07) < 0.3)
    scratch = noise(at * [1, 0.25, 1], 120, 11)
    # 從底下和邊上開始掉，順著揮盾的方向刮
    low = smooth(1.05, 0.75, at[:, 1]) * 0.07
    chips = smooth(0.66, 0.8, noise(at * [1, 0.45, 1], 60, 8) * 0.5 + noise(at * [1, 0.3, 1], 170, 9) * 0.5 + low) * 0.8
    edge = smooth(0.12, 0.3, spread(old)) * (1 - sun) * 0.55
    wash = np.clip((1 - sun * (0.5 + 0.45 * scratch)) * (1 - chips) * (1 - edge), 0, 1)
    chalk = CHALK * (0.8 + 0.24 * noise(at * [1, 0.3, 1], 45, 5))[:, None]
    return color + (chalk - color) * (wash * 0.9)[:, None], np.maximum(rough, wash * 0.92), metal * (1 - wash)


def hide(at, facing, old):
    return rgb("#33251c") * (0.8 + 0.4 * noise(at, 55))[:, None], 0.85, 0


def weathered(at, facing, old):
    lum = old @ [0.3, 0.59, 0.11]
    return rgb("#80604d") * np.clip(0.45 + lum * 1.25, 0.4, 1.15)[:, None] * (0.93 + 0.12 * noise(at, 70))[:, None], 0.75, 0


def inward(b):
    away = np.where(b.at[..., 2:3] > 0, 1.0, -1.0) * np.array([0, 0, 1.0])
    return b.texels("Cloth*") & ((b.facing * away).sum(-1) < -0.02)


def cross(x, y):
    """拆掉的十字：四臂往外張開"""
    tall = np.maximum(np.abs(x) - 0.013 - 0.12 * np.clip(np.abs(y) - 0.045, 0, 1), np.abs(y + 0.02) - 0.115)
    wide = np.maximum(np.abs(y - 0.03) - 0.013 - 0.12 * np.clip(np.abs(x) - 0.03, 0, 1), np.abs(x) - 0.073)
    return np.minimum(tall, wide)


def bell(x, y):
    """布告人的底形：一口鐘"""
    half = 0.075 + 0.05 * smooth(0.04, -0.15, y)
    dome = np.hypot(x, np.maximum(y - 0.04, 0)) - 0.075
    return np.maximum(np.where(y > 0.04, dome, np.abs(x) - half), -0.15 - y)


def wing(p):
    """盔翼：兩側比盔面高出來的部分"""
    away = np.linalg.norm((p - DOME[0]) / DOME[1], axis=1)
    return (p[:, 1] > 1.765) & (np.abs(p[:, 0] - 0.005) > 0.055) & (away > 1.03)


DOME = (0.005, 1.79, -0.048), (0.1, 0.18, 0.124)

STEPS = [
    Press("Head", wing, *DOME),
    Paint(plate, steel),
    Paint(shield, lime),
    Paint(leather, hide),
    Paint(flesh, weathered),
    Paint(cloth, wool),
    Iron(lambda b: cloth(b) | shield(b), 0.3),
    Lining(inward, "#6b6354"),
    Badge(front, (0, 1.43, 0), [cross], "#dcd6c8", "#5f5546", (0, 0, 1), 0.012, 0.0034),
    Badge(rear, (0, 1.4, 0), [larger(f) for f in (bell, gate, bar)], "#e2dccf", "#5f5546", dot=0.005),
    Swatch("strap", "#3d2a20", 0.85),
    Swatch("bell", "#3f3d3b", 0.6, 0.6),
    Swatch("wood", "#57402f", 0.8),
    Swatch("cord", "#a3967c"),
    MutedBell("Cloth0a", (-0.105, 0.985), 1.15, "bell", "wood", "cord"),
    # 盾綁在前臂上，拳頭不另外轉
    Wrist("Left", "HandL", (0.43, 1.24, 0.17), lambda p: np.zeros(len(p), bool)),
    Wrist("Right", "HandR", (-0.41, 1.275, 0.17), grasp, shaft(np.array(1.265)), 0),
    Regrasp(gauntlet, WAS, GRASP, 0.94),
    Swatch("plate", "#5b5a57", 0.6, 0.6),
    Swatch("edge", "#5f5d59", 0.6, 0.65),
    Cuff("FistR", GRASP.seat, [(-0.062, 0.071), (-0.03, 0.064), (0.01, 0.06), (0.045, 0.066)], "plate", "edge"),
    Wrap("HandR", shaft(np.array([1.14, 1.385])), 0.0305, "strap", 10),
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
