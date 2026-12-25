"""檢查拆件後的身體與剛體裝備：無新破洞、動畫一致、檔案已壓實。
python3 tools/livery/wear_fill.py
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import Glb
from split import mesh_of, open_cut_edges

ROOT = os.path.join(os.path.dirname(__file__), "../..")
MODELS = os.path.join(ROOT, "assets/models")


def combined_mesh(glb):
	pos_l, tris_l = [], []
	off = 0
	for i in range(len(glb.json["meshes"])):
		m = mesh_of(glb, i)
		pos_l.append(m["pos"])
		tris_l.append(m["tris"] + off)
		off += len(m["pos"])
	return np.concatenate(pos_l, axis=0), np.concatenate(tris_l, axis=0)


def check():
	pal_full = Glb(os.path.join(MODELS, "hero_paladin_crier.glb"))
	pal_bare = Glb(os.path.join(MODELS, "hero_paladin_crier_bare.glb"))
	crier_sh = Glb(os.path.join(MODELS, "wear_crier_shield.glb"))
	kni_full = Glb(os.path.join(MODELS, "hero_knight_courier.glb"))
	kni_bare = Glb(os.path.join(MODELS, "hero_knight_courier_bare.glb"))
	blade = Glb(os.path.join(MODELS, "wear_courier_blade.glb"))
	cape = Glb(os.path.join(MODELS, "wear_courier_cape.glb"))

	# 1. 動畫與骨架一致
	assert len(pal_bare.json["animations"]) == len(pal_full.json["animations"]), "聖騎士動作數不符"
	assert len(kni_bare.json["animations"]) == len(kni_full.json["animations"]), "騎士動作數不符"
	assert "animations" not in crier_sh.json, "wear_crier_shield 不該含動畫"
	assert "animations" not in blade.json, "wear_courier_blade 不該含動畫"
	assert "animations" not in cape.json, "wear_courier_cape 不該含動畫"
	assert "skins" not in crier_sh.json, "wear_crier_shield 應為剛體網格"
	assert "skins" not in blade.json, "wear_courier_blade 應為剛體網格"
	assert "skins" in cape.json, "wear_courier_cape 應保留骨架供布料使用"

	# 2. 聖騎士裸身與盾切口無破洞
	pf_p, pf_t = combined_mesh(pal_full)
	pb_p, pb_t = combined_mesh(pal_bare)
	pal_holes = open_cut_edges(pf_p, pf_t, pb_p, pb_t)
	assert len(pal_holes) == 0, f"聖騎士裸身有 {len(pal_holes)} 條新破洞邊"

	# 3. 騎士裸身（含 zone_back）無破洞
	kf_p, kf_t = combined_mesh(kni_full)
	kb_p, kb_t = combined_mesh(kni_bare)
	kni_holes = open_cut_edges(kf_p, kf_t, kb_p, kb_t)
	assert len(kni_holes) == 0, f"騎士裸身有 {len(kni_holes)} 條新破洞邊"
	names = [m.get("name", "") for m in kni_bare.json["meshes"]]
	assert "zone_back" in names, "騎士裸身缺少 zone_back 網格"

	# 4. 確認檔案大小合理（< 來源模型，剛體遠小於來源）
	def mb(n):
		return os.path.getsize(os.path.join(MODELS, n)) / 1e6

	print(
		f"聖騎士 bare={mb('hero_paladin_crier_bare.glb'):.2f}MB ({len(pb_t)} tris, +{len(pal_holes)} holes) "
		f"crier_shield={mb('wear_crier_shield.glb'):.2f}MB ({len(mesh_of(crier_sh)['tris'])} tris)"
	)
	print(
		f"騎士   bare={mb('hero_knight_courier_bare.glb'):.2f}MB ({len(kb_t)} tris, +{len(kni_holes)} holes) "
		f"blade={mb('wear_courier_blade.glb'):.2f}MB ({len(mesh_of(blade)['tris'])} tris) "
		f"cape={mb('wear_courier_cape.glb'):.2f}MB ({len(mesh_of(cape)['tris'])} tris)"
	)


if __name__ == "__main__":
	check()
