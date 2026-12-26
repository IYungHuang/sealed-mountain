"""補騎士的鞋底：原模型連底座一起被切平，兩隻腳在地面高度留下鋸齒狀的破口、沒有鞋底。

做法：腳背往腳尖慢慢抬高（留出鞋子的厚度），破口的邊往下接三圈（鞋幫、外凸的鞋沿、鞋底）再封起來。
最低處仍是原本的地面，外框、縮放與每支動作的腳底高度都不變。
三個檔（原模型、整套衣服、拆掉裝備的）一起寫。

用法：python3 tools/livery/sabaton.py    已經補過的會跳過
"""
from collections import defaultdict

import numpy as np

from retarget_heroes import HERO_PROFILES, HeroClipRefiner, MODELS_DIR

#: 地面、鞋沿有多高、往外凸多少（公尺，模型座標）
FLOOR, WELT, LIP = 0.1106, 0.02, 0.007
#: 腳尖抬多高；從腳踝前面這裡開始抬，到這裡抬滿
LIFT, FROM, FULL = 0.036, -0.02, 0.15
#: 這個高度以下整個跟著腳掌，往上漸漸還給小腿
STIFF, FREE = 0.15, 0.185


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def loops(weld, tris, spots):
    """地面附近的破口，每個是一圈頂點編號，方向和相鄰的面一致"""
    seen = defaultdict(int)
    w = weld[tris]
    for i in range(3):
        for a, b in zip(w[:, i], w[:, (i + 1) % 3]):
            seen[a, b] += 1
    after = {}
    for i in range(3):
        for a, b, x, y in zip(w[:, i], w[:, (i + 1) % 3], tris[:, i], tris[:, (i + 1) % 3]):
            if (b, a) not in seen and max(spots[x][1], spots[y][1]) < 0.3:
                after[a] = (b, x)
    while after:
        first = here = next(iter(after))
        ring = []
        while here in after:
            here, vertex = after.pop(here)
            ring.append(vertex)
        if here == first and len(ring) > 12:
            yield ring


def plan(xz, times=5):
    """鞋底的輪廓：把鋸齒磨順，不縮小"""
    out = xz.copy()
    for k in range(times * 2):
        mean = (np.roll(out, 1, 0) + np.roll(out, -1, 0)) / 2
        out += (mean - out) * (0.5 if k % 2 == 0 else -0.52)
    return out


def fan(ring):
    """一圈點封成面（鞋底是凸的長條，從兩端往中間交錯接）"""
    lo, hi, flip = 0, len(ring) - 1, True
    while hi - lo > 1:
        if flip:
            yield ring[lo], ring[hi], ring[lo + 1]
            lo += 1
        else:
            yield ring[lo], ring[hi], ring[hi - 1]
            hi -= 1
        flip = not flip


def shoe(r):
    g = r.glb
    skin = g.json["skins"][0]["joints"]
    part = g.json["meshes"][0]["primitives"][0]
    have = part["attributes"]
    data = {k: g.read(v) for k, v in have.items()}
    tris = g.read(part["indices"]).reshape(-1, 3).astype(int)
    p = data["POSITION"]
    _, weld = np.unique(np.round(p, 5), axis=0, return_inverse=True)
    if g.json["asset"].get("extras", {}).get("sabaton"):
        return 0
    rings = list(loops(weld.ravel(), tris, p))
    assert len(rings) == 2, len(rings)
    g.json["asset"].setdefault("extras", {})["sabaton"] = 1
    foot = {s: skin.index(r.by_name[s + "Foot"]) for s in r.SIDES}
    shin = {s: skin.index(r.by_name[s + "LowerLeg"]) for s in r.SIDES}
    js, ws = data["JOINTS_0"], data["WEIGHTS_0"]
    lift = np.zeros(len(p))
    for s in r.SIDES:
        mine = ((js == foot[s]) * ws).sum(1) + ((js == shin[s]) * ws).sum(1) > 0.5
        low = mine & (p[:, 1] < 0.22)
        lift[low] = LIFT * smooth(FROM, FULL, p[low, 2])
        for i in np.flatnonzero(mine & (p[:, 1] < FREE)):
            f = max(1 - smooth(STIFF, FREE, p[i, 1]), ((js[i] == foot[s]) * ws[i]).sum() if p[i, 1] > STIFF else 1)
            js[i], ws[i] = (foot[s], shin[s], 0, 0), (f, 1 - f, 0, 0)
    p[:, 1] += lift.astype("f4")
    new, faces = defaultdict(list), []
    same = weld.ravel()
    base = len(p)
    for ring in rings:
        n = len(ring)
        top = p[ring].astype("f8")
        flat = plan(top[:, [0, 2]])
        out = flat - flat.mean(0)
        way = np.stack([np.roll(flat, -1, 0)[:, 1] - np.roll(flat, 1, 0)[:, 1], np.roll(flat, 1, 0)[:, 0] - np.roll(flat, -1, 0)[:, 0]], 1)
        way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
        if (way * out).sum() < 0:
            way = -way
        side = lambda y, push: np.column_stack([flat[:, 0] + way[:, 0] * push, np.full(n, y), flat[:, 1] + way[:, 1] * push])
        # 接縫兩邊用同一個方向，光才會順著鞋面下來，不會照出原本的鋸齒
        seam = data["NORMAL"][ring] + np.column_stack([way[:, 0], np.zeros(n), way[:, 1]])
        seam /= np.linalg.norm(seam, axis=1, keepdims=True)
        for i, v in enumerate(ring):
            data["NORMAL"][same == same[v]] = seam[i]
        level = lambda v: np.column_stack([way[:, 0], np.zeros(n), way[:, 1]]) if v == 0 else np.tile([0.0, v, 0.0], (n, 1))
        # 每條硬邊都要各有一份頂點，光才切得出稜線
        bands = [
            (top, seam),
            (side(FLOOR + WELT, 0), level(0)),
            (side(FLOOR + WELT, 0), level(1)),
            (side(FLOOR + WELT, LIP), level(1)),
            (side(FLOOR + WELT, LIP), level(0)),
            (side(FLOOR, LIP), level(0)),
            (side(FLOOR, LIP), level(-1)),
        ]
        start = base + len(new["POSITION"])
        for spots, normals in bands:
            new["POSITION"] += spots.tolist()
            new["NORMAL"] += normals.tolist()
            for k in have:
                if k not in ("POSITION", "NORMAL"):
                    new[k] += data[k][ring].tolist()
        for a in (0, 2, 4):
            for i in range(n):
                j = (i + 1) % n
                u, v, x, y = (start + a * n + i, start + a * n + j, start + (a + 1) * n + i, start + (a + 1) * n + j)
                faces += [(v, u, x), (v, x, y)]
        faces += [tuple(start + 6 * n + i for i in t) for t in fan(list(range(n)))]
    pos = np.concatenate([p, np.array(new["POSITION"], "f4")])
    faces = np.array(faces)
    # 面朝外：法線和頂點法線同向
    a, b, c = (pos[faces[:, k]] for k in range(3))
    nrm = np.concatenate([data["NORMAL"], np.array(new["NORMAL"], "f4")])
    back = (np.cross(b - a, c - a) * nrm[faces].sum(1)).sum(1) < 0
    faces[back] = faces[back][:, ::-1]
    for k, at in have.items():
        a = g.json["accessors"][at]
        whole = np.concatenate([data[k], np.array(new[k], data[k].dtype)])
        have[k] = g.add(whole, a["type"], k == "POSITION")
        if a.get("normalized"):
            g.json["accessors"][have[k]]["normalized"] = True
    part["indices"] = g.add(np.concatenate([tris, faces]).astype("u4").reshape(-1, 1), "SCALAR")
    return len(faces)


def main():
    for name in HERO_PROFILES["knight"]["files"]:
        r = HeroClipRefiner(str(MODELS_DIR / name))
        made = shoe(r)
        if made:
            r.glb.save(str(MODELS_DIR / name))
        print(f"OK {name} +{made} 面" if made else f"skip {name}")


if __name__ == "__main__":
    main()
