"""通用角色碰撞體擬合與離線動作防穿模避讓層（ClearancePass）。

與 client/game/pose/collider.ts 共用同一份 ColliderSpec 契約（寫入 glTF scenes[0].extras.colliders），
不綁死人形 19 骨：正反派、四足、龍或多肢角色只要提供骨段清單或既有 extras.colliders 即可共用。
"""
from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass

import numpy as np


@dataclass(frozen=True)
class ColliderSpec:
    bone: str
    group: str
    radius: float
    to: str = None
    start: tuple = None
    end: tuple = None

    def to_dict(self):
        return {k: list(v) if isinstance(v, tuple) else v for k, v in asdict(self).items() if v is not None}


#: 常見人形身體膠囊對（非人形角色只需傳入自己的骨段清單）
HUMANOID_BODY_PAIRS = (
    ("Chest", "Hips", "body", 0.17),
    ("Head", None, "head", 0.12),
    ("LeftUpperLeg", "LeftLowerLeg", "limb", 0.115),
    ("RightUpperLeg", "RightLowerLeg", "limb", 0.115),
    ("LeftLowerLeg", "LeftFoot", "limb", 0.095),
    ("RightLowerLeg", "RightFoot", "limb", 0.095),
)


#: 布骨的名字。衣服下襬有一半權重在腿上，把它量進去，腿就會粗到把自己的衣服頂起來
DRAPES = ("Cape", "Cloth")
#: 四肢至少要看得到這麼長一段才量，不然量到的是蓋在外面的衣服（長衣底下的大腿沒有做出來）
SEEN = 0.5


def fit_colliders(actor, pairs=HUMANOID_BODY_PAIRS):
    """依實際蒙皮頂點的 85 百分位自動擬合各肢體膠囊外包半徑。"""
    g = actor.glb
    prim = g.json["meshes"][0]["primitives"][0]
    pos = g.read(prim["attributes"]["POSITION"]).astype("f8")
    ji = g.read(prim["attributes"]["JOINTS_0"])
    jw = g.read(prim["attributes"]["WEIGHTS_0"])
    skin_joints = g.json["skins"][0]["joints"]
    joint_idx = {g.json["nodes"][ni]["name"]: idx for idx, ni in enumerate(skin_joints)}
    drapes = [idx for name, idx in joint_idx.items() if name.startswith(DRAPES)]
    bare = (np.isin(ji, drapes) * jw).sum(1) < 0.02

    specs = []
    for a, b, group, fallback in pairs:
        if a not in actor.by_name or (b and b not in actor.by_name):
            continue
        wa = actor.rest(a)
        pa = wa[:3, 3]
        pb = actor.rest(b)[:3, 3] if b else pa
        ab = pb - pa
        ab_sq = float(ab @ ab)
        idx_a = joint_idx.get(a, -1)
        mask = bare & (((ji == idx_a) * jw).sum(1) > 0.5) if idx_a >= 0 else np.zeros(len(pos), bool)
        pts = pos[mask]
        t = np.clip(((pts - pa) @ ab) / max(ab_sq, 1e-6), 0.0, 1.0)
        # 落在關節以外的點（髖上面的衣服）不算看得到腿
        on = t[(t > 0) & (t < 1)]
        hidden = group == "limb" and (len(on) < 12 or np.ptp(np.percentile(on, (5, 95))) < SEEN)
        if len(pts) >= 12 and not hidden:
            if ab_sq > 1e-6:
                proj = pa + t[:, None] * ab
                d = np.linalg.norm(pts - proj, axis=1)
            else:
                d = np.linalg.norm(pts - pa, axis=1)
            d = d[(d > 0.02) & (d < 0.45)]
            r = float(np.percentile(d, 85)) if len(d) >= 12 else fallback
            r = max(fallback * 0.85, min(fallback * 1.45, r))
        else:
            r = fallback
        specs.append(ColliderSpec(bone=a, to=b, group=group, radius=round(r, 4)))
    return specs


def write_colliders(glb, specs):
    """將 ColliderSpec 寫入 glTF scenes[0].extras.colliders，供執行期與測試共用。"""
    scene = glb.json["scenes"][glb.json.get("scene", 0)]
    scene.setdefault("extras", {})["colliders"] = [s.to_dict() for s in specs]


def bone_local_sample(actor, bone_name, max_points=96):
    """取出主要綁定在 bone_name 上的蒙皮頂點（骨頭本地座標，均勻抽樣）。"""
    g = actor.glb
    prim = g.json["meshes"][0]["primitives"][0]
    pos = g.read(prim["attributes"]["POSITION"]).astype("f8")
    ji = g.read(prim["attributes"]["JOINTS_0"])
    jw = g.read(prim["attributes"]["WEIGHTS_0"])
    skin_joints = g.json["skins"][0]["joints"]
    joint_idx = {g.json["nodes"][ni]["name"]: idx for idx, ni in enumerate(skin_joints)}
    if bone_name not in joint_idx:
        return np.zeros((0, 3), "f8")
    idx = joint_idx[bone_name]
    mask = ((ji == idx) * jw).sum(1) > 0.5
    pts = pos[mask]
    if not len(pts):
        return np.zeros((0, 3), "f8")
    if len(pts) > max_points:
        step = max(1, len(pts) // max_points)
        pts = pts[::step][:max_points]
    inv = np.linalg.inv(actor.rest(bone_name))
    return (pts - actor.rest(bone_name)[:3, 3]) @ inv[:3, :3].T


class ClearanceRule(ABC):
    """單條避讓規則：給定當格世界矩陣，回傳指定骨頭需要的世界推離位移。"""

    def __init__(self, bone):
        self.bone = bone

    @abstractmethod
    def push(self, actor, world_mats, pts_world):
        """回傳長度 3 的世界推離向量（無穿透回傳零向量）。"""


class FloorClearance(ClearanceRule):
    """武器／裝備蒙皮頂點不低於地面 floor_y + margin。"""

    def __init__(self, bone, floor_y=0.0, margin=0.02):
        super().__init__(bone)
        self.floor_y, self.margin = floor_y, margin

    def push(self, actor, world_mats, pts_world):
        if not len(pts_world):
            return np.zeros(3, "f8")
        low = float(pts_world[:, 1].min())
        need = (self.floor_y + self.margin) - low
        return np.array([0.0, max(0.0, need), 0.0], "f8")


class BodyClearance(ClearanceRule):
    """武器／盾牌蒙皮頂點與指定身體群組膠囊保持安全距離。"""

    def __init__(self, bone, colliders, groups=("head", "limb"), margin=0.025):
        super().__init__(bone)
        self.colliders = [c for c in colliders if c.group in groups]
        self.margin = margin

    def push(self, actor, world_mats, pts_world):
        if not len(pts_world) or not self.colliders:
            return np.zeros(3, "f8")
        total = np.zeros(3, "f8")
        worst = 0.0
        for c in self.colliders:
            if c.bone not in actor.by_name or (c.to and c.to not in actor.by_name):
                continue
            pa = world_mats[actor.by_name[c.bone]][:3, 3]
            pb = world_mats[actor.by_name[c.to]][:3, 3] if c.to else pa
            ab = pb - pa
            ab_sq = float(ab @ ab)
            if ab_sq > 1e-6:
                t = np.clip(((pts_world - pa) @ ab) / ab_sq, 0.0, 1.0)
                near = pa + t[:, None] * ab
            else:
                near = np.broadcast_to(pa, pts_world.shape)
            diff = pts_world - near
            dist = np.linalg.norm(diff, axis=1)
            pen = (c.radius + self.margin) - dist
            k = int(pen.argmax())
            if pen[k] > worst and dist[k] > 1e-5:
                worst = float(pen[k])
                total = diff[k] / dist[k] * worst
        return total


class ClearancePass:
    """對整支動作的所有格評估避讓規則，以 Hanning 視窗平滑推離握持骨並重解手臂 IK。"""

    def __init__(self, rules, smooth_window=5, max_shift=0.22):
        self.rules = list(rules)
        self.smooth_window = smooth_window
        self.max_shift = max_shift

    def apply(self, actor, frames_ct, frames_cr):
        """直接原地修正每一格的 (ct, cr)。"""
        if not self.rules:
            return
        by_bone = {}
        for r in self.rules:
            by_bone.setdefault(r.bone, []).append(r)
        samples = {b: bone_local_sample(actor, b) for b in by_bone}
        n = len(frames_ct)
        shifts = {b: np.zeros((n, 3), "f8") for b in by_bone}

        # 找出哪些側邊使用該握持骨
        sides_for = {}
        for side, held in actor.held.items():
            sides_for.setdefault(held.bone, []).append((side, held))

        for i in range(n):
            w = actor._eval_world(frames_ct[i], frames_cr[i])
            for bone, rules in by_bone.items():
                if bone not in actor.by_name or not len(samples[bone]):
                    continue
                m = w[actor.by_name[bone]]
                pts_w = samples[bone] @ m[:3, :3].T + m[:3, 3]
                delta = np.zeros(3, "f8")
                for rule in rules:
                    p = rule.push(actor, w, pts_w)
                    # 各維度取同向最大，避免垂直與水平推離互抵
                    delta = delta + p
                # 雙手共握同一根武器骨時限制單格最大推離，避免把副手手腕折過頭
                cap = min(self.max_shift, 0.05) if len(sides_for.get(bone, ())) > 1 else self.max_shift
                norm = float(np.linalg.norm(delta))
                if norm > cap:
                    delta *= cap / norm
                shifts[bone][i] = delta

        # Hanning 平滑視窗，確保推離曲線連續、手肘不瞬移
        win = min(self.smooth_window, n)
        if win >= 3:
            kernel = np.hanning(win + 2)[1:-1]
            kernel /= kernel.sum()
            for bone, arr in shifts.items():
                if np.abs(arr).max() < 1e-4:
                    continue
                pad = win // 2
                for ax in range(3):
                    padded = np.pad(arr[:, ax], pad, mode="edge")
                    arr[:, ax] = np.convolve(padded, kernel, mode="same")[pad : pad + n]

        chest = actor.by_name["Chest"]

        for i in range(n):
            ct, cr = frames_ct[i], frames_cr[i]
            for bone, arr in shifts.items():
                delta = arr[i]
                if float(np.linalg.norm(delta)) < 1e-4 or bone not in sides_for:
                    continue
                w = actor._eval_world(ct, cr)
                # 限制位移後所有握著該骨頭的手臂都在可達範圍 95% 內
                hold = actor.by_name[bone]
                scale = 1.0
                for side, held in sides_for[bone]:
                    up = actor.by_name[side + "UpperArm"]
                    lo = actor.by_name[side + "LowerArm"]
                    lu = float(np.linalg.norm(actor.rest_w[lo][:3, 3] - actor.rest_w[up][:3, 3]))
                    wrist_r = actor.rest_w[hold][:3, :3] @ np.asarray(held.wrist) + actor.rest_w[hold][:3, 3]
                    ll = actor.length(side, wrist_r - actor.rest_w[lo][:3, 3])
                    max_r = (lu + ll) * 0.95
                    sh = w[up][:3, 3]
                    cur_t = w[hold][:3, :3] @ np.asarray(held.wrist) + w[hold][:3, 3]
                    new_d = float(np.linalg.norm((cur_t + delta) - sh))
                    if new_d > max_r:
                        # 二分縮放 delta，絕不拉脫手臂
                        lo_s, hi_s = 0.0, scale
                        for _ in range(8):
                            mid_s = 0.5 * (lo_s + hi_s)
                            if float(np.linalg.norm((cur_t + delta * mid_s) - sh)) <= max_r:
                                lo_s = mid_s
                            else:
                                hi_s = mid_s
                        scale = min(scale, lo_s)
                if scale < 1e-3:
                    continue
                inv = np.linalg.inv(w[chest])
                ct[hold] = ct[hold] + inv[:3, :3] @ (delta * scale)
                w = actor._eval_world(ct, cr)
                for side, held in sides_for[bone]:
                    up = actor.by_name[side + "UpperArm"]
                    lo = actor.by_name[side + "LowerArm"]
                    bone_v = actor.rest_w[lo][:3, 3] - actor.rest_w[up][:3, 3]
                    wrist_r = actor.rest_w[hold][:3, :3] @ np.asarray(held.wrist) + actor.rest_w[hold][:3, 3]
                    fore_v = wrist_r - actor.rest_w[lo][:3, 3]
                    target = w[hold][:3, :3] @ np.asarray(held.wrist) + w[hold][:3, 3]
                    pole = w[lo][:3, 3] - w[up][:3, 3]
                    actor._solve_arm_ik(side, ct, cr, target, pole, bone_v, fore_v)


def main(paths):
    """只重量碰撞體，不動動作：python3 tools/livery/clearance.py <模型.glb> ..."""
    from enact import Enactor

    for path in paths:
        actor = Enactor(path, {})
        specs = fit_colliders(actor)
        write_colliders(actor.glb, specs)
        actor.glb.save(path)
        print("OK", path, {s.bone: s.radius for s in specs})


if __name__ == "__main__":
    import sys

    main(sys.argv[1:])
