"""從 mint.gg 的 CC0 模型目錄找模型、下載。目錄檔 catalog.json 在 github.com/mintdotgg/free-3d-models。

python3 -I tools/world/mint.py <catalog.json> find '<正規式>' …
python3 -I tools/world/mint.py <catalog.json> get <空的資料夾> <名字> …
"""
import json
import os
import re
import sys
import urllib.request

UA = {"User-Agent": "curl/8"}


def find(models, *patterns):
    for q in patterns:
        for slug, m in models.items():
            if re.search(q, slug):
                print(slug, m["triangles"], m.get("style"), m["dimensionsMeters"], m["description"][:90])


def get(models, out, *slugs):
    os.makedirs(out, exist_ok=True)
    for slug in slugs:
        with urllib.request.urlopen(urllib.request.Request(models[slug]["glbUrl"], headers=UA), timeout=90) as r:
            raw = r.read()
        if raw[:4] != b"glTF":
            sys.exit(slug + " 不是 .glb")
        with open(os.path.join(out, slug + ".glb"), "wb") as f:
            f.write(raw)
        print(slug, len(raw) // 1024, "KB")


if __name__ == "__main__":
    if len(sys.argv) < 4 or sys.argv[2] not in ("find", "get"):
        sys.exit(__doc__)
    listed = {m["slug"]: m for m in json.load(open(sys.argv[1]))}
    {"find": find, "get": get}[sys.argv[2]](listed, *sys.argv[3:])
