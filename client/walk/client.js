// 走路的場景：連線狀態 → 每個人的位置 → 畫面。規則在 src/rules/walk，哪一段路長什麼樣在 views/。
import { defOf } from '../../src/rules/battle.ts'
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HEROES as HERO_RULES } from '../../src/rules/heroes.ts'
import { areaOf, Rest } from '../../src/rules/walk/index.ts'
import { StageAudio } from '../game/audio/index.ts'
import { useSpace } from '../game/camera/space.js'
import { createSampler } from '../game/sound.js'
import { VesselKit } from '../game/vessels.js'
import { fxTime } from '../gfx/fx.js'
import { useLight } from '../gfx/matter/index.js'
import { createPost } from '../gfx/post.js'
import { Finds } from './finds.js'
import { FollowCam } from './followCam.js'
import { Keys } from './keys.js'
import { KitPanel } from './kitPanel.js'
import { MomentPlayer } from './moments.js'
import { Hands, Heel, Wire } from './pilots.js'
import { Puffs } from './puffs.js'
import { WALK_SOUNDS } from './sounds.js'
import { walkViewOf } from './views/index.js'
import { Walker } from './walker.js'
import { WalkSpace } from './walkWorld.js'

/** 多久回報一次自己的位置（秒） */
const REPORT = 0.1

export const ready = (async () => {
	const api = window.__ARCADE_BRIDGE__,
		$ = (id) => document.getElementById(id),
		me = api.getMe().uid
	let msg = api.getState()
	const area = areaOf(msg.walk.area),
		View = walkViewOf(area.id)
	document.body.classList.add('walking')
	document.title = `${area.def.name}・閉山`

	const renderer = new THREE.WebGPURenderer({
		canvas: $('boss-cv'),
		powerPreference: 'high-performance',
	})
	await renderer.init()
	renderer.shadowMap.enabled = true
	renderer.shadowMap.type = THREE.PCFShadowMap
	const scene = new THREE.Scene(),
		uiScene = new THREE.Scene(),
		camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.08, 90)
	scene.add(camera)

	const loader = new GLTFLoader(),
		pending = []
	const load = (file) => {
		const got = loader.loadAsync('/models/' + file).then(
			(g) => ({ scene: g.scene, animations: g.animations || [] }),
			() => null,
		)
		pending.push(got)
		return got
	}
	useSpace(new WalkSpace())
	useLight(View.light)
	const puffs = new Puffs(scene)
	const world = new View({
		scene,
		load,
		area,
		fx: puffs,
		party: msg.tugBoss.seatOrder.length || 1,
	}).open()
	const post = createPost(renderer, { scene, camera, uiScene, sun: world.lights.fire })

	const sampler = createSampler({
		getCtx: api.getAudioCtx,
		enabled: () => !muted,
		fetch: (u) => fetch(u),
	})
	let muted = false
	void sampler.loadSamples(WALK_SOUNDS.files)
	const sound = (name, mix) => sampler.playLayers('walk.' + name, WALK_SOUNDS.recipes[name], mix)
	const air = new StageAudio({
		getCtx: api.getAudioCtx,
		enabled: () => !muted,
		fetch: (u) => fetch(u),
		doc: document,
	})
	void air.enter({ stageId: area.id, foeIds: world.lurkers.map((it) => it.voice) })
	world.haunt((id, act, mix) => air.voiceOf(id)?.release(act, mix))

	const vessels = new VesselKit({
		stageRig: scene,
		lift: () => 0,
		onFloor: () => true,
		fx: puffs,
	})
	vessels.load((await load('flasks.glb'))?.scene)

	const cam = new FollowCam(camera, area, (p) => area.height(p) + world.lidAt(p)),
		keys = new Keys($('boss-stage')),
		moments = new MomentPlayer(View.beats, { world, cam, sound, puffs, area })
	const people = new Map()
	const mine = () => people.get(me)?.walker
	/** 跟著誰走：房主；自己是房主就是自己 */
	const leader = () => (people.get(msg.tugBoss.hostUid) || people.get(me))?.walker || mine()

	function pilotFor(uid, bot, rank) {
		if (uid === me)
			return new Hands({
				input: () => keys.move(),
				yaw: () => cam.yaw,
				held: () => moments.busy || panel.open,
			})
		return bot ? new Heel({ leader, rank }) : new Wire()
	}
	/** 隊伍有變就補人、收人；裝備變了就換 */
	function muster(first) {
		const { players, seatOrder } = msg.tugBoss
		for (const [uid, p] of people)
			if (!players[uid]) {
				p.walker.dispose()
				people.delete(uid)
			}
		let rank = 0
		const dressed = seatOrder.map((uid, seat) => {
			const { bot, hero, gear } = players[uid]
			if (bot) rank++
			if (!people.has(uid)) {
				const walker = new Walker({
						scene,
						area,
						load,
						vessels,
						flasks: (kind) => HERO_RULES[kind].flasks,
					}),
					at = msg.walk.people[uid],
					{ spots, turn } = area.def.entry
				people.set(uid, { walker, pilot: pilotFor(uid, bot, rank) })
				if (at) walker.put({ x: at[0], z: at[1] }, at[2])
				else {
					const from = bot && leader() ? leader().at : spots[seat]
					walker.put(from, turn)
				}
			}
			return people.get(uid).walker.dress(hero >= 0 ? hero : seat, gear)
		})
		return Promise.all(dressed)
	}
	const panel = new KitPanel($('walk-kit'), {
		post: api.post,
		look: () => {
			const p = msg.tugBoss.players[me],
				seat = msg.tugBoss.seatOrder.indexOf(me)
			return {
				hero: HERO_RULES[p.hero >= 0 ? p.hero : seat].id,
				own: msg.own,
				worn: p.gear || [],
				bag: msg.bag,
				age: defOf(msg.tugBoss).age,
			}
		},
	})
	/** 坐著的時候鏡頭放哪 */
	let seat = null
	const finds = new Finds({ area, el: $('walk-prompt'), camera, press: () => touch() })
	async function touch() {
		const t = finds.near
		if (panel.open) return panel.toggle(false)
		if (!t || moments.busy) return
		// 先讓伺服器知道人已經走到這裡
		await report(true)
		const got = await api.post('tugboss/touch', { id: t.id })
		if (!got.ok) return
		if (t instanceof Rest) {
			sound('sit')
			seat = world.seatShot(t)
			panel.toggle(true)
			return
		}
		sound('take')
		finds.taken.add(t.id)
		if (finds.props[t.id]) finds.props[t.id].visible = false
	}
	let told = '',
		since = 0
	/** 回報自己走到哪；伺服器不接受就退回它說的地方 */
	async function report(now) {
		const w = mine()
		if (!w) return
		const at = { x: w.at.x, z: w.at.z, turn: w.turn },
			key = [at.x, at.z, at.turn].map((n) => n.toFixed(2)).join()
		if (key === told || (!now && since < REPORT)) return
		told = key
		since = 0
		const r = await api.post('tugboss/step', at)
		if (r.ok || !api.isWsOpen()) return
		const back = msg.walk?.people[me]
		if (back) w.put({ x: back[0], z: back[1] }, back[2])
	}
	function hear(people_) {
		for (const [uid, at] of Object.entries(people_)) {
			const p = people.get(uid)
			if (p?.pilot instanceof Wire) p.pilot.hear(at)
			if (msg.walk) msg.walk.people[uid] = at
		}
	}
	let gone = false
	function hush() {
		air.leave()
		document.body.classList.add('leaving')
	}
	api.onWsMessage((next) => {
		if (gone) return
		if (next.type === 'steps') return hear(next.people)
		if (next.type !== 'tugboss') return
		msg = next
		if (!next.walk || next.walk.area !== area.id) {
			// 走完了：畫面暗下來，換到下一場
			gone = true
			hush()
			setTimeout(() => api.followStage(next.tugBoss.bossId), 900)
			return
		}
		if (!next.tugBoss.players[me]) return void api.post('tugboss/join')
		void muster()
		hear(next.walk.people)
		moments.sync(next.walk.past)
		finds.sync(next.found || [])
		panel.draw()
	})

	if (!msg.tugBoss.players[me]) {
		await api.post('tugboss/join')
		msg = api.getState()
	}
	await muster(true)
	moments.sync(msg.walk.past, true)
	finds.props = (await world.ready.then(() => world.props)) || {}
	finds.sync(msg.found || [])
	cam.snap(mine())
	await Promise.all(pending)

	const reduced = api.reducedMotion()
	function resize() {
		const w = innerWidth,
			h = innerHeight
		renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
		renderer.setSize(w, h, false)
		camera.aspect = w / h
		camera.updateProjectionMatrix()
		post.uniforms.uAspect.value = w / h
	}
	addEventListener('resize', resize)
	resize()
	keys.on('KeyE', touch)
	keys.on('Escape', () => panel.open && panel.toggle(false))
	const muteBtn = $('boss-mute')
	muteBtn.addEventListener('click', () => {
		muted = !muted
		air.setMuted(muted)
		muteBtn.textContent = `音效：${muted ? '關' : '開'}`
	})
	$('boss-leave').addEventListener('click', async () => {
		// 先停止聽狀態：不然看到自己不在隊伍裡，又會自動加回去
		gone = true
		await api.post('tugboss/leave')
		api.goStage(null)
	})

	let last = performance.now(),
		t = 0
	function step(dt) {
		t += dt
		since += dt
		fxTime.value = t
		const { x, y } = keys.look(dt)
		if (!moments.busy) cam.turn(x, y)
		moments.step(dt)
		if (!moments.busy) cam.lend(panel.open ? seat : null)
		const lead = mine()
		// 帶路的先走，跟的人才追得到這一格的位置
		const heels = (p) => (p.pilot instanceof Heel ? 1 : 0),
			order = [...people.values()].sort((a, b) => heels(a) - heels(b))
		for (const { walker, pilot } of order) {
			const { to, turn } = pilot.lead(walker, dt),
				steps = walker.step(dt, to, turn)
			if (steps && walker.body)
				sound(walker.gait.clip === 'Run' ? 'run' : 'pace', {
					gain: walker === lead ? 1 : 0.4,
					rate: [0.86, 1.08, 1.04, 0.82][walker.kind],
				})
		}
		if (!lead) return
		const at = { ...lead.at, y: lead.group.position.y }
		cam.step(dt, lead, { party: people.size > 1, moving: lead.speed > 0.5, reduced })
		if (world.quake && !reduced) {
			const q = world.quake ** 2 * 0.05
			camera.position.x += Math.sin(t * 61) * q
			camera.position.y += Math.sin(t * 73 + 1) * q
		}
		for (const { walker } of people.values()) {
			const { position } = walker.group,
				d = Math.hypot(position.x - camera.position.x, position.z - camera.position.z)
			walker.fade(d < (walker === lead ? 1.5 : 1.2) ? 0 : 1, dt)
		}
		world.follow(at, dt)
		world.flicker(t)
		world.step(dt, t)
		world.stir(dt)
		puffs.step(dt)
		finds.step(lead.at, !moments.busy && !panel.open)
		const { star } = world.lights,
			s = Math.sin(cam.yaw),
			c = Math.cos(cam.yaw)
		// 腰上的燈：在人的前側，背後的鏡頭看得到輪廓
		star.position.set(at.x + s * 0.7 - c * 0.5, at.y + 1.5, at.z + c * 0.7 + s * 0.5)
		star.intensity = world.carry
		post.uniforms.uBar.value +=
			((moments.busy ? 1 : 0) - post.uniforms.uBar.value) * (1 - Math.exp(-dt * 4))
		void report()
	}
	const draw = () => post.render()
	// 著色器先編好，走起來才不會頓
	scene.updateMatrixWorld(true)
	step(1 / 60)
	draw()
	let rafId = 0
	function frame(now) {
		rafId = requestAnimationFrame(frame)
		const dt = Math.min(0.05, (now - last) / 1000)
		last = now
		step(dt)
		draw()
	}
	rafId = requestAnimationFrame((now) => {
		last = now
		frame(now)
	})
	window.__WALK__ = {
		people,
		cam,
		moments,
		finds,
		panel,
		world,
		renderer,
		/** 測試用：停住畫面，自己一格一格推 */
		hold: () => cancelAnimationFrame(rafId),
		run(sec) {
			for (let i = 0; i < sec * 60; i++) step(1 / 60)
			draw()
		},
	}
})()
