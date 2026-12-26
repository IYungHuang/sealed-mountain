// 舊地城各零件共用：同一個模型檔，按名字取一件、換上材質
import * as THREE from 'three/webgpu'
import { attribute, positionWorld, uv, vec3, vec4 } from 'three/tsl'
import { grainwise } from '../gfx/matter/index.js'
import { fxTime } from '../gfx/fx.js'

export const MODEL = 'oldtown.glb'
/** 地面在舞台裡的高度 */
export const TOP = 0.35

/** 拿走的零件會離開原本的場景，記著才找得到第二次 */
const taken = new WeakMap()
function part(res, name) {
	if (!taken.has(res)) taken.set(res, new Map())
	const known = taken.get(res),
		m = known.get(name) ?? res.scene.getObjectByName(name)
	if (!m) throw new Error(`${MODEL} 裡沒有「${name}」`)
	known.set(name, m)
	return m
}
/** 同一個零件在別處再用一份：共用形狀，材質與位置自己的，不動到原來那一份 */
export function copyOf(res, name, material, shade = true) {
	const m = part(res, name).clone()
	m.material = material
	m.castShadow = shade
	m.receiveShadow = true
	return grainwise(m)
}

export function pick(res, name, material, shade = true) {
	const m = part(res, name)
	m.material = material
	m.castShadow = shade
	m.receiveShadow = true
	return grainwise(m)
}

/** 店裡、樓上與門縫的燈：顏色就是亮度 */
export function lamplight() {
	const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
	const c = attribute('color')
	const sway = fxTime.mul(1.7).add(positionWorld.z).sin().mul(0.06).add(1)
	m.colorNode = c.rgb.mul(c.r.mul(1.9).add(0.4)).mul(sway)
	return m
}

/** 從門縫底下漏到地上的一灘光。at：門檻正中央；yaw：光往哪邊灑；wide：門多寬；far：灑多遠 */
export function spill({ at, yaw, wide, far, color = [0.62, 0.25, 0.07] }) {
	const m = new THREE.MeshBasicNodeMaterial({
		transparent: true,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		side: THREE.DoubleSide,
	})
	// 離門越遠越散、越淡
	const run = uv().y.oneMinus()
	const side = uv().x.sub(0.5).abs().mul(2)
	const edge = side.smoothstep(run.mul(0.35).add(0.4), run.mul(0.35).add(0.62)).oneMinus()
	const sway = fxTime.mul(1.7).sin().mul(0.05).add(1)
	m.colorNode = vec4(vec3(...color).mul(sway), edge.mul(run.oneMinus().pow(2.2)))
	const geo = new THREE.PlaneGeometry(wide * 1.6, far)
	geo.rotateX(-Math.PI / 2)
	geo.translate(0, 0, far / 2)
	const mesh = new THREE.Mesh(geo, m)
	mesh.position.set(...at)
	mesh.rotation.y = yaw
	mesh.renderOrder = 2
	return mesh
}
