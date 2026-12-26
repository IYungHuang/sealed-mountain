"""減面的標準。不准自己填面數：說這個零件最近會被鏡頭拍得多近（Grade），要留多少面、貼圖多大由程式算，達不到就不輸出。
規矩與理由寫在 docs/fineness.md。只用標準函式庫，Blender 裡也能讀。
檢查全部的模型：python3 tools/livery/fineness.py"""
import json
import struct
import sys
from dataclasses import asdict, dataclass
from pathlib import Path

#: 以這個高度的螢幕算像素
SCREEN = 1080


@dataclass(frozen=True)
class Grade:
    """view：最近的鏡頭裡，畫面從上到下是幾公尺（遊戲裡的公尺）；edge：三角形的邊平均最多幾個像素；
    drift：減面後的表面離原檔最多幾個像素（百分之九十九的點）；worst：最糟的那一點；texel：一個像素至少幾格貼圖"""

    view: float
    edge: float
    drift: float = 1.0
    worst: float = 6.0
    texel: float = 1.0

    def pixel(self, scale):
        """一個像素在原檔裡有多長。scale：原檔的一公尺在遊戲裡是幾公尺"""
        return self.view / SCREEN / scale

    def count(self, area, scale):
        """這麼大的表面，邊長剛好合格時要幾個三角形（正三角形的面積是邊長平方的 0.433）"""
        return int(area / (0.433 * (self.edge * self.pixel(scale)) ** 2)) + 1

    def size(self, area, used, scale):
        """貼圖邊長。used：貼圖有幾成真的用到"""
        need = self.texel / self.pixel(scale) * (area / max(used, 1e-6)) ** 0.5
        return next((s for s in (512, 768, 1024, 1536, 2048, 3072, 4096) if s >= need), None)


GRADES = {
    # 手：手指細、圓、會彎，截面至少要有十六邊
    "hand": Grade(view=1.5, edge=6),
    # 演出會貼近拍的臉與頭雕
    "face": Grade(view=1.5, edge=12),
    # 角色的身體、衣服、手上的兵器
    "body": Grade(view=3.0, edge=20),
    # 玩家走得到旁邊的東西
    "near": Grade(view=5.0, edge=28),
    # 只當背景
    "far": Grade(view=16.0, edge=36, worst=8.0),
}
#: 一個角色畫得到的面數合計；超過就把鏡頭拍不近的零件降一級，不准把特寫的零件壓低
WHOLE = 110_000


@dataclass(frozen=True)
class Receipt:
    """減面的收據，跟著模型走；測試靠它知道這塊是照規矩收的"""

    grade: str
    scale: float
    source: int
    tris: int
    edge: float
    drift: float
    worst: float
    size: int
    texel: float

    def faults(self):
        g = GRADES[self.grade]
        checks = ((self.edge <= g.edge * 1.05, "三角形太大"), (self.drift <= g.drift, "表面走樣"), (self.worst <= g.worst, "有一處走樣太多"), (self.texel >= g.texel * 0.98, "貼圖不夠細"))
        return [why for ok, why in checks if not ok]

    def record(self):
        return {k: round(v, 3) if isinstance(v, float) else v for k, v in asdict(self).items()}


def meshes(path):
    """(網格名, 面數, 收據或 None)…"""
    with open(path, "rb") as f:
        head = f.read(20)
        doc = json.loads(f.read(struct.unpack("<I", head[12:16])[0]))
    for m in doc.get("meshes", []):
        tris = sum(doc["accessors"][p["indices"]]["count"] // 3 for p in m["primitives"] if "indices" in p)
        paper = (m.get("extras") or {}).get("intake")
        yield m.get("name"), tris, Receipt(**json.loads(paper)) if paper else None


def audit(folder):
    """逐個模型檢查 → 不合格的說明。名單在 fineness.json：built 是自己從零建的，old 是立規矩以前收的，重做時拿掉"""
    lists = json.loads((Path(__file__).parent / "fineness.json").read_text())
    exempt = set(lists["built"]) | set(lists["old"])
    for path in sorted(Path(folder).glob("*.glb")):
        rows = list(meshes(path))
        papers = [r for r in rows if r[2]]
        if not papers and path.stem not in exempt:
            yield f"{path.stem}：沒有減面的收據。外來的模型用 intake.py 收，自己建的登記到 fineness.json 的 built"
        if papers and path.stem in lists["old"]:
            yield f"{path.stem}：已經照規矩重收，請從 fineness.json 的 old 拿掉"
        for name, tris, paper in papers:
            for why in paper.faults():
                yield f"{path.stem}／{name}：{why}"
            if tris < paper.tris * 0.55:
                yield f"{path.stem}／{name}：收進來 {paper.tris} 面，現在只剩 {tris} 面，不准再減一次"
        if papers and sum(r[1] for r in rows) > WHOLE:
            yield f"{path.stem}：合計超過 {WHOLE} 面"


if __name__ == "__main__":
    found = list(audit(sys.argv[1] if len(sys.argv) > 1 else "assets/models"))
    print("\n".join(found) or "OK")
    sys.exit(bool(found))
