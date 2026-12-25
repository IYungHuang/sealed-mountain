// 事件鏡頭：換階段與礦斗只回報哪裡、多大、哪一類，構圖自己算。直橋沒有事件就不搶畫面。
import { describe, expect, it } from 'vitest'
import { ChangeCue, CueLayer, CueShot } from '../client/game/camera/cue.js'
import { SealedSpace, useSpace, YardSpace } from '../client/game/camera/space.js'
import { SEALED } from '../src/rules/arenas/sealed.js'
import { YARD } from '../src/rules/arenas/yard.js'

const VIEW = { pos: { x: 4, y: 8, z: 12 }, look: { x: 0, y: 1, z: 2 }, fov: 50, roll: 0 }

describe('事件鏡頭', () => {
	it('換階段只拍一個主事件，總長不超過 2.5 秒', () => {
		const cue = new ChangeCue({ at: { x: 0, z: 4.1 }, r: 2.4, kind: 'reshape' })
		const shot = new CueShot().frame(cue, { reduced: false, view: VIEW, operator: true })
		expect(shot.ms).toBeGreaterThan(0)
		expect(shot.ms).toBeLessThanOrEqual(2500)
		expect(shot.pos).toBeTruthy()
		expect(shot.look.x).toBeCloseTo(0)
		expect(shot.look.z).toBeCloseTo(4.1)
	})

	it('礦斗的完整鏡頭只給操作的人', () => {
		const cue = new ChangeCue({ at: { x: 1.8, z: -1.2 }, r: 1.8, kind: 'device' })
		const mine = new CueShot().frame(cue, { reduced: false, view: VIEW, operator: true })
		const other = new CueShot().frame(cue, { reduced: false, view: VIEW, operator: false })
		expect(mine.ms).toBeGreaterThan(other.ms)
		expect(other.ms).toBe(0)
	})

	it('機位放得下，而且看得到事件中心', () => {
		useSpace(new YardSpace({ zones: YARD.zones }))
		const cue = new ChangeCue({ at: { x: 1.8, z: -1.2 }, r: 1.8, kind: 'device' })
		const shot = new CueShot().frame(cue, { reduced: false, view: VIEW, operator: true })
		expect(new YardSpace({ zones: YARD.zones }).free(shot.pos, 0.4)).toBe(true)
		expect(
			new YardSpace({ zones: YARD.zones }).hits(shot.pos, {
				x: cue.at.x,
				y: 0.5,
				z: cue.at.z,
			}).length,
		).toBe(0)
	})

	it('減少動態時不移動鏡頭', () => {
		const cue = new ChangeCue({ at: { x: 0, z: 4.1 }, r: 2.4, kind: 'reshape' })
		const shot = new CueShot().frame(cue, { reduced: true, view: VIEW, operator: true })
		expect(shot.pos).toEqual(VIEW.pos)
		expect(shot.look).toEqual(VIEW.look)
		expect(shot.ms).toBe(0)
	})

	it('窄坑道裡自己找的位置留在牆內；只有換幕才算在拍人', () => {
		const tight = new SealedSpace({ zones: SEALED.zones })
		useSpace(tight)
		const ctx = { reduced: false, view: VIEW, operator: true },
			layer = new CueLayer()
		layer.play(new ChangeCue({ at: { x: 1, z: 0 }, r: 3, kind: 'act' }), ctx, 0)
		expect(layer.shotNow!.pos.x).toBeLessThan(tight.walls!.x1)
		expect(layer.subject).toEqual({ x: 1, z: 0 })
		layer.step({ now: 9999 })
		expect(layer.subject).toBe(null)
		layer.play(new ChangeCue({ at: { x: 1, z: 0 }, r: 3, kind: 'reshape' }), ctx, 0)
		expect(layer.subject).toBe(null)
	})
})
