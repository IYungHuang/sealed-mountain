// 入口：建立本機身分與連線，再載入對戰主體
import { whoAmI } from './identity.js'

const params = new URLSearchParams(location.search)
const randomId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 12)

// 房號寫在網址上：把網址給朋友就能同隊；重新整理會回到同一場
let room = params.get('room')
if (!room) {
	room = randomId().slice(0, 6)
	params.set('room', room)
	history.replaceState(null, '', '?' + params)
}
const { key, uid } = await whoAmI({
	locks: navigator.locks,
	local: localStorage,
	session: sessionStorage,
})
const name = params.get('name') || (localStorage.playerName ||= '旅人' + uid.slice(-3))

let ws = null
let state = null
let nextId = 1
const waiting = new Map()
const listeners = new Set()

function connect() {
	const query = new URLSearchParams({ room, name, stage: params.get('stage') || '' })
	ws = new WebSocket(
		`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?${query}`,
		'key.' + key,
	)
	ws.onmessage = (e) => {
		const msg = JSON.parse(e.data)
		if (msg.type === 'reply') {
			waiting.get(msg.id)?.(msg)
			waiting.delete(msg.id)
			return
		}
		// 只有位置的那種小包不是整場的狀態
		if (msg.type === 'tugboss') state = msg
		for (const fn of listeners) fn(msg)
	}
	ws.onclose = () => {
		for (const done of waiting.values()) done({ ok: false, error: '連線中斷' })
		waiting.clear()
		setTimeout(connect, 1000)
	}
}

const isOpen = () => ws?.readyState === WebSocket.OPEN
const bare = (action) => action.replace('tugboss/', '')
function post(action, body = {}) {
	if (!isOpen()) return Promise.resolve({ ok: false, error: '尚未連線' })
	const id = nextId++
	return new Promise((resolve) => {
		waiting.set(id, resolve)
		ws.send(JSON.stringify({ id, action: bare(action), body }))
	})
}

const toastEl = document.getElementById('toast')
let toastTimer = 0
function toast(text) {
	toastEl.textContent = text
	toastEl.classList.add('show')
	clearTimeout(toastTimer)
	toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200)
}

const calm = matchMedia('(prefers-reduced-motion: reduce)')
// 建立音訊裝置要一百多毫秒，趁載入畫面還在時先建好；第一次操作後才會真的發聲
const audio = new AudioContext()
for (const type of ['pointerdown', 'keydown'])
	addEventListener(type, () => audio.resume(), { once: true })
window.__ARCADE_BRIDGE__ = {
	post,
	toast,
	getCurrentTab: () => 'boss',
	getMe: () => ({ uid, name }),
	getState: () => state,
	sfxOn: () => true,
	onSfxChange() {},
	reducedMotion: () => calm.matches,
	/** 換關＝換房間重新載入；從教學回來時回到原本的房間，不會和朋友走散 */
	goStage(stage) {
		const to = new URLSearchParams()
		if (params.get('name')) to.set('name', params.get('name'))
		if (stage) {
			to.set('stage', stage)
			// 接連幾關教學，都回到最初的房間
			to.set('back', params.get('back') || room)
		} else if (params.get('back')) to.set('room', params.get('back'))
		location.search = to
	},
	/** 整隊換到另一層：同一個房間，重新載入那一層的場景。離線寬限內座位都還在 */
	followStage(stage) {
		params.set('stage', stage)
		location.search = params
	},
	getAudioCtx: () => audio,
	isWsOpen: isOpen,
	sendWs: (action, body) =>
		isOpen() && (ws.send(JSON.stringify({ action: bare(action), body })), true),
	onWsMessage: (fn) => listeners.add(fn),
	haptic(ms, strong, weak) {
		if (calm.matches) return
		const pad = navigator.getGamepads().find((p) => p?.vibrationActuator)
		pad?.vibrationActuator
			.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })
			.catch(() => {})
	},
}

/** 正在走路還是在戰場上，兩邊各有自己的畫面；換過去時整頁重新載入 */
const first = new Promise((resolve) => listeners.add(resolve))
connect()
await first
const { ready } = state.walk ? await import('./walk/client.js') : await import('./game/client.js')
await ready
document.getElementById('loading').classList.add('done')
