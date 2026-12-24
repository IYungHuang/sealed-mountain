"""赫蘭身上的石化：從頂門的左肩長過來，左厚右薄；臉上最細，貼著五官。"""
import numpy as np

from crust import Along, Crust, Growth, Rays
from masonry import egg, melt
from steps import Step, noise, rgb, smooth

LIME = rgb("#a9a294")
WET, DRY = rgb("#5a5c61"), rgb("#8b8a84")


class Mask(Growth):
    """臉：眼睛與嘴邊最細，往頭頂、後腦變粗；眼睛周圍留著皮膚"""

    def __init__(self, eye):
        self.eye = np.array(eye)
        self.mouth = np.array([0, self.eye[1] - 0.105, self.eye[2] + 0.02])

    def near(self, p):
        side = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)
        return np.minimum(np.linalg.norm(side - self.eye, axis=-1), np.linalg.norm(p - self.mouth, axis=-1) + 0.01)

    def grain(self, p):
        return np.interp(self.near(p), [0.03, 0.1, 0.2, 0.32], [0.0095, 0.0145, 0.024, 0.036])

    def thick(self, p):
        return np.interp(self.near(p), [0.03, 0.1, 0.2, 0.32], [0.0045, 0.007, 0.012, 0.019]) * (1 + 0.35 * smooth(0, 0.12, p[..., 0]))

    def cover(self, p):
        return np.ones(len(p))

    def healed(self):
        return 0.62

    def bone(self, p):
        return "Head"

    def bare(self, p):
        x, y, z = np.moveaxis(p, -1, 0)
        side = np.abs(x) - self.eye[0]
        # 杏仁形，外角微微下垂；邊緣參差
        r = np.hypot(side / 0.038, (y - self.eye[1] + 0.1 * side) / 0.0205) + (noise(p, 60, 91) - 0.5) * 0.35
        return np.where(z > 0.08, (r - 1) * 0.0205, 1.0)


class Mail(Growth):
    """胸前與雙肩：左肩一大片，過了胸口漸漸散掉，右肩只剩幾塊。sleeve：左上臂另外長，這裡只蓋到肩頭"""

    def __init__(self, sleeve):
        self.sleeve = sleeve

    def grain(self, p):
        return np.interp(p[..., 0], [-0.4, 0.0, 0.35], [0.026, 0.034, 0.055]) * (0.8 + 0.4 * noise(p, 9, 92))

    def thick(self, p):
        return np.interp(p[..., 0], [-0.4, 0.0, 0.3], [0.016, 0.024, 0.046])

    def cover(self, p):
        x, y, z = np.moveaxis(p, -1, 0)
        left = smooth(-0.16, 0.16, x)
        # 往下長到哪裡：左邊到肋骨，右邊只到肩頭
        low = 1.45 - 0.25 * left + 0.05 * np.abs(x + 0.3) + (noise(p, 11, 93) - 0.5) * 0.16
        collar = np.hypot(x, z - 0.05) - 0.165
        end = (0.24 - self.sleeve.along(p)) * 0.3 + (noise(p, 19, 90) - 0.5) * 0.04
        return np.minimum(np.minimum(y - low, end), np.where(y > 1.52, collar, 1)) - 0.12 * (noise(p, 17, 94) > 0.72) * (x < 0.05)

    def bone(self, p):
        return "RightUpperArm" if p[0] < -0.31 else "Chest"


class Limb(Growth):
    """長在一節手腳上：a 到 b"""

    def __init__(self, a, b):
        self.a, self.way = np.array(a), np.array(b) - a

    def along(self, p):
        """0 在 a、1 在 b"""
        return (p - self.a) @ self.way / (self.way @ self.way)


class Cuff(Limb):
    """左上臂：頂門的那隻手，整圈包死，到手肘前散開"""

    def grain(self, p):
        return 0.05 * (0.75 + 0.5 * noise(p, 9, 98))

    def thick(self, p):
        return np.interp(self.along(p), [0.0, 0.3, 0.9], [0.028, 0.042, 0.026])

    def cover(self, p):
        s = self.along(p)
        # 只長在手臂上：離軸線太遠的是披肩的下襬或身體
        off = np.linalg.norm(p - self.a - s[..., None] * self.way, axis=-1)
        return np.minimum(np.minimum(s + 0.55, 0.86 - s) * 0.3, np.interp(s, [-0.4, 0, 0.8], [0.27, 0.31, 0.22]) - off) + (noise(p, 13, 99) - 0.5) * 0.05 * smooth(0.4, 0.8, s)

    def bone(self, p):
        return "LeftUpperArm"


class Scab(Limb):
    """右前臂：薄薄幾片，剛開始長"""

    def grain(self, p):
        return 0.013 + 0.012 * noise(p, 13, 95)

    def thick(self, p):
        return np.full(len(p), 0.011)

    def cover(self, p):
        s = self.along(p)
        return np.minimum(np.minimum(s - 0.1, 0.93 - s), noise(p, 12, 96) - 0.36)

    def bone(self, p):
        return "RightLowerArm"


class Petrify(Step):
    """石化的顏色：石粒深淺不一，縫裡是石灰；底下那層的明暗透上來，皺紋與鬍鬚才看得出來。carve：透多少；tone：整體明暗"""

    def __init__(self, wall, carve, tone=1.0):
        self.wall, self.carve, self.tone = wall, carve, tone

    def under(self, body, p):
        """底下那層的亮度"""
        size, tree, tris = body.color.shape[0], self.wall.tree, self.wall.below
        lum = body.color.mean(-1)
        seat, face = np.empty((len(p), 3)), np.empty(len(p), int)
        for i, q in enumerate(p.tolist()):
            spot, _, k, _ = tree.find_nearest(q)
            seat[i], face[i] = spot, k
        a, b, c = (body.pos[tris[face, j]].astype("f8") for j in range(3))
        e, f, g = b - a, c - a, seat - a
        ee, ef, ff, ge, gf = ((s * t).sum(1) for s, t in ((e, e), (e, f), (f, f), (g, e), (g, f)))
        base = np.maximum(ee * ff - ef * ef, 1e-18)
        v, w = (ff * ge - ef * gf) / base, (ee * gf - ef * ge) / base
        uv = sum(body.uv[tris[face, j]] * s[:, None] for j, s in enumerate((1 - v - w, v, w)))
        x, y = np.clip((uv * size).astype(int), 0, size - 1).T
        return lum[y, x]

    def apply(self, body):
        m = body.areas[self.wall.name] & (body.bone >= 0)
        p = body.at[m]
        gap, seam, who = self.wall.cells(p)
        tone = 0.74 + 0.26 * self.wall.shade[who] + 0.3 * (noise(p, 45, 29) - 0.5) + 0.34 * (noise(p, 210, 30) - 0.5)
        color = DRY * tone[:, None] + (WET - DRY) * (smooth(0.35, 0.7, noise(p, 9, 97)) * 0.7)[:, None]
        if self.carve:
            low = self.under(body, p)
            color *= (1 + (low / np.median(low) - 1).clip(-0.6, 0.7) * self.carve)[:, None]
        # 粒縫：先壓暗，再有些地方填著石灰
        groove = smooth(0.0016, 0.0004, gap)
        color *= (1 - 0.55 * groove)[:, None]
        lime = smooth(0.0034, 0.0012, gap) * smooth(0.52, 0.68, noise(p, 15, 35)) * 0.8
        dust = smooth(0.4, 0.95, body.facing[m][:, 1]) * smooth(0.4, 0.7, noise(p, 26, 34)) * 0.35
        color += (LIME * 0.8 - color) * np.maximum(lime, dust)[:, None]
        body.color[m], body.orm[m, 1], body.orm[m, 2] = color * self.tone, 0.9, 0
