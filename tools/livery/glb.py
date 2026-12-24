"""讀寫 GLB。只換掉動到的網格與貼圖，骨架和動作的位元組原封不動。"""
import json
import struct

import numpy as np

TYPE = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
KIND = {v: k for k, v in WIDTH.items()}
CODE = {"uint8": 5121, "uint16": 5123, "uint32": 5125, "float32": 5126}


class Glb:
    def __init__(self, path):
        raw = open(path, "rb").read()
        size = struct.unpack("<I", raw[12:16])[0]
        self.json = json.loads(raw[20 : 20 + size])
        head = 20 + size
        body = raw[head + 8 :]
        self.views = []
        for view in self.json["bufferViews"]:
            at = view.get("byteOffset", 0)
            self.views.append(body[at : at + view["byteLength"]])

    def read(self, index):
        a = self.json["accessors"][index]
        width = WIDTH[a["type"]]
        flat = np.frombuffer(
            self.views[a["bufferView"]], TYPE[a["componentType"]], a["count"] * width, a.get("byteOffset", 0)
        )
        return flat.reshape(-1, width).copy()

    def view(self, data):
        self.views.append(bytes(data))
        self.json["bufferViews"].append({"buffer": 0, "byteLength": len(data)})
        return len(self.views) - 1

    def add(self, array, kind, bounds=False):
        a = {
            "bufferView": self.view(array.tobytes()),
            "componentType": CODE[array.dtype.name],
            "count": len(array),
            "type": kind,
        }
        if bounds:
            a["min"], a["max"] = array.min(0).tolist(), array.max(0).tolist()
        self.json["accessors"].append(a)
        return len(self.json["accessors"]) - 1

    def image(self, index):
        return self.views[self.json["images"][index]["bufferView"]]

    def set_image(self, index, data):
        self.json["images"][index]["bufferView"] = self.view(data)

    def add_texture(self, name, data):
        self.json["images"].append({"bufferView": self.view(data), "mimeType": "image/jpeg", "name": name})
        self.json["textures"].append({"sampler": 0, "source": len(self.json["images"]) - 1})
        return len(self.json["textures"]) - 1

    def save(self, path):
        used = {a["bufferView"] for a in self.json["accessors"]} | {i["bufferView"] for i in self.json["images"]}
        body, views, moved = bytearray(), [], {}
        for i, data in enumerate(self.views):
            if i not in used:
                continue
            body += b"\0" * (-len(body) % 4)
            moved[i] = len(views)
            views.append({**self.json["bufferViews"][i], "byteOffset": len(body), "byteLength": len(data)})
            body += data
        body += b"\0" * (-len(body) % 4)
        for owner in self.json["accessors"] + self.json["images"]:
            owner["bufferView"] = moved[owner["bufferView"]]
        self.json["bufferViews"], self.json["buffers"] = views, [{"byteLength": len(body)}]
        text = json.dumps(self.json, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(body)))
            f.write(struct.pack("<I4s", len(text), b"JSON") + text)
            f.write(struct.pack("<I4s", len(body), b"BIN\0") + body)
