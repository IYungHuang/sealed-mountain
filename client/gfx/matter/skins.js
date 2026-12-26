// 掃描來的紋理：石紋、岩層、木紋、鐵鏽、織目。只取明暗與凹凸，顏色仍由材料自己決定。
// 沒有 UV：從三個方向投影，哪一面朝哪裡就用哪一張。圖怎麼做的見 tools/skins/pack.py
import * as THREE from 'three/webgpu'
import { normalGeometry, texture, vec2, vec3 } from 'three/tsl'
import { Aging } from './aging.js'
import { plankFrame } from './plank.js'

const maps = new Map()
const waits = []
/** 每張圖只載入一次。測試環境沒有圖可載，給一格中間值 */
function skinMap(file) {
	if (maps.has(file)) return maps.get(file)
	let map
	if (typeof document === 'undefined') {
		map = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1)
		map.needsUpdate = true
	} else
		waits.push(
			new Promise((done) => {
				map = new THREE.TextureLoader().load(`/skins/${file}.jpg`, done, undefined, done)
			}),
		)
	map.wrapS = map.wrapT = THREE.RepeatWrapping
	map.anisotropy = 4
	maps.set(file, map)
	return map
}
/** 用到的圖都載好了 */
export const skinsReady = () => Promise.all(waits)

/** 三個方向各看一次，照這一面朝哪裡混在一起。n：這一面朝哪，和 p 同一組軸 */
function cast(file, p, n) {
	const map = skinMap(file),
		w = n.abs().pow(6).toVar(),
		k = w.div(w.x.add(w.y).add(w.z)).toVar()
	const look = (u, v) => {
		const t = texture(map, vec2(u, v)).rgb.toVar()
		return { lum: t.x, tilt: t.yz.mul(2).sub(1) }
	}
	const x = look(p.z, p.y),
		y = look(p.x, p.z),
		z = look(p.x, p.y)
	return {
		lum: x.lum.mul(k.x).add(y.lum.mul(k.y)).add(z.lum.mul(k.z)),
		tilt: vec3(0, x.tilt.y, x.tilt.x)
			.mul(k.x)
			.add(vec3(y.tilt.x, 0, y.tilt.y).mul(k.y))
			.add(vec3(z.tilt.x, z.tilt.y, 0).mul(k.z)),
	}
}

/**
 * 蓋上一層掃描紋理，放在材料的 aged 最前面。
 * file：哪一張；size：一張蓋幾公尺；deep：凹凸多明顯；bold：明暗多明顯
 */
export class Skin extends Aging {
	static traits = { file: 'stone', size: 1.6, deep: 0.9, bold: 1 }
	cast(p) {
		return cast(this.file, p.div(this.size), normalGeometry)
	}
	leave({ color, rough, high, tilt }, { p }) {
		const { lum, tilt: own } = this.cast(p),
			k = lum.sub(0.5).mul(this.bold * this.power)
		return {
			color: color.mul(k.mul(1.9).add(1).max(0.12)),
			// 凹處積灰是霧的，凸處磨得比較平
			rough: rough.sub(k.mul(0.35)),
			high,
			tilt: own.mul(this.deep * this.power).add(tilt ?? vec3(0)),
			grit: lum.sub(0.5).mul(2),
		}
	}
}

/** 木紋：順著每塊木頭自己的長邊，見 plank.js。圖裡的木紋是直的（沿 v） */
export class Grain extends Skin {
	static traits = { ...Skin.traits, file: 'wood', size: 1.1 }
	directed = true
	cast(p) {
		const frame = plankFrame(),
			{ lum, tilt } = cast(this.file, frame.into(p).div(this.size), frame.normal)
		return { lum, tilt: frame.back(tilt) }
	}
}
