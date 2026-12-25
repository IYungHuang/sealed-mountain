"""外來模型的收件檢查：骨頭名字、蒙皮、大小、朝向、面數、貼圖。只讀檔，不改檔。

python3 -I tools/livery/check_intake.py <種類> <檔案.glb>
種類在 KINDS；新增一種就多一筆。
"""
import json
import math
import struct
import sys
from dataclasses import dataclass

BONES = ["Hips", "Spine", "Chest", "Neck", "Head"] + [
    side + part
    for side in ("Left", "Right")
    for part in ("Shoulder", "UpperArm", "LowerArm", "UpperLeg", "LowerLeg", "Foot")
] + ["HandL", "HandR"]


@dataclass(frozen=True)
class Kind:
    tris: int  # 三角面上限
    rigged: bool = True
    stands: bool = True  # 站著的角色；武器不查身高


KINDS = {
    "timekeeper": Kind(40_000),
    "timekeeper_shell": Kind(40_000, rigged=False),
    "timekeeper_tamper": Kind(8_000, rigged=False, stands=False),
    "mason": Kind(60_000),
}
#: 每個角色都做成這麼高，進遊戲再放大
TALL = 2.0
SIZE = {5121: ("B", 1), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Glb:
    def __init__(self, path):
        raw = open(path, "rb").read()
        if raw[:4] != b"glTF":
            sys.exit("不是 .glb")
        n = struct.unpack("<I", raw[12:16])[0]
        self.doc = json.loads(raw[20 : 20 + n])
        self.bin = raw[28 + n :]
        self.size = len(raw)

    def read(self, i):
        a = self.doc["accessors"][i]
        v = self.doc["bufferViews"][a["bufferView"]]
        fmt, one = SIZE[a["componentType"]]
        wide = WIDE[a["type"]]
        step = v.get("byteStride") or one * wide
        at = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        top = {5121: 255, 5123: 65535}.get(a["componentType"], 1) if a.get("normalized") else 1
        for k in range(a["count"]):
            yield [x / top for x in struct.unpack_from("<%d%s" % (wide, fmt), self.bin, at + k * step)]


def check(kind, glb):
    """逐項回傳 (過不過, 說明)"""
    doc = glb.doc
    prims = [p for m in doc.get("meshes", []) for p in m["primitives"]]
    if any("KHR_draco_mesh_compression" in p.get("extensions", {}) for p in prims):
        yield False, "用了 Draco 壓縮，請關掉再匯出"
        return
    tris = sum(doc["accessors"][p["indices"]]["count"] // 3 for p in prims if "indices" in p)
    yield 0 < tris <= kind.tris, f"三角面 {tris}（上限 {kind.tris}）"
    yield glb.size < 25_000_000, f"檔案 {glb.size / 1e6:.1f} MB（上限 25）"
    lack = [p for p in prims if not {"NORMAL", "TEXCOORD_0"} <= set(p["attributes"])]
    yield not lack, "每一塊都有法線與 UV"
    if kind.stands:
        lo = [min(doc["accessors"][p["attributes"]["POSITION"]]["min"][k] for p in prims) for k in range(3)]
        hi = [max(doc["accessors"][p["attributes"]["POSITION"]]["max"][k] for p in prims) for k in range(3)]
        tall = hi[1] - lo[1]
        yield abs(tall - TALL) < 0.15, f"高 {tall:.2f}（要 {TALL}，Y 朝上，縮放要先套用）"
        yield abs(lo[1]) < 0.05, f"腳底在 {lo[1]:.2f}（要在 0）"
    if not kind.rigged:
        return
    skins = doc.get("skins", [])
    yield len(skins) == 1, f"骨架 {len(skins)} 副（要 1）"
    if not skins:
        return
    names = [doc["nodes"][j].get("name") for j in skins[0]["joints"]]
    missing = [b for b in BONES if b not in names]
    yield not missing, "骨頭名字" + (f"，缺：{'、'.join(missing)}" if missing else "都對")
    bad = far = 0
    for p in prims:
        a = p["attributes"]
        if "WEIGHTS_0" not in a:
            bad += doc["accessors"][a["POSITION"]]["count"]
            continue
        far += "WEIGHTS_1" in a
        bad += sum(abs(sum(w) - 1) > 0.02 for w in glb.read(a["WEIGHTS_0"]))
    yield bad == 0, f"沒綁好的頂點 {bad} 個"
    yield far == 0, "每個頂點最多受 4 根骨頭影響"
    if missing or "inverseBindMatrices" not in skins[0]:
        return
    at = {}
    for name, m in zip(names, glb.read(skins[0]["inverseBindMatrices"])):
        # 骨頭在綁定姿勢的位置：-Rᵀt（骨頭沒有縮放）
        at[name] = [-sum(m[c * 4 + r] * m[12 + r] for r in range(3)) for c in range(3)]
    yield at["HandL"][0] > at["HandR"][0], "臉朝 +Z（左手在 +X 那一側）"
    drop = at["LeftUpperArm"][1] - at["HandL"][1]
    out = abs(at["HandL"][0] - at["LeftUpperArm"][0])
    yield 25 < math.degrees(math.atan2(drop, out)) < 85, f"手臂是 A 字姿勢：往下斜 {math.degrees(math.atan2(drop, out)):.0f} 度（要 25～85）"


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in KINDS:
        sys.exit(__doc__ + "種類：" + "、".join(KINDS))
    results = list(check(KINDS[sys.argv[1]], Glb(sys.argv[2])))
    for ok, text in results:
        print("過  " if ok else "不過", text)
    sys.exit(not all(ok for ok, _ in results))


if __name__ == "__main__":
    main()
