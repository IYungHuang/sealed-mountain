const missing = (name) => {
	throw new Error(`Piece.${name} 要由子類別實作`)
}

/** 布景的一件：產生模型、登記高度、說明何時淡出 */
export class Piece {
	id = ''
	fade = 'never'
	/** 載入模型的零件在鋪完、蓋過高度圖之後才擺 */
	later = false
	build(_kit) {
		missing('build')
	}
	stamp(_kit) {}
	on(_event) {}
	/** 每幀（毫秒）：會動的零件才需要。scene：terrain.update 收到的那一包 */
	step(_dv, _scene) {}
}

/** 面：這塊地鋪什麼 */
export class DeckSkin extends Piece {}

/** 邊：路緣、落差、破口 */
export class DeckEdge extends Piece {}
