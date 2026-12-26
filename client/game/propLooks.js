// 每一種立著的東西長什麼樣、怎麼碎、著火時哪裡冒火。規則在 src/rules/props.ts，這裡只管畫面
export class PropLook {
	/** 模型檔 */
	file = ''
	/** 畫面上的大小（公尺）；模型先正規化成高 1 */
	size = [1, 1, 1]
	/** 會從山崖上掉下來的，掉落時才有過程；其餘直接立著 */
	drops = true
	/** 碎屑的顏色 */
	dust = 0xd8b48a
	sound = 'crumble'
	/** 碎塊的種子離中心多遠 */
	spread = 0.42
	/** 著火時的火舌：{ x, y, z, w, h } */
	fires = []
	/** 著火時冒煙的間隔（毫秒）；0 是不冒 */
	smoke = 0
	/** 有輪子的：換位置是滾過去，不是重新掉下來。數字是輪子的半徑；輪子的節點名以 wheel 開頭 */
	wheel = 0
	/** 第 i 個要轉幾度，才不會每個都一樣 */
	turn(i) {
		return 0.6 + i * 1.9
	}
	/** 從地裡長出來要多久（毫秒）；0 是一下就立好 */
	grows = 0
	/** 長到 q（0～1）成時的樣子。y：立好之後的高度；tall：有多高 */
	grow(group, q, _y, _tall) {
		// 先往上竄，再往旁邊撐開，尾巴稍微過頭再縮回來
		const out = q + Math.sin(q * Math.PI) * 0.14
		group.scale.set(0.3 + 0.7 * out, Math.max(0.02, 1 - (1 - q) ** 3), 0.3 + 0.7 * out)
	}
	/** 倒下之後留在原地的殘骸；沒有是 null */
	ruin(_scene, _tools) {
		return null
	}
	/** 換上風格化材質，回傳高 1 的模型。tools：{ rock, wood, masonry, living, woven, matters } */
	dress(scene, tools) {
		return tools.rock(scene)
	}
}
class PillarLook extends PropLook {
	file = 'pillar_basalt.glb'
	size = [1.75, 2.9, 1.75]
	drops = false
}
/** 大廳砌的東西：跟地板同一種石頭 */
class MasonryLook extends PropLook {
	dust = 0xaab4bf
	turn(i) {
		return (i * Math.PI) / 2
	}
	dress(scene, tools) {
		return tools.masonry(scene)
	}
}
/** 柱廊的方柱 */
export class ColumnLook extends MasonryLook {
	file = 'hall_column.glb'
	size = [3.9, 3.9, 3.9]
	drops = false
	spread = 0.1
}
/** 柱廊塌下來滾到中廳的石塊 */
export class BlockLook extends MasonryLook {
	file = 'hall_block.glb'
	size = [1.3, 1.3, 1.3]
	turn(i) {
		return i * 2.1
	}
}
class BoulderLook extends PropLook {
	file = 'pillar_basalt.glb'
	size = [1.95, 1.25, 1.95]
}
/** 木頭做的：碎成木片，燒起來會變黑 */
class TimberLook extends PropLook {
	dust = 0xa87a48
	sound = 'splinter'
	dress(scene, tools) {
		return tools.wood(scene)
	}
}
/** 市集堆在街上的糧袋：從鷹架上卸下來的，頂點色已經畫好 */
export class BalesLook extends PropLook {
	file = 'market_bales.glb'
	size = [1.35, 1.25, 1.35]
	dust = 0xb09a6a
	sound = 'splinter'
	turn(i) {
		return 0.12 + i * 1.3
	}
	dress(scene, tools) {
		return tools.unit(tools.woven(scene))
	}
}
class RackLook extends TimberLook {
	file = 'rack.glb'
	spread = 0.6
	fires = [
		{ x: -0.62, y: 0.25, z: 0.1, w: 0.7, h: 1.5 },
		{ x: -0.2, y: 0.5, z: 0.12, w: 0.65, h: 1.3 },
		{ x: 0.22, y: 0.2, z: 0.1, w: 0.75, h: 1.6 },
		{ x: 0.62, y: 0.4, z: 0.1, w: 0.6, h: 1.2 },
		{ x: -0.42, y: 1.1, z: 0.05, w: 0.5, h: 1.1 },
		{ x: 0.05, y: 1.45, z: 0, w: 0.45, h: 1 },
		{ x: 0.55, y: 1.05, z: 0, w: 0.4, h: 0.9 },
	]
	smoke = 420
	turn(i) {
		return ((i * 37) % 9) * 0.05 - 0.2
	}
}
/** 藤蔓：活的，保留自己的顏色；燒起來跟木架一樣 */
class VineLook extends RackLook {
	file = 'vine.glb'
	dust = 0x8fae52
	grows = 900
	size = [2, 2, 2]
	drops = false
	dress(scene, tools) {
		return tools.living(scene)
	}
}
class BarrelLook extends TimberLook {
	file = 'barrel.glb'
	spread = 0.3
	fires = [
		{ x: 0.1, y: 0.98, z: 0.06, w: 0.42, h: 0.75 },
		{ x: -0.12, y: 0.96, z: -0.08, w: 0.32, h: 0.5 },
		{ x: 0.3, y: 0.55, z: 0.3, w: 0.26, h: 0.5 },
	]
	smoke = 150
}
class LoadLook extends BoulderLook {
	size = [1.7, 1.15, 1.7]
}
/** 礦車：在軌道上滾，煤燒起來從口上冒火 */
class CartLook extends TimberLook {
	file = 'cart.glb'
	drops = false
	wheel = 0.2
	fires = [
		{ x: -0.16, y: 0.98, z: -0.36, w: 0.6, h: 0.95 },
		{ x: 0.18, y: 1.02, z: -0.08, w: 0.66, h: 1.2 },
		{ x: -0.12, y: 1.02, z: 0.2, w: 0.6, h: 1.05 },
		{ x: 0.12, y: 0.96, z: 0.44, w: 0.5, h: 0.8 },
	]
	smoke = 260
	turn() {
		return 0
	}
}
export const PROP_LOOKS = {
	pillar: new PillarLook(),
	boulder: new BoulderLook(),
	rack: new RackLook(),
	barrel: new BarrelLook(),
	load: new LoadLook(),
	vine: new VineLook(),
	cart: new CartLook(),
}
