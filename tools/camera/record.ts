// 錄下一場固定戰鬥每一幀的鏡頭：位置、旋轉（含滾轉）、視角、作主的是哪一層，以及替鏡頭讓路的東西淡到多少。
// 規則與畫面共用同一個虛擬時鐘、逐格推進，亂數固定，所以同一份程式錄兩次必須完全相同。
//   PLAYWRIGHT=<playwright 套件路徑> tsx tools/camera/record.ts <dist> <場次> <輸出.json>
import { uidOf } from '../../server/identity.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { act, type Client, enter, tick } from '../../server/rooms.js'
import { type BossRoomState } from '../../src/rules/battle.js'
import { botAction } from '../../src/rules/battleBot.js'

interface Scene {
	stage: string
	hero: number
	bots: number
	/** 用哪種按鍵防守；none 是完全不擋 */
	defend: 'parry' | 'mixed' | 'none'
	/** 每回合至少把主角的血壓到剩幾成，讓換階段與結局都錄得到 */
	drain: number
	/** 自己的血壓低，錄得到倒下與戰敗 */
	frail?: boolean
	/** 系統設定「減少動態效果」 */
	reduced?: boolean
	/** 走位時一直轉視角、縮放、平移 */
	look?: boolean
	seconds: number
}
const SCENES: Record<string, Scene> = {
	team: { stage: '', hero: 0, bots: 3, defend: 'parry', drain: 0.2, seconds: 62 },
	court: { stage: 'court', hero: 1, bots: 1, defend: 'mixed', drain: 0.14, seconds: 62 },
	high: { stage: '', hero: 2, bots: 0, defend: 'mixed', drain: 0.15, seconds: 55 },
	win: { stage: '', hero: 3, bots: 0, defend: 'parry', drain: 0.5, seconds: 45 },
	fall: { stage: 'court', hero: 3, bots: 0, defend: 'none', drain: 0.05, frail: true, seconds: 45 },
	still: { stage: '', hero: 0, bots: 1, defend: 'parry', drain: 0.3, reduced: true, seconds: 40 },
	look: { stage: '', hero: 2, bots: 1, defend: 'mixed', drain: 0.2, look: true, seconds: 55 },
}
const [, , dist, name, out] = process.argv
const scene = SCENES[name]
if (!scene || !out) throw new Error(`場次：${Object.keys(SCENES).join('、')}`)
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')

/** 轉視角的一個動作：[事件, 畫面上的橫、直位置] */
type Look = [string, number, number] | null
/** 四秒一輪：右鍵拖曳、縮放、放手 */
function lookAt(n: number): Look {
	const k = n % 240
	const side = Math.floor(n / 240) % 2 ? -1 : 1
	if (k === 20) return ['pointerdown', 0.5, 0.5]
	if (k > 20 && k < 80)
		return ['pointermove', 0.5 + side * (k - 20) * 0.006, 0.5 + (k - 20) * 0.003]
	if (k === 80) return ['pointerup', 0.5 + side * 0.36, 0.68]
	if (k > 100 && k < 112) return ['wheel', 0.5, side > 0 ? 0.3 : 0.7]
	return null
}

const FRAME = 1000 / 60
const T0 = 1_800_000_000_000
const KEY = '0'.repeat(32),
	ME = uidOf(KEY)
const TYPES: Record<string, string> = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.glb': 'model/gltf-binary',
	'.wav': 'audio/wav',
	'.m4a': 'audio/mp4',
}

/** 在頁面裡接管時間、亂數與連線。載入期間時間停住，go() 之後才由外面一格一格推 */
function takeOver(t0: number) {
	const w = window as any
	let at = 0
	let live = false
	let id = 1e6
	let frames: [number, (t: number) => void][] = []
	let timers: { id: number; at: number; fn: () => void; every: number }[] = []
	const raf = w.requestAnimationFrame.bind(w)
	const [st, ct] = [w.setTimeout.bind(w), w.clearTimeout.bind(w)]
	Date.now = () => t0 + at
	// 假的指標沒有真的裝置可以抓
	Element.prototype.setPointerCapture = () => {}
	performance.now = () => 1000 + at
	let seed = 1
	Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
	const flush = () => {
		const now = frames
		frames = []
		for (const [, fn] of now) fn(1000 + at)
	}
	w.requestAnimationFrame = (fn: (t: number) => void) => (frames.push([++id, fn]), id)
	w.cancelAnimationFrame = (n: number) => (frames = frames.filter(([k]) => k !== n))
	const pump = () => {
		if (live) return
		flush()
		raf(pump)
	}
	raf(pump)
	w.setTimeout = (fn: any, ms = 0, ...a: any[]) => {
		if (!live || typeof fn !== 'function') return st(fn, ms, ...a)
		timers.push({ id: ++id, at: at + ms, fn: () => fn(...a), every: 0 })
		return id
	}
	w.clearTimeout = (n: number) => {
		timers = timers.filter((x) => x.id !== n)
		ct(n)
	}
	// 週期定時器從頭就走虛擬時間，否則會落在不固定的某一幀
	w.setInterval = (fn: any, ms = 0, ...a: any[]) => {
		timers.push({ id: ++id, at: at + ms, fn: () => fn(...a), every: Math.max(1, ms) })
		return id
	}
	w.clearInterval = w.clearTimeout
	const outbox: string[] = []
	let sock: any = null
	w.WebSocket = class {
		static OPEN = 1
		readyState = 1
		constructor() {
			sock = this
		}
		send(m: string) {
			outbox.push(m)
		}
	}
	const key = (type: string, code: string) =>
		document.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }))
	w.__vt = {
		go() {
			live = true
			seed = 7
		},
		async step(
			ms: number,
			msgs: string[],
			keys: [string, string][],
			parry: string,
			mouse: [number, number] | null,
			look: Look,
		) {
			at += ms
			for (const data of msgs) sock?.onmessage?.({ data })
			for (const [type, code] of keys) key(type, code)
			if (mouse) {
				const cv = document.querySelector('canvas')!
				const r = cv.getBoundingClientRect()
				cv.dispatchEvent(
					new PointerEvent('pointermove', {
						clientX: r.left + r.width * mouse[0],
						clientY: r.top + r.height * mouse[1],
						bubbles: true,
					}),
				)
			}
			if (look) {
				const cv = document.querySelector('canvas')!
				const r = cv.getBoundingClientRect()
				const [type, x, y] = look
				const at = {
					clientX: r.left + r.width * x,
					clientY: r.top + r.height * y,
					bubbles: true,
					cancelable: true,
				}
				cv.dispatchEvent(
					type === 'wheel'
						? new WheelEvent('wheel', { ...at, deltaY: y < 0.5 ? -120 : 120 })
						: new PointerEvent(type, { ...at, button: 2, pointerId: 9 }),
				)
			}
			// 防守：刀到了才按
			const def = w.__BOSS_CINE__?.info().def
			if (def && !def.watch && parry) {
				const i = def.results.indexOf(null)
				if (i >= 0 && def.el >= def.hits[i] - 9) key('keydown', parry)
			}
			for (const x of timers.filter((q) => q.at <= at).sort((a, b) => a.at - b.at)) {
				if (!timers.includes(x)) continue
				if (x.every) x.at += x.every
				else timers = timers.filter((q) => q !== x)
				x.fn()
			}
			flush()
			for (let i = 0; i < 4; i++) await null
			const d = w.__BOSS_DEBUG__?.()
			return {
				sent: outbox.splice(0),
				cam: w.__BOSS_CAMERA__
					? { ...w.__BOSS_CAMERA__(), swing: w.__BOSS_CINE__.info().def ? 1 : 0 }
					: null,
				clear: w.__BOSS_CLEAR__?.() ?? null,
				ui: d && {
					mode: d.mode,
					qte: d.qteActive,
					busy: d.moving || d.defending || d.resolving || w.__BOSS_CINE__.info().perfs.length > 0,
				},
			}
		},
	}
}

const browser = await chromium.launch({
	channel: 'chrome',
	headless: true,
	args: ['--headless=new', '--enable-unsafe-webgpu', '--use-angle=metal'],
})
const page = await browser.newPage({
	viewport: { width: 960, height: 540 },
	reducedMotion: scene.reduced ? 'reduce' : 'no-preference',
})
const errors: string[] = []
page.on('pageerror', (e: Error) => errors.push(e.message))
await page.route('**/*', (route: any) => {
	const path = decodeURIComponent(new URL(route.request().url()).pathname)
	try {
		route.fulfill({
			body: readFileSync(join(dist, path === '/' ? 'index.html' : path)),
			contentType: TYPES[extname(path)] ?? (path === '/' ? 'text/html' : 'image/png'),
		})
	} catch {
		route.fulfill({ status: 404 })
	}
})
await page.addInitScript(
	`globalThis.__name=(f)=>f;localStorage.setItem('bossCineDebug','1');sessionStorage.selfKey='${KEY}';(${takeOver})(${T0})`,
)
await page.goto(
	`http://record.localhost/?room=r&name=A${scene.stage ? `&stage=${scene.stage}` : ''}`,
)

let at = 0
let inbox: string[] = []
const client: Client = { uid: ME, name: 'A', send: (m) => inbox.push(m) }
const room = enter('r', client, scene.stage)!
const boss: BossRoomState = room.boss
const frame = (
	ms: number,
	keys: [string, string][] = [],
	parry = '',
	mouse: [number, number] | null = null,
	look: Look = null,
) => {
	const msgs = inbox
	inbox = []
	return page.evaluate(
		([a, b, c, d, e, f]: any) => (window as any).__vt.step(a, b, c, d, e, f),
		[ms, msgs, keys, parry, mouse, look],
	)
}
const take = (sent: string[]) => {
	for (const raw of sent) {
		const { id, action, body } = JSON.parse(raw)
		const reply = act(room, client, action, body ?? {}, T0 + at)
		if (id) inbox.push(JSON.stringify({ type: 'reply', id, ...reply }))
	}
}

act(room, client, 'join', {}, T0)
act(room, client, 'hero', { hero: scene.hero }, T0)
if (scene.bots) act(room, client, 'bots', { count: scene.bots }, T0)
for (;;) {
	take((await frame(0)).sent)
	if (await page.evaluate(() => document.getElementById('loading')!.classList.contains('done')))
		break
	await new Promise((r) => setTimeout(r, 60))
}
await page.evaluate(() => (window as any).__vt.go())

const random = globalThis.crypto.getRandomValues
const rows: unknown[] = []
const layers: Record<string, number> = {}
let lowest = 1
let plan: { at: number; type: string; code: string }[] = []
let rest = 0
let turn = 0
const patterns = await page.evaluate(() =>
	[0, 1, 2, 3].map((h) =>
		['steady', 'power', 'smash', 'guard', 'rally'].map((c) =>
			(window as any).__BOSS_CINE__.core.patternOf(h, c),
		),
	),
)
const CARDS = ['steady', 'power', 'smash', 'guard', 'rally']
const press = (when: number, code: string, hold = 50) =>
	plan.push({ at: at + when, type: 'keydown', code }, { at: at + when + hold, type: 'keyup', code })
/** 選招、起手、照節奏按 */
function strike(card: string) {
	press(0, 'Space')
	press(900, `Digit${CARDS.indexOf(card) + 1}`)
	const go = 1500
	const pat = patterns[scene.hero][CARDS.indexOf(card)]
	if (pat.type === 'tap') {
		press(go, 'Space')
		for (const t of pat.beats) press(go + t, 'Space')
	} else press(go, 'Space', (pat.type === 'draw' ? pat.full : pat.steps[2]) + 30)
	return go + 1200
}

const total = Math.round((scene.seconds * 1000) / FRAME)
let ticks = 0
let over = 0
let last: any = null
for (let n = 0; n < total; n++) {
	at += FRAME
	if (n === 60) {
		globalThis.crypto.getRandomValues = ((a: Uint32Array) => (
			(a[0] = 20261224),
			a
		)) as typeof random
		take([JSON.stringify({ action: 'start' })])
		globalThis.crypto.getRandomValues = random
	}
	if (at >= ticks * 200) {
		ticks++
		tick(T0 + at)
	}
	// 分出勝負後再錄八秒就夠
	if (boss.status === 'finished' && !over) over = at
	if (over && at > over + 8000) break
	const me = boss.players[ME]
	if (boss.turnNo !== turn && boss.status === 'playing') {
		turn = boss.turnNo
		const f = boss.foes[0]
		if (turn > 1)
			f.hp = Math.max(1, Math.min(f.hp, Math.round(f.maxHp * (1.08 - scene.drain * turn))))
		if (scene.frail) me.hp = Math.min(me.hp, 40)
	}
	const free =
		last?.ui &&
		!last.ui.busy &&
		!last.ui.qte &&
		last.ui.mode === 'field' &&
		boss.status === 'playing' &&
		boss.phase === 'player_turn' &&
		!me.downed &&
		!boss.actedUids.includes(ME)
	if (!free) rest = Math.max(rest, at + (scene.look ? 2600 : 700))
	else if (at >= rest && !plan.length) {
		const { kind, ...body } = botAction(boss, ME)
		if (kind === 'attack') rest = at + strike(body.card!)
		else if (kind === 'end') {
			press(0, 'KeyE')
			rest = at + 1000
		} else {
			take([JSON.stringify({ action: 'beat', body: { kind, ...body } })])
			rest = at + 1000
		}
	}
	if (scene.look && n % 240 === 130) press(0, n % 480 < 240 ? 'ArrowLeft' : 'ArrowUp', 400)
	if (scene.look && n % 960 === 700) press(0, 'KeyR')
	const keys = plan.filter((k) => k.at <= at).sort((a, b) => a.at - b.at)
	plan = plan.filter((k) => k.at > at)
	const parry =
		scene.defend === 'none'
			? ''
			: scene.defend === 'mixed' && turn % 2 === 0
				? 'ShiftLeft'
				: 'Space'
	last = await frame(
		FRAME,
		keys.map((k) => [k.type, k.code]),
		parry,
		// 滑鼠每半秒換一個位置，鏡頭跟隨才錄得到
		scene.look || n % 30 ? null : [0.5 + 0.42 * Math.sin(n / 47), 0.45 + 0.3 * Math.cos(n / 71)],
		scene.look ? lookAt(n) : null,
	)
	take(last.sent)
	const { layer, ...cam } = last.cam
	layers[layer] = (layers[layer] ?? 0) + 1
	const { seen, print } = last.clear
	lowest = Math.min(lowest, ...seen)
	rows.push([
		layer,
		...[...Object.values(cam), seen, print].flat().map((v: any) => Math.round(v * 1e6) / 1e6),
	])
}
writeFileSync(out, JSON.stringify(rows))
console.log(
	name,
	JSON.stringify({
		frames: rows.length,
		lowest,
		turn,
		status: boss.status,
		winner: boss.winner,
		layers,
		errors,
	}),
)
await browser.close()
process.exit(errors.length ? 1 : 0)
