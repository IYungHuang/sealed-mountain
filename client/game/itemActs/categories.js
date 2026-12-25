// 五類道具使用動作的子類別：喝/吃、抹在身上、抹在武器上、丟向敵人、用工具（扇與影灰）。
import * as THREE from 'three/webgpu'
import { clamp, lerp, smooth } from '../ease.js'
import { ItemAct } from './act.js'
import { HERO_ITEM_HANDS, weaponSegment } from './pose.js'

const TMP_A = new THREE.Vector3()
const TMP_B = new THREE.Vector3()
const TMP_C = new THREE.Vector3()
const TMP_Q = new THREE.Quaternion()
const TMP_E = new THREE.Euler()
const UP = new THREE.Vector3(0, 1, 0)

/** 用道具時身體底下墊哪個動作 */
const under = (heroKind) => HERO_ITEM_HANDS[heroKind]?.clip ?? 'Ward'

function boneWorld(hero, name, out) {
	const sk = hero?.skinned?.skeleton
	const bone = sk && sk.bones.find((b) => b.name === name)
	if (!bone) return null
	bone.updateWorldMatrix(true, false)
	return out.setFromMatrixPosition(bone.matrixWorld)
}

/** 取得英雄用來拿道具那隻手的實際世界座標（避免手臂長度受限時道具懸空） */
function handAnchorWorld(hero, side, out) {
	const fistName = side === 'right' ? 'FistR' : 'FistL'
	const handName = side === 'right' ? 'HandR' : 'HandL'
	if (boneWorld(hero, fistName, out)) return out
	if (boneWorld(hero, handName, out)) return out
	return null
}

/** 雙手拿工具時的中點世界座標 */
function bothHandsAnchorWorld(hero, out) {
	const l = handAnchorWorld(hero, 'left', new THREE.Vector3())
	const r = handAnchorWorld(hero, 'right', new THREE.Vector3())
	if (l && r) return out.copy(l).add(r).multiplyScalar(0.5)
	return l ? out.copy(l) : r ? out.copy(r) : null
}

function forwardOf(hero, out) {
	const yaw = hero?.yaw ?? Math.PI
	return out.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize()
}

function rightOf(hero, out) {
	const yaw = hero?.yaw ?? Math.PI
	return out.set(Math.cos(yaw), 0, -Math.sin(yaw)).normalize()
}

/** 取得目標身上某部位的世界座標（若骨架沒有則用站位推算） */
function zoneWorld(hero, zone, out) {
	const p = hero?.group?.position
	const base = new THREE.Vector3(p ? p.x : 0, p ? p.y : 0.35, p ? p.z : 0)
	if (hero?.group?.parent) hero.group.parent.localToWorld(base)
	const fwd = forwardOf(hero, new THREE.Vector3())
	if (zone === 'mouth') {
		if (boneWorld(hero, 'Head', out))
			return out.addScaledVector(fwd, 0.24).add(new THREE.Vector3(0, 0.04, 0))
		return out
			.copy(base)
			.add(new THREE.Vector3(0, 1.56, 0))
			.addScaledVector(fwd, 0.24)
	}
	if (zone === 'chest') {
		if (boneWorld(hero, 'Chest', out)) return out.addScaledVector(fwd, 0.28)
		return out
			.copy(base)
			.add(new THREE.Vector3(0, 1.24, 0))
			.addScaledVector(fwd, 0.28)
	}
	if (zone === 'torso') {
		if (boneWorld(hero, 'Spine', out))
			return out.addScaledVector(fwd, 0.26).add(new THREE.Vector3(0, 0.14, 0))
		return out
			.copy(base)
			.add(new THREE.Vector3(0, 1.08, 0))
			.addScaledVector(fwd, 0.26)
	}
	if (zone === 'legs') {
		const foot = boneWorld(hero, 'RightLowerLeg', out) || boneWorld(hero, 'LeftLowerLeg', out)
		if (foot) return foot.addScaledVector(fwd, 0.18).add(new THREE.Vector3(0, 0.12, 0))
		return out
			.copy(base)
			.add(new THREE.Vector3(0, 0.56, 0))
			.addScaledVector(fwd, 0.22)
	}
	// 'boots'
	const boot = boneWorld(hero, 'RightFoot', out) || boneWorld(hero, 'LeftFoot', out)
	if (boot) return boot.addScaledVector(fwd, 0.14).add(new THREE.Vector3(0, 0.09, 0))
	return out
		.copy(base)
		.add(new THREE.Vector3(0, 0.16, 0))
		.addScaledVector(fwd, 0.22)
}

/** 拿著道具時的角色通用位置：若對象是隊友則朝隊友微微跨出 */
function allyReach(run, k, env) {
	const from = env.heroes[run.seat]
	const to = env.heroes[run.toSeat]
	if (!from || !to || run.seat === run.toSeat) return 0
	return smooth(0.08, 0.34, k) * (1 - smooth(0.72, 1.0, k))
}

/** 1. 喝、吃：拿到嘴邊、傾倒／飲用、放下；對象是隊友則先遞過去 */
export class DrinkAct extends ItemAct {
	constructor(spec) {
		super({ duration: 820, drawEnd: 0.22, actEnd: 0.78, effectAt: 0.56, ...spec })
		this.tilt = spec.tilt ?? -0.85
	}

	baseClip(heroKind) {
		return { clip: under(heroKind), clipT: (k) => 0.08 + Math.sin(k * Math.PI) * 0.24 }
	}

	poseAt(run, k, rig) {
		const isMate = run.seat !== run.toSeat && rig.toHero
		const cfg = HERO_ITEM_HANDS[rig.kind] || HERO_ITEM_HANDS[0]
		const hand = cfg.freeHand
		const stowIndices = cfg.stowOnFree
		const w = smooth(0, 0.24, k) * (1 - smooth(0.76, 1.0, k))
		if (w <= 0.001) return null
		if (isMate) {
			const target = zoneWorld(rig.toHero, 'chest', new THREE.Vector3())
			return {
				weight: w,
				hand,
				stowIndices,
				target,
				spinePitch: 0.14 * w,
			}
		}
		const mouth = zoneWorld(rig.hero, 'mouth', new THREE.Vector3())
		const drinkW = smooth(0.32, 0.52, k) * (1 - smooth(0.68, 0.85, k))
		return {
			weight: w,
			hand,
			stowIndices,
			target: mouth,
			headPitch: -0.22 * drinkW,
		}
	}

	placeProp(run, k, _dt, env) {
		const mesh = run.mesh
		if (!mesh) return
		const hero = env.heroes[run.seat]
		const targetHero = env.heroes[run.toSeat] || hero
		const isMate = run.seat !== run.toSeat && !!env.heroes[run.toSeat]
		const sc = this.scale * this.drawScale(k)
		if (sc <= 0.01) {
			this.setOpacity(mesh, 0)
			return
		}
		this.setOpacity(mesh, Math.min(1, sc * 1.4))
		mesh.scale.setScalar(sc)

		const cfg = HERO_ITEM_HANDS[hero?.kind] || HERO_ITEM_HANDS[0]
		const pos = TMP_C
		if (isMate) {
			const grip = handAnchorWorld(hero, cfg.freeHand, TMP_A) || zoneWorld(hero, 'torso', TMP_A)
			const mouth = zoneWorld(targetHero, 'mouth', TMP_B)
			// 先遞給隊友再落到他嘴邊，0.5 以前穩穩留在出手的人手上
			if (k < 0.48) {
				pos.copy(grip)
			} else {
				const t = smooth(0.48, 0.72, k)
				pos.copy(grip).lerp(mouth, t)
				pos.y += Math.sin(t * Math.PI) * 0.14
			}
		} else {
			if (!handAnchorWorld(hero, cfg.freeHand, pos)) {
				const hip = zoneWorld(hero, 'torso', TMP_A)
				const mouth = zoneWorld(targetHero, 'mouth', TMP_B)
				const up = smooth(0.08, 0.36, k) * (1 - smooth(0.76, 1.0, k))
				pos.copy(hip).lerp(mouth, up)
			}
		}
		env.stageRig.worldToLocal(pos)
		mesh.position.copy(pos)
		const pour = smooth(0.38, 0.55, k) * (1 - smooth(0.68, 0.82, k))
		const yaw = targetHero?.yaw ?? hero?.yaw ?? Math.PI
		TMP_E.set(this.gripTurn[0] + this.tilt * pour, yaw + this.gripTurn[1], this.gripTurn[2])
		mesh.rotation.copy(TMP_E)
	}

	stepFx(run, k, prevK, _dt, env) {
		const target = env.heroes[run.toSeat] || env.heroes[run.seat]
		if (!target || !target.group.visible) return
		const { x, z } = target.group.position
		if (prevK < this.effectAt && k >= this.effectAt) {
			env.ring({ x, y: 0.44, z, size: 1.5, color: this.color, life: 720, ground: true })
			env.sparks({
				x,
				y: 1.45,
				z,
				count: 26,
				speed: 0.65,
				dy: this.rise,
				color: this.color,
				life: 1.0,
				size: 0.026,
				spread: 0.45,
			})
			env.smoke({ x, y: 1.55, z, size: 0.48, color: this.color, vy: 0.65, life: 680 })
		}
	}
}

/** 2. 抹在身上：依照 zone（chest / torso / legs / boots）把道具抹到對應位置 */
export class ApplyBodyAct extends ItemAct {
	constructor(spec) {
		super({ duration: 840, drawEnd: 0.2, actEnd: 0.8, effectAt: 0.52, ...spec })
		this.zone = spec.zone ?? 'chest'
	}

	baseClip(heroKind) {
		if (this.zone === 'boots' || this.zone === 'legs') {
			return { clip: under(heroKind), clipT: (k) => 0.14 + Math.sin(k * Math.PI) * 0.18 }
		}
		return { clip: under(heroKind), clipT: (k) => 0.08 + Math.sin(k * Math.PI) * 0.26 }
	}

	poseAt(run, k, rig) {
		const targetHero = run.seat !== run.toSeat && rig.toHero ? rig.toHero : rig.hero
		const cfg = HERO_ITEM_HANDS[rig.kind] || HERO_ITEM_HANDS[0]
		const w = smooth(0, 0.2, k) * (1 - smooth(0.8, 1.0, k))
		if (w <= 0.001) return null
		const pt = zoneWorld(targetHero, this.zone, new THREE.Vector3())
		const right = rightOf(targetHero, new THREE.Vector3())
		const rub = Math.sin(clamp((k - 0.22) / 0.52, 0, 1) * Math.PI * 3)
		pt.addScaledVector(right, rub * 0.14)
		const spinePitch = this.zone === 'boots' ? 0.52 * w : this.zone === 'legs' ? 0.34 * w : 0.08 * w
		return {
			weight: w,
			hand: cfg.freeHand,
			stowIndices: cfg.stowOnFree,
			target: pt,
			spinePitch,
		}
	}

	placeProp(run, k, _dt, env) {
		const mesh = run.mesh
		if (!mesh) return
		const targetHero = env.heroes[run.toSeat] || env.heroes[run.seat]
		const sc = this.scale * this.drawScale(k)
		if (sc <= 0.01) {
			this.setOpacity(mesh, 0)
			return
		}
		this.setOpacity(mesh, Math.min(1, sc * 1.4))
		mesh.scale.setScalar(sc)

		const hero = env.heroes[run.seat]
		const cfg = HERO_ITEM_HANDS[hero?.kind] || HERO_ITEM_HANDS[0]
		const rub = Math.sin(clamp((k - 0.2) / 0.56, 0, 1) * Math.PI * 3)
		const pt = handAnchorWorld(hero, cfg.freeHand, TMP_A)
		if (!pt) {
			zoneWorld(targetHero, this.zone, TMP_A)
			const right = rightOf(targetHero, TMP_B)
			const fwd = forwardOf(targetHero, TMP_C)
			TMP_A.addScaledVector(right, rub * 0.16).addScaledVector(fwd, 0.08)
		}
		env.stageRig.worldToLocal(TMP_A)
		mesh.position.copy(TMP_A)
		const yaw = targetHero?.yaw ?? Math.PI
		mesh.rotation.set(
			this.gripTurn[0] + 0.18 * rub,
			yaw + this.gripTurn[1],
			this.gripTurn[2] + 0.22 * rub,
		)
	}

	stepFx(run, k, prevK, _dt, env) {
		const target = env.heroes[run.toSeat] || env.heroes[run.seat]
		if (!target || !target.group.visible) return
		const { x, z } = target.group.position
		const fxY = this.zone === 'boots' ? 0.26 : this.zone === 'legs' ? 0.62 : 1.15
		const spread = this.zone === 'boots' ? 0.34 : 0.5
		if (k > this.drawEnd && k < this.actEnd) {
			run.fxCd = (run.fxCd || 0) - 1
			if (run.fxCd <= 0) {
				run.fxCd = 4
				env.sparks({
					x: x + Math.sin(k * 18) * 0.2,
					y: fxY,
					z,
					count: 3,
					speed: 0.45,
					dy: this.rise * 0.45,
					color: this.color,
					life: 0.55,
					size: 0.022,
					spread: 0.2,
				})
			}
		}
		if (prevK < this.effectAt && k >= this.effectAt) {
			env.ring({ x, y: 0.44, z, size: 1.5, color: this.color, life: 700, ground: true })
			env.sparks({
				x,
				y: fxY,
				z,
				count: 28,
				speed: 0.7,
				dy: this.rise,
				color: this.color,
				life: 0.95,
				size: 0.026,
				spread,
			})
		}
	}
}

/** 3. 抹在武器上：手沿著兵器從握把一路抹到尖端，光與效果跟著手推進 */
export class CoatWeaponAct extends ItemAct {
	constructor(spec) {
		super({ duration: 860, drawEnd: 0.22, actEnd: 0.8, effectAt: 0.78, ...spec })
		this.element = spec.element ?? 'fire'
	}

	baseClip(heroKind) {
		return { clip: under(heroKind), clipT: (k) => 0.1 + Math.sin(k * Math.PI) * 0.16 }
	}

	wipeProgress(k) {
		return clamp((k - this.drawEnd) / Math.max(0.08, this.actEnd - this.drawEnd), 0, 1)
	}

	wipeOf(run, k, env) {
		const hero = env.heroes[run.seat]
		if (!hero) return null
		const seg = weaponSegment(THREE, hero, hero.kind)
		return {
			element: this.element,
			progress: this.wipeProgress(k),
			base: seg.base,
			tip: seg.tip,
		}
	}

	poseAt(run, k, rig) {
		const w = smooth(0, 0.22, k) * (1 - smooth(0.82, 1.0, k))
		if (w <= 0.001) return null
		const cfg = HERO_ITEM_HANDS[rig.kind] || HERO_ITEM_HANDS[0]
		// 聖騎士右手拿錘，左手抹錘時把盾暫時收到背後
		const hand = rig.kind === 3 ? 'left' : cfg.freeHand
		const stowIndices = rig.kind === 3 ? [0] : []
		const seg = weaponSegment(THREE, rig.hero, rig.kind)
		const p = this.wipeProgress(k)
		const pt = seg.base.clone().lerp(seg.tip, p)
		return {
			weight: w,
			hand,
			stowIndices,
			target: pt,
		}
	}

	placeProp(run, k, _dt, env) {
		const mesh = run.mesh
		if (!mesh) return
		const hero = env.heroes[run.seat]
		const sc = this.scale * this.drawScale(k)
		if (sc <= 0.01) {
			this.setOpacity(mesh, 0)
			return
		}
		this.setOpacity(mesh, Math.min(1, sc * 1.4))
		mesh.scale.setScalar(sc)

		const hand =
			hero?.kind === 3 ? 'left' : (HERO_ITEM_HANDS[hero?.kind] || HERO_ITEM_HANDS[0]).freeHand
		const seg = weaponSegment(THREE, hero, hero.kind)
		const p = this.wipeProgress(k)
		const pt = handAnchorWorld(hero, hand, TMP_A) || seg.base.clone().lerp(seg.tip, p)
		env.stageRig.worldToLocal(pt)
		mesh.position.copy(pt)
		const yaw = hero?.yaw ?? Math.PI
		mesh.rotation.set(this.gripTurn[0] + 0.35, yaw + this.gripTurn[1], this.gripTurn[2] - 0.25)
	}

	stepFx(run, k, prevK, _dt, env) {
		const hero = env.heroes[run.seat]
		if (!hero || !hero.group.visible) return
		const seg = weaponSegment(THREE, hero, hero.kind)
		const p = this.wipeProgress(k)
		// 只在手走過的那一段冒光與煙，不搶在手前面
		if (k > this.drawEnd && k < this.actEnd) {
			const at = seg.base.clone().lerp(seg.tip, p)
			env.stageRig.worldToLocal(at)
			env.sparks({
				x: at.x,
				y: at.y,
				z: at.z,
				count: 4,
				speed: 0.65,
				dy: this.element === 'ice' ? -0.35 : 0.75,
				color: this.color,
				life: 0.48,
				size: 0.024,
				spread: 0.08,
			})
			if (p > 0.1) {
				const trailPt = seg.base.clone().lerp(seg.tip, Math.random() * p)
				env.stageRig.worldToLocal(trailPt)
				env.smoke({
					x: trailPt.x,
					y: trailPt.y,
					z: trailPt.z,
					size: 0.26,
					color: this.color,
					vy: this.element === 'ice' ? -0.15 : 0.45,
					life: 280,
				})
			}
		}
		if (prevK < this.effectAt && k >= this.effectAt) {
			const tip = seg.tip.clone()
			env.stageRig.worldToLocal(tip)
			env.sparks({
				x: tip.x,
				y: tip.y,
				z: tip.z,
				count: 26,
				speed: 1.4,
				dy: this.rise * 0.6,
				color: this.color,
				life: 0.65,
				size: 0.028,
				spread: 0.18,
			})
		}
	}
}

/** 4. 丟向敵人：從手揮出去沿拋物線飛，撞上目標後炸開（迷菇粉炸在頭頂、石灰粉炸在身上） */
export class HurlAct extends ItemAct {
	constructor(spec) {
		super({ duration: 840, drawEnd: 0.18, actEnd: 0.74, effectAt: 0.72, ...spec })
		this.aim = spec.aim ?? 'body'
		this.releaseAt = spec.releaseAt ?? 0.32
	}

	baseClip() {
		return { clip: 'Throw', clipT: (k) => 0.04 + k * 0.75 }
	}

	poseAt(run, k, rig) {
		if (k >= this.releaseAt) return null
		const cfg = HERO_ITEM_HANDS[rig.kind] || HERO_ITEM_HANDS[0]
		const w = smooth(0, 0.2, k) * (1 - smooth(this.releaseAt - 0.06, this.releaseAt, k))
		if (w <= 0.001) return null
		const chest = zoneWorld(rig.hero, 'chest', new THREE.Vector3())
		const back = forwardOf(rig.hero, new THREE.Vector3()).multiplyScalar(-0.22)
		return {
			weight: w,
			hand: cfg.freeHand,
			stowIndices: cfg.stowOnFree,
			target: chest.add(back).add(new THREE.Vector3(0, 0.25, 0)),
		}
	}

	targetPoint(run, env) {
		if (this.aim === 'head' && env.headAt) return env.headAt(run.foeId)
		return env.bodyAt(run.foeId)
	}

	placeProp(run, k, _dt, env) {
		const mesh = run.mesh
		if (!mesh) return
		if (k >= this.effectAt) {
			this.setOpacity(mesh, 0)
			return
		}
		const hero = env.heroes[run.seat]
		const goal = this.targetPoint(run, env)
		if (k < this.releaseAt) {
			const sc = this.scale * smooth(0, 0.16, k)
			this.setOpacity(mesh, Math.min(1, sc * 1.6))
			mesh.scale.setScalar(sc)
			const cfg = HERO_ITEM_HANDS[hero?.kind] || HERO_ITEM_HANDS[0]
			const handPt = handAnchorWorld(hero, cfg.freeHand, TMP_A)
			if (!handPt) {
				zoneWorld(hero, 'chest', TMP_A)
				TMP_A.y += 0.28 * smooth(0.12, this.releaseAt, k)
			}
			env.stageRig.worldToLocal(TMP_A)
			mesh.position.copy(TMP_A)
			const windBack = smooth(0.12, this.releaseAt, k)
			mesh.rotation.set(windBack * -0.5, hero?.yaw ?? Math.PI, 0)
			if (!run.launchAt) run.launchAt = TMP_A.clone()
			else run.launchAt.copy(TMP_A)
			return
		}
		// 空中飛行段：放大以便俯視辨識
		const fk = clamp((k - this.releaseAt) / (this.effectAt - this.releaseAt), 0, 1)
		const start = run.launchAt || env.stageRig.worldToLocal(zoneWorld(hero, 'chest', TMP_A))
		const end = TMP_B.set(goal.x, goal.y, goal.z)
		const pos = TMP_C.copy(start).lerp(end, fk)
		pos.y += Math.sin(fk * Math.PI) * (this.aim === 'head' ? 1.8 : 1.15)
		mesh.position.copy(pos)
		mesh.scale.setScalar(this.scale * lerp(1, 1.65, smooth(0, 0.3, fk)))
		mesh.rotation.set(fk * 8.5, (hero?.yaw ?? Math.PI) + fk * 4, fk * 5.2)
		this.setOpacity(mesh, 1)
	}

	stepFx(run, k, prevK, _dt, env) {
		const goal = this.targetPoint(run, env)
		if (k >= this.releaseAt && k < this.effectAt && run.mesh) {
			const p = run.mesh.position
			env.sparks({
				x: p.x,
				y: p.y,
				z: p.z,
				count: 2,
				speed: 0.4,
				dy: 0.15,
				color: this.color,
				life: 0.35,
				size: 0.022,
				spread: 0.08,
			})
		}
		if (prevK < this.effectAt && k >= this.effectAt) {
			const spread = this.aim === 'head' ? 0.65 : 0.95
			for (const [side, up] of [
				[0, 0.35],
				[-0.45, 0.05],
				[0.45, 0.1],
				[0, -0.3],
			]) {
				env.smoke({
					x: goal.x + side,
					y: goal.y + up,
					z: goal.z,
					size: this.aim === 'head' ? 2.0 : 2.4,
					color: this.color,
					vy: this.aim === 'head' ? 0.15 : -0.3,
					life: 1450,
				})
			}
			env.sparks({
				x: goal.x,
				y: goal.y,
				z: goal.z,
				count: 52,
				speed: this.aim === 'head' ? 1.8 : 1.5,
				dy: this.rise,
				color: this.color,
				life: 1.25,
				size: 0.028,
				spread,
			})
		}
	}
}

/** 5a. 用工具（爐扇）：收起武器、雙手握扇展開、朝目標方向揮出強風 */
export class FanAct extends ItemAct {
	constructor(spec) {
		super({
			hand: 'both',
			blocksTurn: true,
			duration: 880,
			drawEnd: 0.24,
			actEnd: 0.82,
			effectAt: 0.42,
			scale: 1.18,
			...spec,
		})
	}

	baseClip(heroKind) {
		return { clip: under(heroKind), clipT: (k) => 0.1 + clamp((k - 0.18) / 0.5, 0, 1) * 0.42 }
	}

	poseAt(run, k, rig) {
		const w = smooth(0, 0.22, k) * (1 - smooth(0.82, 1.0, k))
		if (w <= 0.001) return null
		const chest = zoneWorld(rig.hero, 'chest', new THREE.Vector3())
		const fwd = forwardOf(rig.hero, new THREE.Vector3())
		const right = rightOf(rig.hero, new THREE.Vector3())
		const sweep = smooth(0.24, 0.56, k)
		const center = chest
			.clone()
			.addScaledVector(fwd, 0.24 + sweep * 0.36)
			.addScaledVector(right, lerp(-0.34, 0.28, sweep))
		return {
			weight: w,
			hand: 'both',
			stowAll: true,
			leftTarget: center.clone().addScaledVector(right, -0.07),
			rightTarget: center.clone().addScaledVector(right, 0.07),
			spinePitch: 0.12 * sweep * w,
		}
	}

	placeProp(run, k, _dt, env) {
		const mesh = run.mesh
		if (!mesh) return
		const hero = env.heroes[run.seat]
		const open = smooth(0.05, 0.26, k)
		const baseScale = this.scale * this.drawScale(k)
		if (baseScale <= 0.01) {
			this.setOpacity(mesh, 0)
			return
		}
		this.setOpacity(mesh, Math.min(1, baseScale * 1.4))
		// 扇面從收攏展開
		mesh.scale.set(baseScale * lerp(0.35, 1.05, open), baseScale, baseScale)

		const sweep = smooth(0.24, 0.56, k)
		const mid = bothHandsAnchorWorld(hero, TMP_A)
		if (!mid) {
			zoneWorld(hero, 'chest', TMP_A)
			const fwd = forwardOf(hero, TMP_B)
			const right = rightOf(hero, TMP_C)
			TMP_A.addScaledVector(fwd, 0.34 + sweep * 0.42).addScaledVector(
				right,
				lerp(-0.34, 0.28, sweep),
			)
		}
		env.stageRig.worldToLocal(TMP_A)
		mesh.position.copy(TMP_A)
		const to = env.bodyAt(run.foeId)
		const o = hero?.group?.position || { x: 0, z: 0 }
		const yaw = Math.atan2(to.x - o.x, to.z - o.z)
		mesh.rotation.set(-0.35 + sweep * 0.55, yaw + lerp(-0.65, 0.55, sweep), 0)
	}

	stepFx(run, k, prevK, _dt, env) {
		const hero = env.heroes[run.seat]
		if (!hero || !hero.group.visible) return
		if (prevK < this.effectAt && k >= this.effectAt) {
			const to = env.bodyAt(run.foeId)
			const o = hero.group.position
			const far = Math.hypot(to.x - o.x, to.z - o.z) || 1
			const sx = (to.x - o.x) / far
			const sz = (to.z - o.z) / far
			for (let i = 0; i < 16; i++) {
				const d = 0.55 + (i / 16) * far * 0.85
				const off = Math.sin(i * 2.4) * 0.55
				const fast = 5.5 + (i % 3)
				env.smoke({
					x: o.x + sx * d + sz * off,
					y: 0.7 + (i % 4) * 0.35,
					z: o.z + sz * d - sx * off,
					size: 1.15,
					color: this.color,
					vx: sx * fast,
					vy: 0.22,
					vz: sz * fast,
					life: 620,
				})
			}
			env.sparks({
				...to,
				count: 42,
				speed: 2.8,
				dy: this.rise,
				color: this.color,
				life: 0.7,
				size: 0.024,
				spread: 0.8,
			})
			env.glowFoe(run.foeId, 0.22, this.color)
		}
	}
}

/** 5b. 用工具（影灰）：往腳下撒出一圈灰，讓 AshFigure 從灰中升起 */
export class AshDecoyAct extends ItemAct {
	constructor(spec) {
		super({ duration: 840, drawEnd: 0.18, actEnd: 0.76, effectAt: 0.44, ...spec })
	}

	baseClip(heroKind) {
		return { clip: under(heroKind), clipT: (k) => 0.12 + Math.sin(k * Math.PI) * 0.22 }
	}

	poseAt(run, k, rig) {
		const w = smooth(0, 0.2, k) * (1 - smooth(0.76, 1.0, k))
		if (w <= 0.001) return null
		const cfg = HERO_ITEM_HANDS[rig.kind] || HERO_ITEM_HANDS[0]
		const fwd = forwardOf(rig.hero, new THREE.Vector3())
		const right = rightOf(rig.hero, new THREE.Vector3())
		const sweep = smooth(0.18, 0.56, k)
		const ground = zoneWorld(rig.hero, 'boots', new THREE.Vector3())
			.addScaledVector(fwd, 0.35)
			.addScaledVector(right, Math.sin(sweep * Math.PI * 2) * 0.32)
		ground.y += 0.12
		return {
			weight: w,
			hand: cfg.freeHand,
			stowIndices: cfg.stowOnFree,
			target: ground,
			spinePitch: 0.38 * w,
		}
	}

	placeProp(run, k, _dt, env) {
		const mesh = run.mesh
		if (!mesh) return
		const hero = env.heroes[run.seat]
		const sc = this.scale * this.drawScale(k)
		if (sc <= 0.01) {
			this.setOpacity(mesh, 0)
			return
		}
		this.setOpacity(mesh, Math.min(1, sc * 1.4))
		mesh.scale.setScalar(sc)
		const sweep = smooth(0.18, 0.56, k)
		const cfg = HERO_ITEM_HANDS[hero?.kind] || HERO_ITEM_HANDS[0]
		const pt = handAnchorWorld(hero, cfg.freeHand, TMP_A)
		if (!pt) {
			zoneWorld(hero, 'boots', TMP_A)
			const fwd = forwardOf(hero, TMP_B)
			const right = rightOf(hero, TMP_C)
			TMP_A.addScaledVector(fwd, 0.38).addScaledVector(right, Math.sin(sweep * Math.PI * 2) * 0.36)
			TMP_A.y += 0.22
		}
		env.stageRig.worldToLocal(TMP_A)
		mesh.position.copy(TMP_A)
		const pour = smooth(0.22, 0.52, k)
		mesh.rotation.set(
			Math.PI * 0.72 * pour,
			hero?.yaw ?? Math.PI,
			Math.sin(sweep * Math.PI * 2) * 0.35,
		)
	}

	stepFx(run, k, prevK, _dt, env) {
		const hero = env.heroes[run.seat]
		if (!hero || !hero.group.visible) return
		const { x, z } = hero.group.position
		if (k > 0.2 && k < 0.62) {
			run.fxCd = (run.fxCd || 0) - 1
			if (run.fxCd <= 0) {
				run.fxCd = 3
				const a = k * Math.PI * 6
				env.smoke({
					x: x + Math.cos(a) * 0.45,
					y: 0.45,
					z: z + Math.sin(a) * 0.45,
					size: 0.65,
					color: this.color,
					vy: 0.2,
					life: 820,
				})
			}
		}
		if (prevK < this.effectAt && k >= this.effectAt) {
			env.ring({ x, y: 0.44, z, size: 1.75, color: this.color, life: 880, ground: true })
			env.sparks({
				x,
				y: 0.5,
				z,
				count: 34,
				speed: 1.1,
				dy: this.rise,
				color: this.color,
				life: 1.0,
				size: 0.026,
				spread: 0.65,
			})
		}
	}
}

void TMP_Q
void UP
