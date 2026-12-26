"""整個人照真人演：軀幹、腿、手臂的方向全部取自動捕，武器和盾由手臂帶著走，不自己擺。

retarget_heroes.py 只把真人的重心疊一點上去，手還是原本擺的；這裡反過來，先有手臂才有武器在哪。
Held 說一件東西怎麼跟著手臂：Strapped 綁在前臂上（盾），Gripped 握在掌心（錘、劍）。新的拿法多寫一個子類別。
Act 說取真人的哪一段、什麼時刻對上哪一格，Take 說一支動作的身體與兩隻手各照哪一段；Enactor 套到骨架上。骨頭長度用自己的，只取方向，所以身材不同也不會走樣。
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass

import numpy as np

from mocap import MotionClip, MotionSource, StandardMotion, resolve_source, safe_unit, slerp_mat, smoothstep
from retarget_heroes import HeroClipRefiner, m_to_q, rot_between


def frame(y, z):
    """兩個方向排成一組直角座標：y 完全照給的，z 盡量靠近"""
    y = safe_unit(y)
    z = safe_unit(z - y * float(z @ y))
    return np.stack([np.cross(y, z), y, z], 1)


@dataclass(frozen=True)
class Arm:
    """這一格真人的手臂：上臂、前臂、掌心那根柄的方向，手背朝哪"""

    upper: np.ndarray
    fore: np.ndarray
    shaft: np.ndarray
    back: np.ndarray

    def turned(self, by):
        return Arm(*(by @ v for v in (self.upper, self.fore, self.shaft, self.back)))


@dataclass(frozen=True)
class Held(ABC):
    """bone：武器或盾跟著的骨頭；wrist：手腕在它座標裡的位置；along：前臂在它座標裡的方向"""

    bone: str
    wrist: tuple
    along: tuple

    @abstractmethod
    def turn(self, arm: Arm):
        """這件東西現在的世界轉動"""


@dataclass(frozen=True)
class Strapped(Held):
    """綁在前臂上：盾面朝手背那一側。face：盾面的方向"""

    face: tuple

    def turn(self, arm):
        return frame(arm.fore, arm.back) @ frame(np.asarray(self.along), np.asarray(self.face)).T


@dataclass(frozen=True)
class Gripped(Held):
    """握在掌心：柄的方向照手指圍出來的洞。shaft：柄的方向，拇指那一頭"""

    shaft: tuple

    def turn(self, arm):
        return frame(arm.shaft, arm.fore) @ frame(np.asarray(self.shaft), np.asarray(self.along)).T


@dataclass(frozen=True)
class Follow(Held):
    """副手跟著同一根武器骨（例如雙手大劍的左手）：不移動武器骨，只用兩骨 IK 把手臂接到武器上的握點"""

    def turn(self, arm):
        return np.eye(3)


class Splice(MotionSource):
    """幾段接成一段，接縫用 over 格慢慢換過去。parts：(來源, 起格, 迄格)…，都算在內"""

    def __init__(self, *parts, over=3):
        self.parts, self.over = parts, over

    def load(self):
        whole = None
        for source, a, b in self.parts:
            m = resolve_source(source).load()
            pick = np.linspace(a, b, abs(b - a) + 1).astype(int)
            joints, turns = ({k: v[pick] for k, v in d.items()} for d in (m.joints, m.turns))
            if whole is None:
                whole = StandardMotion(m.fps, joints, turns, m.leg_len, m.arm_len)
                continue
            for i in range(min(self.over, len(pick))):
                k = smoothstep((i + 1) / (self.over + 1))
                for n, v in joints.items():
                    v[i] = whole.joints[n][-1] * (1 - k) + v[i] * k
                for n, v in turns.items():
                    v[i] = slerp_mat(whole.turns[n][-1], v[i], k)
            for have, more in ((whole.joints, joints), (whole.turns, turns)):
                for n in have:
                    have[n] = np.concatenate([have[n], more[n]])
        return whole


@dataclass(frozen=True)
class Act:
    """真人的一段。beats：(自己第幾秒, 真人第幾格)…，中間等速；沒寫就從頭到尾。
    sway：停在 beats 的第一格上，前後晃這麼多格（預備姿勢的呼吸）"""

    source: object
    beats: tuple = ()
    sway: float = 0.0

    def over(self, clock):
        """每個時刻真人的 (關節, 轉動)，站在原地"""
        m = resolve_source(self.source).load()
        t = clock / clock[-1]
        if self.sway:
            at = self.beats[0][1] + self.sway * np.sin(2 * np.pi * t)
        elif self.beats:
            at = np.interp(clock, *zip(*self.beats))
        else:
            at = t * (m.n - 1)
        clip = MotionClip(m, at.min() / m.fps, at.max() / m.fps)
        return [clip.sample_u((x / m.fps - clip.t0) / clip.span) for x in at]


@dataclass(frozen=True)
class Take:
    """一支動作：身體照哪一段；手臂另有來源的寫 left／right。
    body 是 None 就留著自己原本的身體，手臂跟著胸口走。pace：手臂的步伐要跟自己的腳對上（走、跑）；
    refit：保留原動作但把指定側的 Held 重新貼合原前臂方向（例如爬梯時讓盾牌順著前臂走）"""

    name: str
    body: Act = None
    left: Act = None
    right: Act = None
    pace: bool = False
    refit: tuple = ()


class Enactor(HeroClipRefiner):
    BONES = ("Hips", "Spine", "Chest", "Neck", "Head", *(s + b for s in ("Left", "Right") for b in ("UpperLeg", "LowerLeg", "Foot", "Shoulder", "UpperArm", "LowerArm")))

    def __init__(self, path, held, lengths=None, clearance=None):
        """held：{"Left": Held, "Right": Held}；lengths：前臂到手腕多長，沒寫就照模型；clearance：離線防穿模避讓層"""
        super().__init__(path)
        self.held, self.lengths, self.clearance = held, lengths or {}, clearance

    def rest(self, name):
        return self.rest_w[self.by_name[name]]

    def turned(self, cr, ct, name, world):
        """把這根骨頭轉到指定的世界方向"""
        i = self.by_name[name]
        cr[i] = m_to_q(self._eval_world(ct, cr)[self.parent[i]][:3, :3].T @ world)

    def arm_of(self, j, r, side):
        at = {n: j[side + n] for n in ("Arm", "ForeArm", "Hand", "HandShaft")}
        # 動捕靜置是 T 字、掌心朝下：手背就是上
        return Arm(safe_unit(at["ForeArm"] - at["Arm"]), safe_unit(at["Hand"] - at["ForeArm"]), safe_unit(at["HandShaft"] - at["Hand"]), r[side + "Hand"] @ np.array([0, 1.0, 0]))

    def stand(self, ct, cr, j, r, sole, scale):
        """軀幹與雙腿"""
        hips, chest, head = r["Hips"], r["Chest"], r["Head"]
        i = self.by_name["Hips"]
        legs = [self.by_name[s + "UpperLeg"] for s in self.SIDES]
        for name, world in (("Hips", hips), ("Spine", slerp_mat(hips, chest, 0.5)), ("Chest", chest), ("Neck", slerp_mat(chest, head, 0.5)), ("Head", head)):
            self.turned(cr, ct, name, world @ self.rest(name)[:3, :3])
        # 兩個髖關節的中點照真人的高度，換算成自己的腿長
        ankle = np.mean(list(self.rest_foot_y.values()))
        want = (j["LeftUpLeg"] + j["RightUpLeg"]) / 2 * scale
        want[1] += ankle - sole * scale
        w = self._eval_world(ct, cr)
        now = (w[legs[0]][:3, 3] + w[legs[1]][:3, 3]) / 2
        up = w[self.parent[i]]
        ct[i] = ct[i] + np.linalg.inv(up[:3, :3]) @ (want - now)
        w = self._eval_world(ct, cr)
        for side in self.SIDES:
            hip = w[self.by_name[side + "UpperLeg"]][:3, 3]
            foot = hip + (j[side + "Foot"] - j[side + "UpLeg"]) * scale
            foot[1] = self.rest_foot_y[side] + max(0.0, j[side + "Foot"][1] - sole) * scale
            knee = hip + (j[side + "Leg"] - j[side + "UpLeg"]) * scale
            self._solve_leg_ik(side, ct, cr, foot, knee, r[side + "Foot"] @ self.rest(side + "Foot")[:3, :3])

    def reach(self, ct, cr, arm, side):
        """手臂照方向擺，武器跟著手腕；若為 Follow（副手），則由武器骨反推手臂 2-bone IK"""
        held, chest = self.held[side], self.by_name["Chest"]
        upper, lower, hold = (self.by_name[n] for n in (side + "UpperArm", side + "LowerArm", held.bone))
        rest = {k: self.rest_w[k] for k in (upper, lower, hold)}
        bone = rest[lower][:3, 3] - rest[upper][:3, 3]
        wrist = rest[hold][:3, :3] @ np.asarray(held.wrist) + rest[hold][:3, 3]
        fore = wrist - rest[lower][:3, 3]
        if isinstance(held, Follow):
            w = self._eval_world(ct, cr)
            sh = w[upper][:3, 3]
            target = w[hold][:3, :3] @ np.asarray(held.wrist) + w[hold][:3, 3]
            lu, ll = float(np.linalg.norm(bone)), self.length(side, fore)
            max_reach = (lu + ll) * 0.95
            d = target - sh
            dist = float(np.linalg.norm(d))
            if dist > max_reach:
                # 副手快搆不到時，把武器沿副手肩線拉回可達半徑內，並同步用 IK 更新主手
                shift = safe_unit(d) * (max_reach - dist)
                inv = np.linalg.inv(w[chest])
                ct[hold] = ct[hold] + inv[:3, :3] @ shift
                w = self._eval_world(ct, cr)
                target = w[hold][:3, :3] @ np.asarray(held.wrist) + w[hold][:3, 3]
                other = "Right" if side == "Left" else "Left"
                oh = self.held[other]
                ou, ol = self.by_name[other + "UpperArm"], self.by_name[other + "LowerArm"]
                obone = self.rest_w[ol][:3, 3] - self.rest_w[ou][:3, 3]
                owrist_r = self.rest_w[hold][:3, :3] @ np.asarray(oh.wrist) + self.rest_w[hold][:3, 3]
                ofore = owrist_r - self.rest_w[ol][:3, 3]
                otarget = w[hold][:3, :3] @ np.asarray(oh.wrist) + w[hold][:3, 3]
                osh = w[ou][:3, 3]
                opole = safe_unit(w[ol][:3, 3] - osh)
                self._solve_arm_ik(other, ct, cr, otarget, opole, obone, ofore)
                w = self._eval_world(ct, cr)
            self._solve_arm_ik(side, ct, cr, target, arm.upper, bone, fore)
            return
        self.turned(cr, ct, side + "UpperArm", rot_between(bone, arm.upper) @ rest[upper][:3, :3])
        self.turned(cr, ct, side + "LowerArm", rot_between(fore, arm.fore) @ rest[lower][:3, :3])
        w = self._eval_world(ct, cr)
        at = w[lower][:3, 3] + arm.fore * self.length(side, fore)
        turn = held.turn(arm)
        self.turned(cr, ct, held.bone, turn)
        inv = np.linalg.inv(w[chest])
        ct[hold] = inv[:3, :3] @ (at - turn @ np.asarray(held.wrist)) + inv[:3, 3]

    def _solve_arm_ik(self, side, ct, cr, target, pole_hint, bone, fore):
        """兩骨手臂 IK：把 side 側上臂與前臂接到世界座標 target"""
        upper, lower = self.by_name[side + "UpperArm"], self.by_name[side + "LowerArm"]
        w = self._eval_world(ct, cr)
        sh = w[upper][:3, 3]
        lu, ll = float(np.linalg.norm(bone)), self.length(side, fore)
        d = target - sh
        dist = float(np.linalg.norm(d))
        dist_c = np.clip(dist, abs(lu - ll) + 1e-4, (lu + ll) * 0.998)
        line = safe_unit(d)
        along = (lu * lu - ll * ll + dist_c * dist_c) / (2 * dist_c)
        out = float(np.sqrt(max(0.0, lu * lu - along * along)))
        pole = pole_hint - line * float(pole_hint @ line)
        if np.linalg.norm(pole) < 1e-6:
            pole = np.cross(line, np.array([0.0, 1.0, 0.0]))
        elbow = sh + line * along + safe_unit(pole) * out
        self.turned(cr, ct, side + "UpperArm", rot_between(bone, safe_unit(elbow - sh)) @ self.rest_w[upper][:3, :3])
        self.turned(cr, ct, side + "LowerArm", rot_between(fore, safe_unit(target - elbow)) @ self.rest_w[lower][:3, :3])

    def length(self, side, fore):
        """前臂多長：遊戲裡的手腕那一層用固定的長度，兩邊要一致"""
        return self.lengths.get(side) or float(np.linalg.norm(fore))

    def poses(self, anim, clock):
        """動作檔原本的每一格：(平移, 轉動)"""
        _, tracks = self._read_clip_data(anim)
        for t in clock:
            ct, cr = [x.copy() for x in self.rest_t], [x.copy() for x in self.rest_r]
            for (ni, path), (ts, vs) in tracks.items():
                if path != "scale":
                    (ct if path == "translation" else cr)[ni] = self._sample_track(ts, vs, t, path == "rotation")
            yield ct, cr

    def in_step(self, own, theirs):
        """真人的腳步要往後挪幾格，才跟自己的左右腳對上"""
        feet = [self.by_name[s + "Foot"] for s in self.SIDES]
        mine = np.array([w[feet[0]][2, 3] - w[feet[1]][2, 3] for w in (self._eval_world(*p) for p in own)])
        real = np.array([j["LeftFoot"][2] - j["RightFoot"][2] for j, _ in theirs])
        mine, real = mine - mine.mean(), real - real.mean()
        return max(range(len(real)), key=lambda k: float(mine @ np.roll(real, k)))

    def enact(self, anim, take):
        """回傳 (時間, {骨名: (平移, 轉動)})"""
        clock, _ = self._read_clip_data(anim)
        own = list(self.poses(anim, clock))
        arms = {}
        for side, act in (("Left", take.left or take.body), ("Right", take.right or take.body)):
            if act is None:
                continue
            arms[side] = act.over(clock)
            if take.pace:
                k = self.in_step(own, arms[side])
                arms[side] = arms[side][-k:] + arms[side][:-k]
        body = take.body and take.body.over(clock)
        scale = sole = 0.0
        if body:
            joints = body[0][0]
            ours = sum(np.linalg.norm(self.rest("Left" + a)[:3, 3] - self.rest("Left" + b)[:3, 3]) for a, b in (("UpperLeg", "LowerLeg"), ("LowerLeg", "Foot")))
            scale = ours / sum(np.linalg.norm(joints["Left" + a] - joints["Left" + b]) for a, b in (("UpLeg", "Leg"), ("Leg", "Foot")))
            sole = min(j[s + "Foot"][1] for j, _ in body for s in self.SIDES)
        names = [*self.BONES, *(h.bone for h in self.held.values())]
        frames_ct, frames_cr = [], []
        for i in range(len(clock)):
            ct, cr = ([x.copy() for x in self.rest_t], [x.copy() for x in self.rest_r]) if body else own[i]
            if body:
                self.stand(ct, cr, *body[i], sole, scale)
            chest = self.by_name["Chest"]
            now = self._eval_world(ct, cr)[chest][:3, :3] @ self.rest("Chest")[:3, :3].T
            # 主手先擺（定位武器），Follow 副手後擺（IK 接上武器握點）
            order = sorted(self.SIDES, key=lambda s: isinstance(self.held[s], Follow))
            two_hand = len({h.bone for h in self.held.values()}) == 1 and any(isinstance(h, Follow) for h in self.held.values())
            for side in order:
                if side in arms:
                    j, r = arms[side][i]
                    arm = self.arm_of(j, r, side)
                    if two_hand and not isinstance(self.held[side], Follow):
                        span = j["RightHand"] - j["LeftHand"]
                        if 0.04 < float(np.linalg.norm(span)) < 0.35:
                            arm = Arm(arm.upper, arm.fore, safe_unit(span), arm.back)
                    self.reach(ct, cr, arm.turned(now @ r["Chest"].T), side)
                elif side in take.refit:
                    self.refit_held(ct, cr, side)
            frames_ct.append(ct)
            frames_cr.append(cr)
        if self.clearance:
            self.clearance.apply(self, frames_ct, frames_cr)
        moved = {n: (np.zeros((len(clock), 3)), np.zeros((len(clock), 4))) for n in names}
        for i in range(len(clock)):
            ct, cr = frames_ct[i], frames_cr[i]
            for n in names:
                k = self.by_name[n]
                moved[n][0][i], q = ct[k], cr[k] / np.linalg.norm(cr[k])
                moved[n][1][i] = -q if i and q @ moved[n][1][i - 1] < 0 else q
        return clock, moved

    def refit_held(self, ct, cr, side):
        """保留原本手臂動作，只把 Held（如盾牌）的旋轉與位置貼合目前前臂方向與手腕位置"""
        held, chest = self.held[side], self.by_name["Chest"]
        upper, lower, hold = (self.by_name[n] for n in (side + "UpperArm", side + "LowerArm", held.bone))
        w = self._eval_world(ct, cr)
        fore_dir = safe_unit(w[lower][:3, 1])
        # 以原 Held 的面朝向作為參考，讓它貼著前臂方向轉正
        cur_face = w[hold][:3, :3] @ np.asarray(held.face if hasattr(held, "face") else held.shaft, "f8")
        arm = Arm(safe_unit(w[lower][:3, 3] - w[upper][:3, 3]), fore_dir, cur_face, cur_face)
        turn = held.turn(arm)
        self.turned(cr, ct, held.bone, turn)
        at = w[lower][:3, 3] + fore_dir * self.length(side, np.zeros(3))
        inv = np.linalg.inv(w[chest])
        ct[hold] = inv[:3, :3] @ (at - turn @ np.asarray(held.wrist)) + inv[:3, 3]

    def write(self, made, out, colliders=None):
        """made：{動作名: enact() 的結果}；colliders：選填寫入 extras.colliders"""
        if colliders is not None:
            from clearance import write_colliders

            write_colliders(self.glb, colliders)
        for anim in self.glb.json["animations"]:
            if anim["name"] not in made:
                continue
            clock, moved = made[anim["name"]]
            at = self.glb.add(clock.astype("f4").reshape(-1, 1), "SCALAR", True)
            for ch in anim["channels"]:
                name, path = self.nodes[ch["target"]["node"]].get("name"), ch["target"]["path"]
                if name not in moved or path == "scale":
                    continue
                s = anim["samplers"][ch["sampler"]] = dict(anim["samplers"][ch["sampler"]])
                s["input"] = at
                s["output"] = self.glb.add(moved[name][path == "rotation"].astype("f4"), "VEC4" if path == "rotation" else "VEC3")
        self.glb.save(out)
