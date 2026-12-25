// 玩家編號是私鑰的雜湊：編號會給同房的人看，私鑰只有本人的瀏覽器有。伺服器什麼都不必記就能核對。
import { createHash } from 'node:crypto'

/** 要和 client/identity.js 的算法一致；test/identity.spec.ts 會比 */
export const uidOf = (key: string): string =>
	'g' + createHash('sha256').update(key).digest('hex').slice(0, 24)

const PREFIX = 'key.'
/** 私鑰走 WebSocket 的子協定，不放網址，才不會留在紀錄裡 */
export function keyFrom(protocols: string | undefined): string | null {
	const found = (protocols ?? '')
		.split(',')
		.map((p) => p.trim())
		.find((p) => p.startsWith(PREFIX))
	const key = found?.slice(PREFIX.length) ?? ''
	return /^[0-9a-f]{32}$/.test(key) ? key : null
}
