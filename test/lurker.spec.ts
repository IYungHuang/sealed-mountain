import { describe, expect, it } from 'vitest'
import { Lurker } from '../client/set/lurker.js'

/** 只記下擺了什麼、出了什麼聲 */
function made() {
	class Shade extends Lurker {
		voice = 'shade'
		said: string[] = []
		walked = 0
		near = 0
		random = () => 0.9
		kit = { fx: { heard: (_id: string, act: string) => this.said.push(act) } }
		lures(e: { type: string; on: boolean }) {
			return e.type === 'hush' ? { key: 'hush', on: e.on } : null
		}
		pose(_near: number, walk: number | null) {
			if (walk !== null) this.walked++
		}
	}
	return new Shade() as Lurker & { said: string[]; walked: number }
}
const run = (it: Lurker, seconds: number) => {
	for (let i = 0; i < seconds * 20; i++) it.step(50)
}

describe('不下場的龐然大物', () => {
	it('抽象的，不能直接用', () => {
		expect(() => new Lurker()).toThrow()
	})
	it('平常偶爾走過去，走完就不見', () => {
		const it = made()
		run(it, 11)
		expect(it.walked).toBe(0)
		run(it, 10)
		expect(it.said).toEqual(['pass'])
		expect(it.walk).toBeNull()
	})
	it('有事引牠就湊過來，聽得到鼻息；事情過了就退回去', () => {
		const it = made()
		it.on({ type: 'other' })
		it.on({ type: 'hush', on: true })
		run(it, 12)
		expect(it.near).toBe(1)
		expect(it.said[0]).toBe('stir')
		expect(it.said).toContain('breath')
		// 看著的時候不會又在別處走過
		expect(it.walked).toBe(0)
		it.on({ type: 'hush', on: false })
		run(it, 6)
		expect(it.near).toBe(0)
	})
	it('同一件事說兩次，只驚動一次', () => {
		const it = made()
		it.on({ type: 'hush', on: true })
		it.on({ type: 'hush', on: true })
		expect(it.said).toEqual(['stir'])
	})
	it('導演可以叫牠現在走過；叫別人的不理', () => {
		const it = made()
		it.on({ type: 'stroll', id: 'other' })
		expect(it.walk).toBeNull()
		it.on({ type: 'stroll', id: it.id })
		expect(it.walk).toBe(0)
	})
})
