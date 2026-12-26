"""拆聖騎士的盾、騎士的劍與披風；補齊切口破洞、剛體轉掛點座標、清除未用貼圖與緩衝區。
PYTHONDONTWRITEBYTECODE=1 /opt/homebrew/bin/blender -b --python-exit-code 1 -P tools/livery/wear_split.py [-- knight …]
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import Glb
from loft import weld_normals
from parts import normals
from split import (
	add_skinned_mesh,
	append_to_mesh,
	cap_ring_geometry,
	clone,
	compact_glb,
	cut_loops,
	mesh_of,
	pad_unused_textures,
	to_socket_mesh,
	write_mesh,
)
from wear_fill import check

ROOT = os.path.join(os.path.dirname(__file__), "../..")
MODELS = os.path.join(ROOT, "assets/models")

OUT = np.array([0.35, 0.0, 0.937], "f8")


def paladin_shield_mask(mesh):
	"""盾綁在 HandL；以左前臂線段與盾面法向投影切開，保留手腕袖口、不留盾背殘片"""
	bones, bone_of, pos = mesh["bones"], mesh["bone_of"], mesh["pos"]
	tris = mesh["tris"]
	a = np.array([0.36, 1.30, -0.08], "f8")
	b = np.array([0.43, 1.21, 0.17], "f8")
	ab = b - a
	t = np.clip(((pos - a) @ ab) / (ab @ ab), 0.0, 1.0)
	dist_seg = np.linalg.norm(pos - (a + t[:, None] * ab), axis=1)
	proj = pos @ OUT
	hand = np.isin(bone_of, [bones.index(n) for n in ("HandL", "FistL", "TwistL2")])
	keep_arm = (dist_seg < 0.068) & (proj < 0.29)
	sel = hand & ~keep_arm
	return sel[tris].sum(1) >= 2


def knight_sword_mask(mesh):
	bones, bone_of, tris = mesh["bones"], mesh["bone_of"], mesh["tris"]
	sel = bone_of == bones.index("Weapon")
	return sel[tris].all(1)


def knight_cape_mask(mesh):
	"""只拆 Cape 骨頭上的氈。胸甲與背甲留在身上，切口由 zone_back 封閉"""
	bones, bone_of, tris = mesh["bones"], mesh["bone_of"], mesh["tris"]
	cape = np.array([bones[i].startswith("Cape") for i in bone_of])
	return cape[tris].sum(1) >= 2


def dark_uv_from_bone(full_glb, mesh, bone_name):
	"""從指定骨頭挑一個低亮度的貼圖座標（避免補面吃到石灰亮色）"""
	from body import decode

	pbr = full_glb.json["materials"][0]["pbrMetallicRoughness"]
	src_idx = full_glb.json["textures"][pbr["baseColorTexture"]["index"]]["source"]
	img = decode(full_glb.image(src_idx))
	h, w = img.shape[:2]
	bi = mesh["bones"].index(bone_name)
	uvs = mesh["uv"][mesh["bone_of"] == bi]
	if len(uvs) == 0:
		return np.array([0.5, 0.5], "f4")
	xs = np.clip((uvs[:, 0] * w).astype("i4"), 0, w - 1)
	ys = np.clip((uvs[:, 1] * h).astype("i4"), 0, h - 1)
	lum = img[ys, xs] @ np.array([0.3, 0.59, 0.11], "f4")
	# 取偏暗的前 15% 中位數像素
	pick = np.argsort(lum)[max(0, len(lum) // 10)]
	return uvs[pick].astype("f4")


def cap_paladin_arm(full_glb, full_m, bare_m):
	"""封閉聖騎士左前臂拆下盾後的切口（往手臂內側微凹 3 mm，不突出盾面）"""
	loops = cut_loops(full_m["pos"], full_m["tris"], bare_m["pos"], bare_m["tris"])
	dark_uv = dark_uv_from_bone(full_glb, full_m, "LeftLowerArm")
	for loop, closed in loops:
		if not closed or len(loop) < 3:
			continue
		rp = bare_m["pos"][loop]
		rj = bare_m["joints"][loop]
		rw = bare_m["weights"][loop]
		inward = -OUT * 0.003
		pos, nrm, uv, joints, weights, tris = cap_ring_geometry(
			rp, rj, rw, dark_uv, inward, rings=2, recess=0.002
		)
		append_to_mesh(bare_m, pos, nrm, uv, joints, weights, tris)


def cap_paladin_shield_back(full_glb, full_m, shield_m):
	"""封閉布告人舊盾背面拆口（往盾外側方向微凹 2 mm，距正面 >7.5 cm 不會穿模）"""
	loops = cut_loops(full_m["pos"], full_m["tris"], shield_m["pos"], shield_m["tris"])
	dark_uv = dark_uv_from_bone(full_glb, full_m, "LeftLowerArm")
	for loop, closed in loops:
		if not closed or len(loop) < 3:
			continue
		rp = shield_m["pos"][loop]
		rj = shield_m["joints"][loop]
		rw = shield_m["weights"][loop]
		inward = OUT * 0.002
		pos, nrm, uv, joints, weights, tris = cap_ring_geometry(
			rp, rj, rw, dark_uv, inward, rings=2, recess=0.001
		)
		append_to_mesh(shield_m, pos, nrm, uv, joints, weights, tris)


def spine_cap_loop(ring_pos, ring_j, ring_w, uv_point, rings=5):
	"""
	沿脊椎中軸收束封閉背部切口：每個邊界點朝自己高度對應的脊椎線收斂，
	再沿弧線微凸成平滑暗鐵背甲（位於披風內側 >= 4 mm，拆下披風無摺扇皺摺且零破洞）。
	"""
	rp = ring_pos.astype("f8")
	m = len(rp)
	y_min, y_max = float(rp[:, 1].min()), float(rp[:, 1].max())
	span = max(y_max - y_min, 1e-4)

	# 由邊界頂點估算各高度的背面深度輪廓（往 +Z 內收 >= 6 mm）
	z_bins = np.linspace(y_min, y_max, 8)
	z_prof = []
	for i in range(len(z_bins) - 1):
		sel = (rp[:, 1] >= z_bins[i] - 0.03) & (rp[:, 1] <= z_bins[i + 1] + 0.03)
		z_prof.append(float(rp[sel, 2].mean()) if sel.any() else float(rp[:, 2].mean()))
	z_mid_y = (z_bins[:-1] + z_bins[1:]) * 0.5

	# 目標脊椎曲線：稍微向背內縮 +0.008 m（+Z 是正面方向，所以內縮＝不穿透披風）
	y_clamped = np.clip(rp[:, 1], y_min + min(0.04, span * 0.2), y_max - min(0.04, span * 0.2))
	z_spine = np.interp(y_clamped, z_mid_y, z_prof) + 0.008
	spine_target = np.stack([np.zeros(m, "f8"), y_clamped, z_spine], axis=1)

	# 每個環層權重從邊界平滑過渡到主軀幹（Chest/Spine/Hips）
	max_b = int(ring_j.max()) + 1
	dense = np.zeros(max_b, "f8")
	np.add.at(dense, ring_j, ring_w)
	top = np.argsort(-dense)[:4]
	cj = np.zeros(4, dtype=ring_j.dtype)
	cw = np.zeros(4, dtype="f4")
	kt = min(4, len(top))
	cj[:kt] = top[:kt]
	cw[:kt] = dense[top[:kt]]
	cw = cw / cw.sum() if cw.sum() > 0 else np.array([1.0, 0, 0, 0], "f4")

	pos_list = [rp]
	j_list = [ring_j.copy()]
	w_list = [ring_w.copy()]

	for r in range(1, rings):
		frac = 1.0 - r / float(rings)  # 1 -> 0
		# 用平滑橢圓弧過渡到背部中央，形成圓滑的背甲截面
		arch = np.sin(r / float(rings) * np.pi) * 0.012
		pts = spine_target + (rp - spine_target) * frac
		# 中段略往外鼓一點（-Z 為背後），仍保持在披風內側
		pts[:, 2] -= arch * np.cos((y_clamped - (y_min + y_max) * 0.5) / (span * 0.55) * 1.2).clip(0, 1)
		pos_list.append(pts)
		j_list.append(ring_j.copy())
		w_list.append(ring_w.copy())

	# 最後收斂至單一中線中心點，確保開放邊數為 0
	center = spine_target.mean(0)
	center_idx = rings * m
	pos_list.append(center[None, :])
	j_list.append(cj[None, :])
	w_list.append(cw[None, :])

	pos = np.concatenate(pos_list, axis=0)
	joints = np.concatenate(j_list, axis=0)
	weights = np.concatenate(w_list, axis=0)

	# 邊界邊是 a -> b，封蓋第一圈使用 b -> a 保持一致外法線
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
	nrm = weld_normals(pos, tris)
	# 確認背面法線大致朝 -Z（向外）
	if nrm[:, 2].mean() > 0.2:
		nrm = normals(pos, tris)
	uv = np.tile(np.asarray(uv_point, "f4"), (len(pos), 1))
	return pos, nrm, uv, joints, weights, tris


def build_knight_zone_back(full_m, bare_m):
	"""把騎士拆掉披風後的兩個背後切口封成獨立 SkinnedMesh zone_back（穿披風時隱藏，脫下時平滑閉合）"""
	loops = cut_loops(full_m["pos"], full_m["tris"], bare_m["pos"], bare_m["tris"])
	# 取騎士預留的 SPARE_IRON 空白鐵色區（tools/livery/knight.py: (0.485, 0.52)）
	iron_uv = np.array([0.485, 0.52], "f4")
	pos_all, nrm_all, uv_all, j_all, w_all, t_all = [], [], [], [], [], []
	off = 0
	for loop, closed in loops:
		if not closed or len(loop) < 3:
			continue
		rp = bare_m["pos"][loop]
		rj = bare_m["joints"][loop]
		rw = bare_m["weights"][loop]
		pos, nrm, uv, joints, weights, tris = spine_cap_loop(
			rp, rj, rw, iron_uv, rings=5
		)
		pos_all.append(pos)
		nrm_all.append(nrm)
		uv_all.append(uv)
		j_all.append(joints)
		w_all.append(weights)
		t_all.append(tris + off)
		off += len(pos)
	if not pos_all:
		return None
	return (
		np.concatenate(pos_all, 0),
		np.concatenate(nrm_all, 0),
		np.concatenate(uv_all, 0),
		np.concatenate(j_all, 0),
		np.concatenate(w_all, 0),
		np.concatenate(t_all, 0),
	)


def paladin_hammer_mask(mesh):
	"""鎚綁在 HandR；與 FistR 完全分離（0 個混合三角形）"""
	bones, bone_of, tris = mesh["bones"], mesh["bone_of"], mesh["tris"]
	sel = bone_of == bones.index("HandR")
	return sel[tris].all(1)


def mage_rod_mask(mesh):
	"""測桿綁在 HandR；與 FistR 完全分離（0 個混合三角形）"""
	bones, bone_of, tris = mesh["bones"], mesh["bone_of"], mesh["tris"]
	sel = bone_of == bones.index("HandR")
	return sel[tris].all(1)


def prim_of(glb, mesh_index=0, prim_index=0):
	g = glb.json
	prim = g["meshes"][mesh_index]["primitives"][prim_index]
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


def split_paladin():
	pal_path = os.path.join(MODELS, "hero_paladin_crier.glb")
	bare_path = os.path.join(MODELS, "hero_paladin_crier_bare.glb")
	shield_path = os.path.join(MODELS, "wear_crier_shield.glb")
	hammer_path = os.path.join(MODELS, "wear_crier_hammer.glb")

	full_glb = Glb(pal_path)
	full_m = mesh_of(full_glb)
	shield_mask = paladin_shield_mask(full_m)
	hammer_mask = paladin_hammer_mask(full_m)

	bare = clone(pal_path)
	shield = clone(pal_path)
	hammer = clone(pal_path)
	bm, sm, hm = mesh_of(bare), mesh_of(shield), mesh_of(hammer)

	bm["tris"] = bm["tris"][~(shield_mask | hammer_mask)]
	cap_paladin_arm(full_glb, full_m, bm)
	write_mesh(bare, bm, bm["tris"], keep_skin=True)
	compact_glb(bare)
	bare.save(bare_path)

	sm["tris"] = sm["tris"][shield_mask]
	cap_paladin_shield_back(full_glb, full_m, sm)
	write_mesh(shield, sm, sm["tris"], keep_skin=True)
	to_socket_mesh(shield, "HandL")
	pad_unused_textures(shield)
	compact_glb(shield)
	shield.save(shield_path)

	write_mesh(hammer, hm, hm["tris"][hammer_mask], keep_skin=True)
	to_socket_mesh(hammer, "HandR")
	pad_unused_textures(hammer)
	compact_glb(hammer)
	hammer.save(hammer_path)
	print(
		f"聖騎士完成：bare={len(bm['tris'])} 面, crier_shield={len(sm['tris'])} 面, crier_hammer={int(hammer_mask.sum())} 面"
	)


def cap_loops(full_glb, full_m, target_m, inward_vec, bone_hint=None):
	"""把全部封閉切口迴圈用暗色貼圖平滑封起來"""
	loops = cut_loops(full_m["pos"], full_m["tris"], target_m["pos"], target_m["tris"])
	uv_pt = dark_uv_from_bone(full_glb, full_m, bone_hint) if bone_hint else np.array([0.5, 0.5], "f4")
	for loop, closed in loops:
		if not closed or len(loop) < 3:
			continue
		rp = target_m["pos"][loop]
		rj = target_m["joints"][loop]
		rw = target_m["weights"][loop]
		pos, nrm, uv, joints, weights, tris = cap_ring_geometry(
			rp, rj, rw, uv_pt, inward_vec, rings=2, recess=0.001
		)
		append_to_mesh(target_m, pos, nrm, uv, joints, weights, tris)


def split_mage():
	mage_path = os.path.join(MODELS, "hero_mage_timer.glb")
	bare_path = os.path.join(MODELS, "hero_mage_timer_bare.glb")
	rod_path = os.path.join(MODELS, "wear_timer_rod.glb")

	full_glb = Glb(mage_path)
	full_m = mesh_of(full_glb)
	rod_mask = mage_rod_mask(full_m)

	bare = clone(mage_path)
	bm = mesh_of(bare)
	bm["tris"] = bm["tris"][~rod_mask]
	cap_loops(full_glb, full_m, bm, np.array([0.0, 0.002, 0.0], "f8"), "RightLowerArm")
	write_mesh(bare, bm, bm["tris"], keep_skin=True)
	compact_glb(bare)
	bare.save(bare_path)

	rod = clone(mage_path)
	rm = mesh_of(rod)
	write_mesh(rod, rm, rm["tris"][rod_mask], keep_skin=True)
	to_socket_mesh(rod, "HandR")
	pad_unused_textures(rod)
	compact_glb(rod)
	rod.save(rod_path)
	print(f"法師完成：bare={len(bm['tris'])} 面, timer_rod={int(rod_mask.sum())} 面")


def whole_pieces(mesh, bone_name):
	"""網格裡凡是碰到這根骨頭的整塊（位置相同的頂點算相連）。漸變權重的弦要整條一起走，不能從中間切"""
	_, spot = np.unique(mesh["pos"].round(5), axis=0, return_inverse=True)
	spot = spot.reshape(-1)
	tris = spot[mesh["tris"]]
	touches = ((mesh["joints"] == mesh["bones"].index(bone_name)) & (mesh["weights"] > 0)).any(1)
	marked = np.zeros(spot.max() + 1, bool)
	marked[spot[touches]] = True
	while True:
		grown = tris[marked[tris].any(1)]
		if marked[grown].all():
			return marked[tris].any(1)
		marked[grown] = True


def split_archer():
	arc_path = os.path.join(MODELS, "hero_archer_warden.glb")
	bare_path = os.path.join(MODELS, "hero_archer_warden_bare.glb")
	bow_path = os.path.join(MODELS, "wear_warden_bow.glb")

	full_glb = Glb(arc_path)
	p1_full = prim_of(full_glb, 0, 1)
	hl = p1_full["bones"].index("HandL")
	# 只抽離弓身；整條弦與箭留在裸身，拉弦時才不會和弓梢上的兩截分家
	held = (p1_full["bone_of"] == hl)[p1_full["tris"]].sum(1) >= 2
	bow_mask = held & ~whole_pieces(p1_full, "String")

	bare = clone(arc_path)
	p1_bare = prim_of(bare, 0, 1)
	p1_bare["tris"] = p1_bare["tris"][~bow_mask]
	cap_loops(full_glb, p1_full, p1_bare, np.array([0.0, -0.001, 0.0], "f8"))
	write_mesh(bare, p1_bare, p1_bare["tris"], keep_skin=True)
	compact_glb(bare)
	bare.save(bare_path)

	bow = clone(arc_path)
	p1_bow = prim_of(bow, 0, 1)
	bow.json["meshes"][0]["primitives"] = [p1_bow["prim"]]
	write_mesh(bow, p1_bow, p1_bow["tris"][bow_mask], keep_skin=True)
	to_socket_mesh(bow, "HandL")
	pad_unused_textures(bow)
	compact_glb(bow)
	bow.save(bow_path)
	print(
		f"弓手完成：bare prim1={len(p1_bare['tris'])} 面 (String+Arrow), warden_bow={int(bow_mask.sum())} 面"
	)


def split_knight():
	kni_path = os.path.join(MODELS, "hero_knight_courier.glb")
	bare_path = os.path.join(MODELS, "hero_knight_courier_bare.glb")
	blade_path = os.path.join(MODELS, "wear_courier_blade.glb")
	cape_path = os.path.join(MODELS, "wear_courier_cape.glb")

	full_m = mesh_of(Glb(kni_path))
	sword_mask = knight_sword_mask(full_m)
	blade = clone(kni_path)
	blm = mesh_of(blade)
	write_mesh(blade, blm, blm["tris"][sword_mask], keep_skin=True)
	to_socket_mesh(blade, "Weapon")
	pad_unused_textures(blade)
	compact_glb(blade)
	blade.save(blade_path)

	rem = clone(kni_path)
	rm = mesh_of(rem)
	rm["tris"] = rm["tris"][~sword_mask]
	cape_mask = knight_cape_mask(rm)

	cape = clone(kni_path)
	cm = mesh_of(cape)
	write_mesh(cape, cm, rm["tris"][cape_mask], keep_skin=True)
	cape.json.pop("animations", None)
	pad_unused_textures(cape)
	compact_glb(cape)
	cape.save(cape_path)

	bare = clone(kni_path)
	bm = mesh_of(bare)
	bm["tris"] = rm["tris"][~cape_mask]
	zone = build_knight_zone_back(full_m, bm)
	write_mesh(bare, bm, bm["tris"], keep_skin=True)
	if zone is not None:
		add_skinned_mesh(bare, "zone_back", bm["prim"], *zone)
	compact_glb(bare)
	bare.save(bare_path)
	ztris = len(zone[5]) if zone is not None else 0
	print(
		f"騎士完成：bare={len(bm['tris'])}+{ztris}(zone_back) 面, "
		f"blade={int(sword_mask.sum())} 面, cape={int(cape_mask.sum())} 面"
	)


if __name__ == "__main__":
	ALL = {"paladin": split_paladin, "knight": split_knight, "mage": split_mage, "archer": split_archer}
	# -- 後面寫名字就只拆那幾位
	only = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(ALL)
	for name in only:
		ALL[name]()
	check()
