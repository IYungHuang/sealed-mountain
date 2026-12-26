"""雙手兵器的副手一直握在柄上：動作做好、動補疊完之後，逐格把副手解回柄上。

兵器只跟著主手的骨頭走，副手原本只在關鍵姿勢對過位置，中間與兩段動作的交界都會離開柄。
這裡把柄看成主手骨頭上的一條線，每一格替副手挑四件事：握在柄的哪裡、正握還反握、拳頭繞著柄轉幾度、手肘往哪邊撐；
先挑每格都不折手的路徑，再抹平。主手、身體與腳完全不動，重跑也不會越跑越歪。

新的雙手兵器角色：在 GRASPS 加一筆。
用法：python3 tools/livery/clasp.py [boss_gaffer boss_timekeeper …]
"""
import sys
from dataclasses import dataclass
from multiprocessing import Pool
from pathlib import Path

import numpy as np

from glb import Glb
from stance import FPS, UNIT, between, matrix, quat, turn

MODELS = Path(__file__).resolve().parents[2] / "assets" / "models"
SIDES = ("Left", "Right")


def spun(axis, angle):
    return matrix([*(np.asarray(axis) * np.sin(angle / 2)), np.cos(angle / 2)])


@dataclass(frozen=True)
class Grasp:
    """都是靜置時的模型座標。haft：柄上一點；way：柄的方向（往兵器頭）；palm：副手掌心；along：副手握著的東西順著哪個方向；
    span：副手可以握在柄的哪一段（從 haft 沿 way 算）；
    held：什麼時候握著，動作名開頭 → (秒, 0 垂在身側～1 握著)…，挑最長的那個開頭；沒寫就是一直握著"""

    haft: tuple
    way: tuple
    palm: tuple
    along: tuple
    span: tuple
    side: str = "Left"
    held: tuple = ()
    #: 拇指只能朝哪一側（1 朝兵器頭、-1 朝柄尾）；0 是哪邊順就用哪邊
    thumb: int = 0

    def weight(self, clip, times):
        keys = max(((n, k) for n, k in self.held if clip.startswith(n)), key=lambda o: len(o[0]), default=("", ((0, 1),)))[1]
        x = np.interp(times, *zip(*keys))
        return x * x * (3 - 2 * x)


class Skeleton:
    """讀動作、算每根骨頭在世界的位置"""

    def __init__(self, glb):
        self.glb, nodes = glb, glb.json["nodes"]
        self.nodes = nodes
        self.at = {n.get("name"): i for i, n in enumerate(nodes)}
        self.up = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
        skin = glb.json["skins"][0]
        bind = glb.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype("f8")
        self.rest = {nodes[k]["name"]: np.linalg.inv(m) for k, m in zip(skin["joints"], bind)}

    def tracks(self, clip):
        return {(c["target"]["node"], c["target"]["path"]): clip["samplers"][c["sampler"]] for c in clip["channels"]}

    def local(self, tracks, node, t):
        n, m = self.nodes[node], np.eye(4)

        def value(path, rest):
            s = tracks.get((node, path))
            if s is None:
                return np.asarray(n.get(path, rest), "f8")
            x, y = self.glb.read(s["input"]).ravel(), self.glb.read(s["output"]).astype("f8")
            i = int(np.clip(np.searchsorted(x, t, "right") - 1, 0, len(x) - 2)) if len(x) > 1 else 0
            if len(x) == 1:
                return y[0]
            k = np.clip((t - x[i]) / (x[i + 1] - x[i]), 0, 1)
            b = -y[i + 1] if path == "rotation" and y[i] @ y[i + 1] < 0 else y[i + 1]
            return y[i] * (1 - k) + b * k

        m[:3, :3] = matrix(UNIT(value("rotation", (0, 0, 0, 1)))) * value("scale", (1, 1, 1))
        m[:3, 3] = value("translation", (0, 0, 0))
        return m

    def world(self, tracks, name, t):
        m, k = np.eye(4), self.at[name]
        while k is not None:
            m, k = self.local(tracks, k, t) @ m, self.up.get(k)
        return m


@dataclass
class Frame:
    """一格的現況。d_*：那根骨頭從靜置轉了多少"""

    shoulder: np.ndarray
    elbow: np.ndarray
    d_upper: np.ndarray
    d_lower: np.ndarray
    d_hand: np.ndarray
    above: np.ndarray
    haft: np.ndarray
    way: np.ndarray
    palm: np.ndarray


class Clasp:
    #: 兩隻拳頭至少隔多遠
    ROOM = 0.13
    #: 垂著的手肘微微往前彎
    BENT = turn(-20)
    ROLLS = np.radians(np.arange(-90, 91, 18))
    SWIVELS = np.radians((-50, -25, 0, 25, 50))

    def __init__(self, glb, grasp):
        self.g, self.sk = grasp, Skeleton(glb)
        s = grasp.side
        self.bones = f"{s}UpperArm", f"{s}LowerArm", f"Hand{s[0]}"
        self.main = f"Hand{SIDES[1 - SIDES.index(s)][0]}"
        a, b, c = (self.sk.rest[n][:3, 3] for n in self.bones)
        self.a, self.b, self.c = a, b, c
        self.l1, self.l2 = np.linalg.norm(b - a), np.linalg.norm(c - b)
        self.grip, self.along = np.asarray(grasp.palm) - c, UNIT(grasp.along)

    def spin(self, tracks, name, t):
        """→ (從靜置轉了多少, 現在的位置)"""
        m = self.sk.world(tracks, name, t)
        r = m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0)
        return r @ self.sk.rest[name][:3, :3].T, m[:3, 3]

    def frame(self, tracks, t):
        (u, a), (l, b), (h, c) = (self.spin(tracks, n, t) for n in self.bones)
        main, at = self.spin(tracks, self.main, t)
        above = self.sk.world(tracks, self.sk.nodes[self.sk.up[self.sk.at[self.bones[0]]]]["name"], t)[:3, :3]
        haft = at + main @ (np.asarray(self.g.haft) - self.sk.rest[self.main][:3, 3])
        return Frame(a, b, u, l, h, above / np.linalg.norm(above, axis=0), haft, main @ UNIT(self.g.way), c + h @ self.grip)

    def off(self, f):
        """掌心離柄多遠"""
        d = f.palm - f.haft
        s = np.clip(d @ f.way, *self.g.span)
        return np.linalg.norm(d - f.way * s)

    def seat(self, f):
        return np.clip((f.palm - f.haft) @ f.way, *self.g.span)

    def solve(self, f, s, roll, swivel, sign):
        """s：握在柄的哪裡；sign：拇指那一側朝兵器頭是 1、反過來是 -1 → (上臂, 前臂, 手 各從靜置轉多少, 手腕彎幾度, 前臂扭幾度, 差多少搆不到)"""
        aim, now = f.way * sign, f.d_hand
        if (now @ self.along) @ aim < 0:
            now = spun(now @ UNIT(self.c - self.b), np.pi) @ now
        hand = spun(f.way, roll) @ between(now @ self.along, aim) @ now
        d = f.haft + f.way * s - hand @ self.grip - f.shoulder
        dist, reach = np.linalg.norm(d), (self.l1 + self.l2) * 0.997
        far = min(max(dist, abs(self.l1 - self.l2) * 1.05), reach)
        d = d / dist
        along = (self.l1**2 - self.l2**2 + far * far) / (2 * far)
        e = f.elbow - f.shoulder
        e = UNIT(e - d * (e @ d))
        e = spun(d, swivel) @ e * np.sqrt(max(0, self.l1**2 - along**2)) + d * along
        upper = between(f.d_upper @ (self.b - self.a), e) @ f.d_upper
        fore = UNIT(d * far - e)
        lower = between(f.d_lower @ (self.c - self.b), fore) @ f.d_lower
        bend = np.degrees(np.arccos(np.clip(UNIT(hand @ (self.c - self.b)) @ fore, -1, 1)))
        # 前臂相對上臂扭了多少：先把上臂順著手肘彎過來當作沒有扭
        straight = between(upper @ (self.c - self.b), fore) @ upper
        twist = self.about(hand @ straight.T, fore)
        lower = spun(fore, np.clip(twist * 0.75, -1.7, 1.7)) @ straight
        return upper, lower, hand, bend, np.degrees(twist), abs(dist - far)

    @staticmethod
    def about(m, axis):
        q = quat(m)
        a = 2 * np.arctan2(q[:3] @ axis, q[3])
        return (a + np.pi) % (2 * np.pi) - np.pi

    def cost(self, f, way):
        *_, bend, twist, miss = self.solve(f, *way)
        over = lambda v, top: max(0, v - top) ** 2
        crowd = over(self.ROOM, abs(way[0])) * 4000
        lean = crowd + abs(way[0] - self.seat(f)) * 25 + np.degrees(abs(way[1])) * 0.12 + np.degrees(abs(way[2])) * 0.12
        return bend * 0.3 + over(bend, 45) * 0.12 + over(abs(twist), 80) * 0.03 + miss * 4000 + lean

    def ways(self, frames):
        """每一格挑一種握法。頭尾只看那一格自己，接得上的動作才會挑到一樣的"""
        grid = np.array([(s, r, w, g) for s in np.arange(self.g.span[0], self.g.span[1] + 0.01, 0.05) for r in self.ROLLS for w in self.SWIVELS for g in ((self.g.thumb,) if self.g.thumb else (1, -1))])
        # 換邊握等於鬆手重抓，很貴
        scale = np.array([60, 25, 25, 6])
        step = np.linalg.norm((grid[:, None] - grid[None]) * scale, axis=-1) ** 1.5 * 0.6
        # 停在頭尾姿勢不動的那幾格，手也不動
        still = lambda f, g: max(np.abs(f.haft - g.haft).max(), np.abs(f.elbow - g.elbow).max(), np.abs(f.way - g.way).max()) < 0.012
        head = next((i for i, f in enumerate(frames) if not still(f, frames[0])), len(frames) - 1)
        tail = next((i for i, f in enumerate(frames[::-1]) if not still(f, frames[-1])), len(frames) - 1)
        tail = max(head, len(frames) - tail)
        # 每三格挑一次，中間靠抹平
        keys = sorted({0, *range(max(0, head - 1), min(tail + 1, len(frames)), 3), min(tail, len(frames) - 1), len(frames) - 1})
        costs = np.array([[self.cost(frames[k], g) for g in grid] for k in keys])
        first, last = costs[0].argmin(), costs[-1].argmin()
        total, back = np.full(len(grid), np.inf), []
        total[first] = 0
        for k, c in zip(keys[1:], costs[1:]):
            pinned = first if k < head else last if k >= tail else None
            if pinned is not None:
                c = np.where(np.arange(len(grid)) == pinned, 0, np.inf)
            reach = total[:, None] + step
            back.append(reach.argmin(0))
            total = reach.min(0) + c
        path = [last]
        for b in back[::-1]:
            path.append(b[path[-1]])
        chosen = grid[path[::-1]]
        near = np.abs(np.arange(len(frames))[:, None] - np.array(keys)).argmin(1)
        out = np.stack([np.interp(range(len(frames)), keys, chosen[:, i]) for i in range(4)], 1)
        out[:, 3] = chosen[near, 3]
        swap = np.flatnonzero(np.diff(out[:, 3])) + 1
        for i in range(len(out)):
            # 換握的前後各自照自己那一側的握法
            if len(swap) and np.abs(swap - i).min() <= 3:
                out[i, :3] = chosen[near[i], :3]
        for _ in range(4):
            soft = (out[:-2] + 2 * out[1:-1] + out[2:]) / 4
            same = (out[:-2, 3] == out[2:, 3]) & (out[1:-1, 3] == out[2:, 3])
            out[1:-1] = np.where(same[:, None], soft, out[1:-1])
            out[: max(1, head)], out[min(tail, len(out) - 1) :] = grid[first], grid[last]
        return out

    @staticmethod
    def regrip(rows, swaps, half=4):
        """換握的那一刻：前後幾格滑順地轉過去"""
        rows = rows.copy()
        for k in swaps:
            a, b = max(0, k - half), min(len(rows) - 1, k + half)
            p, q = rows[a].copy(), rows[b] * (np.sign(rows[a] @ rows[b]) or 1)
            for i in range(a, b + 1):
                u = (i - a) / (b - a)
                u = u * u * (3 - 2 * u)
                rows[i] = UNIT(p * (1 - u) + q * u)
        return rows

    def plan(self, index):
        """第幾支動作 → (每一格的時刻, 每一格的現況, 每一格的握法)。最花時間，可以各支分開算"""
        glb = self.sk.glb
        clip = glb.json["animations"][index]
        tracks = self.sk.tracks(clip)
        end = max(float(glb.read(s["input"]).max()) for s in clip["samplers"])
        times = np.append(np.arange(0, end - 1e-4, 1 / FPS), end)
        frames = [self.frame(tracks, t) for t in times]
        return times, frames, self.ways(frames)

    def rewrite(self, clip, times, frames, ways):
        glb = self.sk.glb
        was = max(map(self.off, frames))
        solved = [self.solve(f, *w) for f, w in zip(frames, ways)]
        rows = {n: [] for n in self.bones}
        weight = self.g.weight(clip["name"], times)
        up = self.sk.nodes[self.sk.up[self.sk.at[self.bones[0]]]]["name"]
        for f, w, (upper, lower, hand, *_) in zip(frames, weight, solved):
            world = f.above
            body = f.above @ self.sk.rest[up][:3, :3].T
            hang = body, body @ self.BENT, body @ self.BENT
            for name, d in zip(self.bones, (upper, lower, hand)):
                now = d @ self.sk.rest[name][:3, :3]
                rows[name].append(quat(world.T @ now))
                world = now
            world = f.above
            for name, d in zip(self.bones, hang):
                now = d @ self.sk.rest[name][:3, :3]
                loose, tight = quat(world.T @ now), rows[name][-1]
                rows[name][-1] = UNIT(loose * (1 - w) + tight * w * (np.sign(loose @ tight) or 1))
                world = now
        clock = glb.add(times.astype("f4").reshape(-1, 1), "SCALAR", True)
        mine = {self.sk.at[n] for n in self.bones}
        clip["channels"] = [c for c in clip["channels"] if not (c["target"]["node"] in mine and c["target"]["path"] == "rotation")]
        for name, r in rows.items():
            r = np.array(r)
            for k in range(1, len(r)):
                if r[k] @ r[k - 1] < 0:
                    r[k] = -r[k]
            r = self.regrip(r / np.linalg.norm(r, axis=1, keepdims=True), np.flatnonzero(np.diff(ways[:, 3])) + 1)
            clip["samplers"].append({"input": clock, "output": glb.add(r.astype("f4"), "VEC4"), "interpolation": "LINEAR"})
            clip["channels"].append({"sampler": len(clip["samplers"]) - 1, "target": {"node": self.sk.at[name], "path": "rotation"}})
        kept = [s for s, w in zip(solved, weight) if w > 0.99] or [(0,) * 6]
        return was, max(s[5] for s in kept), max(s[3] for s in kept), max(abs(s[4]) for s in kept)


#: 尺寸與各自的產生腳本一致
GRASPS = {
    "boss_gaffer": Grasp(
        haft=(-0.47, 0.926, 0.11), way=(0, 0, 1), palm=(0.47, 0.926, 0.11), along=(0, 0, 1), span=(-0.33, 0.4),
        # 拖著錘子跑的時候是單手
        held=(("WindupDrag", ((0.03, 1), (0.3, 0))), ("StrikeDrag", ((0.14, 0), (0.255, 1)))),
    ),
    # 左手從下面托住弩身的前半截
    "foe_bolter": Grasp(
        haft=(-0.335, 0.45, 0.0), way=(0, -0.819, 0.574), palm=(0.318, 0.435, 0.0), along=(0, 0, 1), span=(0.13, 0.24),
        # 挨打時震得鬆手
        held=(("Hit", ((0, 1), (0.12, 0), (0.27, 0), (0.55, 1))), ("Fall", ((0, 0),))), thumb=1,
    ),
    "boss_timekeeper": Grasp(
        haft=(-0.401, 0.945, 0.05), way=(0, 0, 1), palm=(0.401, 0.925, 0.05), along=(0, 0, 1), span=(-0.55, 0.45),
        # 平常單手拄著，胸口的鉛錘才不會被手臂擋住；要動手了左手才握上去
        held=(
            ("Idle", ((0, 0),)), ("IdleRage", ((0, 1),)), ("Walk", ((0, 0),)), ("Hit", ((0, 0),)),
            ("Windup", ((0.03, 0), (0.33, 1))), ("Strike", ((0.4, 1), (0.66, 0))),
            ("Fall", ((0.3, 0), (0.75, 1))), ("Wound", ((2.4, 1), (2.95, 0))),
        ),
    ),
}


def clasp(name):
    path = MODELS / f"{name}.glb"
    glb = Glb(str(path))
    grasp = GRASPS[name]
    hold = Clasp(glb, grasp)
    clips = glb.json["animations"]
    with Pool(4) as pool:
        plans = pool.map(hold.plan, range(len(clips)), chunksize=1)
    for clip, plan in zip(clips, plans):
        was, miss, bend, twist = hold.rewrite(clip, *plan)
        print(f"{name} {clip['name']:<13} 離柄 {was:.3f} → {miss:.3f}　腕彎 {bend:3.0f}°　前臂扭 {twist:3.0f}°")
    glb.save(str(path))


if __name__ == "__main__":
    for name in sys.argv[1:] or GRASPS:
        clasp(name)
