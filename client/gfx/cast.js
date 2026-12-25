// 成群出現的人：同一個模型檔只載入一次，每個人是共用網格與貼圖的複本，骨架各自獨立。
import { clone } from 'three/addons/utils/SkeletonUtils.js'

/** load：(file) => Promise<{ scene, animations } | null>；回傳用法一樣的函式 */
export function castFrom(load) {
	const got = new Map()
	return async (file) => {
		if (!got.has(file)) got.set(file, load(file))
		const res = await got.get(file)
		return res && { scene: clone(res.scene), animations: res.animations }
	}
}
