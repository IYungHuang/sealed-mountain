// 自動取鏡：候選只從手工構圖來。先淘汰不合法的，再留下分數最低的。新規則＝新的子類別。
import { BossCine } from '../core.js'
import { space } from './space.js'

const missing = (name) => {
	throw new Error(`Shot${name} 要由子類別實作`)
}

const seen = (cam, pt, aspect) => {
	const p = BossCine.project(cam, pt, aspect)
	return p.w > 0 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1
}

/** 一招給出哪些候選機位 */
export class ShotSource {
	candidates(_ctx) {
		missing('Source.candidates')
	}
}

/** 一條評分規則：淘汰或扣分 */
export class ShotRule {
	reject(_shot, _ctx) {
		missing('Rule.reject')
	}
	score(_shot, _ctx) {
		return 0
	}
}

/** 鏡頭要放得下，離界至少 0.4 公尺 */
export class InSpace extends ShotRule {
	reject(shot) {
		return !space().free(shot.pos, 0.4)
	}
}

/** 英雄的頭與目標都要在框內 */
export class InFrame extends ShotRule {
	reject(shot, ctx) {
		const aspect = ctx.aspect || 16 / 9
		if (ctx.hero && !seen(shot, ctx.hero, aspect)) return true
		if (ctx.seeFoe !== false && ctx.foe && !seen(shot, ctx.foe, aspect)) return true
		if (ctx.contact && !seen(shot, ctx.contact, aspect)) return true
		return false
	}
}

/** 鏡頭到人與目標之間不能被不能淡出的東西擋住 */
export class ClearSight extends ShotRule {
	reject(shot, ctx) {
		const block = (pt) => pt && space().hits(shot.pos, pt, 0.15).length > 0
		return !!(block(ctx.hero) || block(ctx.foe))
	}
}

/** 先定合法機位，再評分。都不合法就用保底 */
export class ShotPicker {
	constructor(source, rules) {
		this.source = source
		this.rules = rules
	}
	pick(ctx) {
		const list = this.source.candidates(ctx)
		let best = null,
			bestScore = Infinity
		list.forEach((shot, i) => {
			if (this.rules.some((rule) => rule.reject(shot, ctx))) return
			const score = this.rules.reduce((n, rule) => n + rule.score(shot, ctx), 0) + i * 0.01
			if (score < bestScore) {
				best = shot
				bestScore = score
			}
		})
		return best || fallback(ctx)
	}
}

const copy = (cam, id) => ({
	id,
	pos: { ...cam.pos },
	look: { ...cam.look },
	fov: cam.fov,
	roll: cam.roll || 0,
})

const framed = (frame, cam) => (frame ? frame.camera(cam) : cam)

/** 防守：現成 GUARDS 當第一候選，再補鏡像與稍遠的備案 */
export class GuardSource extends ShotSource {
	candidates(ctx) {
		const { home, kind, aspect, frame } = ctx
		const at = frame ? frame.into({ ...home, y: home.y || 0 }) : home
		const lens = frame ? frame.lens : null
		const near = ctx.near || 0
		const base = framed(frame, BossCine.guardCam(at, aspect, kind, near, lens))
		const close = framed(frame, BossCine.guardCam(at, aspect, kind, 1, lens))
		const far = {
			id: 'guard-far',
			pos: {
				x: home.x + (home.x >= 0 ? 3.2 : -3.2),
				y: (home.y || 0) + 1.4,
				z: home.z + 5.2,
			},
			look: {
				x: (home.x + (ctx.foe ? ctx.foe.x : 0)) / 2,
				y: 3.2,
				z: (home.z + (ctx.foe ? ctx.foe.z : -5.6)) / 2,
			},
			fov: 58,
			roll: 0,
		}
		return [copy(base, 'guard'), copy(close, 'guard-close'), far]
	}
}

const smashPerf = (ctx, t, impactT) => ({
	id: 1,
	hero: 0,
	kind: ctx.kind,
	own: true,
	cam: true,
	style: BossCine.styleFor(ctx.kind, 'smash'),
	card: 'smash',
	post: null,
	grade: impactT !== null && t >= impactT ? 'perfect' : null,
	grades: null,
	t,
	impactT,
	act: {},
	abort: false,
	lens: ctx.frame ? ctx.frame.lens : null,
})

/** 重擊：現成 smash 分鏡當第一候選，再補低位遠景 */
export class SmashSource extends ShotSource {
	candidates(ctx) {
		const { home, frame, aspect } = ctx
		const at = frame ? frame.into({ ...home, y: home.y || 0 }) : home
		const t = ctx.t ?? 700
		const impactT = ctx.impactT === undefined ? 700 : ctx.impactT
		const p = smashPerf(ctx, t, impactT)
		const pose = BossCine.heroPose(p, at)
		const heroPos = { ...pose.pos }
		if (frame && frame.duel) {
			heroPos.y = frame.leap(heroPos.y)
			heroPos.x *= frame.side
		}
		const raw = BossCine.attackCam(p, at, heroPos, aspect < 1.05, null, aspect)
		const base = framed(frame, raw)
		const low = {
			id: 'smash-low',
			pos: {
				x: home.x + (home.x >= 0 ? 4.4 : -4.4),
				y: (home.y || 0) + 0.7,
				z: home.z + 6.4,
			},
			look: {
				x: ctx.foe ? ctx.foe.x : 0,
				y: 3.4,
				z: ctx.foe ? ctx.foe.z : -5.6,
			},
			fov: 56,
			roll: 0,
		}
		return [copy(base, raw.shot || 'smash'), low]
	}
}

/** 巨型用低位遠景，人形用側上方中景 */
export function fallback(ctx) {
	const home = ctx.home || { x: 0, y: 0, z: 2 }
	const giant = !!(ctx.frame && ctx.frame.duel)
	return {
		id: giant ? 'giant-far' : 'human-side',
		fallback: true,
		pos: {
			x: home.x + (home.x >= 0 ? 5 : -5),
			y: (home.y || 0) + (giant ? 1.1 : 2.4),
			z: home.z + (giant ? 7.2 : 4.2),
		},
		look: {
			x: ctx.foe ? ctx.foe.x : 0,
			y: giant ? 3.6 : 1.4,
			z: ctx.foe ? ctx.foe.z : -4,
		},
		fov: giant ? 54 : 50,
		roll: 0,
	}
}

export const guardPicker = () =>
	new ShotPicker(new GuardSource(), [new InSpace(), new InFrame(), new ClearSight()])
export const smashPicker = () =>
	new ShotPicker(new SmashSource(), [new InSpace(), new InFrame(), new ClearSight()])
