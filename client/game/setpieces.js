// 佈景物件：某一場遭遇戰才有、不會動也不影響規則的東西（魔王腳下的缺口、旁邊的遺物）。
// 每一種是 SetPiece 的子類別，登記在 views.js 的 setpieces；座標照那個場地寫。
export class SetPiece {
	/** assets/models 下的檔名 */
	model = ''
	at = [0, 0, 0]
	/** 弧度，YXZ */
	turn = [0, 0, 0]
	scale = 1
	/** 換材質的設定，見 gfx/ink.js；null 是用石橋的石材（模型要有石橋那種頂點色） */
	ink = null
	/** 取代場上哪幾塊（物件名稱），載入後才藏，載不到就維持原樣 */
	replaces = []
}

/** env：{ parent, load(檔名), stone, ink(物件, 設定) } */
export async function place(env, piece) {
	const res = await env.load(piece.model)
	if (!res || !res.scene) return null
	const o = res.scene
	if (piece.ink) env.ink(o, piece.ink)
	o.traverse((m) => {
		if (!m.isMesh) return
		if (!piece.ink) m.material = env.stone
		m.castShadow = m.receiveShadow = true
	})
	o.position.set(...piece.at)
	o.rotation.set(...piece.turn, 'YXZ')
	o.scale.setScalar(piece.scale)
	for (const name of piece.replaces) {
		const old = env.parent.getObjectByName(name)
		if (old) old.visible = false
	}
	env.parent.add(o)
	return o
}

/** 橋的最後一排石板被他壓穿，翹起的石板跟他長在一起 */
export class Breach extends SetPiece {
	model = 'breach.glb'
	replaces = ['slab_0_0', 'slab_1_0', 'slab_2_0']
}

/** 他頂門之前自己摘下來的王冠，斜放在橋邊的石墩上 */
export class LaidCrown extends SetPiece {
	model = 'crown.glb'
	at = [2.78, 1.0, -3.55]
	turn = [0.2, 0.5, -0.16]
	scale = 0.62
	ink = { rim: 1.8, brush: 3, metal: 0.35 }
}
