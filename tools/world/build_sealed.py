"""第 18～22 層砌死坑道的零件：岩盤地面、左右岩壁與暗坑道、岩體剖面、新砌封牆與破口碎石、撐木、矮牆與人留下的工具刻記。

blender -b -P tools/world/build_sealed.py -- <暫存資料夾> <零件名>      每個零件一次，可同時跑
blender -b -P tools/world/build_sealed.py -- assets/models merge <暫存資料夾>
輸出 sealed.glb。尺寸與 src/rules/arenas/sealed.ts 一致。
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import at, blunt, heap, quad, run
from stonework import TOP, cells, inset, paving, rock, tidy
from timber import Timber

HIGH = 6.2
HALF_PI = math.pi / 2

# 線性 RGB 色票（對應 sRGB：石 #5C5E63、泥 #6B6256、木 #4A3F35、鐵 #3C3F45、石灰白 #A9A294）
COL_WOOD = (0.068, 0.049, 0.036)
COL_WOOD_LIGHT = (0.092, 0.068, 0.049)
COL_MUD = (0.147, 0.122, 0.093)
COL_ROPE = (0.165, 0.138, 0.102)
COL_IRON = (0.045, 0.050, 0.060)
COL_IRON_DARK = (0.028, 0.031, 0.038)
COL_STONE = (0.107, 0.112, 0.126)
COL_LIME = (0.395, 0.361, 0.296)


def join(name, parts):
	bpy.ops.object.select_all(action="DESELECT")
	for ob in parts:
		ob.select_set(True)
	bpy.context.view_layer.objects.active = parts[0]
	bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
	bpy.ops.object.join()
	ob = bpy.context.object
	ob.name = ob.data.name = name
	ob.select_set(False)
	return ob


def ground(name, x0, x1, z0, z1, count, tris):
	"""舊坑道踩平的岩盤：石板大塊、接縫淺"""
	return rock(
		name,
		paving(x0, x1, z0, z1, count, 0.022),
		((x0 + x1) / 2, 0, (z0 + z1) / 2),
		0.08,
		tris,
		0.85,
	)


def stand(name, stones, place, tris, voxel=0.09, rough=1.0):
	"""照地板雕出岩面再立起來"""
	ob = rock(name, stones, (0, 0, 0), voxel, tris, rough)
	ob.data.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, -1, 0, 0), (0, 0, 0, 1))))
	ob.data.flip_normals()
	ob.data.transform(place)
	ob.location = (0, 0, 0)
	blunt(ob)
	ob.data.update()
	return ob


def hewn(wide, high):
	"""舊鑿岩壁：大塊不規則斷面，越往上越略往內傾"""
	out = []
	count = max(6, round(wide * high * 0.72))
	for poly in cells(-wide / 2, wide / 2, 0, high, count):
		up = sum(p.y for p in poly) / len(poly) / max(0.1, high)
		lean = up * up * 0.38 + random.uniform(-0.18, 0.18)
		p = tidy(inset(poly, 0.01))
		if p:
			out.append((p, lean, -0.75))
	return out


#: 左右舊岩壁（各自一件，擋鏡頭時整組淡出）；側洞朝南面留低牆腳與門邊石垛，正面看得到洞內
WALLS = {
	"wallL": [
		(6.6, HIGH, at(-4.55, TOP - 0.12, -5.0, HALF_PI)),
		(3.3, 4.3, at(-6.05, TOP - 0.12, -1.95, 0)),
		(3.9, 4.3, at(-7.55, TOP - 0.12, -0.1, HALF_PI)),
		(0.75, 4.3, at(-4.72, TOP - 0.12, 1.78, math.pi)),
		(2.6, 0.92, at(-6.32, TOP - 0.12, 1.78, math.pi)),
		(11.6, HIGH, at(-4.55, TOP - 0.12, 7.3, HALF_PI)),
	],
	"wallR": [
		(3.5, HIGH, at(4.55, TOP - 0.12, -6.55, -HALF_PI)),
		(3.3, 4.3, at(6.05, TOP - 0.12, -4.95, 0)),
		(3.9, 4.3, at(7.55, TOP - 0.12, -3.1, -HALF_PI)),
		(0.75, 4.3, at(4.72, TOP - 0.12, -1.22, math.pi)),
		(2.6, 0.92, at(6.32, TOP - 0.12, -1.22, math.pi)),
		(14.6, HIGH, at(4.55, TOP - 0.12, 5.8, -HALF_PI)),
	],
}


def cliff(name):
	parts = [
		stand(f"{name}_{i}", hewn(w, h), place, max(700, int(1150 * w * h / HIGH)), 0.11, 1.05)
		for i, (w, h, place) in enumerate(WALLS[name])
	]
	return join(name, parts)


def tunnel():
	"""封牆後方至少 12 公尺深的暗坑道（z -8～-22，淨寬 8.8、淨高 5.95，容得下 7.6×5.6 爬行巨人）"""
	parts = [
		ground("tun_floor", -4.7, 4.7, -22.2, -7.8, 36, 4200),
		stand("tun_L", hewn(14.4, HIGH + 0.3), at(-4.58, TOP - 0.12, -15.0, HALF_PI), 3600, 0.14),
		stand("tun_R", hewn(14.4, HIGH + 0.3), at(4.58, TOP - 0.12, -15.0, -HALF_PI), 3600, 0.14),
		stand("tun_end", hewn(9.8, HIGH + 0.5), at(0, TOP - 0.12, -22.1, 0), 2200, 0.14),
	]
	# 暗坑道頂板岩層，低角度往破口裡看不會漏出背景
	roof_stones = []
	for poly in cells(-5.2, 5.2, -22.3, -7.9, 34):
		p = tidy(inset(poly, 0.015))
		if p:
			low = TOP + 5.92 + random.uniform(-0.14, 0.18)
			roof_stones.append((p, low + 1.25, low))
	parts.append(rock("tun_roof", roof_stones, (0, 0, -15.0), 0.16, 3200, 0.95))
	return join("tunnel", parts)


def cap():
	"""牆頂以外未開鑿的山體岩層剖面：底緣直抵地板以下，側牆淡出時也不會露出懸空黑縫"""
	hollow = (
		(-4.62, 4.62, -8.18, 28.0),
		(-7.62, -4.35, -2.02, 1.82),
		(4.35, 7.62, -5.02, -1.18),
	)
	stones = []
	for poly in cells(-19, 19, -23, 14, 165):
		mid = sum(poly, Vector((0, 0))) / len(poly)
		gap = min(max(x0 - mid.x, mid.x - x1, z0 - mid.y, mid.y - z1) for x0, x1, z0, z1 in hollow)
		if gap < 0.08:
			continue
		wall_rim = min(1.0, gap / 1.5)
		base_y = TOP + 2.6 + wall_rim * (HIGH - 2.7) + min(2.4, gap * 0.25) + random.uniform(-0.22, 0.22)
		lift = max(0.0, -7.5 - mid.y) * 0.42
		over_tunnel = -4.95 < mid.x < 4.95 and mid.y < -7.95
		top_y = max(TOP + 6.9, base_y + lift) if over_tunnel else base_y + lift
		bottom = TOP + 5.95 if over_tunnel else top_y - 4.2
		stones.append((tidy(inset(poly, 0.014)) or poly, top_y, bottom))
	return rock("cap", stones, (0, 0, 0), 0.34, 13000, 1.0)


def ashlar_mesh(name, blocks, tris, seed=0, detail=1):
	"""把一塊塊切石雕出不規則稜線、崩角與灰縫距離；每塊是獨立封閉網格，Color.a 存疊砌序號"""
	rng = random.Random(seed)
	verts, faces, cols = [], [], []
	for item in blocks:
		bx, by, bz, bw, bh, bd, yaw, pitch, roll, tier = item[:10]
		is_mortar = len(item) > 10 and item[10]
		bpy.ops.mesh.primitive_cube_add(size=1)
		cube = bpy.context.object
		if not is_mortar:
			bev = cube.modifiers.new("b", "BEVEL")
			bev.width, bev.segments = 0.065, 2
			sub = cube.modifiers.new("s", "SUBSURF")
			sub.subdivision_type, sub.levels = "SIMPLE", detail
			bpy.ops.object.modifier_apply(modifier="b")
			bpy.ops.object.modifier_apply(modifier="s")

		rot = (
			Matrix.Rotation(yaw, 3, "Z")
			@ Matrix.Rotation(pitch, 3, "X")
			@ Matrix.Rotation(roll, 3, "Y")
		)
		off = Vector((rng.uniform(0, 40), rng.uniform(0, 40), rng.uniform(0, 40)))
		tone = rng.uniform(0.32, 0.88)
		taper_x = 0.0 if is_mortar else rng.uniform(-0.028, 0.028)
		base = len(verts)
		half = Vector((bw * 0.5, bd * 0.5, bh * 0.5))

		for v in cube.data.vertices:
			raw = v.co.copy()
			lp = Vector((raw.x * bw * (1.0 + taper_x * raw.z), raw.y * bd, raw.z * bh))
			if is_mortar:
				wp = rot @ lp + Vector((bx, -bz, by))
				verts.append(wp)
				cols.append((0.65, 0.0, 0.35, tier))
				continue
			ax, ay, az = half.x - abs(raw.x * bw), half.y - abs(raw.y * bd), half.z - abs(raw.z * bh)
			edge2 = sorted((ax, ay, az))
			rim = max(0.0, edge2[0])
			arr = max(0.0, edge2[1])
			corner = max(0.0, edge2[2])
			n1 = noise.noise(lp * 2.4 + off)
			n2 = noise.noise(lp * 6.2 + off * 1.7)
			# 石面大體平整，但稜線與四角有明顯手鑿崩缺與凹凸石縫
			face_warp = n1 * 0.022 + n2 * 0.009
			edge_bite = max(0.0, noise.noise(lp * 4.1 + off * 2.3) + 0.06) * max(0.0, 1.0 - arr / 0.14) * 0.072
			spall = max(0.0, noise.noise(lp * 2.8 + off * 3.1)) * max(0.0, 1.0 - corner / 0.22) * 0.055
			dent = edge_bite + spall
			lp.x += (1 if raw.x > 0 else -1) * (face_warp - dent * 0.85)
			lp.y += (1 if raw.y > 0 else -1) * (face_warp * 0.8 - dent * 0.65)
			lp.z += (1 if raw.z > 0 else -1) * (face_warp * 0.75 - dent * 0.9)

			wp = rot @ lp + Vector((bx, -bz, by))
			verts.append(wp)
			seam = min(1.0, max(0.0, arr) / 0.115)
			depth = min(1.0, max(0.0, (0.085 - rim) * 4.2 + dent * 4.8))
			cols.append((tone, seam, depth, tier))

		faces += [[base + i for i in f.vertices] for f in cube.data.polygons]
		bpy.data.objects.remove(cube)

	me = bpy.data.meshes.new(name)
	me.from_pydata(verts, [], faces)
	ob = bpy.data.objects.new(name, me)
	bpy.context.collection.objects.link(ob)
	col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
	for i, c in enumerate(cols):
		col.data[i].color = c
	me.color_attributes.active_color = col
	bpy.context.view_layer.objects.active = ob
	total = sum(len(f.vertices) - 2 for f in me.polygons)
	if total > tris:
		# 注意：需要逐層升起的牆給足夠 tris 不觸發跨塊熔接，或只輕微減面（DECIMATE COLLAPSE 不跨分離連通塊）
		mod = ob.modifiers.new("d", "DECIMATE")
		mod.ratio = tris / total
		bpy.ops.object.modifier_apply(modifier="d")
	for f in me.polygons:
		f.use_smooth = True
	ob.select_set(False)
	return ob


def wall_courses(x0, x1, y0, high, thick, place_fn, seed=1, chinks=(), hole_fn=None):
	"""排出一面太整齊的議會封牆石塊清單；chinks 為留出漏光窄縫的 (層, 橫向中心)"""
	rng = random.Random(seed)
	blocks = []
	rows = []
	y = 0.0
	while y < high - 0.05:
		ch = min(0.48 + rng.uniform(-0.02, 0.03), high - y)
		if high - (y + ch) < 0.24:
			ch = high - y
		rows.append((y, ch))
		y += ch

	n_rows = max(1, len(rows))
	for r_idx, (ry, ch) in enumerate(rows):
		stagger = (r_idx % 2) * 0.58 + rng.uniform(-0.06, 0.06)
		x = x0 - stagger
		col_blocks = []
		while x < x1 - 0.04:
			w = rng.uniform(0.92, 1.38)
			a, b = max(x0, x), min(x1, x + w)
			x += w
			if b - a < 0.22:
				continue
			# 破口裁切
			spans = [(a, b)]
			if hole_fn:
				hw = hole_fn(ry + ch * 0.5)
				if hw > 0:
					spans = []
					if a < -hw:
						spans.append((a, min(b, -hw + rng.uniform(-0.14, 0.14))))
					if b > hw:
						spans.append((max(a, hw + rng.uniform(-0.14, 0.14)), b))
			for sa, sb in spans:
				if sb - sa < 0.2:
					continue
				mx = (sa + sb) * 0.5
				# 刻意留幾條漏光的細縫
				gap_x = 0.026
				gap_y = 0.02
				for cr, cx in chinks:
					if cr == r_idx and abs(mx - cx) < 0.85:
						gap_x = 0.052
						gap_y = 0.038
				col_blocks.append((sa + gap_x, sb - gap_x, ry + gap_y, ch - gap_y * 2))

		n_cols = max(1, len(col_blocks))
		for c_idx, (sa, sb, by0, bh) in enumerate(col_blocks):
			tier = min(0.99, max(0.01, (r_idx + (c_idx / n_cols) * 0.75) / n_rows))
			mx = (sa + sb) * 0.5
			my = y0 + by0 + bh * 0.5
			off_depth = rng.choice((0.0, 0.0, 0.008, -0.008, 0.014))
			bx, by, bz, yaw, pitch, roll = place_fn(mx, my, off_depth, rng)
			blocks.append((bx, by, bz, sb - sa, bh, thick, yaw, pitch, roll, tier))
		# 低處砌縫內縮灰漿芯層，擋住背後透光，只留高處窄縫漏光
		if not hole_fn and ry < 3.1:
			mt = min(0.99, max(0.01, (r_idx + 0.5) / n_rows))
			bx, by, bz, yaw, pitch, roll = place_fn((x0 + x1) * 0.5, y0 + ry + ch * 0.5, 0.0, rng)
			blocks.append((bx, by, bz, (x1 - x0) - 0.12, ch + 0.02, thick - 0.14, yaw, pitch, roll, mt, True))
	return blocks


def seal_whole():
	"""open 階段北端 z=-8 的完好新砌封牆（南面在 z=-8.0，留窄縫透光）"""
	thick = 0.72
	chinks = ((3, -2.1), (5, 1.4), (7, -0.4), (8, 2.5), (4, 2.9))
	place = lambda mx, my, dz, rng: (mx, my, -8.0 - thick * 0.5 + dz, 0.0, 0.0, 0.0)
	blocks = wall_courses(-4.62, 4.62, TOP - 0.08, 6.15, thick, place, seed=18, chinks=chinks)
	return ashlar_mesh("seal_whole", blocks, 9500, seed=18)


def seal_breach():
	"""breached 階段被從北側推開的封牆：破口淨寬 >= 8.1m、淨高 >= 5.25m"""
	thick = 0.72

	def hole(y):
		# y < 5.32（即離地 TOP 算起 > 5.24m）全部推開超過 8.14m 寬；上方留殘破過樑
		if y < 5.32:
			return 4.08 + 0.1 * math.sin(y * 2.1)
		if y < 5.62:
			return 2.6
		return 0.0

	def place(mx, my, dz, rng):
		# 破口邊緣的殘石被往南（+z）推歪
		edge = max(0.0, 1.0 - max(0.0, abs(mx) - 3.95) / 0.75) if my < TOP + 5.4 else 0.35
		push = edge * rng.uniform(0.08, 0.28)
		yaw = edge * rng.uniform(-0.18, 0.18) * (1 if mx > 0 else -1)
		pitch = edge * rng.uniform(0.04, 0.16)
		return (mx, my, -8.0 - thick * 0.5 + dz + push, yaw, pitch, rng.uniform(-0.06, 0.06) * edge)

	blocks = wall_courses(-4.68, 4.68, TOP - 0.08, 6.15, thick, place, seed=19, hole_fn=hole)
	return ashlar_mesh("seal_breach", blocks, 5500, seed=19)


def seal_rubble():
	"""封牆往玩家這側（+z）倒塌的切石塊與碎石堆，佔住 z -8～-5.05，不越過 -5"""
	rng = random.Random(20)
	blocks = []
	# 倒下來的整塊與半塊切石：北端厚、往南散到 z=-5.12，兩側略高、中央留出巨人爬進來的壓痕凹槽
	for i in range(44):
		u = rng.uniform(-1.0, 1.0)
		x = u * 4.05
		t = rng.random() ** 0.82
		z = -7.95 + t * 2.72
		# 兩側堆高、中間略低，像被龐大身軀推開碾過
		arch = 0.42 + 0.78 * (u * u)
		max_h = (1.0 - t * 0.78) * 1.45 * arch
		bw = rng.uniform(0.62, 1.18)
		bh = rng.uniform(0.36, 0.52)
		bd = rng.uniform(0.48, 0.68)
		# 確保旋轉後的對角南緣也不超過 z = -5.02
		diag = math.hypot(bw, bd, bh) * 0.52
		z = min(z, -5.04 - diag)
		by = TOP + bh * 0.36 + rng.random() ** 1.3 * max_h
		yaw = rng.uniform(0, math.tau)
		pitch = rng.uniform(-0.52, 0.58)
		roll = rng.uniform(-0.45, 0.45)
		blocks.append((x, by, z, bw, bh, bd, yaw, pitch, roll, 1.0))

	ashlar = ashlar_mesh("rubble_blocks", blocks, 6500, seed=20)
	# 夾雜碎裂石塊與灰漿塊
	spots = []
	for _ in range(52):
		u = rng.uniform(-1.0, 1.0)
		t = rng.random()
		s = rng.uniform(0.16, 0.48)
		z = min(-5.06 - s * 0.85, -8.0 + t * 2.82)
		x = u * 4.18
		y = TOP + s * 0.25 + (1.0 - t) * (0.22 + 0.45 * u * u) * rng.random()
		spots.append((x, y, z, s))
	crumbs = heap("rubble_crumbs", spots, 3200)
	return join("seal_rubble", [ashlar, crumbs])


def seal_mid():
	"""sealed 階段在 z=-3 砌起的封牆（南面貼齊 z=-3.0，不佔 mid 可走區）"""
	thick = 0.66
	chinks = ((4, -1.6), (6, 1.8), (8, -0.2))
	place = lambda mx, my, dz, rng: (mx, my, -3.0 - thick * 0.5 + dz, 0.0, 0.0, 0.0)
	blocks = wall_courses(-4.62, 4.62, TOP - 0.08, 5.95, thick, place, seed=21, chinks=chinks)
	return ashlar_mesh("seal_mid", blocks, 14000, seed=21)


def seal_west():
	"""sealed 階段封死左側洞口的牆（東面貼齊 x=-4.4，寬蓋 z -2.0～1.8）"""
	thick = 0.62
	place = lambda mz, my, dx, rng: (-4.4 - thick * 0.5 + dx, my, mz, HALF_PI, 0.0, 0.0)
	blocks = wall_courses(-2.02, 1.82, TOP - 0.08, 4.25, thick, place, seed=22, chinks=((3, 0.1),))
	return ashlar_mesh("seal_west", blocks, 8000, seed=22)


def seal_east():
	"""sealed 階段封死右側洞口的牆（西面貼齊 x=+4.4，寬蓋 z -5.0～-1.2）"""
	thick = 0.62
	place = lambda mz, my, dx, rng: (4.4 + thick * 0.5 + dx, my, mz, -HALF_PI, 0.0, 0.0)
	blocks = wall_courses(-5.02, -1.18, TOP - 0.08, 4.25, thick, place, seed=23, chinks=((3, -3.1),))
	return ashlar_mesh("seal_east", blocks, 8000, seed=23)


def course():
	"""一段新砌的矮牆：寬 2.2、高 1.5、深 0.6，原點在 (0, 0, 0)，底貼 TOP"""
	thick = 0.6
	rng = random.Random(31)
	blocks = []
	# 三層切石共高 1.5m（0.52 + 0.50 + 0.48）
	heights = (0.52, 0.50, 0.48)
	splits = ((-1.1, -0.34, 0.42, 1.1), (-1.1, -0.02, 0.72, 1.1), (-1.1, -0.4, 0.36, 1.1))
	y = TOP - 0.02
	for r_idx, (bh, row_x) in enumerate(zip(heights, splits)):
		for c_idx in range(len(row_x) - 1):
			a, b = row_x[c_idx] + 0.014, row_x[c_idx + 1] - 0.014
			mx = (a + b) * 0.5
			my = y + bh * 0.5
			dz = rng.uniform(-0.008, 0.008)
			tier = (r_idx + c_idx * 0.25) / 3.0
			blocks.append((mx, my, dz, b - a, bh - 0.016, thick, 0.0, 0.0, 0.0, tier))
		blocks.append((0.0, y + bh * 0.5, 0.0, 2.06, bh, thick - 0.13, 0.0, 0.0, 0.0, r_idx / 3.0, True))
		y += bh
	return ashlar_mesh("course", blocks, 5600, seed=31, detail=2)


def course_fallen():
	"""被打碎的新砌矮牆：散落在 2.2×0.6 周圍的斷裂切石與灰漿塊"""
	rng = random.Random(32)
	blocks = []
	presets = (
		(-0.78, 0.14, 0.66, 0.38, 0.52, 0.35, 0.18, -0.22),
		(-0.18, -0.16, 0.72, 0.42, 0.54, -0.42, -0.24, 0.14),
		(0.56, 0.12, 0.68, 0.36, 0.50, 0.62, 0.22, 0.19),
		(0.88, -0.18, 0.52, 0.32, 0.46, -0.85, -0.16, -0.28),
		(-0.46, 0.26, 0.48, 0.28, 0.42, 1.15, 0.38, 0.12),
		(0.18, 0.22, 0.54, 0.30, 0.44, -1.05, 0.31, -0.2),
		(-0.02, -0.02, 0.58, 0.34, 0.46, 0.24, 0.48, 0.32),
	)
	for i, (x, z, bw, bh, bd, yaw, pitch, roll) in enumerate(presets):
		by = TOP + bh * 0.38 + (0.12 if i == 6 else 0.0)
		blocks.append((x, by, z, bw, bh, bd, yaw, pitch, roll, 1.0))
	ashlar = ashlar_mesh("course_bits", blocks, 3400, seed=32, detail=2)
	spots = [
		(rng.uniform(-1.08, 1.08), TOP + rng.uniform(0.05, 0.16), rng.uniform(-0.44, 0.44), rng.uniform(0.12, 0.26))
		for _ in range(14)
	]
	crumbs = heap("course_crumbs", spots, 900)
	return join("course_fallen", [ashlar, crumbs])


class CraftKit(Timber):
	"""在 Timber 上補齊帶材質粗糙度通道（Color.a）的圓柱、旋成體與多面塊，供工具與撐木共用"""

	def __init__(self, name):
		super().__init__(name)
		self.alphas = []

	def _sync_alpha(self, alpha):
		while len(self.alphas) < len(self.cols):
			self.alphas.append(alpha)

	def add_tube(self, points, radius, col, seg=12, rough=0.12, ends=True, alpha=0.25):
		self.tube(points, radius, col, seg=seg, rough=rough, ends=ends)
		self._sync_alpha(alpha)

	def add_plank(self, a, b, up, wide, thick, col, seed=0.0, n=12, alpha=0.25):
		self.plank(a, b, up, wide, thick, col, seed=seed, n=n)
		self._sync_alpha(alpha)

	def add_lash(self, at_p, radius, turns=3, tall=0.09, col=COL_ROPE):
		self.lash(at_p, radius, turns=turns, tall=tall, col=col)
		self._sync_alpha(0.15)

	def lathe(self, center, profile, col, seg=16, rough=0.03, alpha=0.25, axis_up=True):
		"""繞垂直軸旋出桶、罐、鉛錘等器物；profile 為 [(半徑, 高度), ...]"""
		base = len(self.verts)
		rings = len(profile)
		for r_idx, (rad, h) in enumerate(profile):
			r_use = max(0.0015, rad)
			for k in range(seg):
				a = k / seg * math.tau
				nx, ny = math.cos(a), math.sin(a)
				wobble = 1.0 + rough * noise.noise(Vector((nx * 2.5, ny * 2.5, h * 6.0)) + center)
				if axis_up:
					p = center + Vector((nx * r_use * wobble, ny * r_use * wobble, h))
				else:
					p = center + Vector((nx * r_use * wobble, h, ny * r_use * wobble))
				self.verts.append(p)
				shade = 0.82 + 0.28 * noise.noise(p * 8.0)
				self.cols.append([c * shade for c in col])
				self.alphas.append(alpha)
		for r_idx in range(rings - 1):
			for k in range(seg):
				a = base + r_idx * seg + k
				b = base + r_idx * seg + (k + 1) % seg
				self.faces.append((a, b, b + seg, a + seg))
		self.faces.append(tuple(reversed(range(base, base + seg))))
		top_start = base + (rings - 1) * seg
		self.faces.append(tuple(range(top_start, top_start + seg)))

	def build_object(self):
		ob = self.mesh()
		self._sync_alpha(0.25)
		att = ob.data.color_attributes["Color"]
		for i, a in enumerate(self.alphas):
			c = att.data[i].color
			att.data[i].color = (c[0], c[1], c[2], a)
		ob.data.materials.clear()
		return ob


def gp(x, y, z):
	"""遊戲座標 (x, y, z) → Blender 頂點座標 (x, -z, y)"""
	return Vector((x, -z, y))


def brace():
	"""直立撐頂坑木：主柱、壓頂橫木、斜撐、木楔與麻繩鐵箍。局部 -x 朝最近岩壁"""
	kit = CraftKit("brace")
	# 柱腳墊板與木楔
	kit.add_plank(gp(-0.22, TOP + 0.03, -0.22), gp(0.22, TOP + 0.03, 0.22), Vector((1, 1, 0)).normalized(), 0.34, 0.06, COL_WOOD, seed=2.1, n=8)
	# 主立柱（受岩層重壓微微彎曲）
	pts = []
	for i in range(11):
		t = i / 10
		bow = math.sin(t * math.pi) * 0.045
		pts.append(gp(bow, TOP - 0.04 + t * 4.56, bow * 0.4))
	kit.add_tube(pts, lambda t: 0.138 * (1.05 - 0.1 * t), COL_WOOD, seg=13, rough=0.14)
	# 頂部托樑（往 -x 伸向岩壁肩部）與雙木楔
	kit.add_plank(gp(-1.08, TOP + 4.54, 0.0), gp(0.36, TOP + 4.52, 0.0), Vector((0, 1, 0)), 0.28, 0.2, COL_WOOD_LIGHT, seed=5.4, n=10)
	kit.add_plank(gp(-0.22, TOP + 4.68, -0.06), gp(0.18, TOP + 4.66, 0.06), Vector((0, 1, 0)), 0.2, 0.09, COL_WOOD_LIGHT, seed=8.1, n=6)
	# 斜撐木（從主柱中段撐住岩壁側托樑）
	strut = [gp(0.02, TOP + 2.55, 0.0).lerp(gp(-0.88, TOP + 4.44, 0.0), i / 7) for i in range(8)]
	kit.add_tube(strut, 0.095, COL_WOOD, seg=11, rough=0.13)
	# 麻繩綁紮與鍛鐵扒釘
	kit.add_lash(gp(0.03, TOP + 2.62, 0.0), 0.148, turns=4, tall=0.14)
	kit.add_lash(gp(0.01, TOP + 4.32, 0.0), 0.142, turns=3, tall=0.11)
	kit.add_tube([gp(0.13, TOP + 2.85, -0.02), gp(0.13, TOP + 3.18, -0.02)], 0.016, COL_IRON, seg=6, rough=0.04, alpha=0.85)
	return kit.build_object()


def brace_fallen():
	"""斷裂倒下的撐頂坑木：底部劈裂殘樁＋倒地斷柱與散落木楔"""
	kit = CraftKit("brace_fallen")
	kit.add_plank(gp(-0.22, TOP + 0.03, -0.22), gp(0.22, TOP + 0.03, 0.22), Vector((1, 1, 0)).normalized(), 0.34, 0.06, COL_WOOD, seed=2.1, n=8)
	# 底部殘樁與劈裂尖木刺
	kit.add_tube([gp(0, TOP - 0.04, 0), gp(0.02, TOP + 0.48, 0.01), gp(0.04, TOP + 0.68, -0.02)], lambda t: 0.138 * (1.0 - 0.32 * t * t), COL_WOOD, seg=12, rough=0.2)
	for ang, h in ((0.4, 0.82), (2.1, 0.76), (4.0, 0.79)):
		ox, oz = math.cos(ang) * 0.055, math.sin(ang) * 0.055
		kit.add_tube([gp(ox, TOP + 0.42, oz), gp(ox * 1.3, TOP + h, oz * 1.3)], lambda t: 0.048 * (1.0 - 0.82 * t), COL_WOOD_LIGHT, seg=7, rough=0.22)
	# 倒在地面上的上半截主柱與斜撐
	fallen_main = [gp(-0.18, TOP + 0.14, 0.12).lerp(gp(0.62, TOP + 0.13, -1.28), i / 8) for i in range(9)]
	kit.add_tube(fallen_main, lambda t: 0.128 * (0.75 + 0.25 * t), COL_WOOD, seg=12, rough=0.15)
	kit.add_plank(gp(-0.82, TOP + 0.09, -0.32), gp(0.08, TOP + 0.24, -0.68), Vector((0, 0, 1)), 0.25, 0.16, COL_WOOD_LIGHT, seed=6.7, n=9)
	kit.add_lash(gp(0.24, TOP + 0.14, -0.62), 0.138, turns=3, tall=0.11)
	# 散落的木楔
	kit.add_plank(gp(0.32, TOP + 0.04, 0.28), gp(0.54, TOP + 0.04, 0.38), Vector((0, 0, 1)), 0.14, 0.06, COL_WOOD_LIGHT, seed=3.3, n=5)
	return kit.build_object()


def pickaxe():
	"""礦工的鐵鎬：木柄與雙頭鍛鐵鎬頭（一端尖鑿、一端扁刃），原點在底部"""
	kit = CraftKit("pickaxe")
	# 白蠟木鎬柄（高約 0.92m，微帶握把弧度）
	haft = [gp(0.015 * math.sin(i / 8 * math.pi), 0.02 + i / 8 * 0.88, 0.0) for i in range(9)]
	kit.add_tube(haft, lambda t: 0.022 + 0.007 * math.sin(t * 2.6), COL_WOOD_LIGHT, seg=10, rough=0.07)
	# 鐵套箍
	kit.add_tube([gp(0.005, 0.77, 0), gp(0.003, 0.86, 0)], 0.034, COL_IRON_DARK, seg=10, rough=0.04, alpha=0.88)
	# 弧形鍛鐵雙頭鎬刃
	head_pts = []
	for i in range(13):
		u = (i / 12) * 2.0 - 1.0
		x = u * 0.34
		y = 0.825 - (u * u) * 0.075
		head_pts.append(gp(x, y, 0.0))
	kit.add_tube(
		head_pts,
		lambda t: 0.011 + 0.024 * math.sin(t * math.pi) ** 0.7,
		COL_IRON,
		seg=8,
		rough=0.05,
		alpha=0.88,
	)
	return kit.build_object()


def lunchbox():
	"""礦工擺好的暗鐵飯盒與墊底粗麻布：雙層扣蓋鐵飯盒＋木提把，無黃銅"""
	kit = CraftKit("lunchbox")
	# 墊在石地上的折疊灰麻布
	cloth = []
	for r in range(5):
		row = []
		for c in range(6):
			u, v = (c / 5 - 0.5) * 0.38, (r / 4 - 0.5) * 0.28
			h = 0.012 + 0.005 * math.sin(c * 1.4 + r)
			row.append(gp(u, h, v))
		cloth.append(row)
	kit.patch(cloth, lambda r, c, p: [x * (0.85 + 0.15 * ((r + c) % 2)) for x in COL_MUD])
	kit._sync_alpha(0.1)
	kit.patch([row[::-1] for row in cloth], lambda r, c, p: COL_MUD)
	kit._sync_alpha(0.1)
	# 暗鐵飯盒本體與盒蓋
	kit.add_plank(gp(-0.14, 0.09, 0.0), gp(0.14, 0.09, 0.0), Vector((0, 1, 0)), 0.18, 0.14, COL_IRON, seed=1.2, n=8, alpha=0.82)
	kit.add_plank(gp(-0.146, 0.17, 0.0), gp(0.146, 0.17, 0.0), Vector((0, 1, 0)), 0.19, 0.042, COL_IRON_DARK, seed=2.4, n=8, alpha=0.86)
	# 兩側鐵扣與上方木握把提樑
	for sx in (-0.148, 0.148):
		kit.add_tube([gp(sx, 0.07, 0), gp(sx, 0.18, 0)], 0.011, COL_IRON_DARK, seg=6, rough=0.03, alpha=0.9)
	arch = [
		gp(-0.11, 0.19, 0),
		gp(-0.10, 0.255, 0),
		gp(0.0, 0.265, 0),
		gp(0.10, 0.255, 0),
		gp(0.11, 0.19, 0),
	]
	kit.add_tube(arch, 0.008, COL_IRON, seg=6, rough=0.02, alpha=0.88)
	kit.add_tube([gp(-0.055, 0.262, 0), gp(0.055, 0.262, 0)], 0.016, COL_WOOD_LIGHT, seg=8, rough=0.06, alpha=0.25)
	return kit.build_object()


def lime_bucket():
	"""石灰桶：鐵箍木桶、盛半桶石灰膏（#A9A294）與斜插的抹灰木刀"""
	kit = CraftKit("lime_bucket")
	c = gp(0, 0, 0)
	# 木桶外壁、桶口厚度與桶內壁
	bucket_prof = [
		(0.01, 0.015),
		(0.165, 0.015),
		(0.17, 0.04),
		(0.205, 0.38),
		(0.19, 0.385),
		(0.172, 0.23),
		(0.01, 0.23),
	]
	kit.lathe(c, bucket_prof, COL_WOOD, seg=18, rough=0.045, alpha=0.25)
	# 兩道暗鐵桶箍
	for h, r in ((0.09, 0.178), (0.31, 0.201)):
		ring = [gp(math.cos(i / 18 * math.tau) * r, h, math.sin(i / 18 * math.tau) * r) for i in range(19)]
		kit.add_tube(ring, 0.011, COL_IRON_DARK, seg=6, rough=0.03, ends=False, alpha=0.88)
	# 桶裡的濃稠石灰白膏面
	lime_prof = [(0.005, 0.245), (0.10, 0.252), (0.176, 0.24)]
	kit.lathe(c, lime_prof, COL_LIME, seg=16, rough=0.06, alpha=0.04)
	# 桶邊沾到的乾石灰痕與斜插木抹刀
	kit.add_plank(gp(-0.02, 0.19, -0.02), gp(0.13, 0.49, 0.06), Vector((1, 0, 0)), 0.075, 0.022, COL_WOOD_LIGHT, seed=4.2, n=7, alpha=0.22)
	kit.add_plank(gp(-0.03, 0.18, -0.02), gp(0.04, 0.31, 0.015), Vector((1, 0, 0)), 0.08, 0.026, COL_LIME, seed=1.9, n=4, alpha=0.04)
	# 垂在桶側的麻繩提把
	bail = [
		gp(-0.205 * math.cos(t * math.pi), 0.36 - 0.14 * math.sin(t * math.pi), 0.205 * math.sin(t * math.pi) * 0.92)
		for t in (i / 10 for i in range(11))
	]
	kit.add_tube(bail, 0.011, COL_ROPE, seg=6, rough=0.14, alpha=0.15)
	return kit.build_object()


def plumb_line():
	"""線與鉛錘：釘進牆縫的木橫栓、繃直垂線與暗鐵灰錐形鉛錘（長約 1.48m，原點在地面投影）"""
	kit = CraftKit("plumb_line")
	# 上方釘入石縫的木栓與繞線軸（高度 1.48m，往 -z 入牆）
	kit.add_plank(gp(0, 1.48, -0.18), gp(0, 1.48, 0.05), Vector((1, 0, 0)), 0.055, 0.045, COL_WOOD, seed=7.1, n=6)
	kit.add_lash(gp(0, 1.48, 0.0), 0.034, turns=4, tall=0.05)
	# 繃直的細麻線
	kit.add_tube([gp(0, 1.46, 0.0), gp(0, 0.23, 0.0)], 0.0045, COL_LIME, seg=5, rough=0.02, alpha=0.08)
	# 暗鉛灰錐形鉛錘（懸在離地 7 公分處）
	bob_prof = [
		(0.002, 0.07),
		(0.022, 0.125),
		(0.044, 0.185),
		(0.038, 0.215),
		(0.014, 0.228),
		(0.003, 0.235),
	]
	kit.lathe(gp(0, 0, 0), bob_prof, COL_IRON_DARK, seg=14, rough=0.02, alpha=0.82)
	return kit.build_object()


def chisel_marks():
	"""封牆這一側（z=-7.98）人留下的鑿痕與撬痕：被困在裡面的人試過鑿開新砌的石牆"""
	rng = random.Random(41)
	kit = CraftKit("chisel_marks")

	def gouge(x0, y0, x1, y1, w):
		n = 7
		pts = [Vector((x0 + (x1 - x0) * i / (n - 1), y0 + (y1 - y0) * i / (n - 1))) for i in range(n)]
		way = (Vector((x1 - x0, y1 - y0))).normalized()
		perp = Vector((-way.y, way.x))
		rows = []
		for i, q in enumerate(pts):
			taper = math.sin(math.pi * (i + 0.4) / (n + 0.1))
			hw = w * taper * (0.75 + 0.4 * rng.random())
			# 凹槽邊緣帶鑿出的白石粉，槽心深暗
			rows.append([
				gp(q.x - perp.x * hw, q.y - perp.y * hw, -7.985),
				gp(q.x, q.y, -7.994),
				gp(q.x + perp.x * hw, q.y + perp.y * hw, -7.985),
			])
		kit.patch(rows, lambda r, c, p: COL_IRON_DARK if c == 1 else [v * 0.92 for v in COL_LIME])
		kit._sync_alpha(0.08)

	# 胸口到肩高的一叢亂鑿痕與石縫撬痕
	for cx, cy, count in ((-1.15, TOP + 1.18, 9), (0.45, TOP + 1.05, 11), (1.35, TOP + 1.32, 6)):
		for _ in range(count):
			ax = cx + rng.uniform(-0.34, 0.34)
			ay = cy + rng.uniform(-0.26, 0.26)
			ang = rng.uniform(-1.15, 1.15)
			ln = rng.uniform(0.11, 0.26)
			gouge(ax, ay, ax + math.cos(ang) * ln, ay + math.sin(ang) * ln, 0.016)
	return kit.build_object()


def chalk_lines():
	"""量到一半的石灰刻線（#A9A294）：地上與岩壁邊丈量下一道封牆的基準線，畫到一半停住"""
	rng = random.Random(42)
	kit = CraftKit("chalk_lines")

	def ribbon(a, b, normal, w=0.018):
		n = 10
		da = b - a
		across = da.normalized().cross(normal).normalized()
		rows = []
		for i in range(n):
			t = i / (n - 1)
			mid = a.lerp(b, t) + normal * 0.014
			jitter = across * (rng.uniform(-0.003, 0.003))
			hw = w * (0.65 + 0.35 * rng.random()) * (0.45 if i in (0, n - 1) else 1.0)
			rows.append([mid + jitter - across * hw, mid + jitter + across * hw])
		kit.patch(rows, lambda r, c, p: [x * rng.uniform(0.86, 1.04) for x in COL_LIME])
		kit._sync_alpha(0.04)
		kit.patch([row[::-1] for row in rows], lambda r, c, p: COL_LIME)
		kit._sync_alpha(0.04)

	up = Vector((0, 0, 1))
	east_n = Vector((1, 0, 0))
	west_n = Vector((-1, 0, 0))

	# 1. z=-3 地面上量到一半的封牆墨線：從左牆 x=-4.3 畫到 x=+1.15 就斷掉，附每公尺刻度短線
	ribbon(gp(-4.32, TOP, -3.02), gp(1.15, TOP, -3.02), up, 0.019)
	for tx in (-4.0, -3.0, -2.0, -1.0, 0.0, 1.0):
		ribbon(gp(tx, TOP, -3.14), gp(tx, TOP, -2.90), up, 0.014)

	# 2. 左牆邊對應 z=2.4 矮牆位置的基準刻線與半截層高刻度（鉛錘旁邊）
	ribbon(gp(-4.38, TOP, 2.4), gp(-3.15, TOP, 2.4), up, 0.016)
	ribbon(gp(-4.41, TOP + 0.12, 2.4), gp(-4.41, TOP + 1.38, 2.4), east_n, 0.016)
	for h in (0.5, 1.0):
		ribbon(gp(-4.41, TOP + h, 2.28), gp(-4.41, TOP + h, 2.52), east_n, 0.014)

	# 3. 右側洞口（x=4.4, z=-4.8～-1.4）量到一半的封口線
	ribbon(gp(4.38, TOP, -4.75), gp(4.38, TOP, -2.35), up, 0.017)
	ribbon(gp(4.41, TOP + 0.1, -4.72), gp(4.41, TOP + 1.62, -4.72), west_n, 0.015)
	for h in (0.52, 1.04, 1.56):
		ribbon(gp(4.41, TOP + h, -4.82), gp(4.41, TOP + h, -4.60), west_n, 0.013)

	return kit.build_object()


PARTS = {
	"fore": lambda: ground("fore", -4.75, 4.75, 2.38, 8.85, 34, 8500),
	"mid": lambda: ground("mid", -4.75, 4.75, -3.02, 2.42, 30, 8000),
	"back": lambda: ground("back", -4.75, 4.75, -8.25, -2.98, 28, 7200),
	"west": lambda: ground("west", -7.75, -4.35, -2.05, 1.85, 12, 3000),
	"east": lambda: ground("east", 4.35, 7.75, -5.05, -1.15, 12, 3000),
	"wallL": lambda: cliff("wallL"),
	"wallR": lambda: cliff("wallR"),
	"tunnel": tunnel,
	"cap": cap,
	"seal_whole": seal_whole,
	"seal_breach": seal_breach,
	"seal_rubble": seal_rubble,
	"seal_mid": seal_mid,
	"seal_west": seal_west,
	"seal_east": seal_east,
	"brace": brace,
	"brace_fallen": brace_fallen,
	"course": course,
	"course_fallen": course_fallen,
	"pickaxe": pickaxe,
	"lunchbox": lunchbox,
	"lime_bucket": lime_bucket,
	"plumb_line": plumb_line,
	"chisel_marks": chisel_marks,
	"chalk_lines": chalk_lines,
}

run(PARTS, sys.argv[sys.argv.index("--") + 1 :], "sealed.glb")
