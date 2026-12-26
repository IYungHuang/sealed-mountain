// 聲音：取樣混音與配樂。素材來源見 assets/ATTRIBUTION.md
// 每個事件疊 2～3 層短音，同一層隨機換變體並微調音高，連續出招才不會聽起來一模一樣。
// 抬手與刀光提示、判定音、勝負樂句不在此表，維持合成音，格擋時機才好認。

// pick_1..pick_n 為變體；gain 音量、at 延遲秒數、rate 基準音高
export const layer = (pick, n, gain, at = 0, rate = 1) => ({ pick, n, gain, at, rate })
const L = layer
export const RECIPES = {
	slash: [L('swing', 3, 0.42), L('swing', 3, 0.16, 0.04, 1.3)],
	clash: [L('clang', 3, 0.3), L('slam', 3, 0.3)],
	knock: [L('wall_knock', 2, 0.6), L('grit', 2, 0.2, 0.05)],
	/** 灰與碎屑掉下來 */
	grit: [L('grit', 2, 0.2)],
	// 鐵片掉在鐵板上，彈一下
	clatter: [L('clang', 3, 0.16, 0, 0.8), L('clang', 3, 0.07, 0.16, 1.1)],
	parry: [L('clang', 3, 0.5), L('clang', 3, 0.18, 0.015, 1.35), L('slam', 3, 0.22)],
	dodge: [L('swing', 3, 0.35, 0, 0.82)],
	slam: [L('slam', 3, 0.55), L('rockfall', 3, 0.25, 0.04, 0.85)],
	cast: [L('charge', 2, 0.3)],
	beam: [L('fire', 2, 0.45), L('charge', 2, 0.14, 0, 1.5)],
	blast: [L('burst', 1, 0.38), L('rockbreak', 2, 0.22, 0.03), L('fire', 2, 0.16, 0, 0.7)],
	// 毒氣點著：悶一下，再整條巷子轟過去
	burst: [
		L('burst', 1, 0.4, 0, 0.72),
		L('fire', 2, 0.34, 0.05, 0.62),
		L('rockbreak', 2, 0.14, 0.04),
	],
	arrow: [L('swing', 3, 0.3, 0, 1.6)],
	// 長管槍：短而硬的一聲，尾巴在豎井裡滾一下
	gunshot: [
		L('burst', 1, 0.5, 0, 1.55),
		L('rockbreak', 2, 0.36, 0, 1.7),
		L('clang', 3, 0.1, 0.03, 0.8),
		L('burst', 1, 0.14, 0.12, 0.7),
	],
	// 揮擊的風聲：劍、鎚
	swish: [L('swing', 3, 0.34, 0, 0.92)],
	swoosh: [L('swing', 3, 0.42, 0, 0.6), L('swing', 3, 0.18, 0.03, 0.8)],
	// 命中分層：武器本身的聲音＋重的時候墊一層低頻＋完美時多一聲亮的
	cut: [L('clang', 3, 0.26, 0, 1.12), L('slam', 3, 0.3, 0, 1.15)],
	crush: [L('slam', 3, 0.55, 0, 0.78), L('clang', 3, 0.14, 0, 0.62)],
	heavy: [L('slam', 3, 0.5, 0, 0.5), L('rockbreak', 2, 0.24, 0.02, 0.6)],
	crit: [L('clang', 3, 0.24, 0, 1.75), L('burst', 1, 0.16, 0, 1.3)],
	hurt: [L('slam', 3, 0.6, 0, 0.66), L('clang', 3, 0.2, 0, 0.7), L('swing', 3, 0.2, 0.02, 0.6)],
	arrowHit: [L('slam', 3, 0.3, 0, 1.4), L('clang', 3, 0.1, 0, 1.6)],
	frost: [L('frost', 2, 0.4), L('charge', 2, 0.18, 0, 1.25)],
	// 元素：拋出、落地、反應。水與油沒有取樣，用合成的水聲
	toss: [L('swing', 3, 0.2, 0, 1.25)],
	break_glass: [L('frost', 2, 0.4, 0, 1.3), L('clang', 3, 0.06, 0, 2.2)],
	break_clay: [L('rockbreak', 2, 0.34, 0, 1.9), L('frost', 2, 0.12, 0, 0.7)],
	pour_fire: [L('fire', 2, 0.42, 0, 0.9), L('burst', 1, 0.12, 0, 1.4)],
	pour_ice: [L('frost', 2, 0.42, 0, 1.1)],
	pour_wood: [L('rockfall', 3, 0.26, 0, 1.9), L('swing', 3, 0.16, 0.05, 0.7)],
	wildfire: [
		L('fire', 2, 0.5, 0, 0.7),
		L('rockbreak', 2, 0.12, 0.06, 2),
		L('fire', 2, 0.3, 0.16, 1.1),
	],
	uproot: [
		L('rockbreak', 2, 0.4, 0, 1.2),
		L('rockfall', 3, 0.34, 0.05, 1.3),
		L('swing', 3, 0.3, 0, 0.6),
	],
	pincer: [L('swing', 3, 0.36, 0, 1.25), L('swing', 3, 0.36, 0.07, 0.95)],
	/** 頂板塌下來 */
	cavein: [
		L('rockbreak', 2, 0.6, 0, 0.7),
		L('rockfall', 3, 0.6, 0.06, 0.75),
		L('rockfall', 3, 0.4, 0.3, 0.9),
	],
	bloom: [
		L('rockfall', 3, 0.3, 0, 1.5),
		L('charge', 2, 0.16, 0.04, 0.7),
		L('swing', 3, 0.14, 0.1, 0.6),
	],
	burn: [L('fire', 2, 0.34, 0, 1.15)],
	flare: [L('fire', 2, 0.5, 0, 0.8), L('fire', 2, 0.34, 0.09, 1.2)],
	freeze: [L('frost', 2, 0.55, 0, 0.7), L('rockbreak', 2, 0.16, 0.05, 1.5)],
	// 冰面被風掀起來：一陣風，後面跟著碎冰
	squall: [L('swing', 3, 0.4, 0, 0.5), L('frost', 2, 0.5, 0.05, 1.2), L('frost', 2, 0.3, 0.2, 0.8)],
	fanned: [L('swing', 3, 0.44, 0, 0.55), L('swing', 3, 0.26, 0.12, 0.75)],
	rally: [L('gong', 1, 0.3), L('charge', 2, 0.2, 0.05, 0.8)],
	roar: [L('roar', 2, 0.4, 0, 0.78), L('roar', 2, 0.2, 0.03, 0.55)],
	trundle: [
		L('rig_strain', 2, 0.42, 0, 0.62),
		...[0.02, 0.15, 0.27, 0.38, 0.49, 0.6].map((t) => L('plank', 2, 0.34, t, 0.55)),
		L('grit', 2, 0.3, 0.05, 0.6),
	],
	buffer: [L('slam', 3, 0.5, 0, 0.75), L('clang', 3, 0.26, 0, 0.55), L('plank', 2, 0.5, 0.02, 0.5)],
	crumble: [
		L('rockbreak', 2, 0.55),
		L('rockfall', 3, 0.35, 0.12),
		L('rockfall', 3, 0.22, 0.3, 0.8),
	],
	ward: [L('clang', 3, 0.34, 0, 0.72), L('slam', 3, 0.26)],
	splinter: [
		L('rockbreak', 2, 0.42, 0, 1.55),
		L('clang', 3, 0.08, 0, 0.5),
		L('rockfall', 3, 0.22, 0.08, 1.7),
	],
	collapse: [
		L('rockbreak', 2, 0.55, 0, 0.7),
		L('rockfall', 3, 0.45, 0.18, 0.75),
		L('rockfall', 3, 0.35, 0.45, 0.6),
		L('slam', 3, 0.3, 0, 0.6),
	],
	// 敵人快等不及：心跳與最後一口氣
	heart: [L('slam', 3, 0.42, 0, 0.36), L('slam', 3, 0.26, 0.17, 0.3)],
	inhale: [L('roar', 2, 0.22, 0, 1.5), L('swing', 3, 0.3, 0, 0.38), L('charge', 2, 0.24, 0.1, 0.7)],
	// 換到更急的一段：低低的一聲喉音與兵器一沉
	stir: [L('roar', 2, 0.26, 0, 0.62), L('clang', 3, 0.12, 0.06, 0.5)],
	select: [L('ui', 1, 0.25)],
}
/** 混音表用到的所有檔名（不含副檔名） */
export const SAMPLES = [
	...new Set(
		Object.values(RECIPES)
			.flat()
			.flatMap((l) => Array.from({ length: l.n }, (_, i) => l.pick + '_' + (i + 1))),
	),
]
// 同一事件在這段時間內重複觸發只響一次
const GAP = 0.04

/** env：getCtx、enabled、fetch，測試可另給 random */
export function createSampler(env) {
	const random = env.random || Math.random
	const buffers = {},
		last = {},
		played = {},
		fetching = {}
	let bus = null,
		loading = null
	function fetchSample(ctx, n) {
		if (buffers[n]) return Promise.resolve()
		if (fetching[n]) return fetching[n]
		fetching[n] = (async () => {
			try {
				const r = await env.fetch('/sfx/' + n + '.wav')
				if (r.ok) buffers[n] = await ctx.decodeAudioData(await r.arrayBuffer())
			} catch {
				// 少一個取樣時，用到它的事件會退回合成音
			}
		})()
		return fetching[n]
	}
	function loadSamples(names) {
		const ctx = env.getCtx()
		if (!ctx) return Promise.resolve()
		return Promise.all(names.map((n) => fetchSample(ctx, n))).then(() => {})
	}
	function load() {
		if (loading) return loading
		const ctx = env.getCtx()
		if (!ctx) return Promise.resolve()
		loading = loadSamples(SAMPLES)
		return loading
	}
	function output(ctx) {
		if (bus) return bus
		bus = ctx.createGain()
		bus.gain.value = 1.125
		const comp = ctx.createDynamicsCompressor()
		bus.connect(comp)
		comp.connect(ctx.destination)
		return bus
	}
	function variant(key, l) {
		let i = Math.floor(random() * l.n)
		if (l.n > 1 && i === last[key]) i = (i + 1) % l.n
		last[key] = i
		return l.pick + '_' + (i + 1)
	}
	/** 依任意分層表播放；素材未齊回傳 false */
	function playLayers(key, recipe, { gain = 1, rate = 1, delay = 0 } = {}) {
		if (!recipe || !recipe.length) return false
		if (!env.enabled()) return true
		const ctx = env.getCtx()
		if (!ctx) return false
		const picks = recipe.map((l, i) => variant(key + i, l))
		if (picks.some((n) => !buffers[n])) return false
		const now = ctx.currentTime + delay
		if (delay === 0 && played[key] !== undefined && now - played[key] < GAP) return true
		if (delay === 0) played[key] = now
		recipe.forEach((l, i) => {
			const src = ctx.createBufferSource(),
				g = ctx.createGain()
			src.buffer = buffers[picks[i]]
			src.playbackRate.value = l.rate * rate * (0.96 + random() * 0.08)
			g.gain.value = l.gain * gain
			src.connect(g)
			g.connect(output(ctx))
			src.start(now + l.at)
		})
		return true
	}
	/** 回傳 false 代表素材還沒好，呼叫端改用合成音。mix：這一次的音量與音高倍率 */
	function play(name, mix = {}) {
		const recipe = RECIPES[name]
		if (!recipe) return false
		if (env.enabled() && env.getCtx()) load()
		return playLayers(name, recipe, mix)
	}
	return { load, loadSamples, play, playLayers, output }
}

/** 各段戰況放哪一首、多大聲。防守時壓低，刀光提示音才聽得清楚 */
export const MOODS = {
	lobby: ['theme', 0.8],
	/** 換幕前的安靜：什麼曲子都不放 */
	hush: [null, 0],
	fight: ['boss', 1],
	defend: ['boss', 0.5],
	end: ['boss', 0.375],
	// 只給整個遊戲通關與劇情過場用，單場打贏不放；接上那些段落時再載入 /bgm/ending.m4a
	story: ['ending', 0.8],
}
// 換曲時舊的一首淡出多久才停
const FADE_MS = 2500

/** env：ctx、doc、makeAudio、fetch、toUrl */
export function createMusic(env) {
	const { ctx, doc } = env
	const tracks = {}
	let on = true,
		mood = ''
	const current = () => mood && tracks[MOODS[mood][0]]
	function sync() {
		const now = current()
		// 瀏覽器先鎖住聲音，操作過才解得開；只叫曲子播放會變成無聲地跑
		if (on && !doc.hidden && ctx.state === 'suspended') ctx.resume().catch(() => {})
		for (const t of Object.values(tracks)) {
			if (!on || doc.hidden) t.audio.pause()
			// 第一次操作前瀏覽器會擋下播放，之後的操作再補
			else if (t === now && t.audio.paused) t.audio.play().catch(() => {})
		}
	}
	for (const type of ['pointerdown', 'pointerup', 'keydown', 'visibilitychange'])
		doc.addEventListener(type, sync)
	const level = (name) => (mood && MOODS[mood][0] === name ? MOODS[mood][1] : 0)
	return {
		/** 整首先抓成 blob：循環要能跳回開頭，不必靠伺服器支援分段下載 */
		async load(name, url) {
			try {
				const r = await env.fetch(url)
				if (!r.ok) return
				const audio = env.makeAudio()
				audio.src = env.toUrl(await r.blob())
				audio.loop = true
				const vol = ctx.createGain()
				vol.gain.value = level(name)
				ctx.createMediaElementSource(audio).connect(vol)
				vol.connect(ctx.destination)
				tracks[name] = { audio, vol }
				sync()
			} catch {
				// 沒有配樂也能玩
			}
		},
		setOn(v) {
			on = v
			sync()
		},
		/** 每幀呼叫；戰況沒變就不動作 */
		setMood(m) {
			if (m === mood) return
			const before = current()
			mood = m
			const now = current()
			for (const name in tracks)
				tracks[name].vol.gain.setTargetAtTime(
					level(name),
					ctx.currentTime,
					m === 'defend' ? 0.12 : 0.6,
				)
			if (before && before !== now)
				setTimeout(() => {
					if (current() === before) return
					before.audio.pause()
					before.audio.currentTime = 0
				}, FADE_MS)
			sync()
		},
	}
}
