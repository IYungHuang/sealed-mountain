import * as THREE from 'three/webgpu'
import { vec3 } from 'three/tsl'
import {
	InkMaterial,
	earthMaterial,
	inkModel,
	rubbleMaterial,
	stoneMaterial,
	timberMaterial,
	wroughtMaterial,
} from '../ink.js'
import { Chips, Cracks, Mottle, Pits, Runs, Rust, Seepage, Settle, Weathered } from './aging.js'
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
	paint(root) {
		return root
	}
}

/** 砌起來的牆與柱：跟石板同一種石頭，但不吃地上的元素 */
export class Masonry extends Flagstone {
	id = 'masonry'
	aged = [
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
	aged = [new Mottle({ power: 0.7 }), new Cracks({ size: 1.1 }), new Runs({ power: 0.8 })]
}

export class Timber extends InkMatter {
	id = 'timber'
	aged = [new Mottle({ power: 0.7 }), new Weathered()]
	/** 搬得動的木器：木板橫著釘，木紋也是橫的 */
	laid = [new Mottle({ power: 0.8 }), new Weathered({ stretch: vec3(1.4, 24, 9) })]
	paint(root) {
		return inkModel(root, { ...this.ink, aged: this.laid })
	}
	ground(seen) {
		return timberMaterial(seen, this.aged)
	}
}

export class Iron extends InkMatter {
	id = 'iron'
	aged = [new Rust()]
}

/** 工匠打的鐵件：鐵、黃銅、鏽與木板混在同一個模型裡，照頂點色分。tread：給人踩的，會吃地上的元素 */
export class Wrought extends Matter {
	id = 'wrought'
	tread = false
	aged = [new Rust({ power: 0.7 })]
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
	mesh() {
		const m = new InkMaterial(this.ink)
		m.color.copy(new THREE.Color(0x8a8074))
		m.roughness = 0.9
		m.metalness = 0
		return m
	}
}

/** 染過的布：顏色在頂點上，一塊一個樣 */
export class DyedCloth extends Cloth {
	id = 'dyed'
	mesh() {
		const m = super.mesh()
		m.vertexColors = true
		m.color.setScalar(1)
		m.side = THREE.DoubleSide
		return m
	}
}
