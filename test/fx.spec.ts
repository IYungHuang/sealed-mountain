import { expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import { DoubleSide, FrontSide, PlaneGeometry } from 'three/webgpu'
import { fxMesh } from '../client/gfx/fx.js'

it('地上的圖樣從底下看不到；立著的特效兩面都看得到', () => {
	const side = (kind: string) => fxMesh(new PlaneGeometry(1, 1), kind).material.side
	for (const kind of ['zones', 'threat', 'crack', 'rune', 'plan', 'pour'])
		expect(side(kind), kind).toBe(FrontSide)
	for (const kind of ['slash', 'beam', 'smoke']) expect(side(kind), kind).toBe(DoubleSide)
})
