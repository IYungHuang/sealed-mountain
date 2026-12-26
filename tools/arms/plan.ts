// 替每位英雄的每個動作規劃手臂：拳頭繞握柄轉多少、手肘往哪擺。
// 整段動作一起算（動態規劃，先粗後細），在「手腕不折、前臂不擰、兩臂不穿過彼此、手肘不瞬移、少偏離原動作」之間取捨。
// 模型或動作改了要重跑：npx tsx tools/arms/plan.ts [hero_knight_courier …]
import { mkdirSync, writeFileSync } from 'node:fs'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { forearmTwist, segmentsApart } from '../../client/game/pose/anatomy.js'
import { BossCine } from '../../client/game/core.js'
import { type ArmPlan } from '../../client/game/pose/armPlan.js'
import { BowLayer } from '../../client/game/pose/bow.js'
import { PoseStack } from '../../client/game/pose/layer.js'
import { elbowAt, HERO_WRISTS, WristLayer } from '../../client/game/pose/wrist.js'
import { loadHero } from '../../test/helpers.js'

const HEROES = [
	'hero_knight_courier',
	'hero_mage_timer',
	'hero_archer_warden',
	'hero_paladin_crier',
]
const HZ = 60
const RAD = Math.PI / 180
const LOOPS = ['Idle', 'Run', 'Walk']
/** 前臂扭到幾度以內不費力；兩隻前臂的中心線至少隔多遠（手臂約 0.12 粗） */
const COMFY = 60
const CLEAR = 0.12

type Arm = ReturnType<WristLayer['arms']>[number] & { other?: { elbow: any; wrist: any } }
interface Option {
	/** 拳頭的角度、手肘在圓上的角度 */
	spin: number
	side: number
	elbow: any
	wrist: any
	cost: number
}

/** 手肘在圓上的位置用角度表示；0 是動作檔原本那一側 */
function option(arm: Arm, spin: number, side: number): Option {
	const { shoulder, upper, lower, hold } = arm
	const line = new THREE.Vector3()
	const turn = new THREE.Quaternion()
	const back = hold.clone().invert()
	const wristAt = () =>
		arm.wrist.clone().applyQuaternion(turn).applyQuaternion(hold).add(arm.origin)
	const elbowFor = (wrist: any) => {
		line.subVectors(wrist, shoulder).normalize()
		const pole = arm.elbow.clone().sub(shoulder)
		pole.addScaledVector(line, -pole.dot(line))
		if (pole.lengthSq() < 1e-8) pole.set(0, -1, 0).cross(line)
		pole.applyAxisAngle(line, side * arm.free).add(shoulder)
		return elbowAt(THREE, shoulder, wrist, pole, upper, lower)
	}
	arm.spec.grip.at(THREE, spin, turn)
	for (let i = 0; i < 2; i++) {
		const wrist = wristAt()
		const want = wrist.clone().sub(elbowFor(wrist)).normalize().applyQuaternion(back)
		arm.spec.grip.at(THREE, spin, turn)
		arm.spec.grip.settle(THREE, arm.along, want, turn)
	}
	const wrist = wristAt()
	const elbow = elbowFor(wrist)
	const way = wrist.clone().sub(elbow)
	const bend = arm.along.clone().applyQuaternion(turn).applyQuaternion(hold).angleTo(way) / RAD
	const lack = Math.max(0, wrist.distanceTo(shoulder) - (upper + lower) * 0.99)
	const off = elbow.distanceTo(arm.elbow)
	const thumb = arm.spec.grip.thumbOf()
	const toward = thumb && new THREE.Vector3(...thumb).applyQuaternion(turn).applyQuaternion(hold)
	const twist = toward
		? forearmTwist(shoulder, elbow, wrist, toward, arm.spec.fist === 'FistL')
		: null
	const wrung = Math.max(0, Math.abs(twist ?? 0) - COMFY)
	const near = arm.other
		? Math.max(0, CLEAR - segmentsApart(elbow, wrist, arm.other.elbow, arm.other.wrist))
		: 0
	const cost =
		(Math.max(0, bend - 30) / 30) ** 2 +
		(Math.max(0, bend - 65) / 8) ** 2 +
		(wrung / 30) ** 2 +
		(near / 0.035) ** 2 +
		6 * (lack / 0.03) ** 2 +
		0.2 * (off / 0.2) ** 2
	return { spin, side, elbow: elbow.sub(shoulder), wrist, cost }
}

/** 相鄰兩格：手肘比原動作多動多少、拳頭轉多快 */
function hop(a: Option, b: Option, raw: number): number {
	const dx = a.elbow.x - b.elbow.x
	const dy = a.elbow.y - b.elbow.y
	const dz = a.elbow.z - b.elbow.z
	const far = Math.sqrt(dx * dx + dy * dy + dz * dz)
	const more = Math.max(0, far - raw)
	const spin = (a.spin - b.spin) / RAD
	return 1.2 * (more / 0.03) ** 2 + 0.05 * (far / 0.05) ** 2 + 0.25 * (spin / 15) ** 2
}

function best(rows: Option[][], raws: number[], near: (a: Option, b: Option) => boolean): Option[] {
	let score = rows[0].map((o) => o.cost)
	const from: number[][] = []
	for (let t = 1; t < rows.length; t++) {
		const came: number[] = []
		const next = rows[t].map((b, j) => {
			let low = Infinity
			rows[t - 1].forEach((a, i) => {
				if (score[i] >= low || !near(a, b)) return
				const s = score[i] + hop(a, b, raws[t])
				if (s < low) ((low = s), (came[j] = i))
			})
			return low + b.cost
		})
		score = next
		from.push(came)
	}
	let at = score.indexOf(Math.min(...score))
	const path = [rows[rows.length - 1][at]]
	for (let t = rows.length - 1; t > 0; t--) {
		at = from[t - 1][at]
		path.unshift(rows[t - 1][at])
	}
	return path
}

const span = (from: number, to: number, step: number) => {
	const out: number[] = []
	for (let a = from; a <= to + 1e-6; a += step) out.push(a * RAD)
	return out
}

/** ends：頭尾要接得上待機的角度 */
function route(frames: Arm[], idle: Option | null): Option[] {
	const spins = frames[0].spec.grip.spins
	const raws = frames.map((f, t) => {
		if (!t) return 0
		const past = frames[t - 1]
		return f.elbow.clone().sub(f.shoulder).distanceTo(past.elbow.clone().sub(past.shoulder))
	})
	const ends = (row: Option[], t: number) => {
		if (idle !== null && (t === 0 || t === frames.length - 1))
			for (const o of row)
				o.cost +=
					1.5 * ((o.spin - idle.spin) / (60 * RAD)) ** 2 +
					2 * (o.elbow.distanceTo(idle.elbow) / 0.2) ** 2
		return row
	}
	const rough = frames.map((f, t) =>
		ends(
			(spins ? span(-210, 210, 15) : [0]).flatMap((a) =>
				span(-160, 180, 20).map((s) => option(f, a, s)),
			),
			t,
		),
	)
	let path = best(rough, raws, (a, b) => Math.abs(a.spin - b.spin) < 47 * RAD)
	for (const step of [5, 1.5]) {
		const fine = frames.map((f, t) =>
			ends(
				(spins ? span(-2 * step, 2 * step, step) : [0]).flatMap((a) =>
					span(-2 * step, 2 * step, step).map((s) => option(f, path[t].spin + a, path[t].side + s)),
				),
				t,
			),
		)
		path = best(fine, raws, () => true)
	}
	return path
}

async function plan(kind: number): Promise<ArmPlan> {
	const { scene, animations } = await loadHero(HEROES[kind])
	const mixer = new THREE.AnimationMixer(scene)
	const bow = BowLayer.create(THREE, scene)
	const wrists = WristLayer.create(THREE, scene, HERO_WRISTS[kind], bow)!
	const stack = new PoseStack([bow])
	const clips: Record<string, Record<string, number[]>> = {}
	const idle: Record<string, Option> = {}
	const order = [...animations].sort((a, b) => +(b.name === 'Idle') - +(a.name === 'Idle'))
	for (const clip of order) {
		mixer.stopAllAction()
		const action = mixer.clipAction(clip).reset().play()
		action.paused = true
		const count = Math.ceil(clip.duration * HZ) + 1
		const captured = BossCine.CAPTURED.includes(clip.name) ? 1 : 0
		const at = (i: number) => {
			stack.restore()
			action.time = Math.min(clip.duration, i / HZ)
			mixer.update(0)
			stack.step({ dt: 1 / HZ, floorY: 0, captured })
			scene.updateWorldMatrix(true, true)
			return wrists.arms().map((arm) => ({ ...arm, back: arm.parent.matrixWorld.clone().invert() }))
		}
		for (let i = 0; i < 30; i++) at(0)
		const frames = Array.from({ length: count }, (_, i) => at(i))
		clips[clip.name] = {}
		const specs = HERO_WRISTS[kind]
		const done: Option[][] = []
		// 兩手握同一根柄：先各自走，再照著另一隻手讓開
		const both = specs.length === 2 && specs[0].hold === specs[1].hold
		for (const h of both ? [0, 1, 0] : specs.keys()) {
			const spec = specs[h]
			const own: Arm[] = frames.map((f, t) => {
				const other = both && done[1 - h]?.[t]
				if (!other) return f[h]
				const elbow = other.elbow.clone().add(f[1 - h].shoulder)
				return { ...f[h], other: { elbow, wrist: other.wrist } }
			})
			// 循環的動作接三遍，取中間那遍，頭尾才接得上
			const loop = LOOPS.includes(clip.name)
			const long = loop ? [...own, ...own, ...own] : own
			const path = route(long, idle[spec.fist] ?? null).slice(
				loop ? count : 0,
				loop ? count * 2 : count,
			)
			done[h] = path
			if (clip.name === 'Idle') idle[spec.fist] = path[0]
			clips[clip.name][spec.fist] = path.flatMap((o, t) => {
				const p = o.elbow.clone().add(own[t].shoulder).applyMatrix4(own[t].back)
				return [o.spin, p.x, p.y, p.z].map((v) => +v.toFixed(3))
			})
		}
	}
	return { hz: HZ, clips }
}

const only = process.argv.slice(2)
mkdirSync('client/game/pose/plans', { recursive: true })
for (const [kind, hero] of HEROES.entries()) {
	if (only.length && !only.includes(hero)) continue
	const t = Date.now()
	writeFileSync(`client/game/pose/plans/${hero}.json`, JSON.stringify(await plan(kind)) + '\n')
	console.log(hero, `${((Date.now() - t) / 1000).toFixed(0)} 秒`)
}
