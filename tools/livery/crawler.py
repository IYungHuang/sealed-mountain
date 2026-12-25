"""伏地爬行的巨人骨架與移動工具：雙前臂與膝蓋四點著地，站不起來。
新的爬行者：照自己的模型寫一份 joints()，動作用 Pose，腿的膝蓋著地、小腿拖在後面。"""
from dataclasses import dataclass

import numpy as np

from stance import Rig, Stand


class CrawlerRig(Rig):
    """伏地爬行的人形巨人：脊椎近似水平，手肘與膝蓋承重。
    手臂沿用 Rig 的 Reach/Hold（支援握石塊、轉石柄、前臂貼地）；
    腿部 knee 著地、腳掌拖後，不會站直。"""

    SPINE = ("Hips", "Spine", "Chest", "Neck", "Head")


@dataclass(frozen=True)
class CrawlSteps:
    """四點爬行的靜置位置：前臂腕部 (Left/Right 手) 與膝蓋 (Left/Right 腳)。
    ankle_from_knee：從膝蓋往後的靜置向量，用來讓腳踝自然拖在地面上。"""

    hand_l: tuple
    hand_r: tuple
    elbow_l: tuple
    elbow_r: tuple
    foot_l: tuple
    foot_r: tuple
    knee_way: tuple = (0, 0.25, 1)

    def arms(self, **moves):
        """moves：Left/Right → (hand_delta, elbow_delta, way)"""
        from stance import Reach

        base = {
            "Left": (self.hand_l, self.elbow_l, (0, -0.15, 1)),
            "Right": (self.hand_r, self.elbow_r, (0, -0.15, 1)),
        }
        out = {}
        for side, (h0, e0, w0) in base.items():
            dh, de, way = moves.get(side, ((0, 0, 0), (0, 0, 0), w0))
            out[side] = Reach(
                tuple(np.asarray(h0) + dh),
                tuple(np.asarray(e0) + de),
                way,
            )
        return out

    def legs(self, **moves):
        """moves：Left/Right → (foot_delta, foot_turn)"""
        base = {"Left": self.foot_l, "Right": self.foot_r}
        out = {}
        for side, f0 in base.items():
            df, turn = moves.get(side, ((0, 0, 0), (0, 0, 0)))
            kw = (self.knee_way[0] + (0.15 if side == "Left" else -0.15), self.knee_way[1], self.knee_way[2])
            out[side] = Stand(tuple(np.asarray(f0) + df), kw, turn)
        return out


@dataclass(frozen=True)
class CrawlStride:
    """四點交替爬行：左臂+右膝 與 右臂+左膝 交替前進。
    支撐期貼地等速往後推（不滑動），擺盪期抬起向前移。
    long：一整圈前進多少（模型座標）；seconds：一圈幾秒；planted：支撐期比例 0～1。"""

    long: float
    seconds: float
    planted: float = 0.6
    lift_arm: float = 0.18
    lift_leg: float = 0.10
    bob: float = 0.03
    sway: float = 0.06

    def point(self, phase, lift):
        """回傳 (z_offset, y_offset)。phase 會自動 wrap 到 [0, 1)。"""
        u = phase % 1.0
        half = self.long / 2
        if u < self.planted:
            t = u / self.planted
            return half - t * self.long, 0.0
        t = (u - self.planted) / (1.0 - self.planted)
        return -half + t * self.long, lift * float(np.sin(np.pi * t))

    def clip(self, name, pose_at, steps=16):
        from stance import Clip

        keys = [(i / steps * self.seconds, pose_at(i / steps)) for i in range(steps)]
        keys.append((self.seconds, pose_at(0.0)))
        return Clip(name, *keys)
