"""擺姿勢：用「手要到哪、兵器指哪」來描述，手肘與手腕自動算。任何有這套骨架的角色都能用。"""
from dataclasses import dataclass, field, replace

import numpy as np

UNIT = lambda v: np.asarray(v, "f8") / np.linalg.norm(v)
FPS = 30


def turn(pitch=0, yaw=0, roll=0):
    """度。pitch 正的往前彎，yaw 正的往自己的左邊轉，roll 正的往右肩倒"""
    (cx, cy, cz), (sx, sy, sz) = (f(np.radians([pitch, yaw, roll])) for f in (np.cos, np.sin))
    x = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return y @ x @ z


def between(a, b):
    """把 a 轉到 b 的最小旋轉"""
    a, b = UNIT(a), UNIT(b)
    v, c = np.cross(a, b), a @ b
    if c < -0.9999:
        raise ValueError("方向剛好相反，姿勢差太多")
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def quat(m):
    """旋轉矩陣 → 四元數 x y z w"""
    w = np.sqrt(max(0, 1 + np.trace(m))) / 2
    if w > 0.05:
        return np.array([m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], 4 * w * w]) / (4 * w)
    i = int(np.argmax(np.diag(m)))
    j, k = (i + 1) % 3, (i + 2) % 3
    s = 2 * np.sqrt(max(1e-12, 1 + m[i, i] - m[j, j] - m[k, k]))
    q = np.zeros(4)
    q[i], q[j], q[k], q[3] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s, (m[k, j] - m[j, k]) / s
    return q


def matrix(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


@dataclass(frozen=True)
class Reach:
    """一隻手：hand 手的位置；elbow 手肘往哪邊撐；way 手上的東西（或手指）指哪；face 手心朝哪（沒寫就看手臂順不順）。
    座標都以身體靜置時為準"""

    hand: tuple
    elbow: tuple
    way: tuple
    face: tuple = None


def haft(right, elbow_r, way, span, elbow_l):
    """雙手握一根柄：說右手在哪、柄頭指哪、左手往柄尾退多少 → 兩隻手的 Reach"""
    way = UNIT(way)
    return {"Right": Reach(tuple(right), elbow_r, tuple(way)), "Left": Reach(tuple(np.asarray(right) - way * span), elbow_l, tuple(way))}


@dataclass(frozen=True)
class Stand:
    """一條腿：foot 腳踝的位置；knee 膝蓋往哪邊頂；turn 腳掌的 (pitch, yaw, roll)"""

    foot: tuple
    knee: tuple
    turn: tuple = (0, 0, 0)


@dataclass(frozen=True)
class Pose:
    """trunk：骨頭名 → (pitch, yaw, roll)，沿著脊椎往上累加；hips：身體重心移多少；arms：Left／Right → Reach；
    legs：Left／Right → Stand，沒寫的腿跟著臀部走；small：手指這類小骨頭 → 相對靜置時轉多少（矩陣），同一支動作裡每個姿勢都要寫同樣幾根"""

    trunk: dict
    arms: dict
    hips: tuple = (0, 0, 0)
    legs: dict = field(default_factory=dict)
    small: dict = field(default_factory=dict)


class Hold:
    """一隻手怎麼帶著前面的東西轉。at：手的位置；rest：靜置時那樣東西（柄、手指）指哪；roll：前臂最多幫忙扭幾度；face：靜置時手心朝哪"""

    def __init__(self, bone, at, rest, roll=0, face=None):
        self.bone, self.at, self.rest, self.roll = bone, np.asarray(at, "f8"), UNIT(rest), np.radians(roll)
        self.face = face

    def aim(self, arm, way, face=None):
        """arm：前臂轉了多少（矩陣）→ 手轉多少"""
        if face is None:
            return between(arm @ self.rest, way) @ arm
        frame = lambda d, n: np.stack([UNIT(d), UNIT(n - UNIT(d) * (n @ UNIT(d))), np.cross(UNIT(d), UNIT(n - UNIT(d) * (n @ UNIT(d))))], 1)
        return frame(np.asarray(way, "f8"), np.asarray(face, "f8")) @ frame(self.rest, np.asarray(self.face, "f8")).T


@dataclass
class Rig:
    """glb：讀進來的模型；holds：Left／Right → Hold；bend：手腕最多彎幾度；
    ease：手可以離指定的位置多遠，去換一個彎得比較少的手腕"""

    glb: object
    holds: dict
    bend: float = 62
    ease: float = 0

    #: 由身體往外累加的骨頭；身體長得不一樣的子類別換掉這一串
    SPINE = ("Hips", "Spine", "Chest", "Neck", "Head")

    def __post_init__(self):
        nodes, skin = self.glb.json["nodes"], self.glb.json["skins"][0]
        bind = self.glb.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype("f8")
        self.node = {nodes[k]["name"]: k for k in skin["joints"]}
        self.rest = {nodes[k]["name"]: np.linalg.inv(m) for k, m in zip(skin["joints"], bind)}
        up = {c: n.get("name") for n in nodes for c in n.get("children", [])}
        self.up = {name: up[k] for name, k in self.node.items()}

    def spot(self, bone):
        return self.rest[bone][:3, 3]

    def solve(self, pose, label=""):
        """→ 骨頭名 → 本地四元數，加上重心的本地位置"""
        spin, where = {}, {}
        for name in self.SPINE:
            above = self.up[name] if self.up[name] in spin else None
            base = spin[above] if above else np.eye(3)
            spin[name] = base @ turn(*pose.trunk.get(name, (0, 0, 0)))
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
        for name, d in pose.small.items():
            above, own = self.rest[self.up[name]][:3, :3], self.rest[name][:3, :3]
            out[name] = quat(above.T @ d @ own)
        return out, where["Hips"]

    def settle(self, side, reach, spin, where):
        """在 ease 的範圍內找手腕最順的位置；挪得越遠越不划算"""
        if not self.ease:
            return reach
        grid = np.linspace(-1, 1, 5)
        spots = [d for d in np.stack(np.meshgrid(grid, grid, grid), -1).reshape(-1, 3) if d @ d <= 1]

        def cost(d):
            at = replace(reach, hand=tuple(np.asarray(reach.hand) + d * self.ease))
            try:
                return self.limb(side, at, spin, where, None) + 14 * np.linalg.norm(d), at
            except ValueError:  # 這個位置的手肘會折反
                return np.inf, at

        return min((cost(d) for d in spots), key=lambda c: c[0])[1]

    def leg(self, side, stand, spin, where):
        """兩節的腿：腳踩在指定的地方，膝蓋自己彎"""
        upper, lower, foot = (f"{side}{n}" for n in ("UpperLeg", "LowerLeg", "Foot"))
        root = self.up[upper]
        a = where[root] + spin[root] @ (self.spot(upper) - self.spot(root))
        thigh, shin = self.spot(lower) - self.spot(upper), self.spot(foot) - self.spot(lower)
        l1, l2 = np.linalg.norm(thigh), np.linalg.norm(shin)
        d = np.asarray(stand.foot) - a
        far = min(np.linalg.norm(d), (l1 + l2) * 0.999)
        d = UNIT(d)
        along = (l1 * l1 - l2 * l2 + far * far) / (2 * far)
        e = np.asarray(stand.knee, "f8")
        e = UNIT(e - d * (e @ d)) * np.sqrt(max(0, l1 * l1 - along * along)) + d * along
        yaw = turn(0, stand.turn[1])
        spin[upper] = between(yaw @ thigh, e) @ yaw
        spin[lower] = between(spin[upper] @ shin, d * far - e) @ spin[upper]
        spin[foot] = turn(*stand.turn)

    def limb(self, side, reach, spin, where, label):
        shoulder, upper, lower, hold = f"{side}Shoulder", f"{side}UpperArm", f"{side}LowerArm", self.holds[side]
        chest = spin["Chest"]
        spin[shoulder] = chest
        a = where["Chest"] + chest @ (self.spot(upper) - self.spot("Chest"))
        l1, fore = np.linalg.norm(self.spot(lower) - self.spot(upper)), hold.at - self.spot(lower)
        l2 = np.linalg.norm(fore)
        d = np.asarray(reach.hand) - a
        far = min(np.linalg.norm(d), (l1 + l2) * 0.995)
        d = UNIT(d)
        along = (l1 * l1 - l2 * l2 + far * far) / (2 * far)
        e = np.asarray(reach.elbow) - a
        e = UNIT(e - d * (e @ d)) * np.sqrt(max(0, l1 * l1 - along * along)) + d * along
        spin[upper] = between(chest @ (self.spot(lower) - self.spot(upper)), e) @ chest
        spin[lower] = between(spin[upper] @ fore, d * far - e) @ spin[upper]
        hand = hold.aim(spin[lower], reach.way, reach.face)
        # 沿著前臂的扭轉由前臂分擔，手腕只負責彎
        q, way = quat(hand @ spin[lower].T), UNIT(d * far - e)
        roll = 2 * np.arctan2(q[:3] @ way, q[3])
        roll = np.clip((roll + np.pi) % (2 * np.pi) - np.pi, -hold.roll, hold.roll)
        spin[lower] = matrix([*(way * np.sin(roll / 2)), np.cos(roll / 2)]) @ spin[lower]
        part = hand @ spin[lower].T
        bend = np.degrees(np.arccos(np.clip((np.trace(part) - 1) / 2, -1, 1)))
        if bend > self.bend and label is not None:
            print(f"{label} {side}：手腕要彎 {bend:.0f} 度，只給 {self.bend} 度")
            # 手腕彎不過去：兵器少轉一點，寧可沒指準
            q, half = quat(part), np.radians(self.bend) / 2
            axis = UNIT(q[:3]) * np.sign(q[3] or 1)
            hand = matrix([*(axis * np.sin(half)), np.cos(half)]) @ spin[lower]
        spin[hold.bone] = hand
        return bend


class Clip:
    """keys：(秒, Pose)…；只有關鍵姿勢會解手臂，中間是關節平滑地轉過去，經過時不停、也不會衝過頭"""

    def __init__(self, name, *keys):
        self.name, self.keys = name, keys
        self.times = np.array([k[0] for k in keys], "f8")

    def curve(self, y, t):
        """通過每個關鍵值的曲線"""
        x = self.times
        slope = np.diff(y, axis=0) / np.diff(x)[:, None]
        m = np.zeros_like(y)
        # 前後方向相同才帶著速度經過，否則在那裡停一下
        a, b = slope[:-1], slope[1:]
        m[1:-1] = np.where(a * b > 0, 2 * a * b / np.where(a + b == 0, 1, a + b), 0)
        i = np.clip(np.searchsorted(x, t, "right") - 1, 0, len(x) - 2)
        h = np.diff(x)[i][:, None]
        u = (t - x[i])[:, None] / h
        return y[i] * (1 + 2 * u) * (1 - u) ** 2 + m[i] * h * u * (1 - u) ** 2 + y[i + 1] * u * u * (3 - 2 * u) + m[i + 1] * h * u * u * (u - 1)

    def write(self, rig):
        glb = rig.glb
        times = np.append(np.arange(self.times[0], self.times[-1] - 1e-4, 1 / FPS), self.times[-1])
        poses = [rig.solve(p, f"{self.name} {t}s") for t, p in self.keys]
        clock = glb.add(times.astype("f4").reshape(-1, 1), "SCALAR", True)
        channels, samplers = [], []

        def track(bone, path, rows, kind):
            samplers.append({"input": clock, "output": glb.add(rows.astype("f4"), kind), "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": rig.node[bone], "path": path}})

        for bone in poses[0][0]:
            rows = np.array([p[0][bone] for p in poses])
            for k in range(1, len(rows)):
                if rows[k] @ rows[k - 1] < 0:
                    rows[k] = -rows[k]
            rows = self.curve(rows, times)
            track(bone, "rotation", rows / np.linalg.norm(rows, axis=1, keepdims=True), "VEC4")
        track("Hips", "translation", self.curve(np.array([p[1] for p in poses]), times), "VEC3")
        glb.json["animations"].append({"name": self.name, "channels": channels, "samplers": samplers})


@dataclass(frozen=True)
class Stride:
    """一步一步走。long：一整圈（每隻腳各一步）前進多少；seconds：一圈多久；planted：腳踩在地上的比例；
    lift：腳抬多高；bob：身體起伏；sway：重心左右移；roll：腳跟離地幾度。腳踩著的時候等速往後，貼在地上才不滑"""

    long: float
    seconds: float
    planted: float = 0.62
    lift: float = 0.12
    bob: float = 0.025
    sway: float = 0.03
    roll: float = 28

    def foot(self, phase):
        """→ (往前多少, 離地多少, 腳掌往下幾度)；phase 0 是剛踩下"""
        u, reach, p = phase % 1, self.long * self.planted / 2, self.planted
        if u < p:
            k = u / p
            heel = max(0, (k - 0.7) / 0.3)
            return reach * (1 - 2 * k), 0.05 * heel**2 * self.roll / 28, -10 * max(0, 1 - k * 6) + self.roll * heel**2
        k = (u - p) / (1 - p)
        s = k * k * (3 - 2 * k)
        return reach * (2 * s - 1), 0.05 * (1 - k) ** 2 * self.roll / 28 + self.lift * np.sin(np.pi * k) ** 1.3, self.roll * (1 - k) ** 1.5 - 10 * k**2

    def clip(self, name, at, keys=16):
        """at(phase) → 那一刻的 Pose"""
        return Clip(name, *((self.seconds * i / keys, at(i / keys)) for i in range(keys + 1)))


def walking(name, still, stride, turn=6, lean=4, offset=(0, 0.5), limp=0.0):
    """兩條腿的人走路：still 是站著的姿勢，上身與手跟著它。limp：右腳短多少"""
    legs = ("Left", "Right")
    home = {s: still.legs[s] for s in legs}
    mid = sum(np.asarray(home[s].foot) for s in legs) / 2

    def at(phase):
        a = 2 * np.pi * phase
        stands = {}
        for s, o in zip(legs, offset):
            z, y, pitch = stride.foot(phase + o)
            short = 1 - limp * (s == "Right")
            x = mid[0] + (home[s].foot[0] - mid[0]) * 0.72
            stands[s] = Stand((x, home[s].foot[1] + y, mid[2] + 0.02 + z * short), home[s].knee, (pitch, home[s].turn[1] * 0.4, 0))
        # 剛踩下去時身體最低
        dip = -stride.bob * (1 + np.cos(2 * a - 0.7))
        move = np.array([stride.sway * np.sin(a), dip, 0])
        yaw, roll = turn * np.cos(a), -1.6 * np.sin(a)
        trunk = dict(still.trunk)
        add = lambda n, d: trunk.__setitem__(n, tuple(np.add(trunk.get(n, (0, 0, 0)), d)))
        add("Hips", (lean * 0.4, -yaw, roll))
        add("Spine", (lean * 0.6, yaw, -roll))
        add("Chest", (0, yaw * 1.2, 0))
        add("Head", (0, -yaw * 1.2, 0))
        swing = {s: replace(r, hand=tuple(np.add(r.hand, move * 0.8 + [0, 0, 0.025 * np.cos(a)]))) for s, r in still.arms.items()}
        return Pose(trunk, swing, tuple(np.add(still.hips, move)), stands)

    return stride.clip(name, at)


def perform(rig, clips):
    """換掉模型原本的動作"""
    rig.glb.json["animations"] = []
    for clip in clips:
        clip.write(rig)
