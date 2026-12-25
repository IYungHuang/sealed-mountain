// 石頭被烤熱：先從石縫裡透出暗紅，越靠近火越亮。哪裡熱由場景給，材質不認得任何一扇門。
import { fxTime } from '../fx.js'
import { cloud } from '../cloud.js'
import { mix, positionWorld, vec3 } from 'three/tsl'

const DULL = vec3(0.3, 0.022, 0.005)
const BRIGHT = vec3(1.25, 0.25, 0.04)

/** material：砌石或岩盤（頂點色的 g 是離石縫多遠、b 是凹得多深）；heat：0～1 的 TSL 節點 */
export function hotSeams(material, seen, heat, gain = 1) {
	// 只有一部分的縫在燒，慢慢地此起彼落
	const patchy = cloud(positionWorld.xz.add(positionWorld.y.mul(0.8)).mul(0.55)).smoothstep(
			0.3,
			0.75,
		),
		breath = fxTime
			.mul(0.7)
			.add(positionWorld.z.mul(0.35))
			.add(positionWorld.x)
			.sin()
			.mul(0.18)
			.add(0.82),
		seam = seen.g.smoothstep(0.015, 0.13).oneMinus(),
		k = heat.mul(seam).mul(patchy.mul(0.85).add(0.15)).mul(breath)
	material.emissiveNode = mix(DULL, BRIGHT, heat.mul(patchy)).mul(k).mul(gain)
	return material
}
