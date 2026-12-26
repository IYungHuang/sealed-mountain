"""骨架體檢：關節放對地方沒有、權重的交界對準關節沒有。基準是動補庫的標準人體，不靠眼睛判斷。

每個關節量三個數：
  off    權重一半一半的那條線，離關節多遠（往末端為正；除以整條腿或手臂的長度）
  wide   從一成到九成漸變多寬（同樣除以長度）
  split  這個關節把整條腿（或手臂）分成幾成（膝＝大腿／全腿，肘＝上臂／全臂）

基準量自 Quaternius Universal Animation Library（CC0）附的人體，寫在 rig_reference.json；
重量一次：python3 tools/livery/rig_audit.py --measure <UAL1_Standard.glb>
檢查：    python3 tools/livery/rig_audit.py assets/models/hero_*_bare.glb
"""
import json
import sys
from pathlib import Path

import numpy as np

from glb import Glb
from stance import matrix

HERE = Path(__file__).resolve().parent
REFERENCE = HERE / "rig_reference.json"

#: 我們的骨頭名 → UE 的骨頭名
UE = {"UpperLeg": "thigh", "LowerLeg": "calf", "Foot": "foot", "UpperArm": "upperarm", "LowerArm": "lowerarm", "Hand": "hand"}
#: 關節 → (前一節, 這一節, 末端, 整條肢體從哪到哪)。只看有末端的：膝、踝、肘
JOINTS = {
    "knee": ("UpperLeg", "LowerLeg", "Foot", ("UpperLeg", "LowerLeg", "Foot")),
    "elbow": ("UpperArm", "LowerArm", "Hand", ("UpperArm", "LowerArm", "Hand")),
}
#: 容許離基準多少。肘的 split 只列出來不判定：手臂在靜置時是彎的、握兵器的手沒有手腕骨，
#: 末端是估的；肘關節對不對，看它在不在袖子的彎折處
SLACK = {"knee": {"off": 0.02, "split": 0.05}, "elbow": {"off": 0.02}}


class Body:
    def __init__(self, path):
        self.glb = g = Glb(str(path))
        nodes = g.json["nodes"]
        up = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}

        def world(i):
            n, m = nodes[i], np.eye(4)
            if "matrix" in n:
                m = np.array(n["matrix"], "f8").reshape(4, 4).T
            else:
                m[:3, :3] = matrix(np.array(n.get("rotation", [0, 0, 0, 1]), "f8")) * np.array(n.get("scale", [1, 1, 1]))
                m[:3, 3] = n.get("translation", [0, 0, 0])
            return world(up[i]) @ m if i in up else m

        self.names, self.at, pos, share = {}, {}, [], []
        skin = g.json["skins"][0]
        bind = g.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype("f8")
        # 綁定時的位置，不是動作第一格的位置
        for k, i in enumerate(skin["joints"]):
            name = nodes[i].get("name", "")
            self.names[name] = k
            self.at[name] = np.linalg.inv(bind[k])[:3, 3]
        self.up = {nodes[c].get("name"): nodes[p].get("name") for c, p in up.items()}
        for mesh in g.json["meshes"]:
            for part in mesh["primitives"]:
                have = part["attributes"]
                if "JOINTS_0" not in have:
                    continue
                p, js, ws = (g.read(have[k]) for k in ("POSITION", "JOINTS_0", "WEIGHTS_0"))
                w = ws.astype("f8")
                w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
                full = np.zeros((len(p), len(bind)))
                np.add.at(full, (np.arange(len(p))[:, None], js.astype(int)), w)
                pos.append(p.astype("f8"))
                share.append(full)
        self.pos, self.share = np.concatenate(pos), np.concatenate(share)

    def bone(self, side, part):
        tries = [side + part, f"{UE[part]}_{side[0].lower()}"]
        if part == "Hand":
            tries += [n + side[0] for n in ("Palm", "Fist", "Hand")]
        return next((n for n in tries if n in self.names), None)

    def end(self, side, part):
        """肢體末端在哪。握著兵器的手沒有自己的骨頭時，用前臂網格的盡頭當手腕"""
        name = self.bone(side, part)
        if name:
            return self.at[name]
        here, start = self.bone(side, "LowerArm"), self.bone(side, "UpperArm")
        p = self.pos[self.share[:, self.tree(here)].sum(1) > 0.9]
        way = np.median(p, 0) - self.at[here]
        way /= np.linalg.norm(way)
        return self.at[here] + way * np.percentile((p - self.at[here]) @ way, 97)

    def tree(self, top, stop=()):
        """一根骨頭加上底下的（扭轉骨也算它的）"""
        out = {top}
        for name in self.names:
            here = name
            while here and here not in stop:
                if here == top:
                    out.add(name)
                    break
                here = self.up.get(here)
        return [self.names[n] for n in out if n in self.names]

    def measure(self, joint, side):
        before, here, after, limb = JOINTS[joint]
        a, b, c = (self.bone(side, n) for n in (before, here, after))
        p, q, r = self.at[a], self.at[b], self.end(side, after)
        long = np.linalg.norm(q - p) + np.linalg.norm(r - q)
        one, two = (q - p) / np.linalg.norm(q - p), (r - q) / np.linalg.norm(r - q)
        way = (one + two) / np.linalg.norm(one + two)
        low = self.share[:, self.tree(b, (c,))].sum(1)
        high = self.share[:, self.tree(a, (b,))].sum(1)
        d = (self.pos - q) @ way
        along = np.where(d[:, None] > 0, two, one)
        off = np.linalg.norm((self.pos - q) - along * ((self.pos - q) * along).sum(1, keepdims=True), axis=1)
        mine = (low + high > 0.7) & (off < 0.22 * long) & (np.abs(d) < 0.3 * long)
        x, y = d[mine], (low / np.maximum(low + high, 1e-9))[mine]
        if len(x) < 30:
            return None
        cuts = np.linspace(-0.3, 0.3, 61) * long
        mid, val = [], []
        for lo, hi in zip(cuts, cuts[2:]):
            here = (x >= lo) & (x < hi)
            if here.sum() > 2:
                mid.append((lo + hi) / 2)
                val.append(y[here].mean())
        val = np.maximum.accumulate(val)
        when = lambda v: float(np.interp(v, val + np.arange(len(val)) * 1e-9, mid))
        return {"off": when(0.5) / long, "wide": (when(0.9) - when(0.1)) / long, "split": float(np.linalg.norm(q - p) / long)}


def main():
    args = sys.argv[1:]
    if args[0] == "--measure":
        body = Body(args[1])
        found = {j: body.measure(j, "Left") for j in JOINTS}
        REFERENCE.write_text(json.dumps({j: {k: round(v, 4) for k, v in m.items()} for j, m in found.items()}, indent="\t") + "\n")
        print(REFERENCE.read_text())
        return 0
    want, bad = json.loads(REFERENCE.read_text()), 0
    for path in args:
        body = Body(path)
        for joint in JOINTS:
            for side in ("Left", "Right"):
                m = body.measure(joint, side)
                if m is None:
                    print(f"  --  {Path(path).name:34} {side:5} {joint:6} 被衣服蓋住，量不到")
                    continue
                wrong = [k for k, far in SLACK[joint].items() if abs(m[k] - want[joint][k]) > far]
                bad += bool(wrong)
                print(f"  {'XX' if wrong else 'ok'}  {Path(path).name:34} {side:5} {joint:6} " + "  ".join(f"{k} {m[k]:+.3f} (基準 {want[joint][k]:+.3f})" for k in m) + ("  ← " + "、".join(wrong) if wrong else ""))
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
