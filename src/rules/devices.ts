// 玩家能操作的機關。呼叫的一方只認得 Device；新機關＝新的子類別，加上登記。
import type { Shape, Vec } from './arena.js'
import { dist } from './arena.js'
import type { ArenaDef } from './bossdata.js'
import type { DeviceSpot } from './layout.js'

export interface DeviceActor {
	x: number
	z: number
	ap: number
}

export interface DeviceUse {
	ok: boolean
}

/** 機關能動用的規則核心功能 */
export interface DeviceContext {
	hurt(at: Vec, r: number, dmg: number, foot: boolean): void
	breakShield(): void
	spill(element: 'oil' | 'fire' | 'water', at: Vec): void
	leave(kind: 'load', at: Vec): void
}

export abstract class Device {
	constructor(readonly spec: DeviceSpot) {}
	get id(): string {
		return this.spec.id
	}
	get at(): Vec {
		return this.spec.at
	}
	get cost(): number {
		return this.spec.cost
	}
	get uses(): number {
		return this.spec.uses
	}
	/** 誰能用：站在操作點附近、點數夠、還有次數 */
	canUse(who: DeviceActor, spent: number): boolean {
		return spent < this.uses && who.ap >= this.cost && dist(who, this.at) <= this.spec.reach
	}
	preview(): Shape[] {
		const hit = this.spec.hit
		return hit ? [{ type: 'disc', ...hit }] : []
	}
	abstract apply(ctx: DeviceContext): void
}

/** 放下吊著的重物：砸中落點、破盾、潑油，留下掩體 */
export class DropLoad extends Device {
	apply(ctx: DeviceContext): void {
		const hit = this.spec.hit
		if (!hit) return
		ctx.hurt(hit, hit.r, this.spec.dmg ?? 0, true)
		ctx.breakShield()
		ctx.spill('oil', hit)
		ctx.leave('load', hit)
	}
}

const KINDS: Record<string, new (spec: DeviceSpot) => Device> = {
	dropLoad: DropLoad,
}

export function deviceOf(spec: DeviceSpot): Device {
	const C = KINDS[spec.kind]
	if (!C) throw new Error(`沒有叫「${spec.kind}」的機關`)
	return new C(spec)
}

export const devicesOf = (def: ArenaDef): readonly DeviceSpot[] =>
	def.devices ?? layoutsDevices(def)

const layoutsDevices = (def: ArenaDef): readonly DeviceSpot[] => def.layouts?.[0]?.devices ?? []
