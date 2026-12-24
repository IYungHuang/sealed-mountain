// 佈景物件：跟著某個魔王出現、不會動也不影響規則的東西（腳下的缺口、旁邊的遺物）。
// 長什麼樣由 SetPiece 的子類別給，掛在 BossLook.setpieces；這裡只管載入與擺放。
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
