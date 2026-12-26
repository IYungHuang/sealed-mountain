"""法師：當年替封坑隊算時間的學者。blender -b -P tools/livery/mage.py -- 原模型 輸出"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

from body import Body
from crest import bar, gate, larger
from hands import Donor, Grasp, Sever, Wrap, Wrist
from parts import Coif, KnottedCord, SurveyRod
from steps import Badge, Drop, Iron, Lining, Paint, Squeeze, Swatch, noise, rgb, smooth, solid

INK, DUST, HAIR = rgb("#414650"), rgb("#5b564c"), rgb("#a3a29d")
HIDE, IRON, WOOD, SKIN = rgb("#40332b"), rgb("#6a6d70"), rgb("#4f3f33"), rgb("#94735f")
MIDDLE = 0.028


def light(old):
    return old @ [0.3, 0.59, 0.11]


def staff(b):
    return b.texels("HandR") & (np.hypot(b.at[..., 0] + 0.322, b.at[..., 2] - 0.287) < 0.03) & ((b.at[..., 1] < 1.19) | (b.origin[..., 0] < 0.42))


def mask(b):
    """臉的正面：整塊都是臉，不看顏色"""
    x, y = (b.at[..., 0] - MIDDLE) / 0.066, (b.at[..., 1] - 1.775) / 0.088
    return b.texels("Head", "Neck", "Chest") & (np.hypot(x, y) < 1) & (b.at[..., 2] > 0.045)


def face(b):
    c = b.origin
    skin = (c[..., 0] > c[..., 1] * 1.1) & (c.min(-1) > 0.25) & (b.at[..., 1] > 1.46) & (b.at[..., 2] > -0.06)
    return mask(b) | b.texels("Head", "Neck", "Chest") & solid(skin, b.bone >= 0, 4)


def hair(b):
    c = b.origin
    pale = (c.min(-1) > 0.4) & (c[..., 1] < c[..., 0] * 1.22) & (b.at[..., 1] > 1.35) & (np.abs(b.at[..., 0] - MIDDLE) < 0.15)
    return b.texels("Head", "Neck", "Chest", "LeftShoulder", "RightShoulder") & solid(pale, b.bone >= 0, 5) & ~face(b)


def girdle(b):
    return b.texels("Hips", "Spine", "Chest", "Cloth*") & (b.at[..., 1] > 0.6) & (b.at[..., 1] < 1.3)


def belt(b):
    c = b.origin
    return girdle(b) & (c[..., 0] > c[..., 1] * 1.12)


def buckle(b):
    c = b.origin
    return girdle(b) & (b.at[..., 1] > 0.85) & (c.max(-1) - c.min(-1) < 0.13) & (c.max(-1) > 0.25)


def robe(b):
    """剩下的布，連同原本的金線刺繡"""
    c = b.origin
    cloth = b.texels("Hips", "Spine", "Chest", "Cloth*", "Neck", "Left*", "Right*") & (b.at[..., 1] > 0.05)
    boots = b.texels("LeftFoot", "RightFoot", "LeftLowerLeg", "RightLowerLeg") & (c[..., 0] > c[..., 1] * 1.05)
    inside = b.texels("HandL", "HandR") & (c[..., 1] > c[..., 0] * 0.95)
    spill = b.texels("Head") & (c[..., 1] > c[..., 0] * 1.22)
    return inside | spill | cloth & ~boots & ~hair(b) & ~face(b) & ~buckle(b) & ~belt(b)


def wool(at, facing, old):
    """墨靛：肩頭曬淡，下襬磨白沾灰；刺繡只留壓過的痕跡"""
    shade = np.clip(0.72 + light(old) * 1.1, 0.8, 1.12)
    weave = noise(at * [1, 0.35, 1], 170, 1) * 0.5 + noise(at, 13, 2) * 0.5
    sun = 1 + 0.22 * smooth(0.2, 1, facing[:, 1]) - 0.08 * smooth(1.3, 0.4, at[:, 1])
    color = INK * (shade * sun * (0.84 + 0.28 * weave))[:, None]
    dirt = (smooth(0.34, 0.1, at[:, 1] + 0.1 * noise(at, 10, 4)) * 0.5)[:, None]
    return color + (DUST - color) * dirt, 0.95, 0


def grey(at, facing, old):
    strand = noise(at * [1, 0.12, 1], 330, 6)
    return HAIR * (np.clip(light(old) / 0.8, 0.55, 1.1) * (0.78 + 0.3 * strand))[:, None], 0.8, 0


def leather(at, facing, old):
    return HIDE * np.clip(0.55 + light(old) * 2, 0.6, 1.6)[:, None], 0.8, 0


def iron(at, facing, old):
    return IRON * np.clip(light(old) * 1.7, 0.4, 1.25)[:, None], 0.5, 0.7


def wood(at, facing, old):
    grain = noise(at * [1, 0.06, 1], 260, 3)
    return WOOD * (0.75 + 0.45 * grain)[:, None], 0.8, 0


def tired(at, facing, old):
    """熬夜的臉：原貼圖口鼻的紅斑去掉，留下眼窩、法令紋與淡淡的唇"""
    x, y = np.abs(at[:, 0] - MIDDLE), at[:, 1]
    lum = light(old)
    # 臉的下半張不信原貼圖的明暗
    low = smooth(1.782, 1.772, y) * smooth(1.66, 1.68, y) * smooth(0.07, 0.055, x)
    lum = lum + (0.72 - lum) * low
    color = SKIN * np.clip(lum / 0.72, 0.22, 1.12)[:, None]
    line = lambda d, w: np.exp(-((d / w) ** 2))
    mouth = line(y - 1.727, 0.0022) * smooth(0.024, 0.017, x)
    lips = line(y - 1.727, 0.0075) * smooth(0.025, 0.014, x)
    nose = line(y - 1.752, 0.003) * line(x - 0.008, 0.005)
    fold = line(x - (0.018 + (1.765 - y) * 0.5), 0.003) * smooth(1.722, 1.732, y) * smooth(1.768, 1.758, y)
    bag = line(y - (1.787 - 4 * (x - 0.034) ** 2), 0.0032) * smooth(0.06, 0.048, x) * smooth(0.012, 0.02, x)
    color = color * (1 - 0.55 * mouth - 0.3 * nose - 0.16 * np.maximum(fold, bag))[:, None]
    return color * (1 - lips[:, None] * [0.12, 0.3, 0.26]), 0.75, 0


def hands(b):
    c = b.origin
    return b.texels("Hand*", "LeftLowerArm", "RightLowerArm") & (c[..., 0] > 0.42) & (c[..., 0] > c[..., 2] * 1.18) & (c[..., 2] > 0.25)


def tanned(at, facing, old):
    return old * [0.68, 0.64, 0.6], 0.75, 0


def slate(x, y):
    """計時板：豎的長方形，上緣是圓的"""
    side, top = np.abs(x) - 0.085, np.hypot(x, np.maximum(y - 0.06, 0)) - 0.085
    return np.maximum(np.maximum(side, -0.15 - y), top)


def inward(b):
    """袖口與袍襬朝裡的那一面"""
    sleeve = b.texels("LeftLowerArm", "RightLowerArm") & (b.facing[..., 1] < -0.35)
    skirt = b.texels("Cloth*") & (((b.at - [MIDDLE, 0, -0.06]) * [1, 0, 1] * b.facing).sum(-1) < -0.02)
    return (sleeve | skirt) & (b.origin[..., 1] > b.origin[..., 0] * 0.9)


def brim(turn):
    """帽緣：額頭露到髮際，兩側蓋住耳朵，後面到頸窩"""
    return 38 - 74 * smooth(28, 88, turn)


ROD = (-0.3235, 0.286)


def grasp(p):
    """握杖的拳頭：離杖有點距離的都算，加上被手指包住的那一截杖"""
    away = np.hypot(p[:, 0] - ROD[0], p[:, 2] - ROD[1])
    return (p[:, 1] > 1.2) & (p[:, 1] < 1.42) & (away > 0.029) | (p[:, 1] > 1.235) & (p[:, 1] < 1.375)


def fist(body):
    """借給別人的握拳：去掉杖和袖子"""
    p = body.pos
    away = np.hypot(p[:, 0] - ROD[0], p[:, 2] - ROD[1])
    c = body.color[tuple(np.clip((body.uv[:, ::-1] * 2048).astype(int), 0, 2047).T)]
    return (body.share("HandR") > 0.5) & grasp(p) & (away > 0.024) & (c[:, 0] > c[:, 1] * 1.1) & (c[:, 0] > 0.3)


def lend(dye=None, fine=1.0):
    held = Grasp("Right", (ROD[0], 1.29, ROD[1]), (0, 1, 0), (-0.322, 1.308, 0.212))
    return Donor(os.path.join(os.path.dirname(__file__), "../../assets/models/hero_mage.glb"), fist, held, dye, fine)


def gloved():
    """戴深色皮手套的同一隻手：握得貼柄，指節不外翹；要鐵的部分交給護腕"""

    def leather(color, orm):
        light = (color @ [0.3, 0.59, 0.11])[..., None]
        return np.clip(light * [0.27, 0.215, 0.175], 0, 0.3), np.maximum(orm, [0, 0.78, 0]) * [1, 1, 0]

    return lend(leather, 0.8)


def crest(scale):
    return [larger(f, scale) for f in (slate, gate, bar)]


STEPS = [
    Iron(robe, 0.45),
    Iron(mask, 0.25),
    Paint(robe, wool),
    Paint(staff, wood),
    Paint(face, tired),
    Paint(hands, tanned),
    Paint(hair, grey),
    Paint(belt, leather),
    Paint(buckle, iron),
    Lining(inward, "#4a4658"),
    Badge(lambda b: b.texels("Cloth*", "Hips"), (MIDDLE, 0.76, 0), crest(1.0), "#222b4a", "#c9c6d8", pitch=0.016, dot=0.0044),
    *(
        Badge(lambda b, k=k: b.texels(k + "UpperArm", k + "Shoulder", "Chest"), (0, 1.41, -0.05), crest(0.42), "#222b4a", "#c9c6d8", (x, 0, 0), 0.013, 0.003)
        for k, x in (("Left", 1), ("Right", -1))
    ),
    Drop(("HandR",), lambda p: p[:, 1] > 1.42),
    # 舊杖在拳頭上方斷成一圈木刺，新桿和皮條會蓋住
    Drop(("HandR",), lambda p: (p[:, 1] > 1.372) & (np.hypot(p[:, 0] - ROD[0], p[:, 2] - ROD[1]) < 0.03) & (p[:, 1] < 1.41)),
    Squeeze("Head", (-1, 1.74, -0.12), (1, 1.88, 0.06), MIDDLE, 0.098),
    Swatch("wood", "#4f3f33"),
    Swatch("mark", "#a59f90"),
    Swatch("iron", "#5a5d61", 0.5, 0.7),
    Swatch("face", "#8e8a80", 0.7, 0, 1),
    Swatch("cap", "#3a3e47"),
    Swatch("strap", "#3b2f28", 0.85),
    Swatch("cord", "#8a7d64"),
    Swatch("again", "#7d443a"),
    SurveyRod("HandR", ROD, 1.39, 1.99, (1.83, 0.078), "wood", "mark", "iron", "face"),
    Coif("Head", (MIDDLE, 1.8, -0.015), brim, "cap"),
    KnottedCord(0.115, 1.24, 0.6, (1.13, 1.07, 1.01, 0.92, 0.86, 0.69), "cord", "again"),
    Wrist("Left", "HandL", (0.36, 1.03, -0.02), lambda p: p[:, 1] > 0, loose=0.4),
    Wrist("Right", "HandR", (-0.29, 1.315, 0.215), grasp, (ROD[0], 1.29, ROD[1]), loose=0.4),
    Sever("FistR", "HandR", closed=False),
    Wrap("HandR", ((ROD[0], 1.19, ROD[1]), (ROD[0], 1.42, ROD[1])), 0.0275, "strap"),
]

if __name__ == "__main__":
    source, out = sys.argv[-2:]
    body = Body(source)
    for step in STEPS:
        step.apply(body)
    body.save(out)
    print("寫出", out, len(body.tris), "面")
