"""聖騎士：衣服還沒改，先把手接好。blender -b -P tools/livery/paladin.py -- 原模型 輸出"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

from body import Body
from hands import Donor, Grasp, Sever, Wrap, Wrist
from steps import Swatch


def shaft(y):
    """錘柄的中心：模型上略微傾斜"""
    return np.stack([-0.449 - (y - 1.1) * 0.04, y, y * 0 + 0.246], -1)


def grasp(p):
    away = np.hypot(*(p - shaft(p[:, 1]))[:, [0, 2]].T)
    return (p[:, 1] > 1.13) & (p[:, 1] < 1.39) & (away > 0.034) | (p[:, 1] > 1.2) & (p[:, 1] < 1.33)


GRASP = Grasp("Right", shaft(np.array(1.265)), (0, 1, 0), (-0.436, 1.268, 0.165))


def gauntlet(body):
    """借給別人的鐵手套：拳頭加一小截手腕，不含錘柄"""
    p = body.pos
    away = np.hypot(*(p - shaft(p[:, 1]))[:, [0, 2]].T)
    held = (body.share("HandR") > 0.5) & grasp(p) & (away > 0.03)
    return held | (body.share("RightLowerArm", "HandR") > 0.9) & (p[:, 2] > 0.15) & (p[:, 1] > 1.13) & (p[:, 1] < 1.39) & (away > 0.03)


def iron_glove(color, orm):
    """金邊磨成鐵灰"""
    light = (color @ [0.3, 0.59, 0.11])[..., None]
    return np.clip(light * [0.36, 0.39, 0.43] + 0.05, 0, 0.34), np.maximum(orm, [0, 0.52, 0]) * [1, 1, 0.85]


def lend(dye=None, fine=1.0):
    return Donor(os.path.join(os.path.dirname(__file__), "../../assets/models/hero_paladin.glb"), gauntlet, GRASP, dye, fine)


STEPS = [
    Swatch("strap", "#4a211c", 0.85),
    # 盾綁在前臂上，拳頭不另外轉
    Wrist("Left", "HandL", (0.43, 1.24, 0.17), lambda p: np.zeros(len(p), bool)),
    Wrist("Right", "HandR", (-0.41, 1.275, 0.17), grasp, shaft(np.array(1.265))),
    Sever("FistR", "HandR", closed=False),
    Wrap("HandR", shaft(np.array([1.14, 1.385])), 0.0305, "strap", 10),
]

if __name__ == "__main__":
    source, out = sys.argv[-2:]
    body = Body(source)
    for step in STEPS:
        step.apply(body)
    body.save(out)
    print("寫出", out, len(body.tris), "面")
