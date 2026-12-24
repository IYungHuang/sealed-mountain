"""四條腿的身體。骨架跟人的一樣從臀部往前累加，只是脊椎是橫的；四條腿都用「蹄子踩在哪」來描述。
新的走獸：照自己的模型寫一份 joints()，動作用 Pose，腿的名字是 LeftFront、RightFront、LeftHind、RightHind。"""
from riser import Chain, Joint
from stance import Rig, Stand
from steps import smooth

FRONT, HIND = ("LeftFront", "RightFront"), ("LeftHind", "RightHind")


class QuadRig(Rig):
    """沒有手；頭頸與尾巴都算在脊椎裡。前腳的膝蓋往前頂，後腳的飛節往後頂"""

    SPINE = ("Hips", "Spine", "Chest", "Neck", "Head", "Tail1", "Tail2")


def limb(name, root, upper, lower, foot):
    """一條腿的三根骨頭；左右對稱，座標給左邊的"""
    out = {}
    for side, s in (("Left", 1), ("Right", -1)):
        at = [(s * p[0], p[1], p[2]) for p in (upper, lower, foot)]
        leg = side + name
        out[leg + "UpperLeg"] = Joint(at[0], root)
        out[leg + "LowerLeg"] = Joint(at[1], leg + "UpperLeg")
        out[leg + "Foot"] = Joint(at[2], leg + "LowerLeg")
    return out


def leg_region(leg, joints, where, soft=(0.06, 0.035)):
    """一條腿：在膝蓋與腳踝換骨頭。where：這條腿佔哪裡"""
    knee, foot = joints[leg + "LowerLeg"].at[1], joints[leg + "Foot"].at[1]
    bones = [leg + n for n in ("UpperLeg", "LowerLeg", "Foot")]
    return Chain(bones, [(-knee, soft[0]), (-foot, soft[1])], lambda p: -p[:, 1], where)


class Steps:
    """四隻蹄子的靜置位置；要改哪一隻就說往哪移"""

    def __init__(self, joints):
        self.home = {leg: joints[leg + "Foot"].at for leg in FRONT + HIND}

    def stand(self, leg, move=(0, 0, 0), turn=(0, 0, 0)):
        x, y, z = (a + b for a, b in zip(self.home[leg], move))
        return Stand((x, y, z), (0, 0, 1 if leg in FRONT else -1), turn)

    def legs(self, **moves):
        """moves：腿名 → (移動, 蹄子的轉向)；沒寫的站在原地"""
        return {leg: self.stand(leg, *moves.get(leg, ())) for leg in self.home}


def side_of(leg):
    s = 1 if leg.startswith("Left") else -1
    return lambda p: smooth(0.0, 0.05, s * p[:, 0])
