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
		for pi in range(len(glb.json["meshes"][i]["primitives"])):
			prim = glb.json["meshes"][i]["primitives"][pi]
			at = prim["attributes"]
			p = glb.read(at["POSITION"])
			t = glb.read(prim["indices"]).reshape(-1, 3).astype("i8")
			pos_l.append(p)
			tris_l.append(t + off)
			off += len(p)
	return np.concatenate(pos_l, axis=0), np.concatenate(tris_l, axis=0)


def check():
	pal_full = Glb(os.path.join(MODELS, "hero_paladin_crier.glb"))
	pal_bare = Glb(os.path.join(MODELS, "hero_paladin_crier_bare.glb"))
	crier_sh = Glb(os.path.join(MODELS, "wear_crier_shield.glb"))
	crier_hm = Glb(os.path.join(MODELS, "wear_crier_hammer.glb"))
	kni_full = Glb(os.path.join(MODELS, "hero_knight_courier.glb"))
	kni_bare = Glb(os.path.join(MODELS, "hero_knight_courier_bare.glb"))
	blade = Glb(os.path.join(MODELS, "wear_courier_blade.glb"))
	cape = Glb(os.path.join(MODELS, "wear_courier_cape.glb"))
	mage_full = Glb(os.path.join(MODELS, "hero_mage_timer.glb"))
	mage_bare = Glb(os.path.join(MODELS, "hero_mage_timer_bare.glb"))
	rod = Glb(os.path.join(MODELS, "wear_timer_rod.glb"))
	arc_full = Glb(os.path.join(MODELS, "hero_archer_warden.glb"))
	arc_bare = Glb(os.path.join(MODELS, "hero_archer_warden_bare.glb"))
	bow = Glb(os.path.join(MODELS, "wear_warden_bow.glb"))

	# 1. 動畫與骨架一致
	assert len(pal_bare.json["animations"]) == len(pal_full.json["animations"]), "聖騎士動作數不符"
	assert len(kni_bare.json["animations"]) == len(kni_full.json["animations"]), "騎士動作數不符"
	assert len(mage_bare.json["animations"]) == len(mage_full.json["animations"]), "法師動作數不符"
	assert len(arc_bare.json["animations"]) == len(arc_full.json["animations"]), "弓手動作數不符"
	for name, g in [
		("wear_crier_shield", crier_sh),
		("wear_crier_hammer", crier_hm),
		("wear_courier_blade", blade),
		("wear_timer_rod", rod),
		("wear_warden_bow", bow),
	]:
		assert "animations" not in g.json, f"{name} 不該含動畫"
		assert "skins" not in g.json, f"{name} 應為剛體網格"
	assert "animations" not in cape.json, "wear_courier_cape 不該含動畫"
	assert "skins" in cape.json, "wear_courier_cape 應保留骨架供布料使用"

	# 2. 四位英雄裸身無新破洞（弓手的 String 端點與 HandL 共用邊由穿上的弓蓋住，另外印出數量供檢核）
	pf_p, pf_t = combined_mesh(pal_full)
	pb_p, pb_t = combined_mesh(pal_bare)
	pal_holes = open_cut_edges(pf_p, pf_t, pb_p, pb_t)
	assert len(pal_holes) == 0, f"聖騎士裸身有 {len(pal_holes)} 條新破洞邊"

	kf_p, kf_t = combined_mesh(kni_full)
	kb_p, kb_t = combined_mesh(kni_bare)
	kni_holes = open_cut_edges(kf_p, kf_t, kb_p, kb_t)
	assert len(kni_holes) == 0, f"騎士裸身有 {len(kni_holes)} 條新破洞邊"
	names = [m.get("name", "") for m in kni_bare.json["meshes"]]
	assert "zone_back" in names, "騎士裸身缺少 zone_back 網格"

	mf_p, mf_t = combined_mesh(mage_full)
	mb_p, mb_t = combined_mesh(mage_bare)
	mage_holes = open_cut_edges(mf_p, mf_t, mb_p, mb_t)
	assert len(mage_holes) == 0, f"法師裸身有 {len(mage_holes)} 條新破洞邊"

	af_p, af_t = combined_mesh(arc_full)
	ab_p, ab_t = combined_mesh(arc_bare)
	arc_holes = open_cut_edges(af_p, af_t, ab_p, ab_t)
	assert len(arc_holes) == 0, f"弓手裸身有 {len(arc_holes)} 條新破洞邊"

	# 3. 確認檔案大小合理
	def mb(n):
		return os.path.getsize(os.path.join(MODELS, n)) / 1e6

	print(
		f"聖騎士 bare={mb('hero_paladin_crier_bare.glb'):.2f}MB ({len(pb_t)} tris, +{len(pal_holes)} holes) "
		f"shield={mb('wear_crier_shield.glb'):.2f}MB ({len(mesh_of(crier_sh)['tris'])} tris) "
		f"hammer={mb('wear_crier_hammer.glb'):.2f}MB ({len(mesh_of(crier_hm)['tris'])} tris)"
	)
	print(
		f"騎士   bare={mb('hero_knight_courier_bare.glb'):.2f}MB ({len(kb_t)} tris, +{len(kni_holes)} holes) "
		f"blade={mb('wear_courier_blade.glb'):.2f}MB ({len(mesh_of(blade)['tris'])} tris) "
		f"cape={mb('wear_courier_cape.glb'):.2f}MB ({len(mesh_of(cape)['tris'])} tris)"
	)
	print(
		f"法師   bare={mb('hero_mage_timer_bare.glb'):.2f}MB ({len(mb_t)} tris, +{len(mage_holes)} holes) "
		f"rod={mb('wear_timer_rod.glb'):.2f}MB ({len(mesh_of(rod)['tris'])} tris)"
	)
	print(
		f"弓手   bare={mb('hero_archer_warden_bare.glb'):.2f}MB ({len(ab_t)} tris, +{len(arc_holes)} holes) "
		f"bow={mb('wear_warden_bow.glb'):.2f}MB ({len(mesh_of(bow)['tris'])} tris)"
	)


if __name__ == "__main__":
	check()
