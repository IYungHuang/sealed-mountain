"""弓手：當年守在風井口的城防弓兵。blender -b -P tools/livery/archer.py -- 原模型 輸出"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

from body import Body
from crest import bar, gate, larger
from hands import Center, Cuff, Grasp, Transplant, Wrap, Wrist
from mage import lend
from parts import PiercedTag
from steps import Badge, Blank, Drop, Dye, Lining, Paint, Reseat, Swatch, noise, rgb, smooth

WOOL, HOSE, DUST = rgb("#8a7253"), rgb("#5f5243"), rgb("#64574a")
HIDE, GREY, SKIN = rgb("#5e4634"), rgb("#a09a90"), rgb("#8f6b55")
SPARE_BELT = ((0 + 0.5) / 32, (7 + 0.5) / 32)
SPARE_LEAD, SPARE_CORD = ((20 + 0.5) / 32, (5 + 0.5) / 32), ((24 + 0.5) / 32, (26 + 0.5) / 32)


def greenness(c):
    """原本的綠布是 1，皮件是 0，交界是中間值"""
    return smooth(1.1, 1.24, c[..., 1] / np.maximum(c[..., 0], 1e-3))


def garment(b):
    """綠布，加上皮件邊緣沾到綠的地方"""
    c = b.color
    return (b.bone >= 0) & (c[..., 1] > c[..., 0] * 0.86) & (c[..., 1] > c[..., 2] * 1.04) & (c[..., 1] < 0.45)


def flesh(b):
    c = b.color
    return b.texels("Head", "Neck", "Chest") & (c[..., 0] > 0.42) & (c[..., 0] > c[..., 2] * 1.18) & (b.at[..., 1] > 1.6) & (b.at[..., 2] > 0)


def wool(at, facing, old):
    """褪色羊毛：肩頭曬得最淡，下襬沾灰，摺子照原本的明暗"""
    lum = old @ [0.3, 0.59, 0.11]
    shade = np.clip(0.55 + lum * 1.9, 0.6, 1.25)
    weave = noise(at * [1, 0.4, 1], 190, 1) * 0.5 + noise(at, 14, 2) * 0.5
    legs = smooth(0.66, 0.6, at[:, 1])[:, None]
    base = WOOL + (HOSE - WOOL) * legs
    sun = 1 + 0.14 * smooth(0.3, 1, facing[:, 1]) - 0.1 * smooth(1.5, 0.7, at[:, 1])
    color = base * (shade * sun * (0.84 + 0.26 * weave))[:, None]
    dirt = (smooth(0.86, 0.64, at[:, 1] + 0.08 * noise(at, 11, 4)) * 0.45)[:, None]
    return color + (DUST * 0.8 - color) * dirt


def outfit(at, facing, old):
    lum = old @ [0.3, 0.59, 0.11]
    hide = HIDE * np.clip(0.45 + lum * 3, 0.5, 1.6)[:, None]
    cloth = greenness(old)[:, None]
    return hide + (wool(at, facing, old) - hide) * cloth, 0.92, 0


def weathered(at, facing, old):
    """二十年後的臉：曬黑、眼下凹、法令紋、灰白的鬍子"""
    x, y = np.abs(at[:, 0]), at[:, 1]
    lum = old @ [0.3, 0.59, 0.11]
    color = SKIN * np.clip(lum / 0.66, 0.25, 1.2)[:, None]
    line = lambda d, w: np.exp(-((d / w) ** 2))
    bag = line(y - (1.828 - 4 * (x - 0.032) ** 2), 0.0035) * smooth(0.06, 0.045, x) * smooth(0.01, 0.018, x)
    fold = line(x - (0.02 + (1.8 - y) * 0.55), 0.003) * smooth(1.765, 1.775, y) * smooth(1.81, 1.8, y)
    crow = line((y - 1.848) - 0.35 * (x - 0.055) * np.sign(np.sin(x * 900)), 0.0025) * smooth(0.052, 0.058, x)
    color = color * (1 - 0.42 * np.maximum(np.maximum(bag, fold), crow * 0.7))[:, None]
    # 鬍子：下巴與兩頰，唇上一道；嘴唇留著
    chin = smooth(1.772, 1.756, y - 0.9 * np.maximum(x - 0.03, 0))
    lip = smooth(0.034, 0.026, x) * smooth(1.772, 1.776, y) * smooth(1.792, 1.785, y)
    mouth = smooth(0.026, 0.021, x) * smooth(0.0065, 0.004, np.abs(y - 1.766))
    hair = noise(at * [1, 0.22, 1], 420, 6)
    beard = np.maximum(chin, lip) * (1 - mouth) * smooth(1.67, 1.7, y) * (0.55 + 0.45 * smooth(0.3, 0.6, hair))
    color = color + (GREY * (0.55 + 0.6 * hair)[:, None] - color) * beard[:, None]
    return color, 0.7, 0


def hands(b):
    c = b.origin
    return b.texels("Hand*", "LeftLowerArm", "RightLowerArm") & (c[..., 0] > 0.42) & (c[..., 0] > c[..., 2] * 1.18) & (c[..., 2] > 0.25)


def tanned(at, facing, old):
    return old * [0.68, 0.64, 0.6], 0.75, 0


def fletch(old):
    """箭羽不用紅色：灰雁毛"""
    red = ((old[:, 0] > 0.3) & (old[:, 0] > old[:, 1] * 2.5))[:, None]
    return np.where(red, rgb("#b9b3a5") ** 2.2, old)


def well(x, y):
    """風井口：圓的底"""
    return np.hypot(x, y + 0.02) - 0.115


def inward(b):
    """衣襬朝腿的那一面"""
    away = b.at * [1, 0, 1]
    return b.texels("Cloth*") & ((b.facing * away).sum(-1) < -0.02)


CREST = [larger(f, 0.62) for f in (well, gate, bar)]
SLEEVE = [larger(f, 0.42) for f in (well, gate, bar)]
def gusset(p):
    """胯下看不見的裡布：跨步時會往前刺穿袍子"""
    return (np.abs(p[:, 0]) < 0.07) & (p[:, 1] > 0.74) & (p[:, 1] < 0.95) & (p[:, 2] > -0.08) & (p[:, 2] < 0.1)


def fists(p):
    """原本兩隻手是一團，還黏著舊弓的殘片，整個換掉"""
    return p[:, 1] > 0


def bare(color, orm):
    """曬黑的手：和臉同一個膚色"""
    return color * [0.66, 0.53, 0.45], orm


def hold(side):
    """弓的握把橫在手心；靜置時弓身朝身體內側，拇指也朝內"""
    x = 1 if side == "Left" else -1
    return Grasp(side, (0.275 * x, 0.9, 0.155), (-0.942 * x, -0.336, 0), (0.287 * x, 0.965, 0.098))


def forearm(side):
    """前臂末端：位置與方向"""
    x = 1 if side == "Left" else -1
    elbow, wrist = np.array([0.32 * x, 1.25, -0.03]), np.array([0.29 * x, 0.975, 0.09])
    return lambda: (wrist, (wrist - elbow) / np.linalg.norm(wrist - elbow))


HOLDS = (hold("Left"), hold("Right"))
FIST = lend(bare, 0.7)

STEPS = [
    Drop(("Cloth*", "Hips", "LeftUpperLeg", "RightUpperLeg"), gusset),
    Paint(flesh, weathered),
    Paint(hands, tanned),
    Paint(garment, outfit),
    Blank(SPARE_LEAD, 0.0145, "#8d9196", 0.45, 0.6),
    Blank(SPARE_CORD, 0.0145, "#2e261f", 0.9, 0),
    Blank(SPARE_BELT, 0.0145, "#33251e", 0.8, 0),
    Reseat((-0.3, 0.93, 0), (0.3, 1.04, 0.3), SPARE_BELT),
    Lining(inward, "#4d4a40"),
    Badge(lambda b: b.texels("Chest", "Spine"), (0.095, 1.49, 0), CREST, "#3d5a35", "#d8d0bd", pitch=0.014, dot=0.0036),
    # 兩臂都有：出招的鏡頭看到的是右側
    *(
        Badge(lambda b, k=k: b.texels(k + "UpperArm", k + "Shoulder", "Chest"), (0, 1.42, 0), SLEEVE, "#3d5a35", "#d8d0bd", (x, 0, 0), 0.013, 0.003)
        for k, x in (("Left", 1), ("Right", -1))
    ),
    Dye("gear", fletch),
    PiercedTag("Chest", (0.0, 1.47), (0.021, 0.029), [(0.021, 1.55), (0.03, 1.6), (0.024, 1.66)], SPARE_LEAD, SPARE_CORD),
    Drop(("HandL", "HandR"), fists),
    Swatch("palm", "#6e4a39", 0.8),
    Swatch("bracer", "#3a2b21", 0.85),
    Swatch("seam", "#4d3a2c", 0.85),
    *(Center(k, (0.32 * x, 1.25, -0.03), (0.29 * x, 0.975, 0.09)) for k, x in (("Left", 1), ("Right", -1))),
    *(Wrist(k, "Hand" + k[0], (0.29 * x, 0.975, 0.09), fists, band=0) for k, x in (("Left", 1), ("Right", -1))),
    *(Transplant(FIST, h, 0.95) for h in HOLDS),
    # 右手常常空著：把原本握柄的洞補起來
    Wrap("FistR", (HOLDS[1].pivot - HOLDS[1].axis * 0.022, HOLDS[1].pivot + HOLDS[1].axis * 0.024), 0.027, "palm", 1),
    *(Cuff(f"Twist{h.side[0]}2", forearm(h.side), [(-0.07, 0.057), (-0.03, 0.054), (0.0, 0.047), (0.014, 0.036)], "bracer", "seam") for h in HOLDS),
]

if __name__ == "__main__":
    source, out = sys.argv[-2:]
    body = Body(source)
    for step in STEPS:
        step.apply(body)
    body.save(out)
    print("寫出", out, len(body.tris), "面")
