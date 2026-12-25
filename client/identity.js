// 這個分頁是誰。第一個分頁是「我」，收藏跟著這個瀏覽器；同時再開的分頁各是臨時的人，方便一台電腦試多人。
const NAME = 'sealed-mountain-self'
/** 重新整理時，舊頁面還沒放手，等它一下 */
const GRACE_MS = 800

export const newKey = () =>
	[...crypto.getRandomValues(new Uint8Array(16))]
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('')

/** 要和 server/identity.ts 的 uidOf 一致 */
export async function uidOf(key) {
	const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
	return (
		'g' +
		[...new Uint8Array(hash)]
			.map((b) => b.toString(16).padStart(2, '0'))
			.join('')
			.slice(0, 24)
	)
}

/** 佔住「我」這個位子直到分頁關掉；別的分頁已經佔著就是 false */
function claim(locks, wait) {
	return new Promise((resolve) => {
		const options = wait ? { signal: AbortSignal.timeout(wait) } : { ifAvailable: true }
		locks
			.request(NAME, options, (lock) => {
				resolve(!!lock)
				return lock ? new Promise(() => {}) : undefined
			})
			.catch(() => resolve(false))
	})
}

/** local 整個瀏覽器共用，session 只屬於這個分頁 */
export async function whoAmI({ locks, local, session, grace = GRACE_MS }) {
	const mine = session.selfKey,
		// 臨時的人重新整理後還是他自己
		guest = mine && mine !== local.selfKey
	if (!guest) {
		// 複製分頁會連 session 一起複製：等不到位子的那個改當臨時的人
		const first = await claim(locks, mine ? grace : 0)
		session.selfKey = first ? (local.selfKey ||= newKey()) : newKey()
	}
	return { key: session.selfKey, uid: await uidOf(session.selfKey) }
}
