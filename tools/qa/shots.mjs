// 用真的瀏覽器拍一個場地：開場、俯視與指定的機位，順便量一格畫多久。
//   PLAYWRIGHT_DIR=<有 playwright 的 node_modules> node tools/qa/shots.mjs <埠號> <場地> <輸出資料夾> [機位檔.json]
// 先 npx vite build，再 NODE_ENV=production PORT=<埠號> npx tsx server/index.ts。
// 機位檔：{ "名稱": [鏡頭 x, y, z, 看向 x, y, z, 視角], ... }，座標是場地座標。
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const [port, stage, out, views] = process.argv.slice(2)
if (!out) throw new Error('用法：node tools/qa/shots.mjs <埠號> <場地> <輸出資料夾> [機位檔.json]')
const dir = process.env.PLAYWRIGHT_DIR
const { chromium } = createRequire(dir ? join(resolve(dir), 'x.js') : import.meta.url)('playwright')
mkdirSync(out, { recursive: true })
const CAMS = {
	default: null,
	top: [0, 15, 13, 0, 0, 0.5, 55],
	...(views ? JSON.parse(readFileSync(views, 'utf8')) : {}),
}

const browser = await chromium.launch({
	channel: 'chrome',
	args: [
		'--headless=new',
		'--enable-unsafe-webgpu',
		'--ignore-gpu-blocklist',
		'--use-angle=metal',
		'--disable-gpu-vsync',
		'--disable-frame-rate-limit',
	],
})
try {
	const page = await (
		await browser.newContext({ viewport: { width: 1600, height: 900 } })
	).newPage()
	const errors = []
	page.on('pageerror', (e) => errors.push(e.message))
	page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
	await page.addInitScript(() => localStorage.setItem('bossCineDebug', '1'))
	await page.goto(`http://127.0.0.1:${port}/?room=qa${process.pid}&name=QA&stage=${stage}`)
	await page.waitForFunction(() => window.__BOSS_DEBUG__?.().assetsLoaded >= 6, null, {
		timeout: 40000,
	})
	await page.waitForTimeout(1200)
	await page.click('#boss-start')
	await page.waitForTimeout(3000)
	// 中位數：一格畫幾毫秒
	const ms = await page.evaluate(
		() =>
			new Promise((done) => {
				const took = []
				let last = performance.now()
				const tick = () => {
					const now = performance.now()
					took.push(now - last)
					last = now
					if (took.length < 160) return requestAnimationFrame(tick)
					done(took.sort((a, b) => a - b)[80])
				}
				requestAnimationFrame(tick)
			}),
	)
	for (const [name, cam] of Object.entries(CAMS)) {
		await page.evaluate((c) => window.__BOSS_CINE__.cam(c), cam)
		await page.waitForTimeout(700)
		await page.screenshot({ path: join(out, `${stage}-${name}.png`) })
	}
	console.log(JSON.stringify({ stage, frameMs: +ms.toFixed(1), errors: errors.slice(0, 5) }))
} finally {
	await browser.close()
}
