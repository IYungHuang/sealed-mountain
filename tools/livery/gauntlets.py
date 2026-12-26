"""把原本黏在武器上的手換成有手指的鐵手套，並標出手腕在哪（Palm*），給 enact.py 與遊戲裡的手腕用。

blender -b -P tools/livery/gauntlets.py -- <英雄> <手模型.glb> <模型.glb …>
手的形狀是伊芙那隻（指節位置照解剖），手指照柄的粗細收起來。柄在掌心斜多少取自動捕：手與柄夾 75 度。
每個檔案只能換一次。新的穿法：Glove 是裡面的手，Lames、Shell 是外面的甲片，各自是一個 Step。
"""
import os
import sys
from dataclasses import dataclass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

try:
    import PIL  # noqa: F401
except ImportError:
    # Blender 裡沒有。衣服那條產線才用得到，這裡只借它的手指
    import types

    sys.modules["PIL"] = types.ModuleType("PIL")
    sys.modules["PIL"].Image = None

from digits import THUMB, Digit, Haft, Hand, closed
from glb import Glb
from parts import normals, shell
from stance import UNIT
from steps import Step, noise, rgb, smooth

DIGITS = (
    Digit("Index", (0.013, 0.118, -0.008), (0.0175, 0.164, -0.010), (0.0207, 0.210, -0.011)),
    Digit("Middle", (-0.006, 0.120, -0.011), (-0.008, 0.1665, -0.014), (-0.008, 0.220, -0.013)),
    Digit("Ring", (-0.024, 0.115, -0.008), (-0.030, 0.161, -0.011), (-0.033, 0.207, -0.012)),
    Digit("Little", (-0.040, 0.104, -0.003), (-0.051, 0.144, -0.001), (-0.058, 0.176, -0.001), radius=(0.0080, 0.0072, 0.0062)),
    Digit("Thumb", (0.020, 0.068, 0.005), (0.042, 0.105, 0.009), (0.063, 0.143, 0.007), close=(-0.72, 0.0, 0.70), last=0.57, limits=(45, 50, 80), radius=(0.012, 0.0100, 0.0085), parts=THUMB, lift=60),
)
WRIST = (0, 0.046, 0)
#: 手的方向與柄夾 75 度（Mixamo 持劍、持斧 71～79）：柄的拇指那頭往指尖倒 15 度
LEAN = np.radians(15)
#: 掌心的高度，與手套皮的厚度（手模型的公尺）
PALM, HIDE = 0.018, 0.0014


@dataclass(frozen=True)
class Held:
    """手裡那根東西：center 掌心那一點、way 拇指那頭的方向、radius；point：手大致朝哪；bone：手套跟著哪根骨頭"""

    side: int
    bone: str
    center: tuple
    way: tuple
    radius: float
    point: tuple
    scale: float

    @property
    def key(self):
        return "L" if self.side > 0 else "R"

    def haft(self):
        """手模型座標裡的柄"""
        r = self.radius / self.scale
        return Haft((0, 0.098, PALM + HIDE + r), (np.cos(LEAN), np.sin(LEAN), 0), r)

    def hand(self):
        way, h = UNIT(self.way), self.haft()
        flat = UNIT(np.asarray(self.point, "f8") - way * (np.asarray(self.point) @ way))
        # 柄倒向指尖 15 度：反過來由柄推手的方向
        point = flat * np.cos(LEAN) + way * np.sin(LEAN)
        thumb = way * np.cos(LEAN) - flat * np.sin(LEAN)
        at = Hand(DIGITS, WRIST, h.at, (0, 0, 0), point, thumb, self.side, self.scale).grip
        return Hand(DIGITS, WRIST, h.at, np.asarray(self.center) - at, point, thumb, self.side, self.scale)


class Tile(Step):
    """貼圖空白處畫一塊料子。paint(u, v) → 顏色、粗糙、金屬、高低"""

    def __init__(self, name, paint, sizes=(256, 192, 128)):
        self.name, self.paint, self.sizes = name, paint, sizes

    def apply(self, body):
        cell = 32
        for _ in range(2):
            h, w = body.color.shape[:2]
            ny, nx = h // cell, w // cell
            busy = ((body.bone >= 0) | body.kept)[: ny * cell, : nx * cell].reshape(ny, cell, nx, cell).any((1, 3))
            spot, size = None, None
            for s in self.sizes:
                k = s // cell
                spot = next(((y, x) for y in range(ny - k + 1) for x in range(nx - k + 1) if not busy[y : y + k, x : x + k].any()), None)
                if spot:
                    size = s
                    break
            if spot:
                break
            body.extend()
        else:
            raise ValueError("貼圖放不下：" + self.name)
        y, x = spot[0] * cell, spot[1] * cell
        v, u = (np.mgrid[0:size, 0:size] + 0.5) / size
        color, rough, metal, high = self.paint(u.ravel(), v.ravel())
        put = np.s_[y : y + size, x : x + size]
        body.color[put] = color.reshape(size, size, 3)
        body.orm[put][..., 1] = np.full((size, size), rough) if np.ndim(rough) == 0 else np.reshape(rough, (size, size))
        body.orm[put][..., 2] = metal
        h_map = high.reshape(size, size)
        dy, dx = np.gradient(h_map * size * 0.02)
        way = np.stack([-dx, -dy, np.ones_like(h_map)], -1)
        body.bump[put] = way / np.linalg.norm(way, axis=-1, keepdims=True) * 0.5 + 0.5
        body.flare[put], body.kept[put] = 0, True
        edge = 3 / size
        body.swatch[self.name] = ((x + edge * size) / w, (y + edge * size) / h, (1 - 2 * edge) * size / w, (1 - 2 * edge) * size / h)


def on(body, name, uv):
    """料子裡的位置（0～1）→ 貼圖座標"""
    s = body.swatch[name]
    u0, v0, ku, kv = s if len(s) == 4 else (s[0], s[1], s[2], s[2])
    return np.stack([u0 + np.clip(uv[:, 0], 0, 1) * ku, v0 + np.clip(uv[:, 1], 0, 1) * kv], 1)


def hide(u, v):
    p = np.stack([u, v, u * 0], -1)
    grain, worn = noise(p, 70, 3), noise(p, 9, 5)
    color = rgb("#3a2a20") * (0.72 + 0.35 * grain + 0.3 * worn)[:, None]
    return color, 0.9 - 0.18 * worn, 0, grain * 0.6 + worn


def iron(u, v):
    """跟身上的甲同一種：霧面，凹處生鏽，邊上磨亮"""
    p = np.stack([u, v, u * 0], -1)
    grain = 0.84 + 0.2 * noise(p, 26) + 0.1 * noise(p, 80, 2)
    rim = smooth(0.09, 0.02, np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)))
    rust = np.clip(smooth(0.6, 0.85, noise(p, 7, 6)) * 0.55, 0, 1) * (1 - rim)
    color = rgb("#5b5a57") * grain[:, None]
    color = color + (rgb("#8d8b86") * grain[:, None] - color) * (rim * 0.6)[:, None]
    color = color + (rgb("#4b3a2f") * grain[:, None] - color) * rust[:, None]
    return color, 0.56 + 0.3 * rust - 0.1 * rim, 0.6, grain * 0.5 - rust * 0.4


class Shed(Step):
    """拆掉原本的手。which(body)：哪些點不要"""

    def __init__(self, which):
        self.which = which

    def apply(self, body):
        gone = self.which(body)
        body.tris = body.tris[~gone[body.tris].any(1)]
        body.map()


class Piece(Step):
    """手模型座標裡做好的一塊，搬到手上"""

    def __init__(self, held, tile):
        self.held, self.tile = held, tile

    def add(self, body, pos, uv, tris, nrm=None):
        hand = self.held.hand()
        if nrm is None:
            nrm = normals(pos, tris)
        pos, nrm = hand.place(pos, nrm)
        if hand.side > 0:
            tris = tris[:, ::-1]
            # 鏡射過的，由面算出來的法線要反過來
        body.grow(pos, nrm, on(body, self.tile, uv), tris, self.held.bone)


class Glove(Piece):
    """皮手套：整隻手，手指照柄收好，外面加一層皮的厚度"""

    def __init__(self, held, tile, path):
        super().__init__(held, tile)
        self.path = path

    def apply(self, body):
        g = Glb(self.path)
        prim = g.json["meshes"][0]["primitives"][0]
        pos, nrm, uv = (g.read(prim["attributes"][k]).astype("f8") for k in ("POSITION", "NORMAL", "TEXCOORD_0"))
        tris = g.read(prim["indices"]).reshape(-1, 3).astype("i8")
        hand, grip = self.held.hand(), closed(DIGITS, self.held.haft(), PALM)
        pos, nrm = hand.curl(pos + nrm * HIDE, nrm, grip)
        span = np.ptp(uv, axis=0)
        self.add(body, pos, (uv - uv.min(0)) / span, tris, nrm)


def plate(rows, thick):
    """一片有厚度的甲：rows 是外側的點（排 × 點），往裡縮 thick 就是內側。回傳點、料子座標、面"""
    rows = np.asarray(rows, "f8")
    n, m = rows.shape[:2]
    a = np.gradient(rows, axis=0)
    b = np.gradient(rows, axis=1)
    out = np.cross(b, a)
    out /= np.linalg.norm(out, axis=2, keepdims=True) + 1e-12
    grid = np.arange(n * m).reshape(n, m)
    q = np.stack([grid[:-1, :-1], grid[1:, :-1], grid[1:, 1:], grid[:-1, 1:]], -1).reshape(-1, 4)
    face = np.concatenate([q[:, [0, 2, 1]], q[:, [0, 3, 2]]])
    inner = rows - out * thick
    v, u = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, m), indexing="ij")
    uv = np.stack([u, v], -1).reshape(-1, 2)
    pos, tex, tris = [rows.reshape(-1, 3), inner.reshape(-1, 3)], [uv, uv], [face, face[:, ::-1] + n * m]
    # 四邊的厚度，另外用一份點，稜角才利
    loop = np.concatenate([grid[0, :-1], grid[:-1, -1], grid[-1, :0:-1], grid[:0:-1, 0]])
    at, k = 2 * n * m, len(loop)
    pos += [rows.reshape(-1, 3)[loop], inner.reshape(-1, 3)[loop]]
    tex += [uv[loop], uv[loop]]
    i, j = np.arange(k), (np.arange(k) + 1) % k
    tris += [np.stack([at + i, at + j, at + k + j], 1), np.stack([at + i, at + k + j, at + k + i], 1)]
    return np.concatenate(pos), np.concatenate(tex), np.concatenate(tris), out


class Lames(Piece):
    """每節手指背上一片，前一片壓著後一片；手背一整片"""

    ARC = np.radians(np.linspace(-88, 88, 11))

    def apply(self, body):
        grip = closed(DIGITS, self.held.haft(), PALM)
        for d in DIGITS:
            p, spin = d.bent(grip[d.name]), np.eye(3)
            for i, turn in enumerate(d.turns(grip[d.name])):
                spin = spin @ turn
                way = UNIT(p[i + 1] - p[i])
                back = -(spin @ np.asarray(d.close, "f8"))
                back = UNIT(back - way * (back @ way))
                across = np.cross(way, back)
                r = d.radius[i] + HIDE
                rows = []
                # 靠近手掌那頭翹起來，蓋住前一片的尾巴；末節往指尖收貼
                lifts = ((-0.05, 0.0032), (0.12, 0.0028), (0.5, 0.0022), (0.82, 0.0014), (0.95, 0.0006)) if i == 2 else ((-0.10, 0.0042), (0.10, 0.0040), (0.5, 0.0030), (0.86, 0.0024), (0.97, 0.0016))
                for t, lift in lifts:
                    c = p[i] + (p[i + 1] - p[i]) * t
                    taper = (1.0 - 0.16 * max(0.0, t - 0.45)) if i == 2 else 1.0
                    rows.append(c + (np.cos(self.ARC)[:, None] * back + np.sin(self.ARC)[:, None] * across) * (r * taper + lift))
                if d.lift and i == 0:
                    continue
                self.put(body, rows, 0.0016)
        # 手背：順著掌骨微微拱起，邊緣往下包（留足間隙不讓皮手套穿出）
        xs, ys = np.linspace(-1, 1, 11), np.linspace(0, 1, 7)
        rows = [[(-0.0125 + x * (0.036 + 0.006 * y), 0.052 + 0.064 * y - 0.010 * max(0, -x) * y, -0.0268 - 0.0035 * np.sin(y * np.pi) - 0.0025 * y + 0.018 * abs(x) ** 2.6) for x in xs] for y in ys]
        self.put(body, rows, 0.0022)

    def put(self, body, rows, thick):
        pos, uv, tris, out = plate(rows, thick)
        # 朝外的那面要背對手指
        mid = np.asarray(rows).mean((0, 1))
        inside = mid + (np.asarray(rows)[:, [0, -1]].mean((0, 1)) - mid) * 1.5
        if ((np.asarray(rows).reshape(-1, 3) - inside) * out.reshape(-1, 3)).sum() < 0:
            pos, uv, tris, _ = plate(np.asarray(rows)[:, ::-1], thick)
        self.add(body, pos, uv, tris)


class Flare(Piece):
    """護腕：從手背往前臂張開的鐵筒，兩頭捲邊。rows：(手模型的高度, 左右半徑, 前後半徑)"""

    ROWS = ((0.070, 0.0385, 0.0265), (0.066, 0.0400, 0.0285), (0.060, 0.0385, 0.0275), (0.040, 0.0385, 0.0320), (0.010, 0.0450, 0.0420), (-0.030, 0.0520, 0.0500), (-0.036, 0.0545, 0.0525), (-0.042, 0.0525, 0.0505))

    def apply(self, body):
        a = np.linspace(0, 2 * np.pi, 25)
        rows = [[(rx * np.cos(t) - 0.006 * smooth(0.0, 0.05, np.array(y)), y, rz * np.sin(t)) for t in a] for y, rx, rz in self.ROWS]
        rows = np.asarray(rows, "f8")
        pos, uv, tris, out = plate(rows, 0.0025)
        if (out * (rows * [1, 0, 1])).sum() < 0:
            pos, uv, tris, _ = plate(rows[:, ::-1], 0.0025)
        self.add(body, pos, uv, tris)


class Loop(Step):
    """皮帶：沿著一條線的扁帶子，跟著一根骨頭。line：中心線；face：帶子的寬邊朝哪"""

    def __init__(self, bone, line, wide, tile, thick=0.006):
        self.bone, self.line, self.wide, self.tile, self.thick = bone, np.asarray(line, "f8"), np.asarray(wide, "f8"), tile, thick

    def apply(self, body):
        way = np.gradient(self.line, axis=0)
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        out = np.cross(way, UNIT(self.wide))
        rows = [np.stack([p + w * self.wide / 2 + o * h * self.thick / 2 for w, h in ((-1, -1), (-1, 1), (1, 1), (1, -1))]) for p, o in zip(self.line, out)]
        pos, tris = shell(rows)
        n = normals(pos, tris)
        if ((pos - self.line.repeat(4, 0)) * n).sum() < 0:
            tris, n = tris[:, ::-1], -n
        uv = np.stack([np.tile([0, 0.2, 0.8, 1.0], len(rows)), np.repeat(np.linspace(0, 1, len(rows)), 4)], 1)
        body.grow(pos, n, on(body, self.tile, uv), tris, self.bone)


class Mark(Step):
    """手腕在哪、前臂從哪個方向來"""

    def __init__(self, held):
        self.held = held

    def apply(self, body):
        name, hand = "Palm" + self.held.key, self.held.hand()
        if name in body.bones:
            body.glb.move_bone(name, hand.at, hand.point)
        else:
            body.add_bone(name, "Fist" + self.held.key, hand.at, hand.point)


def paladin(path):
    from paladin import shaft

    face = UNIT([0.43, 0.17, 0.886])
    top = UNIT(np.array([0, 1.0, 0]) - face * face[1])
    side = np.cross(top, face)
    # 盾心往右 12 公分、離盾背 7.5 公分是拳頭；前臂橫過盾背
    fist = np.array([0.387, 1.101, 0.228]) - side * 0.175 + top * 0.03 - face * 0.062
    right = Held(-1, "FistR", tuple(shaft(np.array(1.265))), (0, 1, 0), 0.0305, (-0.235, 0, 0.972), 1.3)
    left = Held(1, "FistL", tuple(fist), tuple(top), 0.0125, tuple(-side), 1.3)
    wrist, way = left.hand().at, left.hand().point

    def old(body):
        p = body.pos
        deep = (p - [0.387, 1.101, 0.228]) @ face
        r = np.hypot((p - [0.387, 1.101, 0.228]) @ side, (p - [0.387, 1.101, 0.228]) @ top)
        behind = deep < -0.028 - 0.055 * smooth(0.12, 0.34, r)
        # 拆掉盾牌的 bare 模型左手已由 wear_fill 封口，只拆右手舊拳頭
        if body.on("HandL").sum() <= 200:
            return body.on("FistR")
        return body.on("FistL", "FistR") | body.on("HandL") & behind

    a = np.radians(np.linspace(0, 180, 9))
    grip = [fist + top * 0.085 * np.cos(t) + face * 0.075 * (1 - np.sin(t)) for t in a]
    arm = wrist - way * 0.15
    b = np.radians(np.linspace(-125, 125, 15))
    up = UNIT(top - way * (top @ way))
    band = [arm + (up * np.sin(t) - face * np.cos(t)) * 0.072 for t in b]

    class IfShield(Step):
        def __init__(self, inner):
            self.inner = inner

        def apply(self, body):
            if body.on("HandL").sum() > 200:
                self.inner.apply(body)

    return [
        Shed(old),
        Tile("glove", hide),
        Tile("lame", iron),
        *(s for h in (right, left) for s in (Glove(h, "glove", path), Lames(h, "lame"), Flare(h, "lame"), Mark(h))),
        IfShield(Loop("HandL", grip, side * 0.03, "glove")),
        IfShield(Loop("HandL", band, way * 0.05, "glove")),
    ]


def dark_iron(u, v):
    """騎士的深炭鐵甲：偏冷黑鐵，邊緣磨亮"""
    p = np.stack([u, v, u * 0], -1)
    grain = 0.85 + 0.2 * noise(p, 28) + 0.1 * noise(p, 85, 2)
    rim = smooth(0.09, 0.02, np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)))
    color = rgb("#2c2f34") * grain[:, None]
    color = color + (rgb("#8b9097") * grain[:, None] - color) * (rim * 0.65)[:, None]
    return color, 0.54 - 0.14 * rim, 0.72, grain * 0.5


def knight(path):
    # 靜置時劍尖朝下（-Y），右手靠護手、左手靠柄尾，雙手拇指皆朝護手（-Y）
    right = Held(-1, "FistR", (0.0, 1.29, 0.42), (0, -1, 0), 0.026, (0.838, 0, 0.545), 1.2)
    left = Held(1, "FistL", (0.0, 1.392, 0.42), (0, -1, 0), 0.026, (-0.838, 0, 0.545), 1.2)
    return [
        Shed(lambda body: body.on("FistL", "FistR")),
        Tile("glove", hide),
        Tile("lame", dark_iron),
        *(s for h in (right, left) for s in (Glove(h, "glove", path), Lames(h, "lame"), Flare(h, "lame"), Mark(h))),
    ]


def skin(u, v):
    """曬黑的手掌膚色（弓箭手／法師裸手用）"""
    p = np.stack([u, v, u * 0], -1)
    grain = 0.88 + 0.16 * noise(p, 55, 2) + 0.08 * noise(p, 16, 4)
    color = rgb("#8a6450") * grain[:, None]
    return color, 0.76, 0, grain * 0.25


def archer(path):
    # 左手握弓把（軸 (-0.942, -0.336, 0)），右手空手／扣弦自然微握
    left = Held(1, "FistL", (0.275, 0.9, 0.155), (-0.942, -0.336, 0), 0.018, (0.238, -0.667, 0.706), 1.1)
    right = Held(-1, "FistR", (-0.275, 0.9, 0.155), (0.942, -0.336, 0), 0.025, (-0.238, -0.667, 0.706), 1.1)
    return [
        Shed(lambda body: body.on("FistL", "FistR")),
        Tile("skin", skin),
        *(s for h in (right, left) for s in (Glove(h, "skin", path), Mark(h))),
    ]


def mage(path):
    # 右手握測桿（+Y 朝上，半徑 0.0275），左手空手微張放鬆
    right = Held(-1, "FistR", (-0.3235, 1.29, 0.286), (0, 1, 0), 0.0275, (-0.1, 0, 1), 1.15)
    left = Held(1, "FistL", (0.365, 0.95, -0.02), (0, 0, 1), 0.032, (0.03, -1, 0), 1.15)
    return [
        Shed(lambda body: body.on("FistL", "FistR")),
        Tile("skin", skin),
        *(s for h in (right, left) for s in (Glove(h, "skin", path), Mark(h))),
    ]


KITS = {"paladin": paladin, "knight": knight, "archer": archer, "mage": mage}


def main(who, hand, *files):
    from body import Body

    for f in files:
        body = Body(f)
        extras = body.glb.json["asset"].setdefault("extras", {})
        if extras.get("gauntlets"):
            raise SystemExit(f + " 已經換過了")
        for step in KITS[who](hand):
            step.apply(body)
        extras["gauntlets"] = 1
        body.save(f)
        print("OK", os.path.basename(f), len(body.tris), "面")


if __name__ == "__main__":
    main(*sys.argv[sys.argv.index("--") + 1 :])
