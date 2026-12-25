"""把角色網格拆成裸身與獨立裝備檔；修補切口破洞、轉成剛體掛點座標、清除未用貼圖與緩衝區。"""
import copy
import sys

import numpy as np

from glb import Glb
from parts import normals


def mesh_of(glb, mesh_index=0):
	g = glb.json
	prim = g["meshes"][mesh_index]["primitives"][0]
	at = prim["attributes"]
	pos = glb.read(at["POSITION"])
	nrm = glb.read(at["NORMAL"])
	uv = glb.read(at["TEXCOORD_0"])
	tris = glb.read(prim["indices"]).reshape(-1, 3).astype("i8")
	tint = glb.read(at["COLOR_0"]) if "COLOR_0" in at else None
	joints = glb.read(at["JOINTS_0"]) if "JOINTS_0" in at else None
	weights = glb.read(at["WEIGHTS_0"]) if "WEIGHTS_0" in at else None
	bones = [g["nodes"][k]["name"] for k in g["skins"][0]["joints"]] if g.get("skins") else []
	bone_of = joints[np.arange(len(joints)), weights.argmax(1)] if joints is not None else None
	return {
		"prim": prim,
		"pos": pos,
		"nrm": nrm,
		"uv": uv,
		"joints": joints,
		"weights": weights,
		"tris": tris,
		"bones": bones,
		"bone_of": bone_of,
		"tint": tint,
	}


def write_mesh(glb, mesh, tris, keep_skin=True):
	"""只留下這些三角形用到的頂點，寫回原 primitive"""
	used, inv = np.unique(tris, return_inverse=True)
	inv = inv.reshape(-1, 3)
	prim = mesh["prim"]
	attrs = {
		"POSITION": glb.add(mesh["pos"][used].astype("f4"), "VEC3", True),
		"NORMAL": glb.add(mesh["nrm"][used].astype("f4"), "VEC3"),
		"TEXCOORD_0": glb.add(mesh["uv"][used].astype("f4"), "VEC2"),
	}
	if keep_skin and mesh["joints"] is not None:
		attrs["JOINTS_0"] = glb.add(mesh["joints"][used].astype("u1"), "VEC4")
		attrs["WEIGHTS_0"] = glb.add(mesh["weights"][used].astype("f4"), "VEC4")
	if mesh["tint"] is not None:
		attrs["COLOR_0"] = glb.add(
			mesh["tint"][used], "VEC4" if mesh["tint"].shape[1] == 4 else "VEC3"
		)
	prim["attributes"] = attrs
	prim["indices"] = glb.add(inv.astype("u4").reshape(-1, 1), "SCALAR")


def add_skinned_mesh(glb, name, base_prim, pos, nrm, uv, joints, weights, tris):
	"""在已經有 skin 0 的 GLB 上新增一塊具名的 SkinnedMesh（例如 zone_back）"""
	g = glb.json
	attrs = {
		"POSITION": glb.add(pos.astype("f4"), "VEC3", True),
		"NORMAL": glb.add(nrm.astype("f4"), "VEC3"),
		"TEXCOORD_0": glb.add(uv.astype("f4"), "VEC2"),
		"JOINTS_0": glb.add(joints.astype("u1"), "VEC4"),
		"WEIGHTS_0": glb.add(weights.astype("f4"), "VEC4"),
	}
	prim = {
		"attributes": attrs,
		"indices": glb.add(np.asarray(tris, dtype="u4").reshape(-1, 1), "SCALAR"),
		"material": base_prim["material"],
	}
	mesh_idx = len(g["meshes"])
	g["meshes"].append({"name": name, "primitives": [prim]})
	node_idx = len(g["nodes"])
	g["nodes"].append({"name": name, "mesh": mesh_idx, "skin": 0})
	g["scenes"][0]["nodes"].append(node_idx)
	return mesh_idx, node_idx


def clone(path):
	src = Glb(path)
	out = Glb.__new__(Glb)
	out.json = copy.deepcopy(src.json)
	out.views = list(src.views)
	return out


def cut_loops(full_pos, full_tris, part_pos, part_tris, scale=2e4):
	"""找出拆開後新出現的有向切口邊界迴圈，回傳 [(loop_vert_indices_in_part, is_closed), ...]"""
	all_pts = np.vstack([full_pos, part_pos])
	_, inv = np.unique((all_pts * scale).round().astype("i8"), axis=0, return_inverse=True)
	fw = inv[: len(full_pos)][full_tris]
	pw = inv[len(full_pos) :][part_tris]

	def dir_edges(w_tris):
		s = set()
		for a, b, c in w_tris:
			s.add((int(a), int(b)))
			s.add((int(b), int(c)))
			s.add((int(c), int(a)))
		return s

	fe = dir_edges(fw)
	pe = dir_edges(pw)
	# 在 part 內找每個 weld id 對應的第一個頂點索引
	p_inv = inv[len(full_pos) :]
	first = {}
	for i, w in enumerate(p_inv):
		first.setdefault(int(w), i)

	rim = {}
	for a, b in pe:
		if (b, a) not in pe and (b, a) in fe:
			rim[a] = b

	loops = []
	rem = dict(rim)
	while rem:
		start, nxt = rem.popitem()
		loop = [start]
		while nxt != start and nxt in rem:
			loop.append(nxt)
			nxt = rem.pop(nxt)
		closed = nxt == start
		loops.append(([first[w] for w in loop], closed))
	return loops


def open_cut_edges(full_pos, full_tris, part_pos, part_tris, scale=2e4):
	"""回傳 part 相較於 full 新出現的開放邊數量（用於驗證無破洞）"""
	all_pts = np.vstack([full_pos, part_pos])
	_, inv = np.unique((all_pts * scale).round().astype("i8"), axis=0, return_inverse=True)
	fw = inv[: len(full_pos)][full_tris]
	pw = inv[len(full_pos) :][part_tris]

	def undir_open(w_tris):
		from collections import Counter

		cnt = Counter()
		for a, b, c in w_tris:
			for u, v in ((int(a), int(b)), (int(b), int(c)), (int(c), int(a))):
				cnt[(min(u, v), max(u, v))] += 1
		return {e for e, k in cnt.items() if k == 1}

	return undir_open(pw) - undir_open(fw)


def cap_ring_geometry(ring_pos, ring_j, ring_w, uv_point, center_offset, rings=3, recess=0.0):
	"""
	以多圈同心環封住一個有向邊界迴圈（假設輸入為 part 的有向開放邊 a->b，
	所以封蓋第一圈需要用反向邊 b->a 才能維持一致的外法線與無開放邊）。
	回傳 (pos, nrm, uv, joints, weights, tris)。
	"""
	m = len(ring_pos)
	mid = ring_pos.mean(0) + np.asarray(center_offset, "f8")
	# 依頂點法平面近似方向做微凹
	avg_j = np.zeros((m, 4), dtype=ring_j.dtype)
	avg_w = np.zeros((m, 4), dtype="f4")
	avg_j[:] = ring_j
	avg_w[:] = ring_w

	# 算出主權重作為中心點權重（取眾數或平均）
	max_b = int(ring_j.max()) + 1
	dense = np.zeros(max_b, "f8")
	np.add.at(dense, ring_j, ring_w)
	top = np.argsort(-dense)[:4]
	cj = np.zeros(4, dtype=ring_j.dtype)
	cw = np.zeros(4, dtype="f4")
	k_top = min(4, len(top))
	cj[:k_top] = top[:k_top]
	cw[:k_top] = dense[top[:k_top]]
	if cw.sum() > 0:
		cw /= cw.sum()
	else:
		cw[0] = 1.0

	pos_list = [ring_pos.astype("f8")]
	j_list = [avg_j]
	w_list = [avg_w]
	for r in range(1, rings):
		frac = 1.0 - r / float(rings)
		# 越靠近中心凹入越深，避免貼齊原表面時發生 z-fighting
		dip = np.sin((r / float(rings)) * np.pi) * recess
		pts = mid + (ring_pos - mid) * frac
		if recess != 0.0:
			d_vec = np.asarray(center_offset, "f8")
			ln = np.linalg.norm(d_vec)
			if ln > 1e-8:
				pts = pts + (d_vec / ln) * dip
		pos_list.append(pts)
		j_list.append(avg_j)
		w_list.append(avg_w)

	center_idx = rings * m
	pos_list.append(mid[None, :])
	j_list.append(cj[None, :])
	w_list.append(cw[None, :])

	pos = np.concatenate(pos_list, axis=0)
	joints = np.concatenate(j_list, axis=0)
	weights = np.concatenate(w_list, axis=0)

	# 建三角形：邊界邊是 a -> b，因此封蓋使用 b -> a
	tris = []
	for r in range(rings - 1):
		for i in range(m):
			j = (i + 1) % m
			a0, b0 = r * m + i, r * m + j
			a1, b1 = (r + 1) * m + i, (r + 1) * m + j
			tris.append((b0, a0, a1))
			tris.append((b0, a1, b1))
	last = (rings - 1) * m
	for i in range(m):
		j = (i + 1) % m
		tris.append((last + j, last + i, center_idx))
	tris = np.asarray(tris, dtype="i8")
	nrm = normals(pos, tris)
	uv = np.tile(np.asarray(uv_point, "f4"), (len(pos), 1))
	return pos, nrm, uv, joints, weights, tris


def append_to_mesh(mesh, pos, nrm, uv, joints, weights, tris):
	"""把新增幾何併進 mesh dict"""
	n = len(mesh["pos"])
	mesh["pos"] = np.concatenate([mesh["pos"], pos.astype(mesh["pos"].dtype)], axis=0)
	mesh["nrm"] = np.concatenate([mesh["nrm"], nrm.astype(mesh["nrm"].dtype)], axis=0)
	mesh["uv"] = np.concatenate([mesh["uv"], uv.astype(mesh["uv"].dtype)], axis=0)
	mesh["joints"] = np.concatenate([mesh["joints"], joints.astype(mesh["joints"].dtype)], axis=0)
	mesh["weights"] = np.concatenate([mesh["weights"], weights.astype(mesh["weights"].dtype)], axis=0)
	if mesh["tint"] is not None:
		mesh["tint"] = np.concatenate(
			[mesh["tint"], np.ones((len(pos), mesh["tint"].shape[1]), mesh["tint"].dtype)], axis=0
		)
	mesh["tris"] = np.concatenate([mesh["tris"], tris + n], axis=0)


def to_socket_mesh(glb, bone_name):
	"""把剛體 Held 網格從角色綁定世界座標轉到骨頭本地座標，並移除骨架與動畫"""
	g = glb.json
	skin = g["skins"][0]
	joints = [g["nodes"][k]["name"] for k in skin["joints"]]
	bi = joints.index(bone_name)
	ibm = glb.read(skin["inverseBindMatrices"])[bi].reshape(4, 4).T.astype("f8")

	mesh = mesh_of(glb)
	pos_h = np.c_[mesh["pos"].astype("f8"), np.ones(len(mesh["pos"]), "f8")]
	pos_l = (pos_h @ ibm.T)[:, :3].astype("f4")
	nrm_l = (mesh["nrm"].astype("f8") @ ibm[:3, :3].T).astype("f4")
	nl = np.linalg.norm(nrm_l, axis=1, keepdims=True)
	nrm_l = nrm_l / np.maximum(nl, 1e-8)

	mesh["pos"] = pos_l
	mesh["nrm"] = nrm_l
	write_mesh(glb, mesh, mesh["tris"], keep_skin=False)

	# 換成單一無骨架節點
	g.pop("skins", None)
	g.pop("animations", None)
	g["meshes"] = [{"name": bone_name + "_part", "primitives": [mesh["prim"]]}]
	g["nodes"] = [{"name": bone_name + "_part", "mesh": 0}]
	g["scenes"] = [{"nodes": [0]}]


def pad_unused_textures(glb, cell=32, quality=88):
	"""清除沒被當前網格 UV 使用的貼圖區塊（維持原貼圖解析度與有效像素不變），讓 JPEG 大幅縮小"""
	from body import decode, encode

	g = glb.json
	used_uvs = []
	for m in g["meshes"]:
		for p in m["primitives"]:
			if "TEXCOORD_0" in p["attributes"]:
				used_uvs.append(glb.read(p["attributes"]["TEXCOORD_0"]))
	if not used_uvs:
		return
	uvs = np.concatenate(used_uvs, axis=0)
	uvs = np.mod(uvs, 1.0)

	seen_sources = set()
	for mat in g.get("materials", []):
		tex_indices = []
		pbr = mat.get("pbrMetallicRoughness", {})
		for slot in ("baseColorTexture", "metallicRoughnessTexture"):
			if slot in pbr:
				tex_indices.append((pbr[slot]["index"], slot))
		for slot in ("normalTexture", "emissiveTexture"):
			if slot in mat:
				tex_indices.append((mat[slot]["index"], slot))

		for t_idx, slot in tex_indices:
			src_idx = g["textures"][t_idx]["source"]
			if src_idx in seen_sources:
				continue
			seen_sources.add(src_idx)
			px = decode(glb.image(src_idx))
			h, w = px.shape[:2]
			gh, gw = h // cell, w // cell
			used = np.zeros((gh, gw), dtype=bool)
			# 以每個三角網頂點的 UV 標記所在 cell 及周圍一圈（保留 mip bias 取樣安全邊界）
			for m in g["meshes"]:
				for p in m["primitives"]:
					if "TEXCOORD_0" not in p["attributes"]:
						continue
					tuv = np.mod(glb.read(p["attributes"]["TEXCOORD_0"]), 1.0)
					idx = glb.read(p["indices"]).reshape(-1, 3)
					# 按三角形包圍盒標記
					tx = np.clip((tuv[idx, 0] * w).astype("i4"), 0, w - 1) // cell
					ty = np.clip((tuv[idx, 1] * h).astype("i4"), 0, h - 1) // cell
					x0 = np.maximum(tx.min(1) - 1, 0)
					x1 = np.minimum(tx.max(1) + 1, gw - 1)
					y0 = np.maximum(ty.min(1) - 1, 0)
					y1 = np.minimum(ty.max(1) + 1, gh - 1)
					for a0, a1, b0, b1 in zip(x0, x1, y0, y1):
						used[b0 : b1 + 1, a0 : a1 + 1] = True

			if not used.any():
				continue
			# 未使用的區域填上單一代表色，保留有效像素不變
			fill = np.array([0.5, 0.5, 1.0], "f4") if slot == "normalTexture" else (
				np.array([0.0, 0.0, 0.0], "f4") if slot == "emissiveTexture" else px[np.repeat(np.repeat(used, cell, 0), cell, 1)].mean(0)
			)
			mask_px = np.repeat(np.repeat(used, cell, 0), cell, 1)
			if mask_px.shape != (h, w):
				full_mask = np.zeros((h, w), dtype=bool)
				full_mask[: mask_px.shape[0], : mask_px.shape[1]] = mask_px
				mask_px = full_mask
			out = np.where(mask_px[..., None], px, fill[None, None, :])
			q = 92 if slot == "normalTexture" else quality
			glb.set_image(src_idx, encode(out, quality=q))


def compact_glb(glb):
	"""重建 accessors，只保留當前場景/蒙皮/動畫有引用到的項目，徹底清除孤兒緩衝區"""
	g = glb.json
	used_accs = set()

	for m in g.get("meshes", []):
		for p in m.get("primitives", []):
			if "indices" in p:
				used_accs.add(p["indices"])
			for idx in p.get("attributes", {}).values():
				used_accs.add(idx)
	for s in g.get("skins", []):
		if "inverseBindMatrices" in s:
			used_accs.add(s["inverseBindMatrices"])
	for an in g.get("animations", []):
		for sp in an.get("samplers", []):
			used_accs.add(sp["input"])
			used_accs.add(sp["output"])

	remap = {}
	new_accs = []
	for old_i in sorted(used_accs):
		remap[old_i] = len(new_accs)
		new_accs.append(g["accessors"][old_i])
	g["accessors"] = new_accs

	for m in g.get("meshes", []):
		for p in m.get("primitives", []):
			if "indices" in p:
				p["indices"] = remap[p["indices"]]
			for k, idx in list(p.get("attributes", {}).items()):
				p["attributes"][k] = remap[idx]
	for s in g.get("skins", []):
		if "inverseBindMatrices" in s:
			s["inverseBindMatrices"] = remap[s["inverseBindMatrices"]]
	for an in g.get("animations", []):
		for sp in an.get("samplers", []):
			sp["input"] = remap[sp["input"]]
			sp["output"] = remap[sp["output"]]


def split_mask(path, keep_tri, body_path, wear_path, strip_wear_anim=True):
	"""基本拆分 helper（供腳本客製補洞後再 compact）"""
	keep_tri = np.asarray(keep_tri, bool)
	body, wear = clone(path), clone(path)
	bm, wm = mesh_of(body), mesh_of(wear)
	write_mesh(body, bm, bm["tris"][~keep_tri])
	write_mesh(wear, wm, wm["tris"][keep_tri])
	if strip_wear_anim:
		wear.json.pop("animations", None)
	compact_glb(body)
	compact_glb(wear)
	body.save(body_path)
	wear.save(wear_path)
	print("寫出", body_path, int((~keep_tri).sum()), "面；", wear_path, int(keep_tri.sum()), "面")


if __name__ == "__main__":
	print("給 wear_split.py 呼叫", file=sys.stderr)
