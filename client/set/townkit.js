// 舊地城各零件共用：同一個模型檔，按名字取一件、換上材質
export const MODEL = 'oldtown.glb'
/** 地面在舞台裡的高度 */
export const TOP = 0.35

export function pick(res, name, material, shade = true) {
	const m = res.scene.getObjectByName(name)
	if (!m) throw new Error(`${MODEL} 裡沒有「${name}」`)
	m.material = material
	m.castShadow = shade
	m.receiveShadow = true
	return m
}
