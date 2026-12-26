// 太靠近鏡頭就讓開：立在場中的細柱、門架，特寫時不該擋在人與敵人前面。影子照留。
import {
	cameraPosition,
	materialOpacity,
	mix,
	output,
	positionWorld,
	smoothstep,
	vec3,
	vec4,
} from 'three/tsl'

/** 回傳一份會讓開的材質；near 以內完全看不到，far 以外完全看得到（公尺） */
export function shy(material, { near = 2.2, far = 4.6 } = {}) {
	const m = material.clone()
	// 抖點剔除，不是半透明：看不見的地方也不能留下深度，後製會把它當成有東西
	m.alphaHash = true
	m.opacityNode = (material.opacityNode ?? materialOpacity).mul(
		smoothstep(near, far, positionWorld.distance(cameraPosition)),
	)
	return m
}
/** 掛在高處的：頂板沒有畫出來，鏡頭升到它上面就會像浮在空中，所以先淡掉。y：它的世界高度 */
export function overhead(material, y) {
	const m = material.clone()
	m.alphaHash = true
	m.opacityNode = (material.opacityNode ?? materialOpacity).mul(
		smoothstep(y - 0.6, y + 0.6, cameraPosition.y).oneMinus(),
	)
	return m
}
/** 越高越沒入頭上的黑：牆頂沒有邊，才不像一個開了蓋的盒子。from、to：世界高度；dark：那片黑是什麼顏色 */
export function gloom(material, from, to, dark = [0.021, 0.016, 0.012]) {
	const m = material.clone()
	const gone = smoothstep(from, to, positionWorld.y)
	m.outputNode = vec4(mix(output.rgb, vec3(...dark).mul(output.a), gone), output.a)
	return m
}
