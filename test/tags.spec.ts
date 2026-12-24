import { describe, expect, it } from 'vitest'
import { spreadTags } from '../client/game/tags.js'

const hit = (a: any, b: any) =>
	Math.abs(a.x - b.x) < (a.w + b.w) / 2 && a.y > b.y - b.h && a.y - a.h < b.y

describe('名牌', () => {
	it('擠在一起也不互相蓋住，不同大小都一樣', () => {
		const boxes = Array.from({ length: 7 }, (_, i) => ({
			x: 300 + ((i * 37) % 90),
			y: 200 + ((i * 23) % 40),
			w: i % 2 ? 96 : 62,
			h: i % 2 ? 40 : 26,
		}))
		spreadTags(boxes)
		for (const a of boxes) for (const b of boxes) if (a !== b) expect(hit(a, b)).toBe(false)
	})
	it('沒有碰到的不動', () => {
		const boxes = [
			{ x: 100, y: 200, w: 96, h: 40 },
			{ x: 200, y: 200, w: 96, h: 40 },
		]
		spreadTags(boxes)
		expect(boxes.map((b) => b.y)).toEqual([200, 200])
	})
})
