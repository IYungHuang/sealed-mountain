// 舞台上的道具演出排程器：管理每個座位正在演的道具、飛行中投擲物與打斷清理。
import { ItemKit } from './act.js'
import { ITEM_ACTS } from './catalog.js'

export class ItemStage {
	constructor(env) {
		this.env = env
		this.kit = env.kit || new ItemKit(null)
		/** seat -> run */
		this.active = new Map()
		/** 已經脫手飛在空中的道具（丟出後人被推開或換招，袋子依然要飛完炸開） */
		this.flights = []
	}

	/** 開始演一次道具；同一個人連用兩個道具會立刻收掉前一個 */
	start(
		itemOrAct,
		{ seat, toSeat = seat, foeId = /** @type {string | null} */ (null), heroReact },
	) {
		const act = typeof itemOrAct === 'string' ? ITEM_ACTS[itemOrAct] : itemOrAct
		if (!act || seat < 0 || !this.env.heroes[seat]) return null
		this.stopSeat(seat)

		const mesh = this.kit.acquire(act.node, this.env.stageRig)
		const run = {
			act,
			seat,
			toSeat,
			foeId,
			mesh,
			t: 0,
			prevK: 0,
			inHand: true,
			released: false,
			fxCd: 0,
			launchAt: null,
		}
		this.active.set(seat, run)
		if (heroReact) {
			heroReact[seat] = {
				kind: 'Item',
				t: 0,
				dur: act.duration,
				dir: 1,
				from: null,
				run,
			}
		}
		// 第 0 幀先更新一次，避免網格停在原點閃一格
		this.updateRun(run, 0, true)
		return run
	}

	/** 取得第 seat 位目前需要姿勢層達到的目標 */
	poseGoal(seat) {
		const run = this.active.get(seat)
		if (!run || !run.inHand) return null
		const k = Math.min(1, run.t / run.act.duration)
		const hero = this.env.heroes[seat]
		if (!hero || !hero.group.visible) return null
		return run.act.poseAt(run, k, {
			hero,
			toHero: this.env.heroes[run.toSeat] || null,
			kind: hero.kind,
		})
	}

	/** 若正在抹武器，回傳目前塗到的線段與進度 */
	wipeState(seat) {
		const run = this.active.get(seat)
		if (!run || !run.inHand) return null
		const k = Math.min(1, run.t / run.act.duration)
		return run.act.wipeOf(run, k, this.env)
	}

	/** 立刻清掉某位英雄手上的道具 */
	stopSeat(seat) {
		const run = this.active.get(seat)
		if (!run) return
		this.active.delete(seat)
		run.inHand = false
		if (run.mesh) {
			this.kit.release(run.mesh)
			run.mesh = null
		}
		const hero = this.env.heroes[seat]
		if (hero) hero.itemHand = null
	}

	/** 每幀推進全部進行中與飛行中的道具（dt 單位：毫秒） */
	step(dv, heroReact) {
		for (const [seat, run] of [...this.active]) {
			// 若角色開始出招、移動、格擋、受擊或換下一個道具，立刻把手上的東西收走
			const react = heroReact ? heroReact[seat] : null
			if (run.inHand && heroReact && (!react || react.run !== run)) {
				if (run.released) {
					// 投擲已離手：轉入飛行清單讓它炸開，但清掉手部控制
					run.inHand = false
					this.active.delete(seat)
					this.flights.push(run)
					continue
				}
				this.stopSeat(seat)
				continue
			}
			run.t += dv
			this.updateRun(run, dv, false)
			const hero = this.env.heroes[seat]
			if (hero) hero.itemHand = this.poseGoal(seat)
			if (run.t >= run.act.duration) this.stopSeat(seat)
		}

		for (let i = this.flights.length - 1; i >= 0; i--) {
			const run = this.flights[i]
			run.t += dv
			this.updateRun(run, dv, false)
			if (run.t >= run.act.duration) {
				if (run.mesh) {
					this.kit.release(run.mesh)
					run.mesh = null
				}
				this.flights.splice(i, 1)
			}
		}
	}

	updateRun(run, dv, initial) {
		const k = Math.max(0, Math.min(1, run.t / run.act.duration))
		if (run.act.releaseAt !== undefined && k >= run.act.releaseAt) run.released = true
		run.act.placeProp(run, k, dv, this.env)
		if (!initial) run.act.stepFx(run, k, run.prevK, dv, this.env)
		run.prevK = k
	}

	/** 換場、結算、強制取消時清空全部手上與飛行中道具 */
	clear() {
		for (const seat of [...this.active.keys()]) this.stopSeat(seat)
		for (const run of this.flights) {
			if (run.mesh) {
				this.kit.release(run.mesh)
				run.mesh = null
			}
		}
		this.flights.length = 0
	}

	/** 還有沒有任何道具在手上或飛在空中 */
	busy() {
		return this.active.size > 0 || this.flights.length > 0
	}
}
