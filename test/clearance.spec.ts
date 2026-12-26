// 淡出只在 Clearance 決定。數字跟現在五套算法相同，鏡頭紀錄才不會變
import { describe, expect, it } from 'vitest'
import {
	aboveSeen,
	chunkHidden,
	pillarWant,
	Settled,
	sideHidden,
	wallHidden,
} from '../client/game/camera/clearance.js'

describe('Clearance', () => {
	it('上空鎖鏈：鏡頭低於 15.6 才開始收，14.4 收乾淨', () => {
		expect(aboveSeen(16)).toBe(0)
		expect(aboveSeen(15.6)).toBe(0)
		expect(aboveSeen(15)).toBeCloseTo(0.5)
		expect(aboveSeen(14.4)).toBeCloseTo(1)
		expect(aboveSeen(10)).toBe(1)
	})

	it('頭上的東西不停在半透明，在界線上晃動也不會忽有忽無', () => {
		const s = new Settled()
		for (let i = 0; i < 60; i++) s.step(0.5, 1 / 60)
		expect(s.seen).toBe(1)
		for (let i = 0; i < 60; i++) s.step(0.3, 1 / 60)
		expect(s.seen).toBe(0)
		for (let i = 0; i < 60; i++) s.step(0.6, 1 / 60)
		expect(s.seen).toBe(0)
		// 切鏡頭：馬上到位
		expect(s.step(1, 1 / 60)).toBe(1)
	})

	it('右側岩塊：出招特寫或自己站在右路時收起來', () => {
		expect(sideHidden({ shot: true, path: false, close: '', starX: 0 })).toBe(true)
		expect(sideHidden({ shot: true, path: true, close: '', starX: 0 })).toBe(false)
		expect(sideHidden({ shot: false, path: false, close: 'menu', starX: 3.1 })).toBe(true)
		expect(sideHidden({ shot: false, path: false, close: 'menu', starX: 3 })).toBe(false)
		expect(sideHidden({ shot: false, path: false, close: '', starX: 4 })).toBe(false)
	})

	it('斷牆與落地碎塊：特寫時靠近鏡頭或擋在主角前面就藏', () => {
		const cam = { x: 0, z: 4 },
			star = { x: 0, z: 2 }
		expect(wallHidden(cam, star, { x: 0, z: 4 })).toBe(true)
		expect(wallHidden(cam, star, { x: 5, z: 8 })).toBe(false)
		expect(wallHidden(cam, null, { x: 0, z: 4 })).toBe(false)
		expect(chunkHidden(cam, star, { x: 0, z: 4 }, false)).toBe(true)
		expect(chunkHidden(cam, star, { x: 0, z: 4 }, true)).toBe(false)
	})

	it('石柱：特寫擋住就收到 0.06，觀戰擋到自己收到 0.35', () => {
		const cam = { x: 0, z: 5 },
			star = { x: 0, z: 3 },
			head = { x: 0, z: -4 },
			post = { x: 0, z: 3.2 }
		expect(
			pillarWant({
				close: 'shot',
				star,
				cam,
				post,
				head,
				foeWalks: false,
				aim: null,
				path: null,
				observe: false,
				mineY: 0,
				mine: star,
			}),
		).toBe(0.06)
		expect(
			pillarWant({
				close: '',
				star,
				cam,
				post: { x: 4, z: 8 },
				head,
				foeWalks: false,
				aim: null,
				path: null,
				observe: true,
				mineY: 0,
				mine: { x: 4, z: 8.2 },
			}),
		).toBe(0.35)
		expect(
			pillarWant({
				close: '',
				star,
				cam,
				post: { x: 4, z: 8 },
				head,
				foeWalks: false,
				aim: null,
				path: null,
				observe: false,
				mineY: 0,
				mine: star,
			}),
		).toBe(1)
	})

	it('正被推出去的車就是這一鏡的主角：貼著鏡頭也不收', () => {
		const q = {
			close: 'shot',
			star: { x: 0, z: 4 },
			cam: { x: 1.5, z: 3 },
			post: { x: 1, z: 3 },
			head: { x: 0, z: -4 },
			foeWalks: true,
			aim: null,
			path: null,
			observe: false,
			mineY: 0,
			mine: { x: 0, z: 4 },
		}
		expect(pillarWant(q)).toBe(0.06)
		expect(pillarWant({ ...q, acting: true })).toBe(1)
	})

	it('換幕的鏡頭拍誰，擋在他前面的就讓開；沒在拍人的時候不動', () => {
		const at = (post: { x: number; z: number }, subject: object | null) =>
			pillarWant({
				close: '',
				star: null,
				cam: { x: 3, z: 6 },
				post,
				head: { x: 0, z: -4 },
				foeWalks: true,
				aim: null,
				path: null,
				observe: false,
				mineY: 0,
				mine: { x: 0, z: 5 },
				subject,
			})
		const foe = { x: 0, z: 0 }
		expect(at({ x: 1.5, z: 3 }, foe)).toBe(0.06)
		expect(at({ x: 1.5, z: 3 }, null)).toBe(1)
		expect(at({ x: -3, z: 0 }, foe)).toBe(1)
	})
})
