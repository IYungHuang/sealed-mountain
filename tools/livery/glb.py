"""讀寫 GLB。只換掉動到的網格與貼圖，動作的位元組原封不動；骨架只加不改。"""
import json
import struct

import numpy as np

TYPE = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
KIND = {v: k for k, v in WIDTH.items()}
CODE = {"uint8": 5121, "uint16": 5123, "uint32": 5125, "float32": 5126}


def swing(way):
    """把 +Y 轉到 way 的最小旋轉（四元數 x y z w）"""
    x, y, z = np.asarray(way, "f8") / np.linalg.norm(way)
    q = np.array([z, 0, -x, 1 + y]) if y > -0.9999 else np.array([1.0, 0, 0, 0])
    return q / np.linalg.norm(q)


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

    def add_bone(self, name, parent, at=None, way=None):
        """多一根骨頭，靜置時和父骨重合。at：改放在哪；way：讓骨頭的 +Y 朝哪。回傳它在蒙皮裡的編號"""
        nodes, skin = self.json["nodes"], self.json["skins"][0]
        up = next(i for i, n in enumerate(nodes) if n.get("name") == parent)
        bind = self.read(skin["inverseBindMatrices"])
        # 檔案裡的矩陣是一欄一欄排的
        # 掛在骨架外面的節點上：那裡就是模型原點
        inverse = bind[skin["joints"].index(up)].reshape(4, 4).T.astype("f8") if up in skin["joints"] else np.eye(4)
        node = {"name": name}
        if at is not None:
            local = (inverse @ [*at, 1])[:3]
            node["translation"] = local.tolist()
            inverse[:3, 3] -= local
        if way is not None:
            turn = swing(inverse[:3, :3] @ way)
            node["rotation"] = turn.tolist()
            x, y, z, w = turn
            m = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
            inverse[:3] = m.T @ inverse[:3]
        nodes.append(node)
        nodes[up].setdefault("children", []).append(len(nodes) - 1)
        skin["inverseBindMatrices"] = self.add(np.concatenate([bind, inverse.T.reshape(1, 16).astype("f4")]), "MAT4")
        skin["joints"].append(len(nodes) - 1)
        return len(skin["joints"]) - 1

    def move_bone(self, name, at, way):
        """已經有的骨頭換個靜置的位置與方向（+Y 朝 way）。沒有網格或子骨頭跟著它才可以用"""
        nodes, skin = self.json["nodes"], self.json["skins"][0]
        me = next(i for i, n in enumerate(nodes) if n.get("name") == name)
        up = next(i for i, n in enumerate(nodes) if me in n.get("children", []))
        bind = self.read(skin["inverseBindMatrices"]).copy()
        inverse = bind[skin["joints"].index(up)].reshape(4, 4).T.astype("f8")
        nodes[me]["translation"] = (inverse @ [*at, 1])[:3].tolist()
        turn = swing(inverse[:3, :3] @ way)
        nodes[me]["rotation"] = turn.tolist()
        x, y, z, w = turn
        local = np.eye(4)
        local[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
        local[:3, 3] = nodes[me]["translation"]
        bind[skin["joints"].index(me)] = np.linalg.inv(np.linalg.inv(inverse) @ local).T.reshape(16)
        skin["inverseBindMatrices"] = self.add(bind.astype("f4"), "MAT4")

    def adopt_clips(self, other):
        """補上另一個模型才有的動作（改裝之後才加的那幾支）；骨頭照名字對，這裡沒有的骨頭略過"""
        spot = {n["name"]: i for i, n in enumerate(self.json["nodes"]) if "name" in n}
        own = {a["name"] for a in self.json["animations"]}
        copied = {}

        def bring(index):
            if index not in copied:
                a = other.json["accessors"][index]
                new = self.add(other.read(index), a["type"], "min" in a)
                copied[index] = new
            return copied[index]

        for clip in other.json["animations"]:
            if clip["name"] in own:
                continue
            channels, samplers = [], []
            for c in clip["channels"]:
                name = other.json["nodes"][c["target"]["node"]].get("name")
                if name not in spot:
                    continue
                s = clip["samplers"][c["sampler"]]
                samplers.append({**s, "input": bring(s["input"]), "output": bring(s["output"])})
                channels.append({"sampler": len(samplers) - 1, "target": {**c["target"], "node": spot[name]}})
            self.json["animations"].append({**clip, "channels": channels, "samplers": samplers})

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
