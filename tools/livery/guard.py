"""守門的石衛：礦坑裡就地鑿的，石塊用灰漿砌、鐵扒釘扣住。
姿勢、骨頭與動作都不動，只換外表。
blender -b -P tools/livery/guard.py -- 石像模型 輸出"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import numpy as np

from body import Body
from herlan import Fresh, wrought
from loft import area
from steps import Paint
from stonework import Condense, Cracks, Eyes, Mortar, Region, Scour, Staple, quarried

# 臉在哪、多大
FACE = (0.0, 1.85, 0.4), 0.26


if __name__ == "__main__":
    source, out = sys.argv[-2:]
    body = Body(source)
    ahead = np.array([0.0, 0.0, 1.0])
    staples = [
        ("Head", (-0.07, 1.96), (0.06, 1.975)),
        ("Chest", (-0.13, 1.42), (0.12, 1.45)), ("Chest", (-0.36, 1.5), (-0.34, 1.64)),
        ("Hips", (0.05, 0.98), (0.2, 0.96)), ("LeftUpperLeg", (0.26, 0.6), (0.28, 0.76)), ("RightLowerLeg", (-0.33, 0.2), (-0.31, 0.33)),
    ]
    Condense(0.85).apply(body)
    Region("stone").apply(body)
    for i, (bone, a, b) in enumerate(staples):
        land = lambda p: body.hit([*p, 2.0], -ahead)
        Staple(f"staple{i}", land(a), land(b), ahead, bone, thick=0.013).apply(body)
    names = [f"staple{i}" for i in range(len(staples))]
    for step in [
        Fresh(),
        Scour(FACE),
        Paint(lambda b: (b.bone >= 0) & ~b.kept, quarried),
        Mortar(),
        Eyes(*FACE),
        Cracks(FACE),
        Paint(area(*names), wrought),
    ]:
        step.apply(body)
    body.save(out)
    print("寫出", out, len(body.tris), "面")
