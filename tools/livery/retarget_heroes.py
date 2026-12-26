"""以純資料配方驅動 Quaternius CC0 動補，精修 4 位英雄剩餘的手寫戰鬥與待機動作。
- 100% 保留既有網格、材質、貼圖、UV、蒙皮、Fist*/Twist*/Palm*、Cape*/Cloth* 與 Mixamo 動補動作
  （Run/Walk/Climb/Throw/Shoot/ReadyShoot/Riposte/Volley/Repel/Invoke）。
- 保持每支動作原本的精準秒數與影格數（不破壞 core.js 命中點與 bow.spec.ts 拉弓時刻）。
- 將動補的軀幹重量感、呼吸、重心起伏與微幅轉身疊加到 Hips/Spine/Chest/Neck/Head，
  並以真實節點樹 2-bone 腿部 IK 鎖定雙腳不滑步、不沉地、不懸空。
- 保留 Weapon/HandL/HandR/String/Arrow 在 Chest 底下的局部軌道，確保武器握持與拉弓精度不變。
- 同步寫回 hero_<base>.glb、hero_<livery>.glb 與 hero_<livery>_bare.glb（維持 test/livery.spec.ts 一致性）。

用法：
  python3 tools/livery/retarget_heroes.py                       # 全部 4 位英雄
  python3 tools/livery/retarget_heroes.py knight paladin         # 只處理指定英雄
"""
from dataclasses import dataclass
import sys
from pathlib import Path

import numpy as np

from glb import Glb
from mocap import MotionClip, mat_damp, resolve_source, safe_unit, slerp_mat, slerp_q, smoothstep
from stance import matrix, quat

MODELS_DIR = Path(__file__).resolve().parents[2] / "assets" / "models"


def rot_between(a, b):
    a, b = safe_unit(a), safe_unit(b)
    c = float(np.clip(a @ b, -1.0, 1.0))
    if c > 0.999999:
        return np.eye(3)
    if c < -0.999999:
        ortho = np.array([1.0, 0.0, 0.0]) if abs(a[0]) < 0.9 else np.array([0.0, 0.0, 1.0])
        axis = safe_unit(np.cross(a, ortho))
        return matrix([*axis, 0.0])
    v = np.cross(a, b)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + (k @ k) / (1.0 + c)


def m_to_q(m):
    q = quat(m)
    return q / max(float(np.linalg.norm(q)), 1e-8)


@dataclass(frozen=True)
class HeroClipSpec:
    name: str
    source: str
    t0: float = 0.0
    t1: float = None
    torso_weight: float = 0.45
    hip_bob_weight: float = 0.45
    hip_sway_weight: float = 0.30
    loop: bool = False
    is_down: bool = False
    lock_feet: bool = True
    mirror: bool = False
    #: (這支動作的第幾秒, 真人動作的第幾秒)…：把舉到最高、打中這些時刻對齊；沒寫就等速
    beats: tuple = ()
    #: 頭、尾要不要慢慢疊上、慢慢退掉。前後兩支接著演的，相接的那一頭不要
    fades: tuple = (True, True)

    def when(self, t, seconds):
        """這支動作的第 t 秒，看真人動作裡 t0～t1 的哪個比例"""
        if not self.beats:
            return t / seconds
        mine, theirs = zip(*self.beats)
        at = np.interp(t, mine, theirs)
        return float((at - self.t0) / (self.t1 - self.t0))


# ── 純資料英雄配方表（只針對剩餘手寫動作；既有 Mixamo 動作原封不動保留）──────────────

def _common(idle_src, slash_src, cleave_src, crush_src, counter_src, special_name, special_src, w=0.45, w_heavy=0.42):
    return [
        HeroClipSpec("Idle", idle_src, torso_weight=0.55, hip_bob_weight=0.65, hip_sway_weight=0.45, loop=True),
        HeroClipSpec("Slash", slash_src, torso_weight=w, hip_bob_weight=0.42, hip_sway_weight=0.25),
        HeroClipSpec("Cleave", cleave_src, torso_weight=w_heavy, hip_bob_weight=0.42, hip_sway_weight=0.25),
        HeroClipSpec("Crush", crush_src, torso_weight=w_heavy, hip_bob_weight=0.40, hip_sway_weight=0.22),
        HeroClipSpec("Counter", counter_src, torso_weight=w_heavy, hip_bob_weight=0.38, hip_sway_weight=0.22),
        HeroClipSpec("Ram", "UAL2:Sword_Dash", 0.0, 1.15, torso_weight=0.40, hip_bob_weight=0.35, hip_sway_weight=0.20),
        HeroClipSpec("ParryA", "UAL2:Sword_Block", 0.0, 0.85, torso_weight=0.48, hip_bob_weight=0.45, hip_sway_weight=0.25),
        HeroClipSpec("ParryB", "UAL2:Sword_Block", 0.25, 1.15, torso_weight=0.48, hip_bob_weight=0.45, hip_sway_weight=0.25),
        HeroClipSpec("Dodge", "UAL1:Roll", 0.0, 0.90, torso_weight=0.40, hip_bob_weight=0.45, hip_sway_weight=0.22),
        HeroClipSpec("Hit", "UAL1:Hit_Chest", 0.0, 0.33, torso_weight=0.58, hip_bob_weight=0.50, hip_sway_weight=0.30),
        HeroClipSpec("Down", "UAL1:Death01", 0.0, 2.35, torso_weight=0.42, hip_bob_weight=0.35, hip_sway_weight=0.15, is_down=True, lock_feet=False),
        HeroClipSpec("Roar", "UAL2:Idle_Shield_Break", 0.0, 1.05, torso_weight=0.45, hip_bob_weight=0.40, hip_sway_weight=0.20),
        HeroClipSpec("Ward", "UAL2:Idle_Shield_Break", 0.0, 1.05, torso_weight=0.40, hip_bob_weight=0.38, hip_sway_weight=0.20),
        HeroClipSpec(special_name, special_src, 0.0, 1.05, torso_weight=0.40, hip_bob_weight=0.38, hip_sway_weight=0.20),
    ]


HERO_PROFILES = {
    "knight": {
        "files": ["hero_knight.glb", "hero_knight_courier.glb", "hero_knight_courier_bare.glb"],
        "recipes": [
            r for r in _common(
                "UAL1:Sword_Idle", "UAL2:Sword_Regular_A", "UAL2:Sword_Regular_C",
                "UAL2:Sword_Heavy_Combo", "UAL2:Sword_Regular_Combo",
                "Roar", "UAL2:Idle_Shield_Break", w=0.45, w_heavy=0.42,
            )
            if r.name != "Roar" or True
        ][:-1],  # knight 沒有額外特殊技
    },
    "paladin": {
        "files": ["hero_paladin.glb", "hero_paladin_crier.glb", "hero_paladin_crier_bare.glb"],
        "recipes": _common(
            "UAL2:Idle_Shield_Loop", "UAL2:Sword_Regular_B", "UAL2:Shield_OneShot",
            "UAL2:Sword_Heavy_Combo", "UAL2:Sword_Regular_A",
            "Oath", "UAL2:Idle_Shield_Break", w=0.42, w_heavy=0.38,
        ),
    },
    "mage": {
        "files": ["hero_mage.glb", "hero_mage_timer.glb", "hero_mage_timer_bare.glb"],
        "recipes": _common(
            "UAL1:Spell_Simple_Idle_Loop", "UAL1:Spell_Simple_Shoot", "UAL1:Spell_Simple_Enter",
            "UAL1:Spell_Simple_Enter", "UAL1:Spell_Simple_Shoot",
            "Call", "UAL1:Spell_Simple_Enter", w=0.42, w_heavy=0.38,
        ),
    },
    "archer": {
        "files": ["hero_archer.glb", "hero_archer_warden.glb", "hero_archer_warden_bare.glb"],
        "recipes": _common(
            "UAL1:Idle_Loop", "UAL2:Melee_Hook", "UAL1:Spell_Simple_Enter",
            "UAL1:Spell_Simple_Enter", "UAL1:Spell_Simple_Shoot",
            "Flare", "UAL1:Spell_Simple_Enter", w=0.35, w_heavy=0.32,
        ),
    },
}


# ── 核心類別：HeroClipRefiner（與特定英雄無關）──────────────────────────────────

class HeroClipRefiner:
    """讀入任意英雄 GLB，將動補軀幹動態與雙腿接地 IK 非破壞性融合回指定動畫。"""

    SPINE = ("Hips", "Spine", "Chest", "Neck", "Head")
    SIDES = ("Left", "Right")

    def __init__(self, glb_path):
        self.glb_path = str(glb_path)
        self.glb = Glb(glb_path)
        self.nodes = self.glb.json["nodes"]
        self.parent = {c: i for i, nd in enumerate(self.nodes) for c in nd.get("children", [])}
        self.by_name = {nd.get("name", ""): i for i, nd in enumerate(self.nodes)}
        self.rest_t = [np.array(nd.get("translation", [0, 0, 0]), "f8") for nd in self.nodes]
        self.rest_r = [np.array(nd.get("rotation", [0, 0, 0, 1]), "f8") for nd in self.nodes]
        self.rest_s = [np.array(nd.get("scale", [1, 1, 1]), "f8") for nd in self.nodes]
        self.rest_w = self._eval_world(self.rest_t, self.rest_r)
        self.rest_foot_y = {s: float(self.rest_w[self.by_name[f"{s}Foot"]][1, 3]) for s in self.SIDES}

    def _eval_world(self, t_arr, r_arr):
        cache = {}

        def get(i):
            if i in cache:
                return cache[i]
            m = np.eye(4)
            m[:3, :3] = matrix(r_arr[i]) * self.rest_s[i][None, :]
            m[:3, 3] = t_arr[i]
            if i in self.parent:
                m = get(self.parent[i]) @ m
            cache[i] = m
            return m

        for i in range(len(self.nodes)):
            get(i)
        return cache

    def _read_clip_data(self, anim):
        """回傳 (ts, tracks_dict{(node_idx, path): vals})，假設同 clip 軌道共享時脈或取最長"""
        tracks = {}
        clock = None
        for ch in anim["channels"]:
            ni = ch["target"]["node"]
            pth = ch["target"]["path"]
            s = anim["samplers"][ch["sampler"]]
            ts = self.glb.read(s["input"]).ravel().astype("f8")
            vs = self.glb.read(s["output"]).astype("f8")
            tracks[(ni, pth)] = (ts, vs)
            if clock is None or len(ts) > len(clock):
                clock = ts
        return clock, tracks

    @staticmethod
    def _sample_track(ts, vs, t, is_rot):
        if len(ts) == 1:
            return vs[0].copy()
        hi = int(np.searchsorted(ts, t, side="right"))
        if hi <= 0:
            return vs[0].copy()
        if hi >= len(ts):
            return vs[-1].copy()
        lo = hi - 1
        dt = ts[hi] - ts[lo]
        u = (t - ts[lo]) / dt if dt > 1e-8 else 0.0
        if is_rot:
            return slerp_q(vs[lo], vs[hi], u)
        return vs[lo] * (1.0 - u) + vs[hi] * u

    def _solve_leg_ik(self, side, t_arr, r_arr, target_foot_w, orig_knee_w, orig_foot_rot_w):
        """針對 glTF 真實節點樹做 2-bone 腿部 IK，保留雙腳世界位置與膝蓋朝向。"""
        iu = self.by_name[f"{side}UpperLeg"]
        il = self.by_name[f"{side}LowerLeg"]
        if_ = self.by_name[f"{side}Foot"]
        w = self._eval_world(t_arr, r_arr)
        hip_p = w[iu][:3, 3]
        knee_p = w[il][:3, 3]
        foot_p = w[if_][:3, 3]
        l1 = float(np.linalg.norm(knee_p - hip_p))
        l2 = float(np.linalg.norm(foot_p - knee_p))
        if l1 < 1e-4 or l2 < 1e-4:
            return
        d_vec = target_foot_w - hip_p
        d_len = float(np.linalg.norm(d_vec))
        far = float(np.clip(d_len, abs(l1 - l2) + 1e-3, (l1 + l2) * 0.996))
        d_unit = safe_unit(d_vec, (0.0, -1.0, 0.0))
        along = (l1 * l1 - l2 * l2 + far * far) / (2.0 * far)
        h_perp = np.sqrt(max(0.0, l1 * l1 - along * along))

        pole = orig_knee_w - hip_p
        perp = pole - d_unit * float(pole @ d_unit)
        if np.linalg.norm(perp) < 1e-4:
            perp = np.array([0.0, 0.0, 1.0]) - d_unit * float(d_unit[2])
        new_knee_w = hip_p + d_unit * along + safe_unit(perp, (0.0, 0.0, 1.0)) * h_perp
        new_foot_w = hip_p + d_unit * far

        # UpperLeg
        par_u = w[self.parent[iu]][:3, :3]
        du_rot = rot_between(knee_p - hip_p, new_knee_w - hip_p)
        ru_w = du_rot @ w[iu][:3, :3]
        r_arr[iu] = m_to_q(par_u.T @ ru_w)
        # 重算 knee 與 lower world
        w2 = self._eval_world(t_arr, r_arr)
        cur_knee = w2[il][:3, 3]
        cur_foot = w2[if_][:3, 3]
        dl_rot = rot_between(cur_foot - cur_knee, new_foot_w - cur_knee)
        rl_w = dl_rot @ w2[il][:3, :3]
        r_arr[il] = m_to_q(w2[iu][:3, :3].T @ rl_w)
        # Foot 世界朝向保持原樣（不翻腳掌）
        w3 = self._eval_world(t_arr, r_arr)
        r_arr[if_] = m_to_q(w3[il][:3, :3].T @ orig_foot_rot_w)

    def carried(self, bone):
        """主要跟著這根骨頭動的頂點（手，連同握著的武器），用骨頭自己的座標表示"""
        skin = self.glb.json["skins"][0]
        at = skin["joints"].index(self.by_name[bone])
        bind = self.glb.read(skin["inverseBindMatrices"])[at].reshape(4, 4).T.astype("f8")
        out = []
        for mesh in self.glb.json["meshes"]:
            for part in mesh["primitives"]:
                have = part["attributes"]
                if "JOINTS_0" not in have:
                    continue
                spots, joints, weights = (self.glb.read(have[k]) for k in ("POSITION", "JOINTS_0", "WEIGHTS_0"))
                mine = spots[((joints == at) & (weights > 0.5)).any(1)]
                out.append(mine @ bind[:3, :3].T + bind[:3, 3])
        return np.concatenate(out)

    def refine_above(self, anim, spec, slack=0.03):
        """疊完之後武器不能比原本插得更深（原本沒碰地的，不能碰到）；太深的那幾格少疊一點"""
        held = [(self.by_name[b], self.carried(b)) for b in ("HandL", "HandR")]
        clock, tracks = self._read_clip_data(anim)

        def low(turns, hips=None):
            depth = np.zeros(len(clock))
            for i, t in enumerate(clock):
                ct, cr = [x.copy() for x in self.rest_t], [x.copy() for x in self.rest_r]
                for (ni, path), (ts, vs) in tracks.items():
                    (ct if path == "translation" else cr)[ni] = self._sample_track(ts, vs, t, path == "rotation")
                for ni, rows in turns.items():
                    cr[ni] = rows[i]
                if hips is not None:
                    ct[self.by_name["Hips"]] = hips[i]
                world = self._eval_world(ct, cr)
                depth[i] = min(float((p @ world[b][1, :3]).min() + world[b][1, 3]) for b, p in held)
            return depth

        floor = np.minimum(low({}), 0) - slack
        ease = np.ones(len(clock))
        for _ in range(12):
            out = self.refine_clip(anim, spec, ease)
            deep = low(out[2], out[1]) < floor
            if not deep.any():
                break
            # 前後幾格一起少疊，動作才不會抖
            near = np.convolve(deep, np.hanning(11)[1:-1], "same")
            ease *= 1 - 0.25 * np.minimum(near, 1)
        return out

    def refine_clip(self, anim, spec: HeroClipSpec, ease=None):
        """ease：每一格各疊多少（0～1），沒給就是整支照 spec。
        回傳更新後的軌道 dict：{(node_idx, path): ndarray}，只改動 Hips/Spine/Chest/Neck/Head 與雙腿"""
        clock, tracks = self._read_clip_data(anim)
        n = len(clock)
        dur = max(float(clock[-1]), 1e-4)
        motion = resolve_source(spec.source).load()
        mclip = MotionClip(motion, spec.t0, spec.t1, in_place=True, mirror=spec.mirror)

        # 記錄動補第 0 幀相對旋轉作為零點，避免不同動作帶偏靜止朝向
        j0, r0 = mclip.sample_u(0.0)
        hip0_m = j0["Hips"]

        # 評估原始幀
        orig_states = []
        for i, t in enumerate(clock):
            ct = [x.copy() for x in self.rest_t]
            cr = [x.copy() for x in self.rest_r]
            for (ni, pth), (ts, vs) in tracks.items():
                val = self._sample_track(ts, vs, t, pth == "rotation")
                if pth == "translation":
                    ct[ni] = val
                elif pth == "rotation":
                    cr[ni] = val
            orig_states.append((ct, cr, self._eval_world(ct, cr)))

        # 只替換這組骨頭（Weapon/HandL/HandR/String/Arrow/Cape*/Cloth* 全部保留原本局部軌道！）
        hi_idx = self.by_name["Hips"]
        spine_idxs = [self.by_name[b] for b in self.SPINE]
        leg_idxs = [self.by_name[f"{s}{p}"] for s in self.SIDES for p in ("UpperLeg", "LowerLeg", "Foot")]

        new_hips_t = np.zeros((n, 3), "f8")
        new_rots = {idx: np.zeros((n, 4), "f8") for idx in spine_idxs + leg_idxs}

        for i, t in enumerate(clock):
            u = float(t / dur)
            # 頭尾權重包絡：循環保持均勻，非循環在起訖兩端平滑歸零以保證銜接無縫
            if spec.loop:
                env = 1.0
            else:
                env = smoothstep(min(u / 0.16 if spec.fades[0] else 1.0, (1.0 - u) / 0.22 if spec.fades[1] else 1.0, 1.0))

            if ease is not None:
                env *= ease[i]

            ct, cr, ow = orig_states[i]
            jm, rm = mclip.sample_u(spec.when(float(t), dur))

            # 1. Hips 位移疊加（微幅真實重心起伏與側移）
            hip_d = (jm["Hips"] - hip0_m)
            bob = float(np.clip(hip_d[1] * spec.hip_bob_weight * env, -0.14 if spec.is_down else -0.07, 0.04))
            sway_x = float(np.clip(hip_d[0] * spec.hip_sway_weight * env, -0.06, 0.06))
            sway_z = float(np.clip(hip_d[2] * spec.hip_sway_weight * env, -0.08, 0.08))
            ct[hi_idx] = ct[hi_idx] + np.array([sway_x, bob, sway_z])

            # 2. 軀幹旋轉疊加（取相對動補起始幀之世界增量，避免朝向歪掉）
            prev_world_r = {b: ow[self.by_name[b]][:3, :3] for b in self.SPINE}
            for b in self.SPINE:
                bi = self.by_name[b]
                if b in rm and b in r0:
                    # 局部增量 = r0[par]^-1 @ r0[b] 與 rm[par]^-1 @ rm[b] 的差
                    par_name = self.nodes[self.parent[bi]].get("name")
                    if par_name in rm and par_name in r0:
                        loc0 = r0[par_name].T @ r0[b]
                        locm = rm[par_name].T @ rm[b]
                    else:
                        loc0 = r0[b]
                        locm = rm[b]
                    delta_w = loc0.T @ locm
                    # 限制幅度避免拉斷原本的 Weapon/Hand 規劃
                    scale = spec.torso_weight * env * (0.45 if b == "Hips" else 0.7 if b in ("Neck", "Head") else 0.85)
                    # 在非 Down 動作時限制軀幹單軸旋轉量
                    damped = mat_damp(delta_w, scale)
                    if not spec.is_down:
                        ang = float(np.arccos(np.clip((np.trace(damped) - 1.0) / 2.0, -1.0, 1.0)))
                        max_a = np.radians(16.0 if b in ("Hips", "Neck") else 22.0)
                        if ang > max_a:
                            damped = mat_damp(damped, max_a / ang)
                    # 轉成目前節點的本地增量（左乘原本地旋轉於世界框架中）
                    par_orig_w = ow[self.parent[bi]][:3, :3]
                    new_loc_m = par_orig_w.T @ (damped @ prev_world_r[b])
                    cr[bi] = m_to_q(new_loc_m)

            # 3. 雙腿 2-bone IK 鎖定原腳底位置（不滑步、不沉地）
            if spec.lock_feet:
                for side in self.SIDES:
                    fi = self.by_name[f"{side}Foot"]
                    ki = self.by_name[f"{side}LowerLeg"]
                    target_f = ow[fi][:3, 3].copy()
                    # 防沉地
                    target_f[1] = max(target_f[1], self.rest_foot_y[side] - 0.002)
                    self._solve_leg_ik(side, ct, cr, target_f, ow[ki][:3, 3], ow[fi][:3, :3])

                # 再檢查一次若重心抬太高導致雙腳被拉離原高度，微壓 Hips Y
                w_chk = self._eval_world(ct, cr)
                over = max(
                    w_chk[self.by_name["LeftFoot"]][1, 3] - max(ow[self.by_name["LeftFoot"]][1, 3], self.rest_foot_y["Left"]),
                    w_chk[self.by_name["RightFoot"]][1, 3] - max(ow[self.by_name["RightFoot"]][1, 3], self.rest_foot_y["Right"]),
                )
                if over > 0.004:
                    ct[hi_idx][1] -= over
                    for side in self.SIDES:
                        fi = self.by_name[f"{side}Foot"]
                        ki = self.by_name[f"{side}LowerLeg"]
                        target_f = ow[fi][:3, 3].copy()
                        target_f[1] = max(target_f[1], self.rest_foot_y[side] - 0.002)
                        self._solve_leg_ik(side, ct, cr, target_f, ow[ki][:3, 3], ow[fi][:3, :3])

            new_hips_t[i] = ct[hi_idx]
            for idx in spine_idxs + leg_idxs:
                new_rots[idx][i] = cr[idx]

        # 4. 四元數半球連續性與循環頭尾閉合
        for idx, arr in new_rots.items():
            arr /= np.maximum(np.linalg.norm(arr, axis=1, keepdims=True), 1e-8)
            for k in range(1, n):
                if float(arr[k] @ arr[k - 1]) < 0.0:
                    arr[k] = -arr[k]
            if spec.loop and n > 6:
                mid = slerp_q(arr[-1], arr[0], 0.5)
                bn = min(4, n // 6)
                for k in range(bn):
                    w = (k + 1) / (bn + 1)
                    arr[k] = slerp_q(mid, arr[k], w)
                    arr[-1 - k] = slerp_q(mid, arr[-1 - k], w)
                arr[0] = mid
                arr[-1] = mid
        if spec.loop and n > 6:
            mid_t = 0.5 * (new_hips_t[0] + new_hips_t[-1])
            bn = min(4, n // 6)
            for k in range(bn):
                w = smoothstep((k + 1) / (bn + 1))
                new_hips_t[k] = mid_t * (1.0 - w) + new_hips_t[k] * w
                new_hips_t[-1 - k] = mid_t * (1.0 - w) + new_hips_t[-1 - k] * w
            new_hips_t[0] = mid_t
            new_hips_t[-1] = mid_t

        return clock, new_hips_t, new_rots, hi_idx

    def apply_overrides(self, overrides, out_path=None):
        """將已算好的 {clip_name: (clock, hips_t, rots_by_bone_name)} 精準寫回目標 GLB（不改動畫總數與長度）。
        同步替換 sampler 的 input clock，確保每個被改寫的通道都嚴格滿足 len(input) == len(output)。"""
        for anim in self.glb.json["animations"]:
            name = anim["name"]
            if name not in overrides:
                continue
            clock, hips_t, rots_by_name = overrides[name]
            clock_acc = self.glb.add(clock.astype("f4").reshape(-1, 1), "SCALAR", True)
            for ch in anim["channels"]:
                ni = ch["target"]["node"]
                bn = self.nodes[ni].get("name", "")
                pth = ch["target"]["path"]
                s = anim["samplers"][ch["sampler"]]
                if bn == "Hips" and pth == "translation":
                    s["input"] = clock_acc
                    s["output"] = self.glb.add(hips_t.astype("f4"), "VEC3")
                elif pth == "rotation" and bn in rots_by_name:
                    s["input"] = clock_acc
                    s["output"] = self.glb.add(rots_by_name[bn].astype("f4"), "VEC4")
        self.glb.save(out_path or self.glb_path)


def refine_hero(key, profile):
    files = [str(MODELS_DIR / fn) for fn in profile["files"]]
    base_refiner = HeroClipRefiner(files[0])
    anims_by_name = {a["name"]: a for a in base_refiner.glb.json["animations"]}
    overrides = {}
    for spec in profile["recipes"]:
        if spec.name not in anims_by_name:
            continue
        clock, hips_t, rots_by_idx, _ = base_refiner.refine_clip(anims_by_name[spec.name], spec)
        rots_by_name = {base_refiner.nodes[i]["name"]: arr for i, arr in rots_by_idx.items()}
        overrides[spec.name] = (clock, hips_t, rots_by_name)
    # 同步寫回 hero_<base>.glb、hero_<livery>.glb 與 hero_<livery>_bare.glb
    for fp in files:
        r = HeroClipRefiner(fp)
        r.apply_overrides(overrides, fp)
    print(f"OK {key} -> {len(overrides)} clips synced across {len(files)} GLBs")


def main():
    wanted = set(sys.argv[1:])
    for key, profile in HERO_PROFILES.items():
        if wanted and key not in wanted:
            continue
        refine_hero(key, profile)


if __name__ == "__main__":
    main()
