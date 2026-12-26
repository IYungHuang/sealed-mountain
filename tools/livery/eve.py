"""靜默修女 伊芙：第 17 層孩子們待的坑道魔王。高大、肩寬、腰收、裙襬長而重；背挺直、頭微低，平常幾乎不動。
身體、頭雕、戴著的頭巾、落下的頭巾是四件，各有自己的貼圖；粗羊毛、洗舊的亞麻與皮膚的粗糙度分開。
裙襬掛在自己的骨頭上：臀部往下時布堆在地上，不會插進地裡。左手提熄掉的礦燈，右手舉在唇前。
零件先用 intake.py 收好。用法：python3 tools/livery/eve.py <零件資料夾> <iron-lantern-low.glb> assets/models/boss_eve.glb"""
import io
import sys

import numpy as np
from PIL import Image

from apose import Spread, X, Y, Z
from garment import Clear, Garment, Part
from digits import THUMB, Digit, Haft, Hand, Mitt, closed, curl
from gear import Borrowed
from glb import Glb
from riser import Chain, Joint, Region, Riser
from stance import Clip, Hold, Pose, Reach, Rig, Stand, perform, turn
from steps import noise, rgb, smooth
from swell import Bend, Curl

# ── 體型：收進來的模型大約七個頭高，改成大約八個頭。輸入是模型原本的公尺，輸出是高 2 的座標 ──
WAIST, NECK = 0.95, np.array([0.0, 1.40, 0.06])
#: 腰以下拉長、頭縮小、手臂放長；K：最後縮放到高 2
LEG, SKULL, ARM, K = 1.13, 1.03, 1.05, 1.155
LIFT = WAIST * (LEG - 1)
SHOULDER = np.array([0.175, 1.30, 0.06])
#: 手臂的內緣：高度 → 離中線多遠算手臂（原本的公尺）
EDGE = ((0.0, 0.80), (0.70, 0.60), (0.74, 0.40), (0.80, 0.36), (0.90, 0.31), (1.00, 0.262), (1.06, 0.245), (1.12, 0.238), (1.20, 0.212), (1.26, 0.19), (1.32, 0.172), (1.42, 0.172))


def reshape(p, arm=None):
    """身體照新的比例長"""
    p = np.atleast_2d(np.asarray(p, "f8"))
    x, y, z = p.T
    side = np.where(x < 0, -1, 1)
    if arm is None:
        edge = np.interp(y, *zip(*EDGE))
        arm = smooth(edge - 0.02, edge + 0.02, abs(x)) * smooth(0.68, 0.74, y)
    # 腰收、肩開；裙襬往下拉長，略收一點
    waist = np.exp(-(((y - 1.02) / 0.085) ** 2))
    broad = smooth(1.12, 1.27, y) * smooth(0.02, 0.15, abs(x))
    trunk = np.stack([x * (1 - 0.09 * waist) + side * 0.012 * broad, np.where(y < WAIST, y * LEG, y + LIFT), z - (z - 0.1) * 0.07 * waist], 1)
    root = np.stack([side * SHOULDER[0], np.full(len(p), SHOULDER[1]), np.full(len(p), SHOULDER[2])], 1)
    limb = root + (p - root) * ARM + np.stack([side * 0.012, np.full(len(p), LIFT), np.zeros(len(p))], 1)
    return (trunk * (1 - arm[:, None]) + limb * arm[:, None]) * K


#: 頭雕 → 身體的座標（對過同一張臉，誤差兩公釐以內）
BUST = (0.8224, np.array([0.0005, 1.3104, 0.0738]))


def skull(p):
    """頭繞著頸根縮小，再跟著身體往上"""
    return ((np.atleast_2d(p) - NECK) * SKULL + NECK + [0, LIFT, 0]) * K


spot = lambda *p, arm=0.0: tuple(reshape([p], np.array([arm]))[0])
limb = lambda *p: spot(*p, arm=1.0)
#: 手腕在袖口正中間
ELBOW, WRIST = limb(0.345, 1.095, 0.095), (0.562, 1.175, 0.200)
#: 指尖：手指朝哪
TIP = limb(0.538, 0.80, 0.212)
yz = lambda y, z: spot(0, y, z)[1:]

# ── 手：另外做的，手指各有兩節骨頭 ──
DIGITS = (
    Digit("Index", (0.013, 0.118, -0.008), (0.0175, 0.164, -0.010), (0.0207, 0.210, -0.011)),
    Digit("Middle", (-0.006, 0.120, -0.011), (-0.008, 0.1665, -0.014), (-0.008, 0.220, -0.013)),
    Digit("Ring", (-0.024, 0.115, -0.008), (-0.030, 0.161, -0.011), (-0.033, 0.207, -0.012)),
    Digit("Little", (-0.040, 0.104, -0.003), (-0.051, 0.144, -0.001), (-0.058, 0.176, -0.001), radius=(0.0080, 0.0072, 0.0062)),
    # 拇指不是往掌心直直彎，是橫著越過掌心，搭在食指與中指上
    Digit("Thumb", (0.020, 0.068, 0.005), (0.042, 0.105, 0.009), (0.063, 0.143, 0.007), close=(-0.72, 0.0, 0.70), last=0.57, limits=(45, 50, 80), radius=(0.012, 0.0100, 0.0085), parts=THUMB, lift=60),
)
POINT = np.subtract(TIP, WRIST)
mirrored = lambda p, side: np.asarray(p, "f8") * [side, 1, 1]
hand = lambda side: Hand(DIGITS, (0, 0.046, 0), (0, 0.100, 0.022), mirrored(WRIST, side), mirrored(POINT, side), (0, 0, 1), side, 1.18)
LEFT, RIGHT = hand(1), hand(-1)
#: 前臂朝哪；原本的手從手腕過去多遠的地方切掉，換成另外做的
FORE, CUFF = np.subtract(WRIST, ELBOW) / np.linalg.norm(np.subtract(WRIST, ELBOW)), 0.022
beyond = lambda p: (np.stack([abs(X(p)), Y(p), Z(p)], 1) - WRIST) @ FORE
GRIP = tuple(LEFT.grip)

BODY = Spread(
    trunk=(yz(0.88, 0.07), yz(1.00, 0.10), yz(1.13, 0.085), yz(1.385, 0.05), tuple(skull([0, 1.45, 0.06])[0][1:])),
    shoulder=limb(*SHOULDER),
    elbow=ELBOW,
    wrist=WRIST,
    thigh=spot(0.09, 0.84, 0.07),
    knee=spot(0.10, 0.45, 0.08),
    ankle=spot(0.10, 0.075, 0.04),
    grip=GRIP,
    armpit=tuple((spot(0, y, 0)[1], x * K) for y, x in EDGE),
    soft=(0.09, 0.08, 0.06),
    crotch=(0.2, 0.1),
)

# ── 裙襬：下緣貼著地，中段隨臀部，越往上越跟身體 ──
HEM_TOP, HEM_LOW = spot(0, 0.93, 0)[1], 0.10


class Skirt(Region):
    """Hem 是貼地的那一圈，Skirt 是中段；兩根都不隨臀部動，畫面上再讓它們慢半拍（client 的 Train）"""

    def claim(self, p):
        # 臀部的份由上到下均勻遞減：哪裡太陡，跪下時哪裡的布就會翻過去
        k = np.clip((HEM_TOP - Y(p)) / (HEM_TOP - HEM_LOW), 0, 1)
        mid = k * (1 - k**2)
        return smooth(HEM_TOP + 0.02, HEM_TOP - 0.08, Y(p)) * (1 - BODY.arms(p)), {"Hips": 1 - k, "Hem": k - mid, "Skirt": mid}


class Trunk(Region):
    """腿藏在裙子裡：身體的分區之後，把腿的份還給臀部"""

    def claim(self, p):
        return smooth(HEM_TOP + 0.1, HEM_TOP, Y(p)) * (1 - BODY.arms(p)), {"Hips": np.ones(len(p))}


JOINTS = {**BODY.joints(), "Hem": Joint((0, 0, 0)), "Skirt": Joint((0, 0.5, 0.05), "Hem")}
REGIONS = [*BODY.regions(), Trunk(), Skirt()]


# ── 布料：認得出是羊毛、亞麻還是皮膚，各自上色與粗糙度 ──
class Fabrics(Bend):
    """照原本的顏色與位置分布料。rules：[(select(p, 顏色) → 0～1, tint(p, 顏色, 明暗) → 新顏色, 粗糙度)]，後面的蓋過前面的"""

    def __init__(self, *rules):
        self.rules = rules

    def apply(self, riser):
        glb = riser.glb
        mat = glb.json["materials"][riser.prim["material"]]
        pbr = mat["pbrMetallicRoughness"]
        slots = [glb.json["textures"][pbr[k]["index"]]["source"] for k in ("baseColorTexture", "metallicRoughnessTexture")]
        color, dull = (np.asarray(Image.open(io.BytesIO(glb.image(i))).convert("RGB"), "f4") / 255 for i in slots)
        at, used = riser.origin(color.shape[0])
        old = color[used]
        light = old @ np.array([0.3, 0.59, 0.11], "f4")
        new, rough = old.copy(), np.full(len(old), 0.9)
        for select, tint, grade in self.rules:
            k = np.clip(select(at, old), 0, 1)
            new = new * (1 - k[:, None]) + tint(at, old, light[:, None]) * k[:, None]
            rough = rough * (1 - k) + grade * k
        color, dull = color.copy(), dull.copy()
        color[used] = new
        dull[used] = np.stack([np.ones(len(at)), rough, np.zeros(len(at))], 1)
        normal = glb.json["textures"][mat["normalTexture"]["index"]]["source"]
        bump = np.asarray(Image.open(io.BytesIO(glb.image(normal))).convert("RGB"), "f4") / 255
        for i, page, size in ((slots[0], color, None), (slots[1], dull, 512), (normal, bump, None)):
            image = Image.fromarray((page.clip(0, 1) * 255).astype("u1"))
            if size:
                image = image.resize((size, size), Image.BILINEAR)
            data = io.BytesIO()
            image.save(data, "JPEG", quality=90)
            glb.set_image(i, data.getvalue())
            glb.json["images"][i]["mimeType"] = "image/jpeg"


red = lambda c: c[:, 0] - c[:, 2]
ALL = lambda p, c: np.ones(len(p))
WOOL, LINEN, PALE, DUSTY = rgb("#55534f"), rgb("#b3aa99"), rgb("#c3b5a7"), rgb("#a49d90")


def woven(p, fine):
    """縮絨的布：以細絨為主，經緯隱約透出來，不能像條紋。fine：每單位幾根紗"""
    q = p + 0.004 * (np.stack([noise(p * 40.0, 2, k) for k in (11, 12, 13)], 1) - 0.5)
    yarn = np.sin(q[:, 1] * fine * 2 * np.pi) * np.sin((q[:, 0] + q[:, 2]) * fine * 2 * np.pi)
    fuzz = noise(p * fine * 1.3, 2, 5) + noise(p * fine * 0.55, 2, 6) - 1.0
    return 0.07 * yarn + 0.26 * fuzz


def wool(p, c, l):
    """厚羊毛：留住摺子的明暗，加上粗斜紋與浮毛；原本的綠與棕壓成炭灰"""
    return WOOL * (0.62 + 2.4 * l.clip(0, 0.3)) * (1.0 + woven(p, 150.0))[:, None]


def linen(p, c, l):
    weave = 0.98 + 0.7 * woven(p, 190.0)
    return LINEN * (0.35 + 0.95 * l) * weave[:, None]


def skin(p, c, l):
    """在坑道裡待了半輩子：血色退掉一大半，不油亮"""
    grey = (0.16 + 0.84 * l) * PALE / 0.76
    return grey * 0.68 + c * 0.32


def hand_skin(p, c, l):
    """手的貼圖比臉紅、也比臉平：血色退得更多，關節與皺紋的明暗拉開，才像同一個人"""
    mid = np.median(l)
    deep = np.clip(0.38 + (l - mid) * 2.1, 0.05, 0.85)
    return (0.16 + 0.84 * deep) * PALE / 0.76 * 0.90 + c * 0.10


# 高度都是擺好之後的座標
LOW = lambda p: smooth(0.62, 0.05, Y(p))
SLIT = lambda p: smooth(0.16, 0.10, abs(X(p) + 0.01)) * smooth(0.10, 0.16, Z(p)) * smooth(1.06, 1.0, Y(p))
COLLAR = lambda p: smooth(0.11, 0.07, abs(X(p))) * smooth(1.36, 1.42, Y(p)) * smooth(0.08, 0.12, Z(p))
WRISTS = lambda p: BODY.arms(p) * smooth(-0.012, 0.0, beyond(p))
bright = lambda c, a, b: smooth(a, b, c @ np.array([0.3, 0.59, 0.11]))
BODY_CLOTH = Fabrics(
    # 袖子原本烘得比衣身亮
    (ALL, lambda p, c, l: wool(p, c, l - 0.065 * BODY.arms(p)[:, None]), 0.96),
    # 下襬沾的石灰：原本的髒痕換成石灰的顏色
    (lambda p, c: LOW(p) * bright(c, 0.10, 0.34) * (1 - SLIT(p) * bright(c, 0.4, 0.55)), lambda p, c, l: DUSTY * (0.35 + 1.5 * l), 0.98),
    (lambda p, c: np.maximum.reduce([SLIT(p), COLLAR(p), WRISTS(p)]) * bright(c, 0.30, 0.44) * smooth(0.22, 0.14, red(c)), linen, 0.86),
    (lambda p, c: smooth(1.70, 1.72, Y(p)) * smooth(0.06, 0.13, red(c)), skin, 0.68),
)
HOOD_CLOTH = Fabrics(
    # 頭巾原本畫了一大片亮面，壓下來才跟外袍是同一塊布
    (ALL, lambda p, c, l: wool(p, c, 0.05 + 0.52 * l), 0.96),
    (lambda p, c: bright(c, 0.30, 0.5) * smooth(0.14, 0.08, red(c)) * smooth(1.6, 1.66, Y(p)), linen, 0.88),
    (lambda p, c: smooth(1.44, 1.30, Y(p)) * bright(c, 0.2, 0.45) * 0.8, lambda p, c, l: DUSTY * (0.3 + 1.1 * l), 0.98),
)
HAND_SKIN = Fabrics((ALL, hand_skin, 0.66))
#: 頭髮：偏灰、偏暗、又不紅的地方
HEAD_SKIN = Fabrics((ALL, skin, 0.66), (lambda p, c: smooth(0.13, 0.08, red(c)) * smooth(0.55, 0.42, c.max(1)), lambda p, c, l: (l * 0.62 + c * 0.38) * [1.0, 0.97, 0.92], 0.8))


# ── 零件擺上身 ──
def as_body(pos, nrm):
    p = reshape(pos)
    # 袖口切平：剛過切口的點拉回切口上
    over = beyond(p) - CUFF
    near = (over > 0) & (over < 0.03) & (BODY.arms(p) > 0.5)
    return p - np.where(near, over, 0)[:, None] * FORE * np.stack([np.sign(X(p)), np.ones(len(p)), np.ones(len(p))], 1), nrm


def as_head(pos, nrm):
    scale, off = BUST
    return skull(pos * scale + off), nrm


class Fitted:
    """頭巾：先縮放，再貼到身上。size：三軸縮放；at：原點放到哪；room：頭那一段再放大幾成"""

    def __init__(self, size, at, room=0.0):
        self.size, self.at, self.room = np.asarray(size, "f8"), np.asarray(at, "f8"), room

    def __call__(self, pos, nrm):
        n = nrm / self.size
        p = pos * self.size + self.at
        # 頭那一段再放大：繞著頸根，頭放多大兜帽就跟多大
        p = p + (p - NAPE) * self.room * smooth(NAPE[1] - 0.14, NAPE[1] + 0.08, Y(p))[:, None]
        return p, n / np.linalg.norm(n, axis=1, keepdims=True)


CHIN = spot(0, 1.402, 0.108)


def bare(p):
    """身體上不要的：原本的下巴與原本的手"""
    return ((Y(p) > CHIN[1]) & (Z(p) > CHIN[2])) | ((BODY.arms(p) > 0.5) & (beyond(p) > CUFF + 1e-4))


#: 頸根：頭與兜帽都繞著這裡縮放
NAPE = skull(NECK)[0]
HOOD_UP = Fitted((1.08, 0.98, 1.14), (0.0, 1.335, 0.075), 0.18)
HOOD_DOWN = Fitted((1.08, 0.98, 1.14), (0.0, 1.325, 0.075), 0.12)
#: 頭與兩肩以外的身體不出借：披肩不會被手肘以下帶著跑
LENDERS = ("Spine", "Chest", "Neck", "LeftUpperArm", "RightUpperArm", "LeftShoulder", "RightShoulder")
HEAD_Y = BODY.trunk[4][0]
#: 披肩這一段要蓋在外袍外面；兜帽本來就是空的
OVER = lambda p: smooth(1.72, 1.64, Y(p))


def garments(folder, body):
    bust = Part(f"{folder}/bust.glb", as_head, (HEAD_SKIN,), drop=lambda p: (Y(p) < 1.60) | ((Y(p) < 1.72) & (np.hypot(X(p), Z(p) - 0.08) > 0.14)))
    neck = lambda p: smooth(HEAD_Y - 0.10, HEAD_Y + 0.01, Y(p))
    return [
        Garment("head", "Head", bust, neck, ("Chest", "Neck")),
        Garment("hood_up", "Head", Part(f"{folder}/hood_up.glb", HOOD_UP, (HOOD_CLOTH, Clear(body, 0.022, OVER))), lambda p: smooth(1.66, 1.80, Y(p)), LENDERS),
        Garment("hood_down", "Chest", Part(f"{folder}/hood_down.glb", HOOD_DOWN, (HOOD_CLOTH, Clear(body, 0.022, OVER))), lambda p: 0.55 * smooth(1.60, 1.72, Y(p)), LENDERS),
    ]


# ── 獨立子網格：孩子沾著石灰的小手印（供 BossLook.shades.decoy.hide = ['handprints'] 隱藏）──
#: 貼花涵蓋的半寬；石灰的顏色
WIDE = 0.36
LIME = (176, 170, 158)


def _capsule_sdf(u, v, ax, ay, bx, by, r):
    abx, aby = bx - ax, by - ay
    t = np.clip(((u - ax) * abx + (v - ay) * aby) / (abx * abx + aby * aby + 1e-12), 0.0, 1.0)
    dx = u - (ax + abx * t)
    dy = v - (ay + aby * t)
    return np.hypot(dx, dy) - r


def _child_hand_alpha(u, v, mirrored=False):
    """真實人類孩童手印 SDF：梯形掌心＋相連四根細指＋側伸約 45° 的大拇指＋微微拖曳煤痕。"""
    su = -u if mirrored else u
    # 梯形掌心（手腕窄、指根寬）
    t_palm = np.clip((v + 0.30) / 0.36, 0.0, 1.0)
    half_w = 0.14 + 0.065 * t_palm
    palm_x = np.abs(su) - half_w
    palm_y = np.maximum(-0.30 - v, v - 0.06)
    palm_d = np.hypot(np.maximum(palm_x, 0.0), np.maximum(palm_y, 0.0)) + np.minimum(np.maximum(palm_x, palm_y), 0.0) - 0.032

    # 掌心中央輕微中空（真實印壓感，邊緣與指丘較深）
    hollow = 1.0 - 0.35 * np.exp(-((su / 0.095) ** 2 + ((v + 0.11) / 0.10) ** 2))

    # 四根手指從掌心上緣直接連出（略為扇形張開，指尖圓潤）
    f_idx = _capsule_sdf(su, v, -0.135, 0.02, -0.165, 0.35, 0.038)
    f_mid = _capsule_sdf(su, v, -0.045, 0.04, -0.055, 0.42, 0.040)
    f_rng = _capsule_sdf(su, v, 0.050, 0.03, 0.065, 0.39, 0.037)
    f_pnk = _capsule_sdf(su, v, 0.140, 0.00, 0.185, 0.30, 0.031)

    # 大拇指從掌側下方約 45° 斜向外伸出
    thumb = _capsule_sdf(su, v, -0.15, -0.18, -0.34, 0.03, 0.044)
    # 拇指根部虎口肉墊平滑連接掌心
    thenar = _capsule_sdf(su, v, -0.11, -0.19, -0.20, -0.07, 0.058)

    d = np.minimum.reduce([palm_d, thenar, f_idx, f_mid, f_rng, f_pnk, thumb])
    body = smooth(0.018, -0.006, d) * np.where(palm_d < 0.01, hollow, 1.0)

    # 指尖與掌跟輕微向下抓扯拖痕（低透明度）
    smudge = (
        np.exp(-((su / 0.16) ** 2))
        * smooth(-0.46, -0.16, v)
        * smooth(0.28, -0.10, v)
        * 0.18
    )
    return np.clip(np.maximum(body, smudge), 0.0, 1.0)


def _render_handprints_png(size=512):
    # UV 對應：u ∈ [0,1] -> x ∈ [-WIDE, +WIDE]；v ∈ [0,1] -> y ∈ [0.24, 0.80]
    xs = np.linspace(-WIDE, WIDE, size)[None, :]
    # PNG 頂列對應 v=1 (y=0.80)，底列對應 v=0 (y=0.24)
    ys = np.linspace(0.80, 0.24, size)[:, None]
    alpha = np.zeros((size, size), "f4")

    # (x, y, 旋轉 rad, 縮放, 左右手鏡射, 透明度)
    prints = [
        (-0.200, 0.56, -0.22, 0.092, False, 0.86),
        (0.190, 0.63, 0.18, 0.084, True, 0.78),
        (-0.260, 0.42, -0.34, 0.098, False, 0.88),
        (-0.150, 0.70, 0.08, 0.078, True, 0.62),
        (0.245, 0.45, 0.30, 0.095, True, 0.82),
        (-0.165, 0.35, -0.14, 0.082, False, 0.80),
        (0.165, 0.36, 0.22, 0.100, True, 0.70),
        (-0.275, 0.62, -0.12, 0.076, True, 0.58),
        (0.265, 0.60, -0.05, 0.082, False, 0.60),
    ]
    rng = np.random.default_rng(17)
    grain = 0.76 + 0.24 * rng.random((size // 4, size // 4), dtype="f4")
    grain = np.asarray(Image.fromarray((grain * 255).astype("u1")).resize((size, size), Image.BILINEAR), "f4") / 255.0

    for cx, cy, ang, sc, mirror, opac in prints:
        dx, dy = (xs - cx) / (sc * 1.2), (ys - cy) / (sc * 1.2)
        ca, sa = np.cos(ang), np.sin(ang)
        u = dx * ca - dy * sa
        v = dx * sa + dy * ca
        h = _child_hand_alpha(u, v, mirrored=mirror) * opac
        alpha = np.maximum(alpha, h)

    # 畫面用網點畫半透明，淡淡一片會變成雪花；邊緣收緊，石灰才像印上去的
    alpha = smooth(0.24, 0.44, alpha * grain)
    rgba = np.zeros((size, size, 4), "u1")
    rgba[..., 0] = LIME[0]
    rgba[..., 1] = LIME[1]
    rgba[..., 2] = LIME[2]
    rgba[..., 3] = (alpha * 255).astype("u1")
    buf = io.BytesIO()
    Image.fromarray(rgba, "RGBA").save(buf, "PNG")
    return buf.getvalue()


def build_handprints(glb, riser):
    """從清理後的裙襬前側抽出貼花子網格 'handprints'，共用法線與骨架權重，外推 3mm 防 Z-fighting。"""
    g = glb.json
    prim0 = g["meshes"][0]["primitives"][0]
    at0 = prim0["attributes"]
    pos, nrm, tris = riser.pos, riser.nrm, riser.tris

    # 挑選裙襬前側三角形（孩子高度 y=0.24..0.80）
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    fn = np.cross(b - a, c - a)
    fn_len = np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9)
    fn = fn / fn_len
    in_y = (pos[tris, 1] > 0.24).all(1) & (pos[tris, 1] < 0.80).all(1)
    in_z = (pos[tris, 2] > 0.06).all(1)
    front = fn[:, 2] > 0.22
    sub_tris = tris[in_y & in_z & front]
    if len(sub_tris) == 0:
        raise RuntimeError("handprints sub-mesh has no front skirt triangles")

    uniq, inv = np.unique(sub_tris.reshape(-1), return_inverse=True)
    sub_tris = inv.reshape(-1, 3).astype("u4")
    sub_nrm = nrm[uniq].astype("f4")
    sub_pos = (pos[uniq] + sub_nrm * 0.003).astype("f4")
    # 以靜置前側投影產生乾淨連續的平面 UV（flip v 對齊 glTF 左上原點）
    rest_u = riser.rest[uniq]
    u = np.clip((rest_u[:, 0] + WIDE) / (2 * WIDE), 0.0, 1.0)
    v = np.clip(1.0 - (rest_u[:, 1] - 0.24) / 0.56, 0.0, 1.0)
    sub_uv = np.stack([u, v], axis=1).astype("f4")

    j0 = glb.read(at0["JOINTS_0"])[uniq].astype("u2")
    w0 = glb.read(at0["WEIGHTS_0"])[uniq].astype("f4")

    png_bytes = _render_handprints_png(512)
    g["images"].append({"bufferView": glb.view(png_bytes), "mimeType": "image/png", "name": "handprints_rgba"})
    g["textures"].append({"sampler": 0, "source": len(g["images"]) - 1})
    tex_idx = len(g["textures"]) - 1
    g["materials"].append(
        {
            "name": "handprints",
            "alphaMode": "BLEND",
            "doubleSided": False,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": tex_idx},
                "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                "roughnessFactor": 0.96,
                "metallicFactor": 0.0,
            },
        }
    )
    prim = {
        "attributes": {
            "POSITION": glb.add(sub_pos, "VEC3", True),
            "NORMAL": glb.add(sub_nrm, "VEC3"),
            "TEXCOORD_0": glb.add(sub_uv, "VEC2"),
            "JOINTS_0": glb.add(j0, "VEC4"),
            "WEIGHTS_0": glb.add(w0, "VEC4"),
        },
        "indices": glb.add(sub_tris.reshape(-1, 1), "SCALAR"),
        "material": len(g["materials"]) - 1,
    }
    g["meshes"].append({"name": "handprints", "primitives": [prim]})
    g["nodes"].append({"name": "handprints", "mesh": len(g["meshes"]) - 1, "skin": 0})
    g["scenes"][0]["nodes"].append(len(g["nodes"]) - 1)


class ExtinguishedLantern(Borrowed):
    """熄掉的鐵製礦燈：掛在左手，壓掉燭火與金屬亮光（無黃銅、無亮焰）。"""

    def repaint(self, image):
        luma = image.mean(2, keepdims=True)
        dark = np.where(luma > 0.55, 0.22 + (luma - 0.55) * 0.20, luma * 0.52)
        return dark * np.array([0.92, 0.94, 0.98])


def gear(lantern_path):
    # 提環套在左手拳心裡，燈自己一根骨頭，畫面上靠重力垂著
    return [ExtinguishedLantern("lantern", "Lantern", lantern_path, grip=(0.0, 1.86, 0.0), at=GRIP, scale=0.17, shade=(0.42, 0.43, 0.45))]



# ── 動作資料表 ──
FEET = {"Left": Stand((BODY.ankle[0], BODY.ankle[1], BODY.ankle[2]), (0.08, 0, 1)), "Right": Stand((-BODY.ankle[0], BODY.ankle[1], BODY.ankle[2]), (-0.08, 0, 1))}
HOLDS = {
    "Left": Hold("HandL", GRIP, (0, 0, 1), 120, LEFT.face),
    # 右手用手指指的方向說話
    "Right": Hold("HandR", RIGHT.grip, RIGHT.point, 150, RIGHT.face),
}
EL_L, EL_R = (0.66, 1.22, -0.10), (-0.66, 1.22, -0.10)


#: 握拳：四指收到底，拇指壓在外面
FIST = {"Index": (88, 105, 68), "Middle": (90, 105, 68), "Ring": (90, 105, 68), "Little": (88, 105, 66), "Thumb": (34, 44, 60, 34)}
#: 右手手指的樣子：三個關節各彎幾度
GRASPS = {
    "easy": {"Index": curl(12, 18), "Middle": curl(18, 24), "Ring": curl(22, 28), "Little": curl(24, 30), "Thumb": (8, 8, 10)},
    "open": {"Index": curl(-4, 6), "Middle": curl(2, 7), "Ring": curl(4, 9), "Little": curl(2, 10), "Thumb": (-6, 2, 4)},
    "fist": FIST,
    "hush": {**FIST, "Index": curl(0, 3)},
}
#: 左手圈著燈的提把
AROUND = closed(DIGITS, Haft((0, 0.108, 0.030), (1, 0, 0), 0.006))


def eve_pose(hips=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0), left=((0.50, 1.02, 0.18), EL_L, (0.0, -0.10, 1.0)), right=((-0.44, 0.98, 0.14), EL_R, (-0.1, -0.98, 0.15)), legs=None, fingers="easy"):
    trunk = {"Hips": spine, "Spine": spine, "Chest": chest, "Neck": neck, "Head": head}
    return Pose(trunk, {"Left": Reach(*left), "Right": Reach(*right)}, hips, legs if legs is not None else FEET, RIGHT.bend(GRASPS[fingers]))


HOME = {n: np.array(j.at, "f8") for n, j in JOINTS.items()}
#: 嘴在哪；食指離嘴多遠、指尖比嘴高多少
MOUTH, HUSH_GAP, HUSH_UP = skull(np.array([0.0, 0.225, 0.150]) * BUST[0] + BUST[1])[0], 0.035, -0.012


def hush(near=0.0, **trunk):
    """食指豎在唇前。照身體這時候的彎度算嘴在哪，換哪個姿勢手都對得準，也都不貼臉"""
    still = eve_pose(**trunk)
    spin, at, last = np.eye(3), HOME["Hips"] + still.hips, HOME["Hips"]
    for bone in ("Hips", "Spine", "Chest", "Neck", "Head"):
        at, last = at + spin @ (HOME[bone] - last), HOME[bone]
        spin = spin @ turn(*still.trunk[bone])
    lips = at + spin @ (MOUTH - last)
    way, face = np.array([0.06, 0.99, -0.10]), np.array([0.80, 0.0, -0.60])
    # 手心朝著自己的左邊、略向內；從食指尖倒推手要放哪
    turned = HOLDS["Right"].aim(None, way, face)
    index = turned @ (RIGHT.spot(DIGITS[0].tip) - RIGHT.grip)
    at = lips + spin @ (np.array([0.0, HUSH_UP, HUSH_GAP + near]) - index)
    trunk["right"] = (tuple(at), (-0.62, 1.10, 0.20), tuple(spin @ way), tuple(spin @ face))
    trunk["fingers"] = "hush"
    return eve_pose(**trunk)


# 靜立：背挺直、頭微低，只有呼吸
LAMP_LOW = ((0.52, 1.08, 0.18), EL_L, (0.0, -0.05, 1.0))
IDLE_A = hush(chest=(1, 0, 0), neck=(4, 0, 0), head=(7, 0, 0), left=LAMP_LOW)
IDLE_B = hush(hips=(0, -0.006, 0), chest=(2.2, 0, 0), neck=(4, -1, 0), head=(8, -2, 0), left=LAMP_LOW)

# 頭巾落下之後：頭抬起來，燈舉高，另一隻手張開
RAGE_A = eve_pose(fingers="open", spine=(-1, 0, 0), chest=(-3, 0, 0), head=(3, 2, 0), left=((0.60, 1.50, 0.36), (0.70, 1.28, 0.02), (0.0, -0.05, 1.0)), right=((-0.58, 1.12, 0.24), (-0.70, 1.30, -0.08), (-0.35, -0.92, 0.2)))
RAGE_B = eve_pose(fingers="open", hips=(0, -0.008, 0), spine=(-1, 0, 0), chest=(-2, 0, 0), head=(4, -3, 0), left=((0.60, 1.52, 0.37), (0.70, 1.28, 0.03), (0.0, -0.05, 1.0)), right=((-0.59, 1.14, 0.25), (-0.70, 1.31, -0.07), (-0.35, -0.92, 0.2)))

# 最後：身體撐不住了，一肩塌下去、頭歪著，手垂得很低。臉還是一樣平靜
BROKEN_A = eve_pose(hips=(0.03, -0.09, 0.02), spine=(5, 4, -4), chest=(9, 6, -7), neck=(2, -4, 6), head=(-4, -6, 13), left=((0.60, 0.92, 0.30), (0.74, 1.16, -0.02), (0.1, -0.12, 1.0)), right=((-0.42, 0.92, 0.42), (-0.70, 1.18, 0.04), (0.1, -0.96, 0.25)))
BROKEN_B = eve_pose(hips=(0.02, -0.12, 0.03), spine=(6, 3, -4), chest=(11, 4, -8), neck=(2, -3, 6), head=(-6, -4, 15), left=((0.60, 0.89, 0.32), (0.74, 1.14, 0.0), (0.1, -0.12, 1.0)), right=((-0.41, 0.89, 0.45), (-0.70, 1.16, 0.06), (0.1, -0.96, 0.25)))


def pace(phase):
    """走：腳在裙子裡，看得到的只有很慢的重心"""
    a = 2 * np.pi * phase
    legs = {}
    for side, s, o in (("Left", 1, 0.0), ("Right", -1, 0.5)):
        u = (phase + o) % 1
        z, y = (0.25 - u, 0.0) if u < 0.5 else (-0.25 + (u - 0.5), 0.05 * np.sin(2 * np.pi * (u - 0.5)))
        x, up, back = FEET["Left"].foot
        legs[side] = Stand((s * x, up + y, back + z), (s * 0.08, 0, 1))
    return hush(hips=(0.012 * np.sin(a), -0.012 - 0.008 * np.cos(2 * a), 0), spine=(1, 1.5 * np.cos(a), 0), chest=(2, -2 * np.cos(a), 0), neck=(4, 0, 0), head=(6, 0, 0), left=LAMP_LOW, legs=legs)


# 敲壁：跪下去，用指節在地上敲三下
KNOCK_TOP = eve_pose(fingers="fist", hips=(0, -0.04, 0), spine=(1, -4, 0), chest=(2, -8, 0), neck=(4, 6, 0), head=(6, 6, 0), left=LAMP_LOW, right=((-0.34, 1.86, 0.34), (-0.74, 1.56, 0.06), (0.05, 0.95, 0.30)))
LAMP_ASIDE = ((0.66, 0.50, 0.34), (0.80, 0.70, 0.02), (0.0, -0.05, 1.0))
KNOCK_HIT = eve_pose(fingers="fist", hips=(0, -0.74, 0.0), spine=(26, 0, 0), chest=(26, -8, 0), neck=(-18, 4, 0), head=(-14, 4, 0), left=LAMP_ASIDE, right=((-0.20, 0.035, 0.64), (-0.66, 0.42, 0.30), (0.05, -0.80, 0.60)))
KNOCK_BOUNCE = eve_pose(fingers="fist", hips=(0, -0.69, 0.0), spine=(24, 0, 0), chest=(23, -9, 0), neck=(-16, 4, 0), head=(-12, 4, 0), left=LAMP_ASIDE, right=((-0.21, 0.27, 0.66), (-0.68, 0.52, 0.28), (0.05, -0.62, 0.78)))

# 舉燈：扭到最後面，燈從身前整個掃過去。頭巾落下之後扭得更開、跨得更遠
LANTERN_TOP = eve_pose(hips=(0, -0.03, -0.03), spine=(1, 14, 0), chest=(2, 22, 0), neck=(2, -14, 0), head=(4, -20, 0), left=((0.72, 1.56, -0.06), (0.80, 1.36, -0.30), (0.6, 0.0, 0.8)), right=((-0.42, 1.10, 0.26), (-0.68, 1.26, -0.04), (0.0, -0.98, 0.2)))
LANTERN_SWEEP = eve_pose(hips=(0, -0.10, 0.08), spine=(5, -14, 0), chest=(6, -22, 0), neck=(-2, 16, 0), head=(3, 18, 0), left=((-0.06, 1.34, 0.70), (0.42, 1.30, 0.62), (-0.3, 0.0, 0.95)), right=((-0.60, 1.12, 0.02), (-0.74, 1.30, -0.20), (-0.35, -0.92, 0.05)))
LANTERN_TRAIL = eve_pose(hips=(0, -0.12, 0.08), spine=(6, -18, 0), chest=(8, -28, 0), neck=(-4, 20, 0), head=(2, 22, 0), left=((-0.34, 1.26, 0.60), (0.24, 1.22, 0.58), (-0.4, 0.0, 0.92)), right=((-0.62, 1.10, -0.02), (-0.74, 1.28, -0.22), (-0.35, -0.92, 0.05)))
FLUNG_TOP = eve_pose(fingers="open", hips=(0, -0.12, -0.10), spine=(-2, 22, 3), chest=(-3, 32, 4), neck=(2, -20, 0), head=(4, -30, -4), left=((0.72, 1.74, -0.26), (0.84, 1.48, -0.42), (0.7, 0.1, 0.7)), right=((-0.52, 1.30, 0.40), (-0.76, 1.30, 0.10), (0.1, -0.9, 0.42)))
FLUNG_SWEEP = eve_pose(fingers="open", hips=(0, -0.26, 0.18), spine=(10, -22, -3), chest=(14, -30, -5), neck=(-6, 22, 0), head=(0, 26, 5), left=((-0.12, 0.96, 0.84), (0.40, 0.98, 0.74), (-0.3, -0.1, 0.95)), right=((-0.78, 1.34, -0.10), (-0.84, 1.24, -0.30), (-0.85, -0.45, -0.1)))
FLUNG_TRAIL = eve_pose(fingers="open", hips=(0, -0.28, 0.18), spine=(11, -28, -3), chest=(16, -36, -5), neck=(-8, 26, 0), head=(0, 30, 5), left=((-0.46, 0.94, 0.68), (0.18, 0.94, 0.70), (-0.4, -0.1, 0.9)), right=((-0.80, 1.36, -0.16), (-0.84, 1.24, -0.34), (-0.85, -0.45, -0.1)))

# 攬近：兩臂張開，再把人抱到胸前
GATHER_TOP = eve_pose(fingers="open", hips=(0, -0.01, -0.03), spine=(-3, 0, 0), chest=(-4, 0, 0), neck=(5, 0, 0), head=(6, 0, 0), left=((0.80, 1.46, 0.30), (0.78, 1.30, -0.10), (0.4, 0.0, 0.9)), right=((-0.80, 1.46, 0.30), (-0.78, 1.30, -0.10), (-0.80, 0.1, 0.58)))
GATHER_CLASP = eve_pose(hips=(0, -0.08, 0.06), spine=(6, 0, 0), chest=(8, 0, 0), neck=(4, 0, 0), head=(8, 0, 0), left=((0.24, 1.26, 0.60), (0.66, 1.18, 0.34), (-0.5, -0.1, 0.85)), right=((-0.22, 1.34, 0.56), (-0.66, 1.20, 0.32), (0.93, 0.05, 0.35)))
WIDE_TOP = eve_pose(fingers="open", hips=(0, -0.06, -0.10), spine=(-7, 0, 2), chest=(-9, 0, 4), neck=(8, 0, 0), head=(6, 0, -5), left=((0.84, 1.66, 0.12), (0.84, 1.44, -0.24), (0.5, 0.1, 0.85)), right=((-0.86, 1.62, 0.14), (-0.84, 1.40, -0.24), (-0.92, 0.25, 0.28)))
WIDE_CLASP = eve_pose(hips=(0, -0.30, 0.18), spine=(14, 0, 0), chest=(16, 0, -3), neck=(-12, 0, 0), head=(-10, 0, 6), left=((0.22, 0.92, 0.84), (0.64, 0.92, 0.54), (-0.5, -0.1, 0.85)), right=((-0.20, 1.00, 0.80), (-0.64, 0.92, 0.52), (0.93, -0.1, 0.35)))

# 噓：挺身，再整個人靠過來；手一直停在嘴前
HUSH_TOP = hush(hips=(0, 0.01, -0.04), spine=(-2, 0, 0), chest=(-3, 0, 0), neck=(2, 0, 0), head=(3, 0, 0), left=((0.54, 1.20, 0.20), EL_L, (0.0, -0.05, 1.0)))
HUSH_PRESS = hush(near=0.03, hips=(0, -0.12, 0.10), spine=(10, 0, 0), chest=(12, 0, 0), neck=(-4, 0, 0), head=(-2, 0, 0), left=((0.56, 1.02, 0.30), (0.74, 1.14, 0.02), (0.0, -0.05, 1.0)))

# 受擊只晃一下；打完了跪下來，把燈輕輕放在地上
FLINCH = eve_pose(hips=(0, -0.03, -0.06), spine=(-3, 5, 2), chest=(-5, 6, 3), neck=(6, -4, 0), head=(8, -6, 3), left=((0.58, 1.12, 0.14), EL_L, (0.1, -0.1, 1.0)), right=((-0.30, 1.50, 0.34), (-0.68, 1.30, 0.06), (0.35, 0.88, 0.32)))
KNEEL = eve_pose(hips=(0, -0.36, 0.02), spine=(6, 0, 0), chest=(9, 0, 0), neck=(6, 0, 0), head=(10, 0, 0), left=((0.52, 0.72, 0.42), (0.74, 0.90, 0.10), (0.0, -0.05, 1.0)), right=((-0.42, 0.84, 0.32), (-0.70, 1.0, 0.0), (0.2, -0.95, 0.2)))
DOWN = eve_pose(hips=(0, -0.62, 0.02), spine=(12, 0, 0), chest=(14, 3, 0), neck=(2, 0, 0), head=(6, -2, 0), left=((0.42, 0.335, 0.62), (0.70, 0.56, 0.30), (0.0, 0.0, 1.0)), right=((-0.24, 0.66, 0.50), (-0.66, 0.70, 0.16), (0.72, -0.55, 0.42)))


def raising(name, top):
    return Clip(name, (0, IDLE_A), (0.033, IDLE_A), (0.45, top), (0.733, top))


def striking(name, top, hit, trail=None):
    """舉著不動到最後一刻，出手才突然快"""
    return Clip(name, (0, top), (0.033, top), (0.18, top), (0.267, hit), (0.42, trail or hit), (0.667, IDLE_A))


def knocking(name, top, hit, up):
    return Clip(name, (0, top), (0.033, top), (0.20, hit), (0.27, up), (0.34, hit), (0.41, up), (0.48, hit), (0.667, IDLE_A))


CLIPS = [
    Clip("Idle", (0, IDLE_A), (1.4, IDLE_B), (2.8, IDLE_A)),
    Clip("IdleRage", (0, RAGE_A), (1.2, RAGE_B), (2.4, RAGE_A)),
    Clip("IdleBroken", (0, BROKEN_A), (1.5, BROKEN_B), (3.0, BROKEN_A)),
    Clip("Walk", *((1.2 * i / 16, pace(i / 16)) for i in range(17))),
    raising("Windup", LANTERN_TOP),
    striking("Strike", LANTERN_TOP, LANTERN_SWEEP, LANTERN_TRAIL),
    raising("WindupKnock", KNOCK_TOP),
    knocking("StrikeKnock", KNOCK_TOP, KNOCK_HIT, KNOCK_BOUNCE),
    raising("WindupLantern", LANTERN_TOP),
    striking("StrikeLantern", LANTERN_TOP, LANTERN_SWEEP, LANTERN_TRAIL),
    raising("WindupLanternWide", FLUNG_TOP),
    striking("StrikeLanternWide", FLUNG_TOP, FLUNG_SWEEP, FLUNG_TRAIL),
    raising("WindupGather", GATHER_TOP),
    striking("StrikeGather", GATHER_TOP, GATHER_CLASP),
    raising("WindupGatherWide", WIDE_TOP),
    striking("StrikeGatherWide", WIDE_TOP, WIDE_CLASP),
    raising("WindupHush", HUSH_TOP),
    striking("StrikeHush", HUSH_TOP, HUSH_PRESS),
    Clip("Hit", (0, IDLE_A), (0.133, FLINCH), (0.267, FLINCH), (0.6, IDLE_A)),
    Clip("Fall", (0, FLINCH), (0.35, FLINCH), (0.85, KNEEL), (1.25, DOWN), (1.5, DOWN)),
    Clip("Down", (0, DOWN), (1.0, DOWN)),
]


def report(glb):
    j = glb.json
    for m in j["meshes"]:
        print(f"  {m.get('name', 'body'):12s} {sum(j['accessors'][p['indices']]['count'] // 3 for p in m['primitives'])} 面")
    print(f"  {len(j['animations'])} 支動作")


def main(folder, lantern, out):
    # 原本的頭切掉了，還剩一小截下巴，在頭雕底下會露出一片
    body = Part(f"{folder}/body.glb", as_body, (BODY_CLOTH,), drop=bare)
    glb = body.glb
    riser = Riser(glb, JOINTS, REGIONS, fitted=True, blend=5)
    riser.pos, riser.nrm, riser.tris = body.riser.pos, body.riser.nrm, body.riser.tris
    riser.rise("eve")
    if not glb.json.get("samplers"):
        glb.json["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    build_handprints(glb, riser)
    for piece in garments(folder, (riser.pos, riser.nrm)):
        piece.hang(glb)
    glb.add_bone("Lantern", "HandL", at=GRIP)
    RIGHT.bones(glb)
    for mitt in (Mitt("hand_r", RIGHT, f"{folder}/hand.glb", (HAND_SKIN,)), Mitt("hand_l", LEFT, f"{folder}/hand.glb", (HAND_SKIN,), AROUND)):
        mitt.hang(glb)
    for piece in gear(lantern):
        piece.hang(glb)
    perform(Rig(glb, HOLDS, bend=68, ease=0.03), CLIPS)
    glb.save(out)
    print("OK", out)
    report(Glb(out))


if __name__ == "__main__":
    main(*sys.argv[1:])
