"""把髖、膝、肘放回該在的位置：關節對準網格上的彎折處，權重的交界對準關節，動作照原本的腳踝重解一次。

病徵：跪下時小腿彎成一道弧、膝蓋沒有折角；彎手時上臂跟著前臂一起歪。常見三個原因，會疊在一起：
  1. 膝關節比網格上的膝蓋低（折在小腿肚裡）
  2. 髖關節比人體該有的低，大腿太短
  3. 蒙皮的交界又比關節偏向末端
有沒有病由 rig_audit.py 拿動捕庫的標準人體比對，不用眼睛判斷。

做法：
  - 髖、膝在靜置時移到 Limbs.hip、Limbs.knee，大腿、小腿的長度跟著變；腳踝不動。
  - 交界重新分配：過關節、平分前後兩節夾角的平面，上下各 soft 公尺內漸變。前臂的扭轉骨照原比例分。
  - 肘關節不移：四位英雄的肘都在袖子的彎折處，錯的只有權重；手腕、武器與手臂的走法完全不受影響。
  - 每支動作每一格：腳踝位置、腳掌朝向、膝蓋朝向維持原樣，只重解大腿與小腿。
  - 腳背離小腿太近（跪下時整片腳掌還貼著地）是人做不到的：超過 TIGHT 就踮起腳跟，腳尖留在原來的高度。
同一位英雄的三個檔（原模型、整套衣服、拆掉裝備的）一起寫，結果才一致。

用法：python3 tools/livery/joints.py [knight mage archer paladin]
一定要從還沒改過的模型做起；改過的檔有記號，會跳過。
"""
from __future__ import annotations

import sys
from dataclasses import dataclass

import numpy as np

from retarget_heroes import HERO_PROFILES, HeroClipRefiner, MODELS_DIR


@dataclass(frozen=True)
class Limbs:
    """hip、knee：左邊關節在模型裡的位置（x 朝左、y 朝上、z 朝前），右邊左右對稱；沒給就不動（被長袍蓋住的腿）"""

    hip: tuple[float, float, float] | None = None
    knee: tuple[float, float, float] | None = None
    #: 膝、肘的折彎往上往下各漸變多遠
    soft: float = 0.055
    bend: float = 0.06
    #: 離中線多遠以內才算腿、手臂，外面的是下襬與肩甲
    reach: float = 0.17
    sleeve: float = 0.15


#: 膝照護膝的位置量；髖照標準人體的比例（大腿佔全腿 48%）
LIMBS = {
    "knight": Limbs((0.13, 1.02, 0.0), (0.19, 0.61, 0.045)),
    "mage": Limbs(),
    "archer": Limbs((0.12, 0.95, 0.0), (0.155, 0.53, 0.015)),
    "paladin": Limbs((0.14, 1.03, 0.0), (0.2, 0.605, 0.0)),
}


#: 腳背和小腿最多夾到幾度
TIGHT = np.radians(66)


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


class JointFit:
    def __init__(self, path, limbs):
        self.path, self.limbs = path, limbs
        self.r = HeroClipRefiner(str(path))
        self.glb = self.r.glb

    def bone(self, side, part):
        return self.r.by_name[side + part]

    @staticmethod
    def spot(side, at):
        x, y, z = at
        return np.array([x if side == "Left" else -x, y, z])

    def at(self, side, part):
        return self.r.rest_w[self.bone(side, part)][:3, 3].copy()

    def run(self):
        r, limbs, worst = self.r, self.limbs, 0.0
        for s in r.SIDES:
            bend = (self.at(s, "UpperArm"), self.at(s, "LowerArm"), self.wrist(s))
            twist = [s + "LowerArm", f"Twist{s[0]}1", f"Twist{s[0]}2"]
            self.weigh(s + "UpperArm", twist, bend, limbs.bend, limbs.sleeve)
        if limbs.knee:
            # 骨架還沒動之前先記下每一格原本的樣子
            clips = [(a, *self.poses(a)) for a in self.glb.json["animations"]]
            self.soles = {s: self.sole(s) for s in r.SIDES}
            for s in r.SIDES:
                leg = (self.spot(s, limbs.hip), self.spot(s, limbs.knee), self.at(s, "Foot"))
                self.weigh(s + "UpperLeg", [s + "LowerLeg"], leg, limbs.soft, limbs.reach)
            self.move()
            worst = max(self.resolve(*c) for c in clips)
        self.glb.json["asset"].setdefault("extras", {})["joints"] = 1
        self.glb.save(str(self.path))
        return worst

    def wrist(self, side):
        """前臂往哪去：有標手腕就用手腕，沒有就用握點"""
        name = next(n for n in (*(k + side[0] for k in ("Palm", "Fist", "Hand")), "Weapon") if n in self.r.by_name)
        return self.r.rest_w[self.r.by_name[name]][:3, 3].copy()

    def sole(self, side):
        """鞋底貼地的那些點（腳掌自己的座標）與腳掌朝前的方向"""
        g, at = self.glb, self.bone(side, "Foot")
        slot = g.json["skins"][0]["joints"].index(at)
        have = g.json["meshes"][0]["primitives"][0]["attributes"]
        p, js, ws = (g.read(have[k]) for k in ("POSITION", "JOINTS_0", "WEIGHTS_0"))
        mine = p[((js == slot) * ws).sum(1) > 0.5]
        mine = mine[mine[:, 1] < mine[:, 1].min() + 0.02].astype("f8")
        way = mine[mine[:, 2].argmax()] - mine[mine[:, 2].argmin()]
        way[1] = 0
        back = np.linalg.inv(self.r.rest_w[at])
        return mine @ back[:3, :3].T + back[:3, 3], back[:3, :3] @ (way / np.linalg.norm(way))

    def tiptoe(self, side, was, ankle):
        """腳踝折過頭就把腳跟抬起來。回傳腳踝該在哪、腳掌的朝向"""
        iu, il, foot = (self.bone(side, n) for n in ("UpperLeg", "LowerLeg", "Foot"))
        pts, way = self.soles[side]
        turn, old = was[foot][:3, :3], was[foot][:3, 3]
        hip = (was[self.r.parent[iu]] @ [*self.r.rest_t[iu], 1])[:3]
        low = (pts @ turn[1]).min() + old[1]
        lengths = [np.linalg.norm(self.r.rest_t[self.bone(side, n)]) for n in ("LowerLeg", "Foot")]
        for _ in range(8):
            shin = self.bend(hip, ankle, was[il][:3, 3], *lengths) - ankle
            shin /= np.linalg.norm(shin)
            front = turn @ way
            tight = TIGHT - np.arccos(np.clip(front @ shin, -1, 1))
            if tight < 1e-3:
                break
            axis = np.cross(shin, front)
            axis /= max(np.linalg.norm(axis), 1e-9)
            x, y, z = axis * tight * 0.8
            k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
            u, _, v = np.linalg.svd(np.eye(3) + k)
            turn = u @ v @ turn
            ankle = np.array([old[0], low - (pts @ turn[1]).min(), old[2]])
        return ankle, turn

    def ease(self, side, poses):
        """整支動作的腳踝：踮腳是漸漸踮起來的，不會某一格突然跳上去"""
        foot = self.bone(side, "Foot")
        was = [w[foot] for _, _, w in poses]
        now = [self.tiptoe(side, w, w[foot][:3, 3]) for _, _, w in poses]
        lift = np.array([a - w[:3, 3] for (a, _), w in zip(now, was)])
        turn = np.array([t @ w[:3, :3].T for (_, t), w in zip(now, was)])
        n, half = len(poses), 4
        # 頭尾補上同一格，柔化之後起訖姿勢不變
        at = np.clip(np.arange(n)[:, None] + np.arange(-half, half + 1), 0, n - 1)
        share = np.hanning(2 * half + 3)[1:-1]
        share = share / share.sum()
        lift = (lift[at] * share[None, :, None]).sum(1)
        u, _, v = np.linalg.svd((turn[at] * share[None, :, None, None]).sum(1))
        return [(w[:3, 3] + d, a @ b @ w[:3, :3]) for w, d, a, b in zip(was, lift, u, v)]

    @staticmethod
    def bend(hip, ankle, pole, thigh, shin):
        """兩段長度固定時膝蓋在哪"""
        d = ankle - hip
        far = np.clip(np.linalg.norm(d), abs(thigh - shin) + 1e-3, (thigh + shin) * 0.996)
        d = d / np.linalg.norm(d)
        along = (thigh**2 - shin**2 + far**2) / (2 * far)
        side = (pole - hip) - d * ((pole - hip) @ d)
        return hip + d * along + side / max(np.linalg.norm(side), 1e-9) * np.sqrt(max(0, thigh**2 - along**2))

    def poses(self, anim):
        """原骨架下每一格的樣子"""
        r = self.r
        clock, tracks = r._read_clip_data(anim)
        out = []
        for t in clock:
            ct, cr = [x.copy() for x in r.rest_t], [x.copy() for x in r.rest_r]
            for (ni, path), (ts, vs) in tracks.items():
                if path in ("translation", "rotation"):
                    (ct if path == "translation" else cr)[ni] = r._sample_track(ts, vs, t, path == "rotation")
            out.append((ct, cr, r._eval_world(ct, cr)))
        return clock, out

    def weigh(self, upper, lowers, joint, soft, reach):
        """只重分關節前後兩節之間的份量；別的骨頭（腳掌、骨盆、盾）那一份不動"""
        bones = self.glb.json["skins"][0]["joints"]
        up, lows = bones.index(self.r.by_name[upper]), [bones.index(self.r.by_name[n]) for n in lowers if n in self.r.by_name]
        a, mid, c = joint
        one, two = (v / np.linalg.norm(v) for v in (mid - a, c - mid))
        for mesh in self.glb.json["meshes"]:
            for part in mesh["primitives"]:
                have = part["attributes"]
                if "JOINTS_0" not in have:
                    continue
                p = self.glb.read(have["POSITION"]).astype("f8")
                js, ws = self.glb.read(have["JOINTS_0"]).copy(), self.glb.read(have["WEIGHTS_0"]).astype("f8")
                ws /= np.maximum(ws.sum(1, keepdims=True), 1e-9)
                past = (p - mid) @ ((one + two) / np.linalg.norm(one + two))
                way = np.where(past[:, None] > 0, two, one)
                off = np.linalg.norm((p - mid) - way * ((p - mid) * way).sum(1, keepdims=True), axis=1)
                had = np.stack([np.where(js == k, ws, 0).sum(1) for k in lows], 1)
                share = np.where(js == up, ws, 0).sum(1) + had.sum(1)
                mine = (share > 0.5) & (off < reach)
                low = share * smooth(-soft, soft, past)
                # 沒有扭轉份量可抄的點，全部跟著前臂本身
                part_of = np.where(had.sum(1, keepdims=True) > 1e-4, had / np.maximum(had.sum(1, keepdims=True), 1e-9), np.eye(len(lows))[0])
                for i in np.flatnonzero(mine):
                    rows = [(up, share[i] - low[i]), *zip(lows, low[i] * part_of[i])]
                    keep = [(j, w) for j, w in zip(js[i], ws[i]) if j != up and j not in lows and w > 0]
                    rows = sorted([x for x in rows + keep if x[1] > 1e-4], key=lambda k: -k[1])[:4]
                    total = sum(w for _, w in rows)
                    js[i], ws[i] = 0, 0
                    for k, (j, w) in enumerate(rows):
                        js[i, k], ws[i, k] = j, w / total
                have["JOINTS_0"] = self.glb.add(js, "VEC4")
                have["WEIGHTS_0"] = self.glb.add(ws.astype("f4"), "VEC4")

    def move(self):
        """靜置的髖、膝換位置；朝向不變，腳踝不動"""
        r, skin = self.r, self.glb.json["skins"][0]
        bind = self.glb.read(skin["inverseBindMatrices"]).copy()
        for side in r.SIDES:
            thigh, shin, foot = (self.bone(side, n) for n in ("UpperLeg", "LowerLeg", "Foot"))
            up = r.rest_w[r.parent[thigh]]
            for i, at in ((thigh, self.limbs.hip), (shin, self.limbs.knee), (foot, None)):
                new = r.rest_w[i].copy()
                if at:
                    new[:3, 3] = self.spot(side, at)
                r.rest_t[i] = (np.linalg.inv(up) @ new[:, 3])[:3]
                r.nodes[i]["translation"] = [float(x) for x in r.rest_t[i]]
                bind[skin["joints"].index(i)] = np.linalg.inv(new).T.reshape(16)
                up = new
        skin["inverseBindMatrices"] = self.glb.add(bind.astype("f4"), "MAT4")
        r.rest_w = r._eval_world(r.rest_t, r.rest_r)

    def resolve(self, anim, clock, poses):
        """回傳腳踝離該在的位置最遠差多少"""
        r = self.r
        legs = [self.bone(s, n) for s in r.SIDES for n in ("UpperLeg", "LowerLeg", "Foot")]
        rows, off = {i: [] for i in legs}, 0.0
        eased = {s: self.ease(s, poses) for s in r.SIDES}
        for k, (ct, cr, was) in enumerate(poses):
            for side in r.SIDES:
                for n in ("UpperLeg", "LowerLeg", "Foot"):
                    ct[self.bone(side, n)] = r.rest_t[self.bone(side, n)].copy()
                il, foot = self.bone(side, "LowerLeg"), self.bone(side, "Foot")
                ankle, turn = eased[side][k]
                r._solve_leg_ik(side, ct, cr, ankle, was[il][:3, 3], turn)
                now = r._eval_world(ct, cr)
                off = max(off, float(np.linalg.norm(now[foot][:3, 3] - ankle)))
            for i in legs:
                q = cr[i] / np.linalg.norm(cr[i])
                rows[i].append(-q if rows[i] and float(q @ rows[i][-1]) < 0 else q)
        ticks = self.glb.add(clock.astype("f4").reshape(-1, 1), "SCALAR", True)
        for ch in anim["channels"]:
            node, path = ch["target"]["node"], ch["target"]["path"]
            if node not in rows:
                continue
            s = anim["samplers"][ch["sampler"]]
            if path == "rotation":
                s["input"], s["output"] = ticks, self.glb.add(np.array(rows[node], "f4"), "VEC4")
            elif path == "translation":
                n = len(self.glb.read(s["input"]))
                s["output"] = self.glb.add(np.tile(r.rest_t[node], (n, 1)).astype("f4"), "VEC3")
        return off

    def done(self):
        return "joints" in self.glb.json["asset"].get("extras", {})


def main():
    for hero in sys.argv[1:] or LIMBS:
        for name in HERO_PROFILES[hero]["files"]:
            fit = JointFit(MODELS_DIR / name, LIMBS[hero])
            if fit.done():
                print("skip", name)
                continue
            print(f"OK {name} 腳踝最多差 {fit.run() * 1000:.1f} mm")


if __name__ == "__main__":
    main()
