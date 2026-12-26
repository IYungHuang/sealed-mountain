import { flutter, Frayed, Stitched, Streaked } from './hung.js'
import * as THREE from 'three/webgpu'
import { materialColor, vec3, vertexColor } from 'three/tsl'
import {
	InkMaterial,
	earthMaterial,
	inkModel,
	rubbleMaterial,
	splitStoneMaterial,
	stoneMaterial,
	timberMaterial,
	weather,
	wroughtMaterial,
} from '../ink.js'
import {
	Bleached,
	Chips,
	Cracks,
	Mildew,
	Mottle,
	Pits,
	Runs,
	Rust,
	Seepage,
	Settle,
	Stained,
	Threadbare,
	Weathered,
	Yellowed,
} from './aging.js'
import { grainwise } from './plank.js'
import { Grain, Skin } from './skins.js'
import { Painted } from './source.js'

const missing = (name) => {
	throw new Error(`Matter.${name} 要由子類別實作`)
}

/** 一種材料：底色、粗糙度、起伏。零件只說名字，不自己填參數 */
export class Matter {
	id = ''
	source = new Painted()
	ink = {}
	/** 放久了會怎麼老，照順序疊上去；見 aging.js */
	aged = []
	/** 把模型換成這種材料 */
	paint(_root) {
		missing('paint')
	}
}

/** 石板地：沒有貼圖，顏色用算的，並吃地上的元素 */
export class Flagstone extends Matter {
	id = 'flagstone'
	ink = { brush: 1.6, rim: 0.8 }
	/** 這座山的石頭偏什麼顏色（倍率） */
	tone = [1, 1, 1]
	/** 哪裡被踩亮、哪裡一直濕：{ wears, box }，見 worn.js */
	worn = null
	aged = [
		new Skin({ size: 2.2, bold: 0.62, deep: 0.55 }),
		new Mottle(),
		new Pits(),
		new Cracks(),
		new Chips({ power: 0.55 }),
		new Seepage(),
		new Settle(),
	]
	ground(seen) {
		return stoneMaterial(seen, false, this.tone, this.worn, this.aged)
	}
	/** 同一種石頭剛裂開的樣子 */
	split(seen) {
		return splitStoneMaterial(seen, this.tone, [
			new Skin({ size: 5, bold: 0.7, deep: 0.7 }),
			new Mottle({ power: 0.6 }),
		])
	}
	paint(root) {
		return root
	}
}

/** 砌起來的牆與柱：跟石板同一種石頭，但不吃地上的元素 */
export class Masonry extends Flagstone {
	id = 'masonry'
	aged = [
		new Skin({ size: 2.4, bold: 0.5, deep: 0.5 }),
		new Mottle(),
		new Pits(),
		new Cracks({ size: 1.1 }),
		new Chips(),
		new Runs(),
		new Settle(),
	]
	ground(seen) {
		return stoneMaterial(seen, true, this.tone, null, this.aged)
	}
}

/** 貼圖模型：參數只在這裡寫一次 */
export class InkMatter extends Matter {
	paint(root) {
		return inkModel(root, { ...this.ink, aged: this.aged })
	}
}

export class Rock extends InkMatter {
	id = 'rock'
	aged = [
		new Skin({ file: 'rock', size: 2.6, bold: 0.5, deep: 0.5 }),
		new Mottle({ power: 0.7 }),
		new Cracks({ size: 1.1 }),
		new Runs({ power: 0.8 }),
	]
}

export class Timber extends InkMatter {
	id = 'timber'
	aged = [
		new Grain({ size: 1.2, bold: 0.75, deep: 0.6 }),
		new Mottle({ power: 0.7 }),
		new Weathered({ power: 0.6 }),
	]
	/** 搬得動的木器 */
	laid = [
		new Grain({ size: 1, bold: 0.75, deep: 0.6 }),
		new Mottle({ power: 0.8 }),
		new Weathered({ power: 0.5 }),
	]
	paint(root) {
		return grainwise(inkModel(root, { ...this.ink, aged: this.laid }))
	}
	ground(seen) {
		const m = timberMaterial(seen, this.aged)
		m.userData.grained = true
		return m
	}
}

export class Iron extends InkMatter {
	id = 'iron'
	aged = [new Skin({ file: 'iron', size: 0.9 }), new Rust()]
}

/** 工匠打的鐵件：鐵、黃銅、鏽與木板混在同一個模型裡，照頂點色分。tread：給人踩的，會吃地上的元素 */
export class Wrought extends Matter {
	id = 'wrought'
	tread = false
	aged = [new Skin({ file: 'iron', size: 0.9, bold: 0.8 }), new Rust({ power: 0.7 })]
	ground(seen) {
		return wroughtMaterial(seen, this.tread, this.aged)
	}
	paint(root) {
		return root
	}
}

/** 崩下來的碎石：沒有貼圖，花紋用算的 */
export class Gravel extends InkMatter {
	id = 'gravel'
	/** 比預設深或淺多少；各場地的石頭不一樣 */
	tone = [1, 1, 1]
	mesh() {
		return rubbleMaterial(this.ink, this.tone)
	}
}

/** 泥土碎石地 */
export class Earth extends Matter {
	id = 'earth'
	ink = { brush: 2.2, rim: 0.5 }
	ground(seen) {
		return earthMaterial(seen)
	}
	paint(root) {
		return root
	}
}

/** 布袋、繩索一類的布料 */
export class Cloth extends InkMatter {
	id = 'cloth'
	aged = [
		new Skin({ file: 'weave', size: 0.09, bold: 0.28, deep: 0.35 }),
		new Bleached(),
		new Stained(),
		new Mildew(),
		new Threadbare(),
	]
	/** 顏色在材質上，還是在頂點上 */
	tinted = false
	hue = 0x8a8074
	mesh() {
		const m = new InkMaterial(this.ink)
		m.color.copy(new THREE.Color(this.hue))
		m.roughness = 0.9
		m.metalness = 0
		weather(m, this.tinted ? materialColor.mul(vertexColor().rgb) : materialColor, this.aged)
		return m
	}
}

/** 染過的布：顏色在頂點上，一塊一個樣 */
export class DyedCloth extends Cloth {
	id = 'dyed'
	tinted = true
	hue = 0xffffff
	mesh() {
		const m = super.mesh()
		m.side = THREE.DoubleSide
		return m
	}
}

/** 掛在繩上、架上的布：要用 tools/world/drape.py 量過的模型 */
export class HungCloth extends DyedCloth {
	id = 'hung'
	aged = [
		// 織紋幾步外就看不見，重了反而像毛線
		new Skin({ file: 'weave', size: 0.09, bold: 0.1, deep: 0.22 }),
		new Bleached({ power: 0.7 }),
		new Streaked(),
		new Stained(),
		new Stitched(),
		new Mildew(),
		new Threadbare({ size: 0.34, rare: 0.62 }),
		new Frayed(),
	]
	/** 風：見 hung.js 的 flutter */
	wind = {}
	mesh() {
		const m = super.mesh()
		m.positionNode = flutter(this.wind)
		return m
	}
}

/** 麻袋與草繩：編得粗，只會髒，不會透光 */
export class Sacking extends InkMatter {
	id = 'sacking'
	aged = [
		new Skin({ file: 'weave', size: 0.22, bold: 0.7, deep: 0.6 }),
		new Bleached({ power: 0.7 }),
		new Stained(),
		new Mildew({ power: 0.7 }),
	]
}

/** 貼出來的紙：發黃、泡過水、角落破掉。顏色與字在頂點或貼圖上 */
export class Paper extends DyedCloth {
	id = 'paper'
	aged = [new Yellowed(), new Stained({ size: 0.3 }), new Threadbare({ size: 0.22, rare: 0.42 })]
}
