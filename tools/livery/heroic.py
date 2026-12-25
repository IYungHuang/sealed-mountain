"""把寫實比例的人形拉成巍峨比例：縮頭、寬肩厚胸、收腰、長腿。

變形是一個純函式。模型的頂點、骨架的關節、掛件的位置與「哪些面算石殼」的界線都走同一個，
才不會模型拉長了、胸窗與手肘還留在原來的高度。座標一律是身高 2、腳底 0、面向 +Z。
"""
from dataclasses import dataclass, replace

import numpy as np

from steps import smooth


@dataclass(frozen=True)
class Heroic:
    #: 頭縮多少，從哪裡開始縮
    head: float = 0.21
    collar: float = 1.60
    #: 肩與胸廓加寬、加厚；手臂跟著往外移
    shoulder: float = 0.16
    depth: float = 0.12
    arm_out: float = 0.032
    waist: float = 0.05
    #: 腿每單位拉長多少
    leg: float = 0.075

    def _tall(self, y):
        return y + self.leg * np.minimum(y, 1.0)

    def at(self, points):
        """(n, 3) 的點變形之後在哪裡"""
        x, y, z = np.asarray(points, "f8").reshape(-1, 3).T
        less = 1.0 - self.head * smooth(self.collar - 0.04, self.collar + 0.12, y)
        x, z, y = x * less, z * less, self.collar + (y - self.collar) * less
        broad = smooth(1.16, 1.48, y) * smooth(1.70, 1.56, y)
        x, z = x * (1.0 + self.shoulder * broad), z * (1.0 + self.depth * broad)
        x = x * (1.0 - self.waist * smooth(0.84, 1.02, y) * smooth(1.22, 1.06, y))
        x = x + np.sign(x) * self.arm_out * smooth(0.22, 0.34, np.abs(x)) * smooth(0.82, 1.30, y)
        # 整體縮回身高 2
        top = self._tall(self.collar + (2.0 - self.collar) * (1.0 - self.head))
        return np.stack([x, self._tall(y) * 2.0 / top, z], 1)

    def spot(self, p):
        return tuple(float(v) for v in self.at([p])[0])

    def height(self, y):
        """身體中線上某個高度變形之後多高"""
        return self.spot((0.0, y, 0.0))[1]

    def turn(self, points, normals):
        """表面朝向跟著變形轉，保留原本的平滑與貼圖接縫"""
        e = 1e-4
        j = np.stack([(self.at(points + d) - self.at(points - d)) / (2 * e) for d in np.eye(3) * e], 2)
        n = np.einsum("nji,nj->ni", np.linalg.inv(j), normals)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

    def fit(self, body):
        """照原本模型量好的 APose，換成變形之後的"""
        joints = {k: self.spot(getattr(body, k)) for k in ("shoulder", "elbow", "wrist", "thigh", "knee", "ankle", "grip")}
        return replace(
            body,
            trunk=tuple((self.height(y), z) for y, z in body.trunk),
            armpit=tuple((q[1], q[0]) for q in (self.spot((x, y, 0.0)) for y, x in body.armpit)),
            crotch=tuple(self.height(y) for y in body.crotch),
            **joints,
        )

    def reshape(self, glb):
        """直接改模型第一個網格的頂點與法線，回傳每個頂點原本（身高 2）的位置"""
        at = glb.json["meshes"][0]["primitives"][0]["attributes"]
        pos = glb.read(at["POSITION"]).astype("f8")
        lo, hi = pos.min(0), pos.max(0)
        size = 2.0 / (hi[1] - lo[1])
        foot = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
        was = (pos - foot) * size
        at["POSITION"] = glb.add((self.at(was) / size + foot).astype("f4"), "VEC3", True)
        at["NORMAL"] = glb.add(self.turn(was, glb.read(at["NORMAL"]).astype("f8")).astype("f4"), "VEC3")
        return was
