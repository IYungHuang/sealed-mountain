// 巨型魔王的鏡頭與站位是逐招調出來的：替別種敵人加鏡頭時，這些數字一個都不能動
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { BossCine as C } from '../../client/game/core.js'

const HOMES = [
	{ x: 0, y: 0, z: 2.4 },
	{ x: -2, y: 0, z: 4 },
	{ x: 2.2, y: 0, z: 0.6 },
	{ x: -4.4, y: 0.35, z: -1.8 },
	{ x: 4.6, y: 0, z: 7 },
]
const CARDS = ['steady', 'power', 'smash', 'guard', 'rally', 'topple']
const tidy = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v)

function record(): string[] {
	const out: string[] = []
	for (const aspect of [0.6, 1.78])
		for (const home of HOMES)
			for (let kind = 0; kind < 4; kind++) {
				const say = (...a: unknown[]) => out.push(JSON.stringify(a, tidy))
				say(
					C.menuCam(home, aspect),
					C.guardCam(home, aspect, kind, 0),
					C.guardCam(home, aspect, kind, 1),
				)
				for (let t = 0; t <= 2500; t += 125)
					say(C.counterCam(t, home, aspect < 1, 0, kind, aspect), C.counterHero(t, home, 0, kind))
				for (const card of CARDS)
					for (const t of [0, 150, 300, 450, 600, 700, 760, 900, 1300, 1700]) {
						const hit = 700
						const post = card === 'topple' ? { x: home.x + 0.5, z: home.z - 1.4, i: 0 } : null
						const p = {
							id: 1,
							hero: 0,
							kind,
							own: false,
							cam: true,
							style: C.styleFor(kind, card),
							card,
							post,
							grade: t >= hit ? 'perfect' : null,
							grades: null,
							t,
							impactT: t >= hit ? hit : null,
							act: {},
							abort: false,
						}
						const pose = C.heroPose(p, home)
						say(pose, C.attackCam(p, home, pose.pos, aspect < 1, null, aspect))
					}
			}
	return out
}

it('對巨型魔王的每一顆鏡頭與站位都和定案時相同', () => {
	const lines = record()
	expect(lines.length).toBeGreaterThan(2000)
	expect(createHash('sha256').update(lines.join('\n')).digest('hex')).toBe(
		'655843debab0e428f62c3a50176cb5c779f0c5f60f5f8aa654d0a7e6da227174',
	)
})
