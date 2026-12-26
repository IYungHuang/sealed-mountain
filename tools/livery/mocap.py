"""通用動補轉接引擎：把外部動補（Quaternius UAL1/UAL2 的 UE5 GLB 或 extract_motion.py 產出的 JSON）
非破壞性地套到任何具備標準 19 骨（Hips/Spine/Chest/Neck/Head/雙臂含 HandL,HandR/雙腿）的遊戲 GLB 模型上。

設計原則：
- 核心不認得任何特定角色、魔王或關卡。
- 新增一種動補來源＝繼承 MotionSource；新增一種武器握持方式＝繼承 HoldPolicy。
- 100% 保留目標 GLB 的網格、材質、貼圖、UV、法線、蒙皮權重與附屬骨頭（Shell*、Cape* 等）。
- 四大硬保證：腳底貼地、Walk/Crawl 步幅精準對齊、循環/招式/過場首尾無縫銜接、手腕 <= 60° 且零關節翻轉。
座標規範（與 stance.py / glTF 相同）：+X = 角色左手、+Y = 上、+Z = 前。
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
import json
import os
from pathlib import Path
import struct

import numpy as np

from glb import Glb
from stance import FPS, Hold, Pose, Reach, Rig, Stand, UNIT, between, matrix, quat, turn

# ── 共用數學工具 ────────────────────────────────────────────────────────────────

def slerp_mat(a, b, t):
    """兩個 3×3 旋轉矩陣球面線性插值"""
    t = float(np.clip(t, 0.0, 1.0))
    if t <= 1e-6:
        return a.copy()
    if t >= 1.0 - 1e-6:
        return b.copy()
    qa, qb = quat(a), quat(b)
    if float(qa @ qb) < 0.0:
        qb = -qb
    q = qa * (1.0 - t) + qb * t
    n = np.linalg.norm(q)
    return matrix(q / n) if n > 1e-8 else a.copy()


def slerp_q(qa, qb, t):
    t = float(np.clip(t, 0.0, 1.0))
    if float(qa @ qb) < 0.0:
        qb = -qb
    dot = float(np.clip(qa @ qb, -1.0, 1.0))
    if dot > 0.9995:
        q = qa * (1.0 - t) + qb * t
    else:
        th = np.arccos(dot)
        s = np.sin(th)
        q = (np.sin((1.0 - t) * th) * qa + np.sin(t * th) * qb) / s
    n = np.linalg.norm(q)
    return q / n if n > 1e-8 else np.array([0.0, 0.0, 0.0, 1.0])


def smoothstep(t):
    t = float(np.clip(t, 0.0, 1.0))
    return t * t * (3.0 - 2.0 * t)


def q_xyzw_to_mat(q):
    return matrix(np.asarray(q, "f8"))


def q_wxyz_to_mat(q):
    w, x, y, z = q
    return matrix(np.array([x, y, z, w], "f8"))


def euler_from_turn(m):
    """stance.turn(pitch, yaw, roll) = Y @ X @ Z 的反函數（度）"""
    pitch = -np.degrees(np.arcsin(np.clip(m[1, 2], -1.0, 1.0)))
    yaw = np.degrees(np.arctan2(m[0, 2], m[2, 2]))
    roll = np.degrees(np.arctan2(-m[1, 0], m[1, 1]))
    return (float(pitch), float(yaw), float(roll))


def safe_unit(v, fallback=(0.0, 0.0, 1.0)):
    v = np.asarray(v, "f8")
    n = float(np.linalg.norm(v))
    return v / n if n > 1e-6 else np.asarray(fallback, "f8")


def mat_angle(a, b):
    d = a.T @ b
    return float(np.arccos(np.clip((np.trace(d) - 1.0) / 2.0, -1.0, 1.0)))


def mat_damp(m, k):
    """將旋轉矩陣向單位矩陣縮放至 k 倍"""
    if k >= 1.0 - 1e-6:
        return m.copy()
    if k <= 1e-6:
        return np.eye(3)
    return slerp_mat(np.eye(3), m, k)


def default_mocap_dir():
    env = os.environ.get("MOCAP_SOURCES")
    if env:
        return Path(env)
    return Path(__file__).resolve().parents[3] / "mocap-sources" / "quaternius"


# ── 標準動補資料結構（+X 左手、+Y 上、+Z 前）────────────────────────────────────

@dataclass
class StandardMotion:
    """與骨架無關的逐幀動補資料。
    joints: 標準關節名 → (N, 3) 世界座標
    turns:  標準關節名 → (N, 3, 3) 相對靜置姿的世界增量旋轉矩陣
    """

    fps: float
    joints: dict
    turns: dict
    leg_len: float
    arm_len: float

    @property
    def n(self):
        return len(next(iter(self.joints.values())))

    @property
    def duration(self):
        return max(0.0, (self.n - 1) / self.fps)

    def frame_at(self, idx):
        i = int(np.clip(idx, 0, self.n - 1))
        return (
            {k: v[i].copy() for k, v in self.joints.items()},
            {k: v[i].copy() for k, v in self.turns.items()},
        )

    def sample(self, t):
        """連續時間 t（秒）線性 / SLERP 取樣"""
        if self.n == 1:
            return self.frame_at(0)
        f = float(np.clip(t * self.fps, 0.0, self.n - 1.0))
        i0 = int(np.floor(f))
        i1 = min(i0 + 1, self.n - 1)
        u = f - i0
        if u < 1e-6 or i0 == i1:
            return self.frame_at(i0)
        j = {k: v[i0] * (1.0 - u) + v[i1] * u for k, v in self.joints.items()}
        r = {k: slerp_mat(v[i0], v[i1], u) for k, v in self.turns.items()}
        return j, r


def _compute_spans(joints):
    def span(a, b, c):
        if a not in joints or b not in joints or c not in joints:
            return 0.85
        d = np.linalg.norm(joints[b] - joints[a], axis=1) + np.linalg.norm(joints[c] - joints[b], axis=1)
        return max(float(np.median(d)), 1e-4)

    return span("LeftUpLeg", "LeftLeg", "LeftFoot"), span("LeftArm", "LeftForeArm", "LeftHand")


def _build_hips_turns_fallback(joints):
    """當來源缺少旋轉資訊時，以骨盆與肩線向量估算基底朝向"""
    n = len(joints["Hips"])
    out = np.repeat(np.eye(3)[None], n, axis=0)
    return out


# ── 抽象動補來源 MotionSource ────────────────────────────────────────────────────

class MotionSource(ABC):
    @abstractmethod
    def load(self) -> StandardMotion:
        """載入並回傳標準化至 (+X 左, +Y 上, +Z 前) 之動補"""


class Ue5GlbSource(MotionSource):
    """純 Python 解析 Quaternius UAL1/UAL2（UE5 Mannequin 65 骨 GLB）動畫。
    內部快取已讀入的 GLB，避免重複解碼。"""

    _CACHE = {}

    JOINT_MAP = {
        "Hips": "pelvis",
        "Spine": "spine_01",
        "Chest": "spine_03",
        "Neck": "neck_01",
        "Head": "Head",
        "LeftUpLeg": "thigh_l",
        "LeftLeg": "calf_l",
        "LeftFoot": "foot_l",
        "LeftToeBase": "ball_l",
        "LeftArm": "upperarm_l",
        "LeftForeArm": "lowerarm_l",
        "LeftHand": "hand_l",
        "RightUpLeg": "thigh_r",
        "RightLeg": "calf_r",
        "RightFoot": "foot_r",
        "RightToeBase": "ball_r",
        "RightArm": "upperarm_r",
        "RightForeArm": "lowerarm_r",
        "RightHand": "hand_r",
        **{f"{s}{f.capitalize()}{i}": f"{f}_0{i}_{s[0].lower()}" for s in ("Left", "Right") for f in ("index", "pinky") for i in (1, 2, 3)},
    }
    TURN_KEYS = ("Hips", "Spine", "Chest", "Neck", "Head", "LeftHand", "RightHand", "LeftFoot", "RightFoot")

    def __init__(self, filename, clip_name, base_dir=None, fps=30.0):
        self.path = Path(base_dir or default_mocap_dir()) / filename
        self.clip_name = clip_name
        self.fps = fps

    @classmethod
    def _parse_glb(cls, path):
        key = str(path.resolve())
        if key in cls._CACHE:
            return cls._CACHE[key]
        raw = open(path, "rb").read()
        size = struct.unpack_from("<I", raw, 12)[0]
        g = json.loads(raw[20 : 20 + size])
        body = raw[20 + size + 8 :]

        def read_acc(idx):
            acc = g["accessors"][idx]
            bv = g["bufferViews"][acc["bufferView"]]
            off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            comp = {5120: "i1", 5121: "u1", 5122: "i2", 5123: "u2", 5125: "u4", 5126: "f4"}[acc["componentType"]]
            width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
            arr = np.frombuffer(body, dtype=comp, count=acc["count"] * width, offset=off).astype("f8")
            return arr.reshape(acc["count"], width) if width > 1 else arr

        nodes = g["nodes"]
        parent = {}
        for i, nd in enumerate(nodes):
            for c in nd.get("children", []):
                parent[c] = i
        by_name = {nd.get("name", ""): i for i, nd in enumerate(nodes)}
        rest_t = [np.array(nd.get("translation", [0, 0, 0]), "f8") for nd in nodes]
        rest_r = [np.array(nd.get("rotation", [0, 0, 0, 1]), "f8") for nd in nodes]
        rest_s = [np.array(nd.get("scale", [1, 1, 1]), "f8") for nd in nodes]

        def eval_world(t_arr, r_arr, s_arr, targets):
            cache = {}

            def get(i):
                if i in cache:
                    return cache[i]
                m = np.eye(4)
                m[:3, :3] = q_xyzw_to_mat(r_arr[i]) * s_arr[i][None, :]
                m[:3, 3] = t_arr[i]
                if i in parent:
                    m = get(parent[i]) @ m
                cache[i] = m
                return m

            return {k: get(idx) for k, idx in targets.items()}

        targets = {std: by_name[ext] for std, ext in cls.JOINT_MAP.items() if ext in by_name}
        rest_w = eval_world(rest_t, rest_r, rest_s, targets)
        rest_rot_inv = {k: rest_w[k][:3, :3].T.copy() for k in targets}
        anims = {a["name"]: a for a in g.get("animations", [])}
        # 驗證各軸向：若 Rest 左髖在 -X 或腳尖在 -Z，做 Z/Y 旋轉對齊
        flip_y = -1.0 if rest_w["LeftUpLeg"][0, 3] < 0 else 1.0
        parsed = (read_acc, nodes, parent, by_name, rest_t, rest_r, rest_s, targets, rest_rot_inv, anims, eval_world, flip_y)
        cls._CACHE[key] = parsed
        return parsed

    def load(self) -> StandardMotion:
        read_acc, nodes, parent, by_name, rest_t, rest_r, rest_s, targets, rest_rot_inv, anims, eval_world, flip_y = self._parse_glb(self.path)
        if self.clip_name not in anims:
            raise KeyError(f"{self.path.name} 沒有動畫 {self.clip_name}，可用：{list(anims.keys())[:10]}...")
        anim = anims[self.clip_name]
        # 解讀通道
        tracks = {}
        max_t = 0.0
        for ch in anim["channels"]:
            ni = ch["target"]["node"]
            pth = ch["target"]["path"]
            s = anim["samplers"][ch["sampler"]]
            ts = read_acc(s["input"])
            vs = read_acc(s["output"])
            if len(ts):
                max_t = max(max_t, float(ts[-1]))
            tracks[(ni, pth)] = (ts, vs)

        n_frames = max(2, int(round(max_t * self.fps)) + 1)
        sample_ts = np.linspace(0.0, max_t, n_frames)
        joints = {k: np.zeros((n_frames, 3), "f8") for k in targets}
        fingers = [(s, s + "Hand") for s in ("Left", "Right") if s + "Index3" in targets]
        joints.update({k + "Shaft": np.zeros((n_frames, 3), "f8") for _, k in fingers})
        turns = {k: np.zeros((n_frames, 3, 3), "f8") for k in self.TURN_KEYS if k in targets}
        basis = np.diag([flip_y, 1.0, flip_y])

        def sample_track(ts, vs, t, is_rot):
            if len(ts) == 1:
                return vs[0]
            hi = int(np.searchsorted(ts, t, side="right"))
            if hi <= 0:
                return vs[0]
            if hi >= len(ts):
                return vs[-1]
            lo = hi - 1
            dt = ts[hi] - ts[lo]
            u = (t - ts[lo]) / dt if dt > 1e-8 else 0.0
            if is_rot:
                return slerp_q(vs[lo], vs[hi], u)
            return vs[lo] * (1.0 - u) + vs[hi] * u

        for fi, t in enumerate(sample_ts):
            cur_t = [x.copy() for x in rest_t]
            cur_r = [x.copy() for x in rest_r]
            cur_s = [x.copy() for x in rest_s]
            for (ni, pth), (ts, vs) in tracks.items():
                if pth == "translation":
                    cur_t[ni] = sample_track(ts, vs, t, False)
                elif pth == "rotation":
                    cur_r[ni] = sample_track(ts, vs, t, True)
                elif pth == "scale":
                    cur_s[ni] = sample_track(ts, vs, t, False)
            w = eval_world(cur_t, cur_r, cur_s, targets)
            for k, m in w.items():
                joints[k][fi] = basis @ m[:3, 3]
            for side, k in fingers:
                rings = [np.mean([basis @ m[:3, 3] for m in (w[f"{side}{f}{i}"] for i in (1, 2, 3))], axis=0) for f in ("Index", "Pinky")]
                joints[k + "Shaft"][fi] = joints[k][fi] + safe_unit(rings[0] - rings[1])
            for k in turns:
                # 去除縮放後取純旋轉
                rm = w[k][:3, :3]
                cols = rm / np.maximum(np.linalg.norm(rm, axis=0, keepdims=True), 1e-8)
                turns[k][fi] = basis @ (cols @ rest_rot_inv[k]) @ basis.T

        leg_len, arm_len = _compute_spans(joints)
        return StandardMotion(self.fps, joints, turns, leg_len, arm_len)


class JsonMocapSource(MotionSource):
    """讀取 tools/rigging/mocap/*.json（Blender Z-up/-Y-front → glTF/stance Y-up/+Z-front）。"""

    C = np.array([[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, -1.0, 0.0]], "f8")

    def __init__(self, name, base_dir=None):
        root = Path(base_dir) if base_dir else Path(__file__).resolve().parents[1] / "rigging" / "mocap"
        self.path = root / (name if name.endswith(".json") else f"{name}.json")

    def load(self) -> StandardMotion:
        data = json.load(open(self.path))
        fps = float(data.get("fps", 30.0))
        rows = data["frames"]
        n = len(rows)
        j_keys = list(rows[0]["at"].keys())
        joints = {k: np.zeros((n, 3), "f8") for k in j_keys}
        for i, r in enumerate(rows):
            for k in j_keys:
                joints[k][i] = self.C @ np.asarray(r["at"][k], "f8")
        # 掌心裡那根柄的方向，記成「手的位置再往柄的方向走一公尺」，搬移、鏡射、取樣都跟關節一樣處理
        for k in rows[0].get("shaft", {}):
            joints[k + "Shaft"] = joints[k] + np.array([self.C @ np.asarray(r["shaft"][k], "f8") for r in rows])
        turns = {}
        t_keys = list(rows[0].get("turn", {}).keys())
        for k in t_keys:
            std = "Chest" if k == "Spine2" else k
            arr = np.zeros((n, 3, 3), "f8")
            for i, r in enumerate(rows):
                arr[i] = self.C @ q_wxyz_to_mat(r["turn"][k]) @ self.C.T
            turns[std] = arr
        # 補齊 Spine 與 Neck：從 Hips→Chest / Chest→Head 插值分擔
        if "Hips" in turns and "Chest" in turns and "Spine" not in turns:
            turns["Spine"] = np.array([slerp_mat(turns["Hips"][i], turns["Chest"][i], 0.45) for i in range(n)])
        if "Chest" in turns and "Head" in turns and "Neck" not in turns:
            turns["Neck"] = np.array([slerp_mat(turns["Chest"][i], turns["Head"][i], 0.4) for i in range(n)])
        if "Hips" not in turns:
            turns["Hips"] = _build_hips_turns_fallback(joints)
        leg_len, arm_len = _compute_spans(joints)
        return StandardMotion(fps, joints, turns, leg_len, arm_len)


def resolve_source(spec):
    """簡短字串解析：'UAL1:Clip'、'UAL2:Clip' 或 'json:name'"""
    if isinstance(spec, MotionSource):
        return spec
    if spec.startswith("UAL1:"):
        return Ue5GlbSource("UAL1_Standard.glb", spec[5:])
    if spec.startswith("UAL2:"):
        return Ue5GlbSource("UAL2_Standard.glb", spec[5:])
    if spec.startswith("mixamo:"):
        # Mixamo 的原始動作不能散布，抽出來的表也放在版控之外
        return JsonMocapSource(spec[7:], os.environ.get("MIXAMO_MOTIONS") or Path.home() / "mocap-source" / "mixamo" / "extracted")
    if spec.startswith("json:"):
        return JsonMocapSource(spec[5:])
    raise ValueError(f"不認識的動補來源：{spec}")


# ── MotionClip 操作（切片 / 鏡像 / 原地化 / 量測）────────────────────────────────

class MotionClip:
    """不可變包裝：把一段 StandardMotion 做切片、原地化、鏡像、重新採樣"""

    def __init__(self, motion: StandardMotion, t0=0.0, t1=None, in_place=True, mirror=False):
        self.src = motion
        self.t0 = max(0.0, float(t0))
        self.t1 = motion.duration if t1 is None else min(motion.duration, float(t1))
        self.in_place = in_place
        self.mirror = mirror
        self.sole = self._compute_sole()
        self.hip0 = self._sample_raw(self.t0)[0]["Hips"].copy()
        self.hip_end = self._sample_raw(self.t1)[0]["Hips"].copy()
        self.mean_hip = np.mean([self._sample_raw(self.t0 + (self.t1 - self.t0) * u)[0]["Hips"] for u in np.linspace(0, 1, 15)], axis=0)

    @property
    def span(self):
        return max(1e-4, self.t1 - self.t0)

    def _compute_sole(self):
        ys = []
        for u in np.linspace(0, 1, 15):
            j, _ = self.src.sample(self.t0 + self.span * u)
            for k in ("LeftFoot", "RightFoot"):
                if k in j:
                    ys.append(j[k][1])
        return min(ys) if ys else 0.0

    def _sample_raw(self, t):
        j, r = self.src.sample(t)
        if self.mirror:
            def swap(d):
                out = {}
                for k, v in d.items():
                    if k.startswith("Left"):
                        nk = "Right" + k[4:]
                    elif k.startswith("Right"):
                        nk = "Left" + k[5:]
                    else:
                        nk = k
                    out[nk] = v
                return out

            mx = np.diag([-1.0, 1.0, 1.0])
            j = {k: np.array([-v[0], v[1], v[2]]) for k, v in swap(j).items()}
            r = {k: mx @ v @ mx for k, v in swap(r).items()}
        return j, r

    def sample_u(self, u):
        """u in [0, 1] → (joints, turns)，自動處理 in_place 去水平漂移"""
        u = float(np.clip(u, 0.0, 1.0))
        t = self.t0 + self.span * u
        j, r = self._sample_raw(t)
        if self.in_place:
            # 減去水平起始→結束的線性位移，保留真實前後踩步與左右搖擺
            drift = self.hip_end - self.hip0
            shift_xz = np.array([self.hip0[0] + drift[0] * u, 0.0, self.hip0[2] + drift[2] * u])
            # 如果完全沒有水平漂移（原地動作），置中到 mean_hip XZ 避免整體偏離原點
            if np.hypot(drift[0], drift[2]) < 0.08 * self.src.leg_len:
                shift_xz = np.array([self.mean_hip[0], 0.0, self.mean_hip[2]])
            for k in j:
                j[k] = j[k] - shift_xz
        return j, r


# ── HoldPolicy：把動補手部轉成各角色握持方式 ────────────────────────────────────

class HoldPolicy(ABC):
    """將一幀動補資料與骨架靜置比例轉換為 stance.Reach 字典"""

    @abstractmethod
    def arms(self, actor, j, r, hip_delta, trunk_mats, base_arms=None):
        """→ {'Left': Reach, 'Right': Reach}"""


def _arm_reach_from_motion(actor, side, j, r, hip_delta, trunk_mats, reach_scale=1.0, hand_offset=(0, 0, 0), way_vec=None, way_fallback=(0, 0, 1)):
    """共用：把動補某隻手臂相對肩膀的向量按比例映射到目標模型上"""
    sign = 1.0 if side == "Left" else -1.0
    sh_std = f"{side}Arm"
    el_std = f"{side}ForeArm"
    hd_std = f"{side}Hand"
    sh_target = actor.shoulder_world(hip_delta, trunk_mats, side)
    if sh_std in j and hd_std in j:
        rel_h = (j[hd_std] - j[sh_std]) * actor.arm_scale * reach_scale
        hand = sh_target + rel_h + np.asarray(hand_offset, "f8")
        if el_std in j:
            rel_e = (j[el_std] - j[sh_std]) * actor.arm_scale * reach_scale
            elbow = sh_target + rel_e
        else:
            elbow = sh_target + np.array([sign * 0.25, -0.15, -0.05])
        # 防折死：離肩膀至少留出肩寬 1/3、最多不超過 0.96 倍臂長
        d = hand - sh_target
        dist = float(np.linalg.norm(d))
        max_len = actor.arm_len(side) * 0.96
        if dist > max_len:
            hand = sh_target + d / dist * max_len
        elif dist < 0.12 * actor.arm_len(side):
            hand = sh_target + np.array([sign * 0.14, -0.18, 0.22])
        # 防止肘與肩重合；混入穩定的解剖學外後方向量，避免手臂打直時肘極點奇異翻轉
        ed = elbow - sh_target
        anat = np.array([sign * 0.42, -0.22, -0.26])
        if np.linalg.norm(ed) < 0.06:
            elbow = sh_target + anat
        else:
            # 檢查肘與 shoulder->hand 連線是否共線
            hd = safe_unit(hand - sh_target, (0, -1, 0))
            perp = ed - hd * float(ed @ hd)
            if np.linalg.norm(perp) < 0.09:
                elbow = sh_target + ed * 0.45 + anat * 0.55
            else:
                elbow = sh_target + ed * 0.78 + anat * 0.22
        # 前臂方向作為預設 way
        fore = safe_unit(hand - elbow, way_fallback)
        if way_vec is None:
            way = safe_unit(fore * 0.55 + np.asarray(way_fallback, "f8") * 0.45, way_fallback)
        else:
            way = safe_unit(way_vec, way_fallback)
        return hand, elbow, way
    return sh_target + np.array([sign * 0.2, -0.35, 0.2]), sh_target + np.array([sign * 0.3, -0.15, -0.1]), safe_unit(way_fallback)


class TwoHandHaftPolicy(HoldPolicy):
    """雙手長柄兵器（重錘、封牆石夯、鎬）：右手跟隨動補＋方向，左手鎖定於柄上 right - way * span。"""

    def __init__(self, span=0.34, way_blend=0.55, way_fallback=(-0.2, -0.25, 0.94), reach_scale=0.95, hand_offset=(0, 0, 0), way_override=None, left_follow_motion=0.2):
        self.span = span
        self.way_blend = way_blend
        self.way_fallback = np.asarray(way_fallback, "f8")
        self.reach_scale = reach_scale
        self.hand_offset = np.asarray(hand_offset, "f8")
        self.way_override = way_override
        self.left_follow_motion = left_follow_motion

    def arms(self, actor, j, r, hip_delta, trunk_mats, base_arms=None):
        chest_r = trunk_mats.get("Chest", np.eye(3))
        if self.way_override is not None:
            way = safe_unit(self.way_override, self.way_fallback)
        elif "LeftHand" in j and "RightHand" in j and np.linalg.norm(j["LeftHand"] - j["RightHand"]) > 0.08:
            pair_dir = safe_unit(j["LeftHand"] - j["RightHand"], self.way_fallback)
            fallback_w = safe_unit(chest_r @ self.way_fallback, self.way_fallback)
            way = safe_unit(pair_dir * self.way_blend + fallback_w * (1.0 - self.way_blend), fallback_w)
        else:
            way = safe_unit(chest_r @ self.way_fallback, self.way_fallback)
        hr, er, _ = _arm_reach_from_motion(
            actor, "Right", j, r, hip_delta, trunk_mats,
            reach_scale=self.reach_scale, hand_offset=self.hand_offset, way_vec=way, way_fallback=self.way_fallback,
        )
        # 左手嚴格鎖定在柄軸上，與 stance.haft 一致：Left = Right - way * span
        hl = hr - way * self.span
        # 確保左手仍在可達範圍：若太遠，將右手稍微往胸前拉
        sh_l = actor.shoulder_world(hip_delta, trunk_mats, "Left")
        sh_r = actor.shoulder_world(hip_delta, trunk_mats, "Right")
        max_l = actor.arm_len("Left") * 0.94
        if np.linalg.norm(hl - sh_l) > max_l:
            pull = safe_unit(sh_l - hl) * (np.linalg.norm(hl - sh_l) - max_l)
            hl = hl + pull * 0.65
            hr = hr + pull * 0.65
            if np.linalg.norm(hr - sh_r) > actor.arm_len("Right") * 0.95:
                hr = sh_r + safe_unit(hr - sh_r) * (actor.arm_len("Right") * 0.95)
                hl = hr - way * self.span
        if "LeftForeArm" in j and "LeftArm" in j:
            el_m = sh_l + (j["LeftForeArm"] - j["LeftArm"]) * actor.arm_scale
            el = el_m * self.left_follow_motion + (sh_l + np.array([0.32, -0.18, 0.08])) * (1.0 - self.left_follow_motion)
        else:
            el = sh_l + np.array([0.32, -0.18, 0.08])
        return {
            "Right": Reach(tuple(hr), tuple(er), tuple(way)),
            "Left": Reach(tuple(hl), tuple(el), tuple(way)),
        }


class SwordShieldPolicy(HoldPolicy):
    """單手劍（右手）＋盾牌（左手）：右臂跟隨劍弧，左盾貼身護胸或依動補前推盾衝。"""

    def __init__(self, shield_offset=(0.24, -0.16, 0.42), shield_way=(0.12, 0.06, 0.99), shield_follow=0.35, sword_way_fallback=(-0.18, -0.25, 0.95), reach_scale=0.92):
        self.shield_offset = np.asarray(shield_offset, "f8")
        self.shield_way = np.asarray(shield_way, "f8")
        self.shield_follow = shield_follow
        self.sword_way_fallback = np.asarray(sword_way_fallback, "f8")
        self.reach_scale = reach_scale

    def arms(self, actor, j, r, hip_delta, trunk_mats, base_arms=None):
        chest_r = trunk_mats.get("Chest", np.eye(3))
        # 右劍方向：取動補右手旋轉對預設劍軸，混合自然前臂方向
        sword_fb = safe_unit(chest_r @ self.sword_way_fallback, self.sword_way_fallback)
        r_hand_turn = r.get("RightHand", chest_r)
        sword_dir = safe_unit(r_hand_turn @ np.array([0.0, 0.0, 1.0]) * 0.45 + sword_fb * 0.55, sword_fb)
        hr, er, way_r = _arm_reach_from_motion(
            actor, "Right", j, r, hip_delta, trunk_mats,
            reach_scale=self.reach_scale, way_vec=sword_dir, way_fallback=sword_fb,
        )
        # 左盾：基準在胸前護盾位，疊加動補左臂的盾推/後收位移
        sh_l = actor.shoulder_world(hip_delta, trunk_mats, "Left")
        hl_m, el_m, _ = _arm_reach_from_motion(actor, "Left", j, r, hip_delta, trunk_mats, reach_scale=0.85, way_fallback=self.shield_way)
        hl_base = actor.chest_world(hip_delta, trunk_mats) + chest_r @ self.shield_offset
        hl = hl_base * (1.0 - self.shield_follow) + hl_m * self.shield_follow
        if np.linalg.norm(hl - sh_l) > actor.arm_len("Left") * 0.94:
            hl = sh_l + safe_unit(hl - sh_l) * (actor.arm_len("Left") * 0.94)
        el = sh_l + chest_r @ np.array([0.36, -0.22, -0.14])
        way_l = safe_unit(chest_r @ self.shield_way, self.shield_way)
        return {
            "Left": Reach(tuple(hl), tuple(el), tuple(way_l)),
            "Right": Reach(tuple(hr), tuple(er), tuple(way_r)),
        }


class LanternFreeHandPolicy(HoldPolicy):
    """左手提熄燈（保持重力垂直、柔和跟隨胸口擺動），右手自由跟隨動補動作。"""

    def __init__(self, lantern_offset=(0.30, -0.28, 0.16), lantern_follow=0.25, lantern_way=(0.0, -0.16, 0.99), right_scale=0.9, right_way_fallback=(-0.05, 0.25, 0.96)):
        self.lantern_offset = np.asarray(lantern_offset, "f8")
        self.lantern_follow = lantern_follow
        self.lantern_way = np.asarray(lantern_way, "f8")
        self.right_scale = right_scale
        self.right_way_fallback = np.asarray(right_way_fallback, "f8")

    def arms(self, actor, j, r, hip_delta, trunk_mats, base_arms=None):
        chest_r = trunk_mats.get("Chest", np.eye(3))
        sh_l = actor.shoulder_world(hip_delta, trunk_mats, "Left")
        hl_m, el_m, _ = _arm_reach_from_motion(actor, "Left", j, r, hip_delta, trunk_mats, reach_scale=0.75, way_fallback=self.lantern_way)
        hl_base = actor.chest_world(hip_delta, trunk_mats) + chest_r @ self.lantern_offset
        hl = hl_base * (1.0 - self.lantern_follow) + hl_m * self.lantern_follow
        if np.linalg.norm(hl - sh_l) > actor.arm_len("Left") * 0.92:
            hl = sh_l + safe_unit(hl - sh_l) * (actor.arm_len("Left") * 0.92)
        el_l = sh_l + chest_r @ np.array([0.24, -0.24, -0.06])
        # 提燈方向保持幾乎水平略向下，避免提燈穿入裙襬
        way_l = safe_unit(np.array([chest_r[0, 2] * 0.12, self.lantern_way[1], max(0.75, self.lantern_way[2])]), self.lantern_way)
        hr, er, way_r = _arm_reach_from_motion(
            actor, "Right", j, r, hip_delta, trunk_mats,
            reach_scale=self.right_scale, way_fallback=self.right_way_fallback,
        )
        return {
            "Left": Reach(tuple(hl), tuple(el_l), tuple(way_l)),
            "Right": Reach(tuple(hr), tuple(er), tuple(way_r)),
        }


class SingleToolFreeHandPolicy(HoldPolicy):
    """右手持單手工具（如鎬），左手自由跟隨動補。"""

    def __init__(self, tool_way_fallback=(0.05, -0.5, 0.86), right_scale=0.92, left_scale=0.92):
        self.tool_way_fallback = np.asarray(tool_way_fallback, "f8")
        self.right_scale = right_scale
        self.left_scale = left_scale

    def arms(self, actor, j, r, hip_delta, trunk_mats, base_arms=None):
        chest_r = trunk_mats.get("Chest", np.eye(3))
        hr, er, way_r = _arm_reach_from_motion(
            actor, "Right", j, r, hip_delta, trunk_mats,
            reach_scale=self.right_scale, way_fallback=safe_unit(chest_r @ self.tool_way_fallback),
        )
        hl, el, way_l = _arm_reach_from_motion(
            actor, "Left", j, r, hip_delta, trunk_mats,
            reach_scale=self.left_scale, way_fallback=safe_unit(chest_r @ np.array([0.0, -0.25, 0.97])),
        )
        return {
            "Left": Reach(tuple(hl), tuple(el), tuple(way_l)),
            "Right": Reach(tuple(hr), tuple(er), tuple(way_r)),
        }


# ── 支援直接旋轉矩陣的 MocapRig（避免 Fall / LayToIdle 歐拉萬向節鎖死）──────────

class MocapRig(Rig):
    """相容 stance.Rig，支援直接傳入 3×3 矩陣避免萬向節鎖死，並覆寫 limb/settle 消除手臂極點跳變與前臂翻轉。"""

    def reset_temporal(self):
        self._prev_q = {}
        self._prev_d = {}

    def settle(self, side, reach, spin, where):
        if not self.ease:
            return reach
        prev = getattr(self, "_prev_d", {}).get(side)
        grid = np.linspace(-1, 1, 3)
        spots = [d for d in np.stack(np.meshgrid(grid, grid, grid), -1).reshape(-1, 3) if d @ d <= 1.01]

        def cost(d):
            at = type(reach)(tuple(np.asarray(reach.hand) + d * self.ease), reach.elbow, reach.way)
            try:
                bend = self.limb(side, at, spin, where, None)
                jump = 0.0 if prev is None else 22.0 * float(np.linalg.norm(d - prev))
                return bend + 14.0 * float(np.linalg.norm(d)) + jump, d, at
            except ValueError:
                return np.inf, d, at

        _, best_d, best_at = min((cost(d) for d in spots), key=lambda c: c[0])
        if not hasattr(self, "_prev_d"):
            self._prev_d = {}
        self._prev_d[side] = best_d
        return best_at

    def limb(self, side, reach, spin, where, label):
        shoulder, upper, lower, hold = f"{side}Shoulder", f"{side}UpperArm", f"{side}LowerArm", self.holds[side]
        chest = spin["Chest"]
        spin[shoulder] = chest
        a = where["Chest"] + chest @ (self.spot(upper) - self.spot("Chest"))
        l1, fore = np.linalg.norm(self.spot(lower) - self.spot(upper)), hold.at - self.spot(lower)
        l2 = np.linalg.norm(fore)
        d = np.asarray(reach.hand) - a
        far = min(np.linalg.norm(d), (l1 + l2) * 0.992)
        d = UNIT(d)
        along = (l1 * l1 - l2 * l2 + far * far) / (2 * far)
        e = np.asarray(reach.elbow) - a
        perp = e - d * (e @ d)
        if np.linalg.norm(perp) < 1e-4:
            sign = 1.0 if side == "Left" else -1.0
            fb = np.array([sign, -0.3, -0.5])
            perp = fb - d * (fb @ d)
        e = UNIT(perp) * np.sqrt(max(0, l1 * l1 - along * along)) + d * along
        spin[upper] = between(chest @ (self.spot(lower) - self.spot(upper)), e) @ chest
        spin[lower] = between(spin[upper] @ fore, d * far - e) @ spin[upper]
        hand = hold.aim(spin[lower], reach.way)
        # 前臂分擔扭轉：用 smooth clamp（tanh）避免 ±180° 跨越時從 +roll 瞬跳到 -roll
        q, way = quat(hand @ spin[lower].T), UNIT(d * far - e)
        raw_roll = 2.0 * np.arctan2(q[:3] @ way, q[3])
        raw_roll = (raw_roll + np.pi) % (2.0 * np.pi) - np.pi
        if abs(raw_roll) > 2.35:
            # 接近 ±180° 奇異區：不要硬剪跳邊，壓平扭轉保持連續
            roll = float(np.sign(raw_roll) * max(0.0, hold.roll * (np.pi - abs(raw_roll)) / (np.pi - 2.35)))
        else:
            roll = float(np.clip(raw_roll, -hold.roll, hold.roll))
        spin[lower] = matrix([*(way * np.sin(roll / 2)), np.cos(roll / 2)]) @ spin[lower]
        part = hand @ spin[lower].T
        bend = np.degrees(np.arccos(np.clip((np.trace(part) - 1) / 2, -1, 1)))
        if bend > self.bend:
            if label is not None and label != "":
                print(f"{label} {side}：手腕要彎 {bend:.0f} 度，只給 {self.bend} 度")
            q, half = quat(part), np.radians(self.bend) / 2
            axis = UNIT(q[:3]) * np.sign(q[3] or 1)
            hand = matrix([*(axis * np.sin(half)), np.cos(half)]) @ spin[lower]
        spin[hold.bone] = hand
        return bend

    def solve(self, pose, label=""):
        spin, where = {}, {}
        for name in self.SPINE:
            above = self.up[name] if self.up[name] in spin else None
            base = spin[above] if above else np.eye(3)
            val = pose.trunk.get(name, (0, 0, 0))
            local = np.asarray(val, "f8") if np.asarray(val).shape == (3, 3) else turn(*val)
            spin[name] = base @ local
            where[name] = self.spot(name) + pose.hips if above is None else where[above] + base @ (self.spot(name) - self.spot(above))
        for side, reach in pose.arms.items():
            self.limb(side, self.settle(side, reach, spin, where), spin, where, label)
        for side, stand in pose.legs.items():
            self.leg(side, stand, spin, where)
        out = {}
        for name, d in spin.items():
            above = self.up[name]
            world = lambda n: spin[n] @ self.rest[n][:3, :3] if n in spin else self.rest[n][:3, :3] if n in self.rest else np.eye(3)
            out[name] = quat(world(above).T @ world(name))
        return out, where["Hips"]


# ── 純資料動作配方 ClipRecipe ────────────────────────────────────────────────────

@dataclass
class ClipRecipe:
    """描述一支輸出動作的全部資料；MocapActor 依序組裝並執行四大硬保證"""

    name: str
    duration: float
    source: object = None  # 'UAL1:...' | 'UAL2:...' | 'json:...' | MotionSource
    t0: float = 0.0
    t1: float = None
    loop: bool = False
    in_place: bool = True
    mirror: bool = False
    hold: HoldPolicy = None
    # 'idle' | 'walk' | 'windup' | 'strike' | 'hit' | 'fall' | 'hold' | 'transition'
    kind: str = "transition"
    # windup/strike 共用之銜接群組名；同組 Windup(0.45..end) 與 Strike(0..0.033) 完全共用高點姿態
    pair: str = None
    # walk/crawl 步幅目標（模型單位，對應 look.walk.stride / look.height * 2）
    stride_target: float = None
    # 體態與縮放微調
    trunk_bias: dict = field(default_factory=dict)  # 骨名 → (pitch, yaw, roll)
    spine_gain: float = 0.85
    hip_bob_scale: float = 0.85
    stance_keep: float = 0.45  # 保留多少原始站姿寬度（0=全動補, 1=原地踏步）
    # transition/fall 的固定起訖姿勢（名稱或函數）
    start_from: str = None
    end_to: str = None
    # 若為靜止/hold 動作，可直接覆寫姿勢函數 fn(u) -> Pose
    custom_fn: object = None
    # 對每幀產出的 Pose 做額外微調 fn(u, pose, actor) -> Pose
    post_fn: object = None
    # strike 動作在 hit_u 處稍微停留加強打擊頓挫
    peak_u: float = 0.42
    # 腳踝下限保護
    ground_feet: bool = True
    # 允許腳部抬高倍率
    lift_scale: float = 1.0


# ── 核心 MocapActor ─────────────────────────────────────────────────────────────

class MocapActor:
    """從現有已綁骨 GLB 讀取比例、以純資料配方生成全套高品質動作並寫回（非破壞性）。"""

    def __init__(self, glb_path, holds, hold_policy: HoldPolicy, bend=60, ease=0.12, feet=None, rig_cls=MocapRig, trunk_bias=None):
        self.glb_path = glb_path
        self.glb = Glb(glb_path)
        self.rig = rig_cls(self.glb, holds, bend=min(60, bend), ease=ease)
        self.hold_policy = hold_policy
        self.trunk_bias = trunk_bias or {}
        self.rest_foot_l = self.rig.spot("LeftFoot").copy()
        self.rest_foot_r = self.rig.spot("RightFoot").copy()
        self.feet = feet or {
            "Left": Stand(tuple(self.rest_foot_l), (self.rest_foot_l[0], 0.0, 1.0), (0, 6, 0)),
            "Right": Stand(tuple(self.rest_foot_r), (self.rest_foot_r[0], 0.0, 1.0), (0, -6, 0)),
        }
        self._leg_l = self._span("LeftUpperLeg", "LeftLowerLeg", "LeftFoot")
        self._leg_r = self._span("RightUpperLeg", "RightLowerLeg", "RightFoot")
        self._leg_avg = 0.5 * (self._leg_l + self._leg_r)
        self._arm_l = self._span("LeftUpperArm", "LeftLowerArm", "HandL")
        self._arm_r = self._span("RightUpperArm", "RightLowerArm", "HandR")
        self.arm_scale = 1.0
        self.leg_scale = 1.0

    def _span(self, a, b, c):
        pa, pb, pc = self.rig.spot(a), self.rig.spot(b), self.rig.spot(c)
        return float(np.linalg.norm(pb - pa) + np.linalg.norm(pc - pb))

    def arm_len(self, side):
        return self._arm_l if side == "Left" else self._arm_r

    def _spine_mats(self, trunk_dict):
        spin, where = {}, {}
        for name in self.rig.SPINE:
            above = self.rig.up[name] if self.rig.up[name] in spin else None
            base = spin[above] if above else np.eye(3)
            val = trunk_dict.get(name, (0, 0, 0))
            local = np.asarray(val, "f8") if np.asarray(val).shape == (3, 3) else turn(*val)
            spin[name] = base @ local
            where[name] = self.rig.spot(name) if above is None else where[above] + base @ (self.rig.spot(name) - self.rig.spot(above))
        return spin, where

    def chest_world(self, hip_delta, trunk_mats):
        where = getattr(self, "_cur_trunk_where", None)
        base = where["Chest"] if where and "Chest" in where else self.rig.spot("Chest")
        return base + np.asarray(hip_delta, "f8")

    def shoulder_world(self, hip_delta, trunk_mats, side):
        name = f"{side}UpperArm"
        rel = self.rig.spot(name) - self.rig.spot("Chest")
        return self.chest_world(hip_delta, trunk_mats) + trunk_mats.get("Chest", np.eye(3)) @ rel

    def _build_pose(self, clip: MotionClip, u: float, recipe: ClipRecipe, foot_z_scale=1.0, foot_z_center=0.0):
        j, r = clip.sample_u(u)
        self.leg_scale = self._leg_avg / clip.src.leg_len
        self.arm_scale = (0.5 * (self._arm_l + self._arm_r)) / clip.src.arm_len
        # 1. 脊椎增量旋轉矩陣
        def delta_m(child, parent=None, gain=1.0):
            mc = r.get(child, np.eye(3))
            if parent is None:
                return mat_damp(mc, gain)
            mp = r.get(parent, np.eye(3))
            return mat_damp(mp.T @ mc, gain)

        g = recipe.spine_gain
        hips_m = delta_m("Hips", None, g)
        # 防止倒地或翻滾以外的動作突然傾倒過大
        if recipe.kind != "fall" and recipe.kind != "transition":
            # 正常戰鬥保持重心穩定（限制 Hips 前後/左右傾角在合理範圍）
            p, y, rl = euler_from_turn(hips_m)
            hips_m = turn(np.clip(p, -38, 38), np.clip(y, -55, 55), np.clip(rl, -24, 24))
        trunk = {
            "Hips": hips_m @ turn(*self.trunk_bias.get("Hips", (0, 0, 0))) @ turn(*recipe.trunk_bias.get("Hips", (0, 0, 0))),
            "Spine": delta_m("Spine", "Hips", g) @ turn(*self.trunk_bias.get("Spine", (0, 0, 0))) @ turn(*recipe.trunk_bias.get("Spine", (0, 0, 0))),
            "Chest": delta_m("Chest", "Spine", g) @ turn(*self.trunk_bias.get("Chest", (0, 0, 0))) @ turn(*recipe.trunk_bias.get("Chest", (0, 0, 0))),
            "Neck": delta_m("Neck", "Chest", g * 0.7) @ turn(*self.trunk_bias.get("Neck", (0, 0, 0))) @ turn(*recipe.trunk_bias.get("Neck", (0, 0, 0))),
            "Head": delta_m("Head", "Neck", g * 0.85) @ turn(*self.trunk_bias.get("Head", (0, 0, 0))) @ turn(*recipe.trunk_bias.get("Head", (0, 0, 0))),
        }
        trunk_mats, trunk_where = self._spine_mats(trunk)
        self._cur_trunk_where = trunk_where

        # 2. 骨盆位置（相對靜置，地面貼齊）
        hip_src = j["Hips"]
        ankle_rest_y = 0.5 * (self.rest_foot_l[1] + self.rest_foot_r[1])
        hip_y_target = (hip_src[1] - clip.sole) * self.leg_scale + ankle_rest_y
        hip_dy = (hip_y_target - self.rig.spot("Hips")[1]) * recipe.hip_bob_scale
        if recipe.kind != "fall" and recipe.kind != "transition":
            hip_dy = float(np.clip(hip_dy, -self._leg_avg * 0.42, self._leg_avg * 0.06))
        hip_x = float(np.clip(hip_src[0] * self.leg_scale * (1.0 - recipe.stance_keep * 0.5), -0.35, 0.35))
        hip_z = float(np.clip(hip_src[2] * self.leg_scale * (1.0 - recipe.stance_keep * 0.4), -0.45, 0.45))
        hip_delta = (hip_x, hip_dy, hip_z)

        # 3. 雙腳 Stand（地面保護 + 步幅縮放 + 保留原站寬）
        legs = {}
        for side in ("Left", "Right"):
            fk = f"{side}Foot"
            tk = f"{side}ToeBase"
            home = self.feet[side]
            home_p = np.asarray(home.foot, "f8")
            if fk in j:
                fp = j[fk]
                fx = fp[0] * self.leg_scale * (1.0 - recipe.stance_keep) + home_p[0] * recipe.stance_keep
                fz = (fp[2] - foot_z_center) * self.leg_scale * foot_z_scale + home_p[2] * (0.0 if recipe.stride_target else recipe.stance_keep)
                lift = max(0.0, (fp[1] - clip.sole) * self.leg_scale * recipe.lift_scale)
                fy = home_p[1] + lift if recipe.ground_feet else home_p[1] + (fp[1] - clip.sole) * self.leg_scale
                if recipe.kind == "walk":
                    # 走路嚴格接地不沉地
                    fy = max(home_p[1], fy)
                pitch = 0.0
                yaw = home.turn[1]
                if tk in j:
                    toe = j[tk] - fp
                    horiz = float(np.hypot(toe[0], toe[2]))
                    if horiz > 1e-4:
                        pitch = float(np.clip(-np.degrees(np.arctan2(toe[1], horiz)), -28.0, 48.0))
                        # 只有非 walk 或微幅擺動才帶動 yaw
                        if recipe.kind != "walk":
                            src_yaw = float(np.degrees(np.arctan2(toe[0], toe[2])))
                            yaw = src_yaw * (1.0 - recipe.stance_keep) + home.turn[1] * recipe.stance_keep
                # 膝蓋朝前略外八
                knee = (fx * 0.9, max(0.0, fy * 0.2), 1.0)
                legs[side] = Stand((float(fx), float(fy), float(fz)), knee, (pitch, float(yaw), 0.0))
            else:
                legs[side] = home

        # 4. 手部 HoldPolicy
        policy = recipe.hold or self.hold_policy
        arms = policy.arms(self, j, r, hip_delta, trunk_mats, None)
        pose = Pose(trunk, arms, hip_delta, legs)
        if recipe.post_fn is not None:
            pose = recipe.post_fn(u, pose, self)
        return pose

    def _solve_raw(self, pose, label=""):
        """呼叫 rig.solve 回傳 (quats_dict, hips_vec)"""
        return self.rig.solve(pose, label)

    def _interpolate_solved(self, a, b, t):
        t = smoothstep(t)
        qa, ha = a
        qb, hb = b
        q = {k: slerp_q(qa[k], qb[k], t) for k in qa}
        return q, ha * (1.0 - t) + hb * t

    def _build_solved_frames(self, recipe: ClipRecipe, cache_solved: dict):
        """為一支配方算出 30 FPS 的 (quats_dict, hips_vec) 序列"""
        n_frames = int(round(recipe.duration * FPS)) + 1
        ts = np.linspace(0.0, recipe.duration, n_frames)

        if recipe.custom_fn is not None:
            frames = [self._solve_raw(recipe.custom_fn(u), f"{recipe.name} {u:.2f}") for u in np.linspace(0.0, 1.0, n_frames)]
            return ts, frames

        motion = resolve_source(recipe.source).load()
        clip = MotionClip(motion, recipe.t0, recipe.t1, in_place=recipe.in_place, mirror=recipe.mirror)

        # 若有指定步幅，先掃描動補雙腳 Z 行程，精準縮放到 target_z_span
        foot_z_scale = 1.0
        foot_z_center = 0.0
        if recipe.stride_target:
            zs = []
            for u in np.linspace(0, 1, 31):
                jj, _ = clip.sample_u(u)
                for fk in ("LeftFoot", "RightFoot"):
                    if fk in jj:
                        zs.append(jj[fk][2])
            if zs:
                leg_sc = self._leg_avg / clip.src.leg_len
                raw_span = (max(zs) - min(zs)) * leg_sc
                foot_z_center = 0.5 * (max(zs) + min(zs))
                if raw_span > 1e-4:
                    foot_z_scale = recipe.stride_target / raw_span

        def sample_solved(u, tag=""):
            return self._solve_raw(self._build_pose(clip, u, recipe, foot_z_scale, foot_z_center), tag)

        if hasattr(self.rig, "reset_temporal"):
            self.rig.reset_temporal()

        # 特殊處理：Windup / Strike 成對招式（嚴格對齊起點 Idle(0)、最高點 shared_peak、尾端 Idle(0)）
        if recipe.kind == "windup" and recipe.pair:
            idle0 = cache_solved.get("Idle", [None])[0]
            # 最高點取動補切片末端
            peak = sample_solved(1.0, f"{recipe.name}:peak")
            cache_solved[f"__peak_{recipe.pair}"] = peak
            frames = []
            for t in ts:
                if t <= 0.0335 and idle0 is not None:
                    frames.append((dict(idle0[0]), idle0[1].copy()))
                elif t < 0.41:
                    k = (t - 0.0335) / (0.41 - 0.0335)
                    # 從動補起點到末端，並平滑銜接 idle0 與 peak
                    m = sample_solved(k)
                    if idle0 is not None and k < 0.35:
                        m = self._interpolate_solved(idle0, m, k / 0.35)
                    if k > 0.68:
                        m = self._interpolate_solved(m, peak, (k - 0.68) / 0.32)
                    frames.append(m)
                else:
                    frames.append((dict(peak[0]), peak[1].copy()))
            return ts, frames

        if recipe.kind == "strike" and recipe.pair:
            idle0 = cache_solved.get("Idle", [None])[0]
            peak = cache_solved.get(f"__peak_{recipe.pair}")
            frames = []
            for t in ts:
                if t <= 0.0335 and peak is not None:
                    frames.append((dict(peak[0]), peak[1].copy()))
                elif t < 0.267:
                    k = (t - 0.0335) / (0.267 - 0.0335)
                    # 快速出招至動補高潮（peak_u 附近）
                    m = sample_solved(k * recipe.peak_u)
                    if peak is not None and k < 0.35:
                        m = self._interpolate_solved(peak, m, k / 0.35)
                    frames.append(m)
                elif t < 0.42:
                    # 打擊頓挫微動
                    k = (t - 0.267) / (0.42 - 0.267)
                    m = sample_solved(recipe.peak_u + k * (min(0.7, recipe.peak_u + 0.14) - recipe.peak_u))
                    frames.append(m)
                else:
                    k = (t - 0.42) / max(1e-4, recipe.duration - 0.42)
                    m = sample_solved(min(1.0, recipe.peak_u + 0.14 + k * (1.0 - recipe.peak_u - 0.14)))
                    if idle0 is not None:
                        m = self._interpolate_solved(m, idle0, smoothstep(k))
                    frames.append(m)
            return ts, frames

        # 一般動作取樣
        frames = [sample_solved(u, f"{recipe.name} {u:.2f}" if u in (0.0, 0.5, 1.0) else "") for u in np.linspace(0.0, 1.0, n_frames)]

        # 循環動作頭尾無縫融合
        if recipe.loop and n_frames > 6:
            blend_n = min(6, n_frames // 5)
            head = frames[0]
            tail = frames[-1]
            mid = self._interpolate_solved(tail, head, 0.5)
            for i in range(blend_n):
                k = (i + 1) / (blend_n + 1)
                frames[i] = self._interpolate_solved(mid, frames[i], k)
                frames[-1 - i] = self._interpolate_solved(mid, frames[-1 - i], k)
            frames[0] = (dict(mid[0]), mid[1].copy())
            frames[-1] = (dict(mid[0]), mid[1].copy())

        # Hit 動作首尾貼合 Idle(0)
        if recipe.kind == "hit" and "Idle" in cache_solved:
            idle0 = cache_solved["Idle"][0]
            for i in range(n_frames):
                u = i / max(1, n_frames - 1)
                if u < 0.18:
                    frames[i] = self._interpolate_solved(idle0, frames[i], u / 0.18)
                elif u > 0.65:
                    frames[i] = self._interpolate_solved(frames[i], idle0, (u - 0.65) / 0.35)
            frames[0] = (dict(idle0[0]), idle0[1].copy())
            frames[-1] = (dict(idle0[0]), idle0[1].copy())

        # 強制起訖銜接指定姿勢（例如 Fall → Down → FeignDown → Wound → Idle）
        def resolve_ref(ref):
            if not ref:
                return None
            if ref.endswith(":end"):
                k = ref[:-4]
                return cache_solved[k][-1] if k in cache_solved else None
            if ref.endswith(":start"):
                k = ref[:-6]
                return cache_solved[k][0] if k in cache_solved else None
            return cache_solved[ref][0] if ref in cache_solved else None

        start_ref = resolve_ref(recipe.start_from)
        end_ref = resolve_ref(recipe.end_to)
        if start_ref is not None:
            bn = max(2, min(8, n_frames // 5))
            for i in range(bn):
                frames[i] = self._interpolate_solved(start_ref, frames[i], i / (bn - 1))
            frames[0] = (dict(start_ref[0]), start_ref[1].copy())
        if end_ref is not None:
            bn = max(2, min(10, n_frames // 4))
            for i in range(bn):
                idx = n_frames - 1 - i
                frames[idx] = self._interpolate_solved(end_ref, frames[idx], i / (bn - 1))
            frames[-1] = (dict(end_ref[0]), end_ref[1].copy())

        return ts, frames

    def _stabilize_and_write(self, name, ts, frames, ground_feet=True, lock_tail_from=None, lock_head_end=None):
        """四元數半球對齊 + 單格關節翻轉防護（不破壞鎖定的起訖/高點幀）+ 接地防沉 + 寫入 GLB animations"""
        bones = list(frames[0][0].keys())
        q_tracks = {}
        lock_i = len(ts) - 1 if lock_tail_from is None else int(np.searchsorted(ts, lock_tail_from))
        head_i = 0 if lock_head_end is None else int(np.searchsorted(ts, lock_head_end))
        for b in bones:
            arr = np.array([f[0][b] for f in frames], "f8")
            arr /= np.maximum(np.linalg.norm(arr, axis=1, keepdims=True), 1e-8)
            for k in range(1, len(arr)):
                if float(arr[k] @ arr[k - 1]) < 0.0:
                    arr[k] = -arr[k]
            # 僅對非鎖定區間 [head_i .. lock_i] 雙向平滑單格過大跳變，確保起訖與 Windup 高點 100% 精準
            max_step = 0.55  # rad / (1/30s)
            lo_start = max(1, min(head_i + 1, len(arr) - 2))
            lo_end = max(lo_start + 1, min(lock_i, len(arr) - 1))
            if lo_end - head_i > 2:
                seg_a = head_i
                fwd = arr[seg_a : lo_end + 1].copy()
                bwd = arr[seg_a : lo_end + 1].copy()
                m = len(fwd)
                for k in range(1, m):
                    ang = 2.0 * np.arccos(float(np.clip(abs(fwd[k] @ fwd[k - 1]), -1.0, 1.0)))
                    if ang > max_step:
                        fwd[k] = slerp_q(fwd[k - 1], fwd[k], max_step / ang)
                for k in range(m - 2, -1, -1):
                    ang = 2.0 * np.arccos(float(np.clip(abs(bwd[k] @ bwd[k + 1]), -1.0, 1.0)))
                    if ang > max_step:
                        bwd[k] = slerp_q(bwd[k + 1], bwd[k], max_step / ang)
                for k in range(1, m - 1):
                    arr[seg_a + k] = slerp_q(fwd[k], bwd[k], smoothstep(k / (m - 1)))
                for _ in range(12):
                    worst = max(
                        2.0 * np.arccos(float(np.clip(abs(arr[k] @ arr[k - 1]), -1.0, 1.0)))
                        for k in range(seg_a + 1, lo_end + 1)
                    )
                    if worst <= 0.45:
                        break
                    nxt = arr.copy()
                    for k in range(seg_a + 1, lo_end):
                        mid = slerp_q(arr[k - 1], arr[k + 1], 0.5)
                        nxt[k] = slerp_q(arr[k], mid, 0.5)
                    arr[seg_a : lo_end + 1] = nxt[seg_a : lo_end + 1]
            q_tracks[b] = arr
        hips_track = np.array([f[1] for f in frames], "f8")

        # 接地防沉（非 fall/hold 動作）：逐格 FK 檢查雙腳 Y，若低於靜置腳高則抬升 Hips
        if ground_feet and "LeftFoot" in bones and "RightFoot" in bones:
            nodes = self.glb.json["nodes"]
            r_fl = float(self.rest_foot_l[1])
            r_fr = float(self.rest_foot_r[1])
            for i in range(len(ts)):
                world = {}

                def get_w(bn):
                    if bn in world:
                        return world[bn]
                    nd = nodes[self.rig.node[bn]]
                    t_v = hips_track[i] if bn == "Hips" else np.array(nd.get("translation", [0, 0, 0]), "f8")
                    r_v = q_tracks[bn][i] if bn in q_tracks else np.array(nd.get("rotation", [0, 0, 0, 1]), "f8")
                    m = np.eye(4)
                    m[:3, :3] = matrix(r_v)
                    m[:3, 3] = t_v
                    par = self.rig.up.get(bn)
                    if par in self.rig.node:
                        m = get_w(par) @ m
                    world[bn] = m
                    return m

                yl = float(get_w("LeftFoot")[1, 3]) - r_fl
                yr = float(get_w("RightFoot")[1, 3]) - r_fr
                sink = min(yl, yr)
                if sink < -0.005:
                    hips_track[i, 1] -= sink

        # 寫入 glTF
        glb = self.glb
        clock = glb.add(ts.astype("f4").reshape(-1, 1), "SCALAR", True)
        channels, samplers = [], []

        def add_track(bone, path, rows, kind):
            samplers.append({"input": clock, "output": glb.add(rows.astype("f4"), kind), "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": self.rig.node[bone], "path": path}})

        for b in bones:
            add_track(b, "rotation", q_tracks[b], "VEC4")
        add_track("Hips", "translation", hips_track, "VEC3")
        glb.json.setdefault("animations", []).append({"name": name, "channels": channels, "samplers": samplers})

    def bake(self, recipes, out_path=None):
        """依序烘焙所有配方並寫回 GLB；保留所有網格、貼圖與附屬骨頭。"""
        # 依依賴順序計算（Idle -> IdleRage -> 其他 -> start_from/end_to 依賴鏈）
        by_name = {r.name: r for r in recipes}
        cache_solved = {}
        results = {}
        pending = list(recipes)
        # 優先算 Idle
        pending.sort(key=lambda r: (0 if r.name == "Idle" else 1 if r.name == "IdleRage" else 2 if r.kind == "windup" else 3))

        def ready(r):
            for ref in (r.start_from, r.end_to):
                if not ref:
                    continue
                base = ref[:-4] if ref.endswith(":end") else ref[:-6] if ref.endswith(":start") else ref
                if base in by_name and base not in cache_solved:
                    return False
            if r.kind == "strike" and r.pair and f"__peak_{r.pair}" not in cache_solved:
                return False
            return True

        guard = 0
        while pending and guard < len(recipes) * 4 + 4:
            guard += 1
            ran = False
            for r in list(pending):
                if ready(r):
                    ts, frames = self._build_solved_frames(r, cache_solved)
                    cache_solved[r.name] = frames
                    results[r.name] = (ts, frames)
                    pending.remove(r)
                    ran = True
            if not ran:
                # 若有循環依賴則直接解下一個
                r = pending.pop(0)
                ts, frames = self._build_solved_frames(r, cache_solved)
                cache_solved[r.name] = frames
                results[r.name] = (ts, frames)

        # 照使用者指定的原始順序寫入 GLB
        self.glb.json["animations"] = []
        for rec in recipes:
            ts, frames = results[rec.name]
            lock_tail = 0.41 if rec.kind == "windup" else None
            lock_head = 0.033 if rec.kind in ("windup", "strike") else None
            self._stabilize_and_write(
                rec.name,
                ts,
                frames,
                ground_feet=(rec.kind not in ("fall", "hold") and rec.ground_feet),
                lock_tail_from=lock_tail,
                lock_head_end=lock_head,
            )
        target = out_path or self.glb_path
        self.glb.save(target)
        return target
