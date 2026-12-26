"""身體換了動作，掛在身上的布要重新掛：布骨烘的是相對於身體的角度，身體往前傾，披風就跟著被抬平。

python3 tools/livery/drape.py <模型.glb> <換動作以前的同一個模型.glb>

照舊動作裡布在世界中的方向（該垂的垂、該飛的飛），轉到新身體面對的那一邊。以前的模型從 git 取：
git show <提交>:assets/models/<檔名> | git lfs smudge > 以前.glb
新的一種布多寫一個 Drape 子類別。重跑結果一樣，不會越轉越多。
"""
import re
import sys
from abc import ABC, abstractmethod

import numpy as np

from mocap import slerp_mat, smoothstep
from retarget_heroes import HeroClipRefiner, m_to_q


class Drape(ABC):
    """一種掛著的布。bones：哪些骨頭；from_：掛在哪根骨頭上"""

    bones: str
    holder: str

    @abstractmethod
    def hang(self, name):
        """這一節有多少聽重力的（0～1），其餘照身體的角度貼著"""


class Cape(Drape):
    """披風：上面一節貼著背，往下越來越聽重力的"""

    bones, holder = r"Cape[LMR][123]$", "Chest"

    def hang(self, name):
        return {"1": 0.6, "2": 1.0, "3": 1.0}[name[-1]]


def heading(turn):
    """身體面對哪一邊：只留水平的轉"""
    f = turn @ np.array([0, 0, 1.0])
    a = np.arctan2(f[0], f[2])
    return np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])


class Clips(HeroClipRefiner):
    """照時間讀一支動作的全身姿勢"""

    def pose(self, anim, t):
        ct, cr = [x.copy() for x in self.rest_t], [x.copy() for x in self.rest_r]
        for ch in anim["channels"]:
            path = ch["target"]["path"]
            if path == "scale":
                continue
            s = anim["samplers"][ch["sampler"]]
            clock, rows = (self.glb.read(s[k]).astype("f8") for k in ("input", "output"))
            clock = clock.ravel()
            i = int(np.clip(np.searchsorted(clock, t) - 1, 0, max(0, len(clock) - 2)))
            j = min(i + 1, len(clock) - 1)
            k = 0 if i == j else np.clip((t - clock[i]) / (clock[j] - clock[i]), 0, 1)
            a, b = rows[i], rows[j]
            if path == "rotation":
                b = b if a @ b >= 0 else -b
                q = a + (b - a) * k
                cr[ch["target"]["node"]] = q / np.linalg.norm(q)
            else:
                ct[ch["target"]["node"]] = a + (b - a) * k
        return ct, cr


def rehang(path, before, drapes=(Cape(),), fps=30):
    """→ 重掛了幾支動作"""
    now, was = Clips(path), Clips(before)
    old = {a["name"]: a for a in was.glb.json["animations"]}
    done = 0
    for d in drapes:
        names = [n for n in now.by_name if n and re.match(d.bones, n)]
        # 由上往下：下面一節要用上面已經改好的
        names.sort(key=lambda n: n[-1])
        if not names:
            continue
        for anim in now.glb.json["animations"]:
            if anim["name"] not in old:
                continue
            src = old[anim["name"]]
            ends = [max(float(m.glb.read(s["input"]).max()) for s in a["samplers"]) for m, a in ((now, anim), (was, src))]
            clock = np.linspace(0, ends[0], max(2, round(ends[0] * fps) + 1))
            made = {n: np.zeros((len(clock), 4)) for n in names}
            for i, t in enumerate(clock):
                ct, cr = now.pose(anim, t)
                at, ar = was.pose(src, t * ends[1] / max(ends[0], 1e-6))
                w0 = was._eval_world(at, ar)
                a, b = (m[c.by_name[d.holder]][:3, :3] for m, c in ((w0, was), (now._eval_world(ct, cr), now)))
                # 躺下的時候沒有「垂」可言，照身體的角度
                up = smoothstep(np.clip((min(a[1, 1], b[1, 1]) - 0.2) / 0.4, 0, 1))
                face = heading(b) @ heading(a).T
                for n in names:
                    turned = w0[was.by_name[n]][:3, :3]
                    k = now.by_name[n]
                    aim = slerp_mat(b @ a.T @ turned, face @ turned, d.hang(n) * float(up))
                    q = m_to_q(now._eval_world(ct, cr)[now.parent[k]][:3, :3].T @ aim)
                    q = q / np.linalg.norm(q)
                    if i and q @ made[n][i - 1] < 0:
                        q = -q
                    cr[k] = made[n][i] = q
            at = now.glb.add(clock.astype("f4").reshape(-1, 1), "SCALAR", True)
            for ch in anim["channels"]:
                name = now.nodes[ch["target"]["node"]].get("name")
                if name in made and ch["target"]["path"] == "rotation":
                    s = anim["samplers"][ch["sampler"]] = dict(anim["samplers"][ch["sampler"]])
                    s["input"], s["output"] = at, now.glb.add(made[name].astype("f4"), "VEC4")
            done += 1
    if done:
        now.glb.save(path)
    return done


if __name__ == "__main__":
    print("OK", rehang(*sys.argv[1:3]), "支動作重新掛好")
