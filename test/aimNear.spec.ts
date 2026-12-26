import { beforeEach, describe, expect, it } from 'vitest'
import {
	AIM_SLACK,
	aimNear,
	type BossRoomState,
	joinBossRoom,
	newBossRoom,
	planMove,
	startBossMatch,
} from '../src/rules/battle.js'

const ME = 'p0'
let room: BossRoomState
beforeEach(() => {
	room = newBossRoom('hall')
	joinBossRoom(room, { uid: ME, name: 'A' })
	startBossMatch(room, { uid: ME, name: 'A' }, 1000)
	Object.assign(room.players[ME], { ap: 6 })
})

describe('指偏了也走得到', () => {
	it('本來就站得住的地方不動', () => {
		const { x, z } = room.players[ME]
		const to = { x: x + 1, z }
		expect(planMove(room, ME, to)).not.toBeNull()
		expect(aimNear(room, ME, to)).toBe(to)
	})
	it('指到掩護腳邊：移到旁邊最近站得住的地方，不會跑太遠', () => {
		const prop = room.props.find((c) => c.standing)!
		const me = room.players[ME]
		const d = Math.hypot(me.x - prop.x, me.z - prop.z)
		let k = 0
		const toward = (r: number) => ({
			x: prop.x + ((me.x - prop.x) / d) * r,
			z: prop.z + ((me.z - prop.z) / d) * r,
		})
		while (k < d && !planMove(room, ME, toward(k))) k += 0.05
		const edge = toward(k - 0.2)
		expect(planMove(room, ME, edge)).toBeNull()
		const at = aimNear(room, ME, edge)!
		expect(planMove(room, ME, at)).not.toBeNull()
		expect(Math.hypot(at.x - edge.x, at.z - edge.z)).toBeLessThanOrEqual(AIM_SLACK + 0.01)
	})
	it('場外很遠的地方還是不行', () => {
		expect(aimNear(room, ME, { x: 60, z: 60 })).toBeNull()
	})
})
