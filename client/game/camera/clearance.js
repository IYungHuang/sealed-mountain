// 每幀唯一決定誰淡、淡多少。取代 sides、near、above、clearView、石柱五套
import { BossCine } from '../core.js'

const clamp01 = (v) => Math.min(1, Math.max(0, v))

/** 上空鎖鏈：鏡頭愈高愈收 */
export function aboveSeen(y, aloft = 15.6) {
	return clamp01((aloft - y) / 1.2)
}

/**
 * 半透明的東西滿是雜點，不能停在中間：只在「看得到」與「看不到」兩邊停留，中間只是過場。
 * 兩邊的門檻錯開，鏡頭在界線上晃動時不會忽有忽無
 */
export class Settled {
	seen = 1
	want = 1
	/** raw：照高度算出來的 0～1；dt：過了幾秒 */
	step(raw, dt) {
		if (raw > 0.65) this.want = 1
		else if (raw < 0.35) this.want = 0
		// 已經離開界線，多半是切了鏡頭：不留過場
		if (raw === this.want) this.seen = raw
		else {
			this.seen += (this.want - this.seen) * (1 - Math.exp(-dt * 11))
			if (Math.abs(this.want - this.seen) < 0.02) this.seen = this.want
		}
		return this.seen
	}
}

/** 右側岩塊要不要整塊收起來 */
export function sideHidden({ shot, path, close, starX }) {
	return !!((shot && !path) || (close && starX > 3))
}

export function wallHidden(cam, star, at) {
	return !!(
		star &&
		(Math.hypot(cam.x - at.x, cam.z - at.z) < 2.2 || BossCine.segDist(cam, star, at) < 1.3)
	)
}

export function chunkHidden(cam, star, at, fling) {
	return !!(
		star &&
		!fling &&
		(Math.hypot(cam.x - at.x, cam.z - at.z) < 1.5 || BossCine.segDist(cam, star, at) < 0.75)
	)
}

/**
 * 石柱要收到多少：0.06 藏、0.35 觀戰留輪廓、1 完整
 * @param {Record<string, any>} q subject：換幕鏡頭正在拍的人站哪；acting：它自己就是這一鏡的主角（正被推出去的車）
 */
export function pillarWant({
	close,
	star,
	cam,
	post,
	head,
	foeWalks,
	aim,
	path,
	observe,
	mineY,
	mine,
	subject = null,
	acting = false,
}) {
	if (acting) return 1
	const cut =
		subject &&
		(BossCine.segDist(cam, subject, post) < 1.3 || Math.hypot(cam.x - post.x, cam.z - post.z) < 2.4)
	const hide =
		close &&
		star &&
		(BossCine.segDist(cam, star, post) < 1.15 ||
			[-1.7, 0, 1.7].some(
				(x) => BossCine.segDist(cam, foeWalks ? head : { x, z: head.z }, post) < 0.95,
			) ||
			Math.hypot(cam.x - post.x, cam.z - post.z) < (close === 'guard' ? 2.9 : 1.9) ||
			(close === 'guard' && aim && BossCine.segDist(cam, aim, post) < 1.15) ||
			!!(
				path &&
				[0, 0.35, 0.7, 1].some(
					(k) =>
						BossCine.segDist(
							cam,
							{
								x: BossCine.lerp(path[0].x, path[1].x, k),
								z: BossCine.lerp(path[0].z, path[1].z, k),
							},
							post,
						) < 1.15,
				)
			))
	const dim = observe && !mineY && BossCine.segDist(cam, mine, post) < 0.75
	return hide || cut ? 0.06 : dim ? 0.35 : 1
}

export class Occluder {
	fade = 'never'
}

/** 每幀套用淡出。呼叫的一方不再自己改 opacity */
export class Clearance {
	constructor({ terrain, gate }) {
		this.terrain = terrain
		this.gate = gate
		this.walls = null
	}
	attachWalls(walls) {
		this.walls = walls
	}
	step(f) {
		const { terrain, gate, walls } = this
		terrain.clearView(f.cam, f.close && f.star ? f.star.group.position : f.subject)
		gate.clearAbove(f.camY)
		if (walls) {
			walls.step(f.eyes, f.hero, f.overview, f.cutWalls, f.dt, f.foes, f.focus)
		}
		for (const m of gate.sides) m.visible = !sideHidden(f.side)
		if (walls)
			for (const w of walls.list)
				if (!w.seen) w.object.visible = false
				else if (!gate.sides.includes(w.object)) w.object.visible = true
		for (const post of terrain.standing()) {
			const to = pillarWant({
				close: f.close,
				star: f.star && f.star.group.position,
				cam: f.cam,
				post,
				head: f.head,
				foeWalks: f.foeWalks,
				aim: f.aim,
				path: f.path,
				observe: f.observe,
				mineY: f.mineY,
				mine: f.mine,
				subject: f.subject,
				acting: !!post.run || post === terrain.pillars[f.held],
			})
			post.seen = f.cutNow ? to : post.seen + (to - post.seen) * (1 - Math.exp(-f.dt * 10))
			terrain.seePillar(terrain.pillars.indexOf(post), post.seen)
		}
	}
}
