// 對人形敵人的鏡頭跟著兩人的位置轉；搬動場地或鏡頭程式時，這些數字不能變。
// 場地高度圖換成固定的假資料，這裡只守算式；真正的高度圖由 tools/camera 的錄製守住
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { BossCine as C } from '../../client/game/core.js'
import { Duel } from '../../client/game/duel.js'

const FOES = [
	{ x: 0, z: -5.6 },
	{ x: -1.6, z: -0.1 },
	{ x: 1.6, z: -0.1 },
]
const HOMES = [
	{ x: 0, y: 0, z: 2.4 },
	{ x: -2, y: 0, z: 4 },
	{ x: -4.4, y: 0.35, z: -1.8 },
	{ x: 4.6, y: 0, z: 7 },
	{ x: -4.6, y: 1.5, z: 7 },
]
const sight = {
	crowd: (x: number, z: number) => Math.max(0, Math.abs(x) - 3) + 0.1 * Math.abs(z),
	clear: (p: { x: number; y: number }) => Math.max(p.y, Math.abs(p.x) > 3.5 ? 1.6 : 0.4),
}
const tidy = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v)

it('對人形敵人的防守鏡頭與座標轉換和定案時相同', () => {
	const out: string[] = []
	for (const foe of FOES)
		for (const home of HOMES) {
			const frame = new Duel(home, foe, 1.45, sight)
			const here = frame.into(home)
			out.push(JSON.stringify([frame.yaw, frame.side, here, frame.out(here)], tidy))
			for (let kind = 0; kind < 4; kind++)
				for (const last of [0, 1]) {
					const c = C.guardCam({ ...home, ...here, y: home.y }, 1.78, kind, last)
					out.push(JSON.stringify(frame.camera(c), tidy))
				}
		}
	expect(out.length).toBe(FOES.length * HOMES.length * 9)
	expect(out.join()).not.toMatch(/null/)
	expect(createHash('sha256').update(out.join('\n')).digest('hex')).toBe(
		'b03ea37d99b9f793abbea32e8f38bb0edf42e89e208d50dcd1bc98726026a060',
	)
})
