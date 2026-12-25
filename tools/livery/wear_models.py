"""門衛的盾（原樣／守門／破門）與騎士第二把雙手劍（橫閂大劍）。
全部採程式化雕刻幾何＋程序烘焙貼圖（color / orm / bump / flare emissive），
無外部素材、無黃銅、無尖刺／角／十字／頭骨／外露齒輪。
PYTHONDONTWRITEBYTECODE=1 /opt/homebrew/bin/blender -b --python-exit-code 1 -P tools/livery/wear_models.py
"""
import json
import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from body import encode
from parts import normals
from steps import noise, rgb, smooth

ROOT = os.path.join(os.path.dirname(__file__), "../..")
MODELS = os.path.join(ROOT, "assets/models")

# 調色板（低飽和 < 35%，無黃銅）
IRON_DARK = rgb("#32353b")
IRON_MID = rgb("#4e5259")
IRON_BRIGHT = rgb("#82878f")
RUST = rgb("#4d382c")
OAK_DARK = rgb("#3a3026")
OAK_MID = rgb("#564636")
HIDE = rgb("#30241b")
STONE = rgb("#5a5c62")
LIME = rgb("#a9a294")


def make_swatch_atlas(size=512, seed=1):
	"""
	建立 2×3 區塊程序貼圖集（color, orm, bump, emissive flare）：
	(0,0) oak      (1,0) iron
	(0,1) hide     (1,1) stone_lime
	(0,2) iron_edg (1,2) flare_seam
	"""
	h = w = size
	yy, xx = np.mgrid[0:h, 0:w].astype("f4") / size
	color = np.zeros((h, w, 3), "f4")
	orm = np.zeros((h, w, 3), "f4")
	orm[..., 0] = 1.0
	bump = np.tile(np.array([0.5, 0.5, 1.0], "f4"), (h, w, 1))
	flare = np.zeros((h, w, 3), "f4")

	def cell(cx, cy):
		x0, x1 = int(cx * w / 2), int((cx + 1) * w / 2)
		y0, y1 = int(cy * h / 3), int((cy + 1) * h / 3)
		return np.s_[y0:y1, x0:x1]

	def grid_coords(sl):
		gy = yy[sl]
		gx = xx[sl]
		# 歸一到區塊內部 0..1
		u = (gx - gx.min()) / max(gx.max() - gx.min(), 1e-6)
		v = (gy - gy.min()) / max(gy.max() - gy.min(), 1e-6)
		return np.stack([u, v, np.zeros_like(u)], axis=-1)

	# ── 橡木 (0,0) ──
	s = cell(0, 0)
	p = grid_coords(s)
	grain = noise(p * [22, 3.5, 1], 1.0, seed + 1) * 0.65 + noise(p * [65, 9, 1], 1.0, seed + 2) * 0.35
	plank_seam = np.abs(((p[..., 0] * 4.0) % 1.0) - 0.5)
	seam = smooth(0.46, 0.5, plank_seam)
	c_oak = OAK_DARK + (OAK_MID - OAK_DARK) * grain[..., None]
	c_oak = c_oak * (1.0 - 0.55 * seam[..., None])
	# 微灰塵與潮斑
	dust = smooth(0.55, 0.85, noise(p * 6.0, 1.0, seed + 3)) * 0.22
	color[s] = c_oak * (1 - dust[..., None]) + STONE * dust[..., None]
	orm[s][..., 1] = np.clip(0.84 + 0.1 * (1 - grain) - 0.05 * dust, 0.65, 0.98)
	orm[s][..., 2] = 0.0
	nx = np.gradient(grain - seam * 0.7, axis=1) * 3.0
	ny = np.gradient(grain - seam * 0.7, axis=0) * 1.2
	bump[s] = np.clip(np.stack([0.5 - nx, 0.5 - ny, np.ones_like(nx)], axis=-1), 0, 1)

	# ── 舊鍛鐵 (1,0) ──
	s = cell(1, 0)
	p = grid_coords(s)
	hammer = noise(p * 11, 1.0, seed + 10) * 0.55 + noise(p * 33, 1.0, seed + 11) * 0.45
	rust_m = smooth(0.58, 0.82, noise(p * 7.5, 1.0, seed + 12)) * 0.55
	c_iron = IRON_DARK + (IRON_MID - IRON_DARK) * hammer[..., None]
	c_iron = c_iron + (RUST - c_iron) * rust_m[..., None]
	color[s] = c_iron
	orm[s][..., 1] = np.clip(0.56 + 0.28 * rust_m + 0.08 * (1 - hammer), 0.38, 0.92)
	orm[s][..., 2] = np.clip(0.68 * (1 - rust_m * 0.65), 0.1, 0.78)
	nx = np.gradient(hammer, axis=1) * 2.2
	ny = np.gradient(hammer, axis=0) * 2.2
	bump[s] = np.clip(np.stack([0.5 - nx, 0.5 - ny, np.ones_like(nx)], axis=-1), 0, 1)

	# ── 深色厚皮 (0,1) ──
	s = cell(0, 1)
	p = grid_coords(s)
	pore = noise(p * 28, 1.0, seed + 20) * 0.5 + noise(p * 7, 1.0, seed + 21) * 0.5
	color[s] = HIDE * (0.78 + 0.44 * pore[..., None])
	orm[s][..., 1] = np.clip(0.76 + 0.18 * (1 - pore), 0.55, 0.96)
	orm[s][..., 2] = 0.0
	nx = np.gradient(pore, axis=1) * 1.4
	ny = np.gradient(pore, axis=0) * 1.4
	bump[s] = np.clip(np.stack([0.5 - nx, 0.5 - ny, np.ones_like(nx)], axis=-1), 0, 1)

	# ── 山石與石灰灰漿 (1,1) ──
	s = cell(1, 1)
	p = grid_coords(s)
	grit = noise(p * 14, 1.0, seed + 30) * 0.6 + noise(p * 38, 1.0, seed + 31) * 0.4
	lime_m = smooth(0.42, 0.72, noise(p * 5.2, 1.0, seed + 32)) * 0.68
	c_st = STONE * (0.82 + 0.3 * grit[..., None])
	color[s] = c_st + (LIME * (0.86 + 0.2 * grit[..., None]) - c_st) * lime_m[..., None]
	orm[s][..., 1] = np.clip(0.9 + 0.08 * lime_m, 0.78, 0.98)
	orm[s][..., 2] = 0.0
	nx = np.gradient(grit, axis=1) * 2.5
	ny = np.gradient(grit, axis=0) * 2.5
	bump[s] = np.clip(np.stack([0.5 - nx, 0.5 - ny, np.ones_like(nx)], axis=-1), 0, 1)

	# ── 磨亮鐵刃 / 撞擊稜 (0,2) ──
	s = cell(0, 2)
	p = grid_coords(s)
	streak = noise(p * [4, 28, 1], 1.0, seed + 40) * 0.5 + noise(p * [18, 80, 1], 1.0, seed + 41) * 0.5
	color[s] = IRON_MID + (IRON_BRIGHT - IRON_MID) * (0.35 + 0.65 * streak[..., None])
	orm[s][..., 1] = np.clip(0.36 + 0.2 * (1 - streak), 0.35, 0.62)
	orm[s][..., 2] = 0.78
	nx = np.gradient(streak, axis=1) * 1.1
	ny = np.gradient(streak, axis=0) * 0.6
	bump[s] = np.clip(np.stack([0.5 - nx, 0.5 - ny, np.ones_like(nx)], axis=-1), 0, 1)

	# ── 拆線 / 血槽發光紋 (1,2) ── 平時為暗鐵刻線，出招才由 emissive 亮起
	s = cell(1, 2)
	p = grid_coords(s)
	fl = noise(p * 12, 1.0, seed + 50)
	color[s] = IRON_DARK * (0.72 + 0.22 * fl[..., None])
	orm[s][..., 1] = 0.44
	orm[s][..., 2] = 0.62
	# r：針腳／紋理亮起，g：內側縫隙較柔和
	flare[s][..., 0] = 0.85
	flare[s][..., 1] = 0.45

	return color, orm, bump, flare


def cell_uv(u, v, cx, cy, pad=0.05):
	"""將 0..1 的 (u, v) 映射到指定貼圖區塊（留邊防 mip 滲色）"""
	u = np.clip(u, 0, 1)
	v = np.clip(v, 0, 1)
	x = (cx + pad + u * (1 - 2 * pad)) / 2.0
	y = (cy + pad + v * (1 - 2 * pad)) / 3.0
	return np.stack([x, y], axis=-1).astype("f4")


class MeshBuilder:
	def __init__(self):
		self.pos = []
		self.nrm = []
		self.uv = []
		self.tris = []
		self.vcount = 0

	def add(self, pos, uv, tris, nrm=None):
		pos = np.asarray(pos, "f8")
		tris = np.asarray(tris, "i8")
		if nrm is None:
			nrm = normals(pos, tris)
		self.pos.append(pos.astype("f4"))
		self.nrm.append(np.asarray(nrm, "f4"))
		self.uv.append(np.asarray(uv, "f4"))
		self.tris.append((tris + self.vcount).astype("u4"))
		self.vcount += len(pos)

	def add_bevel_box(self, center, half, bevel, cx, cy, rot=None):
		"""倒角六面體（非尖銳積木）：每角倒斜，用於鐵箍、補丁板、擋刃耳、皮帶扣"""
		hx, hy, hz = half
		bx, by, bz = min(bevel, hx * 0.45), min(bevel, hy * 0.45), min(bevel, hz * 0.45)
		# 3×2 截面放樣（沿 z 軸：底蓋中心→底內→底外→頂外→頂內→頂蓋中心）
		ring_pts = np.array(
			[
				[-hx, -hy + by],
				[-hx + bx, -hy],
				[hx - bx, -hy],
				[hx, -hy + by],
				[hx, hy - by],
				[hx - bx, hy],
				[-hx + bx, hy],
				[-hx, hy - by],
			],
			"f8",
		)
		in_pts = ring_pts * np.array([(hx - bx) / max(hx, 1e-6), (hy - by) / max(hy, 1e-6)])
		layers = [
			(in_pts, -hz),
			(ring_pts, -hz + bz),
			(ring_pts, hz - bz),
			(in_pts, hz),
		]
		n = len(ring_pts)
		verts = []
		uvs = []
		for pts, z in layers:
			for i, (px, py) in enumerate(pts):
				verts.append([px, py, z])
				uvs.append([i / n, (z + hz) / max(2 * hz, 1e-6)])
		idx_bot = len(verts)
		verts.append([0.0, 0.0, -hz])
		uvs.append([0.5, 0.0])
		idx_top = len(verts)
		verts.append([0.0, 0.0, hz])
		uvs.append([0.5, 1.0])
		tris = []
		for li in range(len(layers) - 1):
			o0, o1 = li * n, (li + 1) * n
			for i in range(n):
				j = (i + 1) % n
				tris.append((o0 + i, o0 + j, o1 + j))
				tris.append((o0 + i, o1 + j, o1 + i))
		top_o = (len(layers) - 1) * n
		for i in range(n):
			j = (i + 1) % n
			tris.append((idx_bot, j, i))
			tris.append((idx_top, top_o + i, top_o + j))
		verts = np.asarray(verts, "f8")
		if rot is not None:
			verts = verts @ np.asarray(rot, "f8").T
		verts = verts + np.asarray(center, "f8")
		uvs = np.asarray(uvs, "f8")
		self.add(verts, cell_uv(uvs[:, 0], uvs[:, 1], cx, cy), tris)

	def add_tube(self, line, radii, sides, cx, cy, cap=True):
		"""沿折線生成閉合管件（握柄、皮帶、鐵環、扒釘）"""
		line = np.asarray(line, "f8")
		radii = np.broadcast_to(np.asarray(radii, "f8"), len(line))
		ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
		verts = []
		uvs = []
		for i, p in enumerate(line):
			d = line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]
			dn = np.linalg.norm(d)
			d = d / dn if dn > 1e-8 else np.array([0, 1, 0])
			ref = np.array([0, 0, 1.0]) if abs(d[2]) < 0.9 else np.array([1.0, 0, 0])
			u = np.cross(d, ref)
			u /= np.linalg.norm(u)
			v = np.cross(d, u)
			for s_i, a in enumerate(ang):
				verts.append(p + (np.cos(a) * u + np.sin(a) * v) * radii[i])
				uvs.append([s_i / sides, i / max(len(line) - 1, 1)])
		tris = []
		for i in range(len(line) - 1):
			o0, o1 = i * sides, (i + 1) * sides
			for s_i in range(sides):
				sj = (s_i + 1) % sides
				tris.append((o0 + s_i, o1 + s_i, o1 + sj))
				tris.append((o0 + s_i, o1 + sj, o0 + sj))
		verts = np.asarray(verts, "f8")
		tris = np.asarray(tris, "i8")
		# 確保法線朝外
		mid = np.repeat(line, sides, axis=0)
		if (normals(verts, tris) * (verts - mid)).sum() < 0:
			tris = tris[:, ::-1]
		if cap:
			i0 = len(verts)
			i1 = i0 + 1
			verts = np.vstack([verts, line[0], line[-1]])
			uvs.extend([[0.5, 0.0], [0.5, 1.0]])
			cap_tris = []
			last = (len(line) - 1) * sides
			for s_i in range(sides):
				sj = (s_i + 1) % sides
				cap_tris.append((i0, sj, s_i))
				cap_tris.append((i1, last + s_i, last + sj))
			tris = np.vstack([tris, np.asarray(cap_tris, "i8")])
		uvs = np.asarray(uvs, "f8")
		self.add(verts, cell_uv(uvs[:, 0], uvs[:, 1], cx, cy), tris)

	def add_rivet(self, pos, normal, radius, height, cx=1, cy=0, sides=8):
		"""半球鉚釘"""
		n = np.asarray(normal, "f8")
		n /= np.linalg.norm(n)
		ref = np.array([0, 0, 1.0]) if abs(n[2]) < 0.9 else np.array([1.0, 0, 0])
		u = np.cross(n, ref)
		u /= np.linalg.norm(u)
		v = np.cross(n, u)
		ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
		verts = []
		uvs = []
		for r, h in [(radius, 0.0), (radius * 0.72, height * 0.72)]:
			for si, a in enumerate(ang):
				verts.append(pos + (np.cos(a) * u + np.sin(a) * v) * r + n * h)
				uvs.append([si / sides, h / max(height, 1e-6)])
		apex = len(verts)
		verts.append(pos + n * height)
		uvs.append([0.5, 1.0])
		base = len(verts)
		verts.append(pos)
		uvs.append([0.5, 0.0])
		tris = []
		for si in range(sides):
			sj = (si + 1) % sides
			tris.append((si, sj, sides + sj))
			tris.append((si, sides + sj, sides + si))
			tris.append((sides + si, sides + sj, apex))
			tris.append((base, sj, si))
		verts = np.asarray(verts, "f8")
		tris = np.asarray(tris, "i8")
		if (normals(verts, tris) * (verts - pos)).sum() < 0:
			tris = tris[:, ::-1]
		uvs = np.asarray(uvs, "f8")
		self.add(verts, cell_uv(uvs[:, 0], uvs[:, 1], cx, cy), tris)

	def save_glb(self, path, name, atlas_seed=1, size=512):
		pos = np.concatenate(self.pos, axis=0)
		nrm = np.concatenate(self.nrm, axis=0)
		uv = np.concatenate(self.uv, axis=0)
		tris = np.concatenate(self.tris, axis=0).reshape(-1, 1)

		color, orm, bump, flare = make_swatch_atlas(size=size, seed=atlas_seed)
		b_col = encode(color, quality=88)
		b_orm = encode(orm, quality=88)
		b_bmp = encode(bump, quality=92)
		b_flr = encode(flare, quality=88)

		chunks = []
		views = []

		def add_view(data):
			pad = (-sum(len(c) for c in chunks)) % 4
			if pad:
				chunks.append(b"\0" * pad)
			off = sum(len(c) for c in chunks)
			chunks.append(data)
			views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data)})
			return len(views) - 1

		v_pos = add_view(pos.tobytes())
		v_nrm = add_view(nrm.tobytes())
		v_uv = add_view(uv.tobytes())
		v_idx = add_view(tris.tobytes())
		v_col = add_view(b_col)
		v_orm = add_view(b_orm)
		v_bmp = add_view(b_bmp)
		v_flr = add_view(b_flr)

		body = b"".join(chunks)
		pad = (-len(body)) % 4
		body += b"\0" * pad

		gltf = {
			"asset": {"version": "2.0", "generator": "sealed-mountain-wear"},
			"scene": 0,
			"scenes": [{"nodes": [0]}],
			"nodes": [{"name": name, "mesh": 0}],
			"meshes": [
				{
					"name": name,
					"primitives": [
						{
							"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
							"indices": 3,
							"material": 0,
						}
					],
				}
			],
			"accessors": [
				{
					"bufferView": v_pos,
					"componentType": 5126,
					"count": len(pos),
					"type": "VEC3",
					"min": pos.min(0).tolist(),
					"max": pos.max(0).tolist(),
				},
				{"bufferView": v_nrm, "componentType": 5126, "count": len(nrm), "type": "VEC3"},
				{"bufferView": v_uv, "componentType": 5126, "count": len(uv), "type": "VEC2"},
				{"bufferView": v_idx, "componentType": 5125, "count": len(tris), "type": "SCALAR"},
			],
			"bufferViews": views,
			"buffers": [{"byteLength": len(body)}],
			"samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
			"images": [
				{"bufferView": v_col, "mimeType": "image/jpeg", "name": name + "_color"},
				{"bufferView": v_orm, "mimeType": "image/jpeg", "name": name + "_orm"},
				{"bufferView": v_bmp, "mimeType": "image/jpeg", "name": name + "_bump"},
				{"bufferView": v_flr, "mimeType": "image/jpeg", "name": name + "_flare"},
			],
			"textures": [
				{"sampler": 0, "source": 0},
				{"sampler": 0, "source": 1},
				{"sampler": 0, "source": 2},
				{"sampler": 0, "source": 3},
			],
			"materials": [
				{
					"name": name + "_mat",
					"pbrMetallicRoughness": {
						"baseColorTexture": {"index": 0},
						"metallicRoughnessTexture": {"index": 1},
						"metallicFactor": 1.0,
						"roughnessFactor": 1.0,
					},
					"normalTexture": {"index": 2, "scale": 1.0},
					"emissiveTexture": {"index": 3},
					"emissiveFactor": [0.0, 0.0, 0.0],
				}
			],
		}
		text = json.dumps(gltf, separators=(",", ":")).encode()
		text += b" " * (-len(text) % 4)
		with open(path, "wb") as f:
			f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(body)))
			f.write(struct.pack("<I4s", len(text), b"JSON") + text)
			f.write(struct.pack("<I4s", len(body), b"BIN\0") + body)
		print(f"寫出 {os.path.basename(path):28s} {os.path.getsize(path)/1e6:.2f}MB  {len(tris)//3:4d} tris")


def add_slab_grid(mb, nx, nz, eval_fn, front_cell, back_cell, rim_cell):
	"""
	建立雙面有厚度的弧形盾板：
	eval_fn(u, v) 回傳 (x, z, y_front, y_back) 其中 u, v in [-1, 1]。
	"""
	front_p = np.zeros((nz, nx, 3), "f8")
	back_p = np.zeros((nz, nx, 3), "f8")
	uvs = np.zeros((nz, nx, 2), "f8")
	us = np.linspace(-1, 1, nx)
	vs = np.linspace(-1, 1, nz)
	for iz, v in enumerate(vs):
		for ix, u in enumerate(us):
			x, z, yf, yb = eval_fn(u, v)
			front_p[iz, ix] = [x, yf, z]
			back_p[iz, ix] = [x, yb, z]
			uvs[iz, ix] = [(u + 1) * 0.5, (v + 1) * 0.5]

	def grid_tris(flip=False):
		t = []
		for iz in range(nz - 1):
			for ix in range(nx - 1):
				a = iz * nx + ix
				b = a + 1
				c = a + nx
				d = c + 1
				if flip:
					t.append((a, c, d))
					t.append((a, d, b))
				else:
					t.append((a, d, c))
					t.append((a, b, d))
		return np.asarray(t, "i8")

	fp = front_p.reshape(-1, 3)
	bp = back_p.reshape(-1, 3)
	ft = grid_tris(False)
	# 確認前面朝 +Y
	if normals(fp, ft)[:, 1].mean() < 0:
		ft = ft[:, ::-1]
	bt = ft[:, ::-1]
	uv_flat = uvs.reshape(-1, 2)
	mb.add(fp, cell_uv(uv_flat[:, 0], uv_flat[:, 1], *front_cell), ft)
	mb.add(bp, cell_uv(uv_flat[:, 0], uv_flat[:, 1], *back_cell), bt)

	# 封閉四邊厚度側面
	perim_f = []
	perim_b = []
	for ix in range(nx):
		perim_f.append(front_p[0, ix])
		perim_b.append(back_p[0, ix])
	for iz in range(1, nz):
		perim_f.append(front_p[iz, nx - 1])
		perim_b.append(back_p[iz, nx - 1])
	for ix in range(nx - 2, -1, -1):
		perim_f.append(front_p[nz - 1, ix])
		perim_b.append(back_p[nz - 1, ix])
	for iz in range(nz - 2, 0, -1):
		perim_f.append(front_p[iz, 0])
		perim_b.append(back_p[iz, 0])
	pf = np.asarray(perim_f, "f8")
	pb = np.asarray(perim_b, "f8")
	m = len(pf)
	verts = np.vstack([pf, pb])
	rim_t = []
	for i in range(m):
		j = (i + 1) % m
		rim_t.append((i, m + i, m + j))
		rim_t.append((i, m + j, j))
	rim_t = np.asarray(rim_t, "i8")
	# 側邊法線朝外
	mid = verts.mean(0)
	if (normals(verts, rim_t) * (verts - mid)).sum() < 0:
		rim_t = rim_t[:, ::-1]
	rim_uv = np.zeros((len(verts), 2), "f8")
	rim_uv[:m, 0] = np.linspace(0, 1, m)
	rim_uv[m:, 0] = np.linspace(0, 1, m)
	rim_uv[m:, 1] = 1.0
	mb.add(verts, cell_uv(rim_uv[:, 0], rim_uv[:, 1], *rim_cell), rim_t)


def add_rear_straps(mb, grip_y=-0.025, z_off=0.0, wide=0.14):
	"""聖騎士左手前臂扣帶與鐵握環（對準 HandL 空間 wristL=[-0.106, -0.06, 0.089]）"""
	for dz in (0.095 + z_off, -0.105 + z_off):
		pts = np.array(
			[
				[-wide * 0.55, grip_y, dz],
				[-0.105, grip_y - 0.052, dz],
				[-0.025, grip_y - 0.048, dz],
				[wide * 0.45, grip_y, dz],
			],
			"f8",
		)
		mb.add_tube(pts, 0.012, 8, 0, 1, cap=True)
	# 中央木握把墊塊
	mb.add_bevel_box([0.0, grip_y - 0.008, z_off], [0.055, 0.014, 0.145], 0.005, 0, 0)


def build_gate_shield_base():
	"""門衛的盾 — 原樣：圓弧厚橡木門盾＋鍛鐵包邊＋圓盾臍＋下緣石灰斑。俯視呈中等圓弧＋圓臍"""
	mb = MeshBuilder()

	def eval_dome(u, v):
		# 圓盤映射（squircle 帶一點盾牌的厚重感）
		r2 = u * u + v * v
		angle = np.arctan2(v, u)
		rr = min(1.0, max(abs(u), abs(v)))
		# 保留平滑圓弧剪影
		cx = np.cos(angle) * rr * 0.34
		cz = np.sin(angle) * rr * 0.39 - 0.03
		d = np.hypot(cx / 0.34, (cz + 0.03) / 0.39)
		arch = (1.0 - np.clip(d, 0, 1) ** 2) * 0.068
		thick = 0.034
		return cx, cz, 0.02 + arch, 0.02 + arch - thick

	add_slab_grid(mb, 15, 17, eval_dome, front_cell=(0, 0), back_cell=(0, 0), rim_cell=(1, 0))

	# 鍛鐵包邊圈（沿橢圓外緣）
	n = 28
	ang = np.linspace(0, 2 * np.pi, n + 1)
	rim_pts = np.stack([np.cos(ang) * 0.34, np.full_like(ang, 0.005), np.sin(ang) * 0.39 - 0.03], axis=-1)
	mb.add_tube(rim_pts, 0.02, 8, 1, 0, cap=False)
	for i in range(0, n, 2):
		p = rim_pts[i]
		nrm = np.array([p[0] * 0.3, 0.9, (p[2] + 0.03) * 0.3])
		mb.add_rivet(p + nrm * 0.014, nrm, 0.011, 0.008, 1, 0, sides=6)

	# 橫向鍛鐵門栓帶
	for z_b in (-0.18, 0.14):
		mb.add_bevel_box([0.0, 0.072, z_b], [0.275, 0.011, 0.026], 0.004, 1, 0)
		for x_r in (-0.21, 0.21):
			mb.add_rivet([x_r, 0.082, z_b], [0, 1, 0], 0.011, 0.009, 1, 0, sides=6)

	# 中央圓形盾臍（umbo）＋山門橫印（flare seam）
	boss_line = np.array([[0.0, 0.068, -0.03], [0.0, 0.115, -0.03], [0.0, 0.132, -0.03]])
	mb.add_tube(boss_line, [0.108, 0.082, 0.042], 14, 1, 0, cap=True)
	# 下緣沾附山石與石灰痕（貼合圓盾曲面，不浮空）
	def eval_base_lime(u, v):
		# u in [-0.55, 0.55], v mapped to [-0.96, -0.68]
		uu = u * 0.58
		vv = -0.82 + v * 0.14
		cx, cz, yf, _ = eval_dome(uu, vv)
		lumpy = 0.008 + 0.011 * float(noise([[cx * 9, cz * 9, 0.2]], 1.0, 17)[0])
		return cx, cz, yf + lumpy, yf - 0.004

	add_slab_grid(mb, 9, 4, eval_base_lime, front_cell=(1, 1), back_cell=(1, 1), rim_cell=(1, 1))
	# 拆線／出招發光細印（微嵌進盾面，平時樸素）
	mb.add_bevel_box([0.0, 0.088, 0.06], [0.082, 0.002, 0.007], 0.001, 1, 2)

	add_rear_straps(mb, grip_y=-0.02, z_off=0.0, wide=0.22)
	mb.save_glb(os.path.join(MODELS, "wear_gate_shield.glb"), "wear_gate_shield", atlas_seed=11)


def build_gate_shield_keep():
	"""門衛的盾 — 守門（keep）：加寬加厚的折面長盾（\═════/），多塊補丁鐵板與厚灰漿。俯視明顯寬厚平直"""
	mb = MeshBuilder()

	def eval_mantlet(u, v):
		x = u * 0.44
		# 下緣平直紮地，上緣微微拱起
		top = 0.39 - 0.055 * (u ** 4)
		bot = -0.42
		z = bot + (v + 1) * 0.5 * (top - bot)
		# 三折堡壘面：中段厚平、兩翼斜收包護身體
		wing = max(0.0, abs(u) - 0.42) / 0.58
		y_front = 0.115 - 0.145 * (wing ** 1.15)
		thick = 0.062 + 0.016 * (1 - wing)
		return x, z, y_front, y_front - thick

	add_slab_grid(mb, 17, 15, eval_mantlet, front_cell=(0, 0), back_cell=(0, 0), rim_cell=(1, 0))

	# 厚重鍛鐵護框（上、下，兩翼改沿折面邊緣放樣管件，100% 貼合木翼無懸空）
	mb.add_bevel_box([0.0, 0.112, -0.415], [0.435, 0.036, 0.026], 0.008, 1, 1)
	mb.add_bevel_box([0.0, 0.106, 0.382], [0.39, 0.03, 0.022], 0.007, 1, 0)
	for sx in (-1, 1):
		wing_pts = []
		for vv in np.linspace(-0.98, 0.96, 9):
			wx, wz, yf, yb = eval_mantlet(sx * 0.98, vv)
			wing_pts.append([wx, (yf + yb) * 0.5, wz])
		mb.add_tube(wing_pts, 0.028, 8, 1, 0, cap=True)

	# 兩道重型橫向門閂鐵帶＋厚木楔補強
	for zb in (-0.21, 0.16):
		mb.add_bevel_box([0.0, 0.125, zb], [0.31, 0.018, 0.036], 0.006, 1, 0)
		for xr in (-0.24, -0.1, 0.1, 0.24):
			mb.add_rivet([xr, 0.142, zb], [0, 1, 0], 0.012, 0.009, 1, 0, sides=6)

	# 4 塊不對稱疊補的鍛鐵修補板（守門補過很多次）
	patches = [
		([-0.14, 0.128, -0.04], [0.11, 0.013, 0.08], 0.08),
		([0.16, 0.128, 0.06], [0.095, 0.012, 0.072], -0.12),
		([0.06, 0.132, -0.24], [0.125, 0.014, 0.065], 0.04),
		([-0.19, 0.12, 0.21], [0.085, 0.012, 0.058], -0.16),
	]
	for (px, py, pz), half, ang in patches:
		c, s = np.cos(ang), np.sin(ang)
		rot = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
		mb.add_bevel_box([px, py, pz], half, 0.005, 1, 0, rot=rot)
		for sx in (-0.72, 0.72):
			for sz in (-0.65, 0.65):
				rp = np.array([px, py + half[1], pz]) + rot @ np.array([sx * half[0], 0, sz * half[2]])
				mb.add_rivet(rp, [0, 1, 0], 0.0085, 0.007, 1, 0, sides=6)

	# 下半部貼合折面的石灰灰漿裙邊與守門橫印（flare 嵌入中央不懸浮）
	def eval_keep_lime(u, v):
		vv = -0.84 + v * 0.14
		cx, cz, yf, _ = eval_mantlet(u * 0.88, vv)
		lumpy = 0.007 + 0.010 * float(noise([[cx * 8, cz * 8, 0.5]], 1.0, 29)[0])
		return cx, cz, yf + lumpy, yf - 0.005

	add_slab_grid(mb, 11, 4, eval_keep_lime, front_cell=(1, 1), back_cell=(1, 1), rim_cell=(1, 1))
	mb.add_bevel_box([0.0, 0.124, 0.05], [0.125, 0.002, 0.008], 0.001, 1, 2)

	add_rear_straps(mb, grip_y=-0.015, z_off=0.0, wide=0.28)
	mb.save_glb(os.path.join(MODELS, "wear_gate_shield_keep.glb"), "wear_gate_shield_keep", atlas_seed=23)


def build_gate_shield_break():
	r"""門衛的盾 — 破門（break）：窄而前衝的不對稱 V 楔撞角（\_/\），裂縫鐵扒釘、缺角與捲邊"""
	mb = MeshBuilder()

	def eval_wedge(u, v):
		# 不對稱：右側撞缺一角往內收，左側往外捲，整體窄於守門與原樣
		half_w = 0.285
		x = u * half_w
		# 右下缺角
		chip = smooth(0.25, 0.98, u) * smooth(-0.15, -0.95, v)
		x -= chip * 0.09
		# 左緣撞捲往後彎
		curl = smooth(-0.45, -1.0, u) * 0.065
		top = 0.37 - 0.11 * (abs(u) ** 1.6)
		bot = -0.38 + 0.16 * (abs(u) ** 1.3) + chip * 0.11
		z = bot + (v + 1) * 0.5 * (top - bot)
		# V 楔前衝撞角（鈍稜非尖刺），中線略偏右
		ridge = abs(u - 0.08)
		prow = 0.22 - 0.23 * (ridge ** 0.92) - curl
		# 中線垂直裂溝
		cleft = np.exp(-(((u + 0.14) / 0.075) ** 2)) * 0.032
		y_front = prow - cleft
		thick = 0.044 + 0.018 * (1 - min(1.0, ridge))
		return x, z, y_front, y_front - thick

	add_slab_grid(mb, 17, 15, eval_wedge, front_cell=(0, 0), back_cell=(0, 0), rim_cell=(1, 0))

	# 前衝撞角中央鍛鐵衝脊（收進上下緣內側，避免頂端破面閃爍）
	spine = np.array(
		[
			[0.023, 0.155, -0.30],
			[0.023, 0.228, -0.15],
			[0.023, 0.238, 0.04],
			[0.023, 0.215, 0.21],
			[0.023, 0.155, 0.30],
		],
		"f8",
	)
	mb.add_tube(spine, [0.012, 0.032, 0.034, 0.028, 0.010], 8, 0, 2, cap=True)

	# 跨越裂溝的 4 根鍛鐵扒釘（cramp-staples）
	for zs in (-0.21, -0.06, 0.09, 0.22):
		pts = np.array(
			[
				[-0.088, 0.145, zs],
				[-0.088, 0.195, zs],
				[0.015, 0.215, zs],
				[0.015, 0.165, zs],
			],
			"f8",
		)
		mb.add_tube(pts, 0.011, 6, 1, 0, cap=True)

	# 左翼向後撞捲的變形鐵護邊
	bent_rim = np.array(
		[
			[-0.27, -0.02, -0.22],
			[-0.295, -0.065, -0.02],
			[-0.275, -0.055, 0.16],
			[-0.21, 0.025, 0.31],
		],
		"f8",
	)
	mb.add_tube(bent_rim, 0.018, 7, 1, 0, cap=True)
	# 右上貼合斜面的鍛鐵補板（改用暗鍛鐵，不突出）
	bx, bz, byf, _ = eval_wedge(0.58, 0.42)
	b_rot = np.array([[np.cos(-0.62), np.sin(-0.62), 0], [-np.sin(-0.62), np.cos(-0.62), 0], [0, 0, 1]])
	mb.add_bevel_box([bx, byf - 0.002, bz], [0.068, 0.01, 0.072], 0.004, 1, 0, rot=b_rot)
	# 裂縫微弱出招亮紋（嵌入裂溝底）
	mb.add_bevel_box([-0.036, 0.156, 0.02], [0.006, 0.003, 0.19], 0.001, 1, 2)

	add_rear_straps(mb, grip_y=-0.018, z_off=0.0, wide=0.20)
	mb.save_glb(os.path.join(MODELS, "wear_gate_shield_break.glb"), "wear_gate_shield_break", atlas_seed=37)


def build_knight_greatsword():
	"""
	騎士第二把雙手劍「橫閂大劍」：
	原點在護手下方握柄中段；+Y 朝劍尖（tip=[0, 1.48, 0]）。
	grip=[0, -0.04, 0]，比原信使雙手劍（1.2285 m）更長（1.52 m）、寬刃、重橫閂護手與纏皮劍根。
	"""
	mb = MeshBuilder()

	# 1. 八角重劍首（pommel，y = -0.26..-0.19）
	pommel_line = np.array([[0, -0.265, 0], [0, -0.23, 0], [0, -0.195, 0]], "f8")
	mb.add_tube(pommel_line, [0.028, 0.056, 0.032], 8, 1, 0, cap=True)

	# 2. 纏皮長雙手握柄（y = -0.195..+0.21，覆蓋兩隻鐵手套 grip [-0.09, +0.09]）
	hilt_y = np.linspace(-0.195, 0.215, 16)
	hilt_r = 0.0265 + 0.003 * np.sin((hilt_y + 0.195) * 95)
	hilt_line = np.stack([np.zeros_like(hilt_y), hilt_y, np.zeros_like(hilt_y)], axis=-1)
	mb.add_tube(hilt_line, hilt_r, 12, 0, 1, cap=False)
	# 握柄中央鐵箍環
	mb.add_tube([[0, 0.0, 0], [0, 0.024, 0]], [0.031, 0.031], 10, 1, 0, cap=True)

	# 3. 橫閂重護手（y = 0.22，寬 0.39 m，兩端鍛鐵楔形鈍頭與橫閂統一材質）
	mb.add_bevel_box([0.0, 0.228, 0.0], [0.195, 0.024, 0.036], 0.008, 1, 0)
	for sx in (-1, 1):
		mb.add_bevel_box([sx * 0.205, 0.232, 0.0], [0.026, 0.034, 0.042], 0.009, 1, 0)
	# 中央護雨板（rain guard）
	mb.add_bevel_box([0.0, 0.268, 0.0], [0.088, 0.026, 0.032], 0.006, 1, 0)

	# 4. 纏皮劍根（ricasso，y = 0.27..0.41）與兩枚鈍形擋刃耳
	ric_line = np.array([[0, 0.27, 0], [0, 0.41, 0]], "f8")
	mb.add_tube(ric_line, [0.046, 0.043], 10, 0, 1, cap=False)
	for sx in (-1, 1):
		mb.add_bevel_box([sx * 0.086, 0.415, 0.0], [0.036, 0.017, 0.019], 0.005, 1, 0)

	# 5. 寬身帶血槽鍛鐵劍身（y = 0.41..1.48，寬 0.148 m → 重鑿形劍尖）
	stations = [
		(0.41, 0.074, 0.022),
		(0.62, 0.071, 0.021),
		(0.88, 0.066, 0.019),
		(1.14, 0.061, 0.017),
		(1.34, 0.053, 0.014),
		(1.43, 0.031, 0.010),
		(1.48, 0.004, 0.004),
	]
	# 8 點菱形帶雙側淺血槽截面
	verts = []
	uvs = []
	n_prof = 8
	for yi, (yy, hw, ht) in enumerate(stations):
		# 略做寬刃收束與血槽內凹
		f = ht * 0.62
		prof = [
			(-hw, 0.0),
			(-hw * 0.42, ht),
			(0.0, f),
			(hw * 0.42, ht),
			(hw, 0.0),
			(hw * 0.42, -ht),
			(0.0, -f),
			(-hw * 0.42, -ht),
		]
		for pi, (px, pz) in enumerate(prof):
			verts.append([px, yy, pz])
			uvs.append([pi / n_prof, (yy - 0.41) / 1.07])
	tris = []
	for yi in range(len(stations) - 1):
		o0, o1 = yi * n_prof, (yi + 1) * n_prof
		for pi in range(n_prof):
			pj = (pi + 1) % n_prof
			tris.append((o0 + pi, o1 + pi, o1 + pj))
			tris.append((o0 + pi, o1 + pj, o0 + pj))
	verts = np.asarray(verts, "f8")
	tris = np.asarray(tris, "i8")
	mid = np.array([0.0, 0.9, 0.0])
	# 驗證法線朝外
	ref_p = verts.copy()
	ref_p[:, 1] = mid[1]
	if (normals(verts, tris) * (verts - mid)).sum() < 0:
		tris = tris[:, ::-1]
	uvs = np.asarray(uvs, "f8")
	mb.add(verts, cell_uv(uvs[:, 0], uvs[:, 1], 0, 2), tris)

	# 雙側血槽內的發光細線（出招亮起，平時為暗鐵）
	for sz in (-1, 1):
		mb.add_bevel_box([0.0, 0.78, sz * 0.013], [0.008, 0.32, 0.003], 0.001, 1, 2)

	mb.save_glb(os.path.join(MODELS, "wear_knight_greatsword.glb"), "wear_knight_greatsword", atlas_seed=53)


if __name__ == "__main__":
	build_gate_shield_base()
	build_gate_shield_keep()
	build_gate_shield_break()
	build_knight_greatsword()
