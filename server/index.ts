import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { FileVault } from './fileVault.js'
import { keyFrom, uidOf } from './identity.js'
import { act, type Client, enter, exit, tick, useVault } from './rooms.js'

const HOST = '127.0.0.1'
const PORT = Number(process.env.PORT) || 5280
const PROD = process.env.NODE_ENV === 'production'
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(ROOT, 'dist')
useVault(new FileVault(join(process.env.SAVE_DIR || join(ROOT, 'save'), 'vault.json')))
const TYPES: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.glb': 'model/gltf-binary',
	'.jpg': 'image/jpeg',
	'.png': 'image/png',
	'.wav': 'audio/wav',
	'.m4a': 'audio/mp4',
}

const http = createServer()
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })

if (PROD) {
	http.on('request', (req, res) => {
		const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname))
		const file = join(DIST, path === '/' ? 'index.html' : path)
		if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) {
			res.writeHead(404).end()
			return
		}
		res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
		createReadStream(file).pipe(res)
	})
} else {
	const { createServer: createVite } = await import('vite')
	const vite = await createVite({
		configFile: join(ROOT, 'vite.config.ts'),
		server: { middlewareMode: true, hmr: { server: http } },
	})
	http.on('request', vite.middlewares)
}

const clean = (v: string | null, max: number) => (v ?? '').replace(/[^\w-]/g, '').slice(0, max)

http.on('upgrade', (req, socket, head) => {
	const url = new URL(req.url ?? '/', 'http://x')
	if (url.pathname !== '/ws') return
	// 別的網站不能從使用者的瀏覽器連進來
	const origin = req.headers.origin
	const room = clean(url.searchParams.get('room'), 24)
	const key = keyFrom(req.headers['sec-websocket-protocol'])
	const stage = clean(url.searchParams.get('stage'), 24)
	if (!room || !key || (origin && new URL(origin).host !== req.headers.host)) {
		socket.destroy()
		return
	}
	const uid = uidOf(key)
	wss.handleUpgrade(req, socket, head, (ws) => {
		const client: Client = {
			uid,
			name: (url.searchParams.get('name') ?? '').trim().slice(0, 16) || '旅人',
			send: (m) => ws.readyState === ws.OPEN && ws.send(m),
		}
		const joined = enter(room, client, stage)
		if (!joined) {
			ws.close(1013)
			return
		}
		ws.on('message', (raw) => {
			let msg: { id?: number; action?: unknown; body?: unknown }
			try {
				msg = JSON.parse(String(raw))
			} catch {
				return
			}
			if (!msg || typeof msg.action !== 'string') return
			const body = msg.body && typeof msg.body === 'object' ? msg.body : {}
			const reply = act(joined, client, msg.action, body as Record<string, unknown>)
			if (msg.id) client.send(JSON.stringify({ type: 'reply', id: msg.id, ...reply }))
		})
		ws.on('close', () => exit(room, joined, client))
		act(joined, client, 'join', {})
	})
})

setInterval(() => tick(), 200).unref()
http.listen(PORT, HOST, () => console.log(`http://${HOST}:${PORT}`))
