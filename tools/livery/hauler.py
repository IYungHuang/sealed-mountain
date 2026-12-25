"""搬石衛：守門石衛的同一副身體，多了走路與推車。原本的動作都留著。
blender -b -P 不需要；python3 tools/livery/hauler.py assets/models/guard_stone.glb assets/models/foe_hauler.glb"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import Glb
from stance import Clip, Hold, Pose, Reach, Rig, Stand, Stride, walking


class StoneRig(Rig):
    """石頭身體沒有肩骨與脖子，上臂直接接在胸口"""

    SPINE = ("Hips", "Spine", "Chest", "Head")

    def limb(self, side, reach, spin, where, label):
        bend = super().limb(side, reach, spin, where, label)
        spin.pop(f"{side}Shoulder")
        return bend


def both(hand, elbow, way):
    m = lambda p: (-p[0], p[1], p[2])
    return {"Left": Reach(hand, elbow, way), "Right": Reach(m(hand), m(elbow), m(way))}


def feet(left, right, knee=0.2):
    """左右腳各踩在 (x, 高, z)，膝蓋朝前"""
    return {"Left": Stand(left, (knee, 0, 1)), "Right": Stand(right, (-knee, 0, 1))}


HOME = feet((0.34, 0.14, 0.02), (-0.34, 0.14, -0.02))
# 站著：兩臂垂著、微微離身
STILL = Pose({"Hips": (0, 0, 0), "Spine": (2, 0, 0), "Chest": (3, 0, 0), "Head": (-3, 0, 0)}, both((0.84, 0.8, 0.12), (1.3, 1.1, -0.5), (0.0, -0.95, 0.25)), (0, -0.03, 0), HOME)

# 推車：先蹲低、兩手抵住車尾，再整個身體壓上去蹬直
WEDGE = feet((0.34, 0.14, 0.3), (-0.36, 0.17, -0.42))
GRIP = Pose({"Hips": (12, 0, 0), "Spine": (14, 0, 0), "Chest": (12, 0, 0), "Head": (-28, 0, 0)}, both((0.5, 0.95, 0.52), (1.3, 0.9, -0.3), (-0.15, 0.55, 0.8)), (0, -0.14, -0.08), WEDGE)
COCK = Pose({"Hips": (6, 0, 0), "Spine": (8, 0, 0), "Chest": (6, 0, 0), "Head": (-14, 0, 0)}, both((0.56, 1.0, 0.4), (1.35, 0.95, -0.4), (-0.15, 0.6, 0.75)), (0, -0.17, -0.2), WEDGE)
SHOVE = Pose({"Hips": (20, 0, 0), "Spine": (18, 0, 0), "Chest": (12, 0, 0), "Head": (-40, 0, 0)}, both((0.42, 0.98, 1.12), (1.2, 0.9, 0.2), (-0.1, 0.45, 0.88)), (0, -0.12, 0.2), WEDGE)
FOLLOW = Pose({"Hips": (17, 0, 0), "Spine": (16, 0, 0), "Chest": (12, 0, 0), "Head": (-34, 0, 0)}, both((0.46, 0.9, 1.05), (1.25, 0.9, 0.1), (-0.1, 0.35, 0.93)), (0, -0.15, 0.18), WEDGE)

CLIPS = [
    # 石頭很重：步子短、慢，踩下去沉一下
    walking("Walk", STILL, Stride(0.96, 1.5, 0.66, 0.09, 0.03, 0.06, 18), 9, 6),
    Clip("WindupHaul", (0, STILL), (0.033, STILL), (0.24, GRIP), (0.45, COCK), (0.733, COCK)),
    Clip("StrikeHaul", (0, COCK), (0.033, COCK), (0.267, SHOVE), (0.42, FOLLOW), (0.667, STILL)),
]


def main(src, out):
    glb = Glb(src)
    holds = {s: Hold(f"{s}Hand", (k * 0.83, 0.76, 0.02), (k * -0.03, -0.34, 0.06), 40) for s, k in (("Left", 1), ("Right", -1))}
    rig = StoneRig(glb, holds, bend=60, ease=0.1)
    for clip in CLIPS:
        clip.write(rig)
    glb.save(out)
    print("OK", out, [a["name"] for a in glb.json["animations"]])


if __name__ == "__main__":
    main(*sys.argv[1:])
