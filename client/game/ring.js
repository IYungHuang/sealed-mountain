// 選招選單：英雄身旁兩排開放短弧，內排類別、外排招式
import { BossCine } from './core.js'

export const BossRing = (() => {
	'use strict'
	const { clamp, smooth } = BossCine
	const OPEN_MS = 520,
		CAST_MS = 260,
		DROP_MS = 220
	const CATS = [
		{ id: 'basic', name: '普攻' },
		{ id: 'phys', name: '物攻' },
		{ id: 'skill', name: '技能' },
		{ id: 'field', name: '地形' },
	]

	// 英雄在選招鏡頭下的高度（佔畫面高），弧的半徑依它而定；武器長的英雄往外讓
	const BODY = [0.59, 0.39],
		REACH = [
			[0.52, 0.86],
			[0.58, 0.9],
			[0.6, 0.92],
			[0.56, 0.9],
		]
	/** 半徑、夾角（度）與字級（CSS px） */
	function metrics(w, h, kind) {
		const compact = w / h < 1.05,
			body = h * BODY[compact ? 1 : 0],
			re = REACH[kind || 0],
			k = compact ? clamp(Math.min(w / 344, h / 500), 0.9, 1.25) : clamp(h / 631, 0.72, 1.25)
		return compact
			? {
					compact,
					r1: body * (re[0] - 0.06),
					r2: body * (re[1] - 0.08),
					cat: [42, 14, -14, -42],
					step: 25,
					lift: 0,
					f1: 13.5 * k,
					f2: 14.4 * k,
					sub: 12,
					gem: 4 * k,
				}
			: {
					compact,
					r1: body * re[0],
					r2: body * re[1],
					cat: [33, 11, -11, -33],
					step: 23,
					lift: 2.5,
					f1: 18 * k,
					f2: 21 * k,
					sub: Math.max(12, 13 * k),
					gem: 6 * k,
				}
	}
	/** 目前選項所在的類別、在該類別的第幾招，以及有招式可用的類別 */
	function target(items, id) {
		const it = items.find((x) => x.id === id) || items[0]
		if (!it) return { cat: 0, idx: 0, cats: [] }
		const cats = CATS.filter((c) => items.some((x) => x.cat === c.id))
		return {
			cat: cats.findIndex((c) => c.id === it.cat),
			idx: items.filter((x) => x.cat === it.cat).indexOf(it),
			cats,
		}
	}
	/** 弧心位置（px，圓心為原點，y 向上）。layer 1：i＝類別固定格；layer 2：第 i 招，共 n 招 */
	function spot(m, layer, i, n, dir) {
		const r = layer === 1 ? m.r1 : m.r2,
			a = ((layer === 1 ? m.cat[i] : ((n - 1) / 2 - i) * m.step + m.lift) * Math.PI) / 180
		return { x: Math.cos(a) * r * dir, y: Math.sin(a) * r, a, r }
	}
	/** 往前或往後滾一格，跨類別連續，不可用的也會停（看得到原因），到底就停 */
	function roll(items, id, d) {
		const i = items.findIndex((x) => x.id === id)
		return items[clamp((i < 0 ? 0 : i) + d, 0, items.length - 1)].id
	}

	/** 出入場狀態機：只在「收起 → 亮出」的邊緣展開；第一次看到直接就位 */
	function createFlow() {
		let shown = null,
			dealAt = -1e9,
			hideAt = -1e9,
			casting = false
		return {
			step(show, now, cast) {
				let ev = null
				if (shown === null) {
					shown = show
					return null
				}
				if (show && !shown) {
					dealAt = now
					ev = 'deal'
				}
				if (!show && shown) {
					hideAt = now
					casting = cast
					ev = cast ? 'cast' : 'drop'
				}
				shown = show
				return ev
			},
			skip() {
				shown = null
				dealAt = -1e9
			},
			/** open 0..1 展開程度；cast 0..1 出招收束；visible */
			pose(now) {
				if (shown) return { open: clamp((now - dealAt) / OPEN_MS, 0, 1), cast: 0, visible: true }
				const k = clamp((now - hideAt) / (casting ? CAST_MS : DROP_MS), 0, 1)
				return { open: casting ? 1 : 1 - k, cast: casting ? k : 0, visible: k < 1 }
			},
		}
	}

	const FONT = '"Songti TC","Noto Serif TC","Noto Serif CJK TC","PMingLiU",serif'
	function textCanvas(w, h, text, size, colors) {
		const c = document.createElement('canvas')
		c.width = w
		c.height = h
		const g = c.getContext('2d')
		g.textAlign = 'center'
		g.textBaseline = 'middle'
		g.lineJoin = 'round'
		g.font = '900 ' + size + 'px ' + FONT
		g.translate(w / 2, h / 2)
		g.scale(Math.min(1, (w * 0.95) / g.measureText(text).width), 1)
		g.shadowColor = 'rgba(0,0,0,.9)'
		g.shadowBlur = size * 0.2
		g.strokeStyle = 'rgba(6,8,18,.95)'
		g.lineWidth = size * 0.2
		g.strokeText(text, 0, 0)
		g.shadowBlur = 0
		const gr = g.createLinearGradient(0, -size / 2, 0, size / 2)
		colors.forEach((k, i) => gr.addColorStop(i / (colors.length - 1), k))
		g.fillStyle = gr
		g.fillText(text, 0, 0)
		return c
	}

	function create(THREE, env) {
		const { scene, camera, maxAniso, sfx } = env
		const flow = createFlow(),
			root = new THREE.Group(),
			dial = new THREE.Group()
		root.visible = false
		root.add(dial)
		scene.add(root)
		const uTime = { value: 0 },
			col = new THREE.Color('#ffffff')
		// 每道弧一張面片：vP.x 沿弧（-1..1）、vP.y 為離弧心線的距離（px），筆觸全在這個座標裡畫
		const strokeGeo = new THREE.PlaneGeometry(2, 2, 24, 1)
		const VERT = [
			'uniform float uR,uA,uSpan,uHalf,uDir;varying vec2 vP;varying float vL;',
			'void main(){float a=uA-position.x*uSpan*1.25,r=uR+position.y*uHalf;vP=vec2(position.x*1.25,position.y*uHalf);vL=uSpan*uR;',
			'  gl_Position=projectionMatrix*modelViewMatrix*vec4(cos(a)*r*uDir,sin(a)*r,0.,1.);}',
		].join('\n')
		const FRAG = [
			'uniform float uTime,uKind,uOn,uShow,uSeed,uFade,uW,uFlash;uniform vec3 uCol;varying vec2 vP;varying float vL;',
			'float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
			'float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}',
			'float ln(float d,float w){return 1.-smoothstep(w*.5-.6,w*.5+.7,abs(d));}',
			'void main(){',
			'  float x=vP.x,y=vP.y,ax=abs(x),ink=0.,hot=0.,w=uW;float px=x*vL;',
			'  float in1=1.-smoothstep(.985,1.,ax);',
			'  if(uKind<.5){',
			// 騎士：刀痕，中段厚、兩端尖，外緣乾淨、內緣有磨損，旁邊一道細擦痕
			'    float th=w*1.5*pow(max(0.,1.-x*x),.8);float rough=vn(vec2(px*.35+uSeed,2.))*th*.55;',
			'    ink=smoothstep(-th-.7,-th+.5+rough,y)*(1.-smoothstep(th*.35-.6,th*.35+.6,y))*step(.02,th);',
			'    ink=max(ink,ln(y+w*2.3+x*w*.8,1.)*(1.-smoothstep(.2,.62,abs(x-.2)))*.6);hot=ink*smoothstep(-th*.7,th*.4,y);',
			'  }else if(uKind<1.5){',
			// 法師：兩條細線夾一排跳動的符文，端點各一顆星
			'    float gate=step(.22,fract(px/23.+uSeed));ink=ln(y-w*1.25,1.2)*in1*.9+ln(y+w*1.25,1.2)*in1*gate*.75;',
			'    float cell=floor(px/7.);vec2 g=vec2(fract(px/7.)-.5,y/7.);float tw=h21(vec2(cell,floor(uTime*1.4+h21(vec2(cell,uSeed))*4.)+uSeed));',
			'    float gl=max(ln(g.x*7.,1.1)*step(abs(g.y),.3),ln((g.y-(tw-.5)*.4)*7.,1.1)*step(abs(g.x),.32))*step(.3,tw);ink=max(ink,gl*in1*step(ax,.9));',
			'    vec2 st=vec2((ax-1.)*vL,y);float star=max(0.,1.-(abs(st.x)+abs(st.y))/(w*1.5+1.5));ink=max(ink,smoothstep(0.,.35,star));hot=gl*.7+star;',
			'  }else if(uKind<2.5){',
			// 弓手：繃緊的弦，極細而長，兩端弓梢，選中時微微顫動
			'    float v=y-sin(px*.35+uTime*46.)*uOn*.7*(1.-x*x);ink=ln(v,.9+w*.32)*(1.-smoothstep(1.1,1.25,ax));',
			'    ink=max(ink,ln((ax-1.)*vL+y*.45,1.6)*step(abs(y),w*1.9+1.));',
			'    ink=max(ink,smoothstep(0.,1.,w*1.1+1.-abs(px)*.5-abs(y+w*1.4))*uOn);hot=ink*.6;',
			'  }else{',
			// 聖騎士：厚實短框，端頭內勾，中央一枚菱形鉚釘
			'    ink=ln(y,w*1.7+.8)*step(ax,.8);ink=max(ink,step(.7,ax)*step(ax,.8+2./vL)*step(y,w*.85)*step(-w*2.8-2.,y));',
			'    float rv=1.-smoothstep(w*1.5+1.5,w*1.5+2.7,abs(px)+abs(y+w*.2));float cut=ln(y,1.)*step(ax,.6)*(1.-rv);ink=max(ink*(1.-cut*.7),rv);hot=rv*.8;',
			'  }',
			// 從一端畫到另一端；選中時有光沿弧流過
			'  float draw=smoothstep(0.,.25,uShow*1.6-(x+1.25)/2.5);',
			'  float run=exp(-pow((fract(uTime*.45+uSeed)*3.4-1.7-x)*3.2,2.))*uOn;',
			'  vec3 c=mix(vec3(.93,.95,1.),uCol,.35+.65*uOn);c=mix(c,vec3(1.),clamp(hot*(.25+.35*uOn)+run*.8+uFlash,0.,1.));',
			// 暗底讓亮線在任何背景上都清楚；選中多一層同色光暈
			'  float d=abs(y)/(w*2.+3.),edge=1.-smoothstep(.75,1.22,ax),dark=exp(-d*d*.9)*edge*.5,glow=exp(-d*d*.35)*edge*uOn*(.3+.25*run+uFlash);',
			'  float a=max(ink,max(dark,glow));c=mix(mix(vec3(.02,.025,.06),uCol,clamp(glow*2.,0.,1.)),c,ink);',
			'  a*=draw*uFade;if(a<.004)discard;gl_FragColor=vec4(c,a);',
			'}',
		].join('\n')
		function stroke() {
			const m = new THREE.Mesh(
				strokeGeo,
				new THREE.ShaderMaterial({
					uniforms: {
						uTime,
						uCol: { value: col },
						uKind: { value: 0 },
						uR: { value: 100 },
						uA: { value: 0 },
						uSpan: { value: 0.12 },
						uHalf: { value: 24 },
						uDir: { value: 1 },
						uOn: { value: 0 },
						uShow: { value: 0 },
						uSeed: { value: Math.random() * 9 },
						uFade: { value: 1 },
						uW: { value: 2 },
						uFlash: { value: 0 },
					},
					vertexShader: VERT,
					fragmentShader: FRAG,
					transparent: true,
					depthWrite: false,
					depthTest: false,
					side: THREE.DoubleSide,
					toneMapped: false,
				}),
			)
			m.frustumCulled = false
			m.renderOrder = 30
			dial.add(m)
			return m
		}
		const labelGeo = new THREE.PlaneGeometry(1, 1)
		function label() {
			const m = new THREE.Mesh(
				labelGeo,
				new THREE.MeshBasicMaterial({
					transparent: true,
					depthWrite: false,
					depthTest: false,
					toneMapped: false,
				}),
			)
			m.renderOrder = 40
			m.userData.key = ''
			dial.add(m)
			return m
		}
		/** 內容變了才重畫 */
		function write(m, text, em, colors) {
			const key = text + colors[0]
			if (m.userData.key !== key) {
				const old = m.material.map,
					n = Math.max(1, text.length),
					t = new THREE.CanvasTexture(textCanvas(Math.round(n * 84 + 36), 120, text, 80, colors))
				t.colorSpace = THREE.SRGBColorSpace
				t.anisotropy = maxAniso
				m.userData.key = key
				m.userData.ratio = (n * 84 + 36) / 120
				m.material.map = t
				m.material.needsUpdate = !old
				if (old) old.dispose()
			}
			m.scale.set(em * 1.5 * m.userData.ratio, em * 1.5, 1)
			return em * 1.5 * m.userData.ratio
		}
		const node = () => ({ s: stroke(), name: label(), sub: label(), on: 0 })
		const catNodes = CATS.map(node),
			moveNodes = [node(), node(), node()]
		const gems = [],
			gemGeo = new THREE.OctahedronGeometry(1, 0)
		for (let i = 0; i < 4; i++) {
			const m = new THREE.MeshStandardMaterial({
					flatShading: true,
					roughness: 0.2,
					metalness: 0.3,
					transparent: true,
				}),
				g = new THREE.Mesh(gemGeo, m)
			g.renderOrder = 38
			dial.add(g)
			gems.push({ g, m, lit: 0 })
		}
		let W = 1000,
			H = 600,
			kind = 0,
			M = metrics(W, H, 0),
			ready = false,
			catId = '',
			swapAt = -1e9,
			hover = null,
			spots = [],
			center = { x: 0, y: 0 },
			edge = { x: 0, y: 0, dir: 1 },
			dir = 1
		const v = new THREE.Vector3(),
			q = new THREE.Quaternion(),
			anchor = new THREE.Vector3(),
			tint = new THREE.Color()
		const toScreen = (x, y) => {
			v.set(x, y, 0)
			dial.localToWorld(v)
			v.project(camera)
			return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H }
		}
		// 著色器先編好，第一次亮出不卡
		Promise.resolve().then(() => {
			const undo = []
			root.traverse((o) => {
				undo.push([o, o.visible])
				o.visible = true
			})
			env.prewarm()
			for (const [o, was] of undo) o.visible = was
			ready = true
		})
		return {
			flow,
			open: false,
			events: { deal: 0, cast: 0, drop: 0 },
			get metrics() {
				return M
			},
			get spots() {
				return spots
			},
			get center() {
				return center
			},
			get edge() {
				return edge
			},
			resize(w, h) {
				W = w
				H = h
				M = metrics(w, h, kind)
			},
			/** 選單所在的扇形（不含英雄身上），滾輪與拖曳只在這裡有效 */
			over(x, y) {
				const dx = (x - center.x) * dir,
					dy = y - center.y,
					r = Math.hypot(dx, dy)
				return (
					this.open && r > M.r1 * 0.72 && r < M.r2 + M.f2 * 5 && Math.abs(Math.atan2(dy, dx)) < 0.95
				)
			},
			/** 舞台座標 → { id } 招式或 { cat } 類別；空白處回傳 null */
			hit(x, y) {
				if (!this.open) return null
				let best = null,
					low = 1
				for (const s of spots) {
					const d = Math.max(Math.abs(x - s.x) / s.hw, Math.abs(y - s.y) / s.hh)
					if (d < low) {
						low = d
						best = s
					}
				}
				return best
			},
			hoverAt(x, y) {
				const s = this.hit(x, y)
				hover = s ? s.id || s.cat : null
				return s
			},
			leave() {
				hover = null
			},
			/**
			 * 每幀更新，要在相機定位之後。f：show、cast、items[{id, cat, name, sub, danger, ok}]、sel、focus、slots、dir、at（弧心，世界座標）、kind、color、reduced
			 */
			update(now, dt, f) {
				const ev = flow.step(f.show && ready, now, !!f.cast)
				if (ev) this.events[ev]++
				if (kind !== f.kind) {
					kind = f.kind
					M = metrics(W, H, kind)
				}
				if (ev === 'deal') {
					dir = f.dir
					anchor.copy(f.at)
					swapAt = now + 120
					if (sfx) sfx.deal(5, 60)
				}
				this.open = f.show && ready
				const p = flow.pose(now),
					open = f.reduced ? (this.open ? 1 : 0) : p.open
				root.visible = p.visible && open > 0 && !(f.reduced && !this.open)
				if (!root.visible) {
					spots = []
					return
				}
				uTime.value = now / 1000
				col.set(f.color)
				const t = now / 1000,
					k = 1 - Math.exp(-dt * 14)
				if (this.open) {
					dir = f.dir
					anchor.lerp(f.at, 1 - Math.exp(-dt * 10))
				}
				// 弧心鎖在英雄身上、面向鏡頭，外側略往後斜；弧避開身體，不吃深度，石柱擋在中間也看得到
				v.copy(anchor).sub(camera.position)
				q.copy(camera.quaternion)
				const depth = Math.max(0.5, -v.applyQuaternion(q.invert()).z),
					unit = (2 * depth * Math.tan((camera.fov * Math.PI) / 360)) / H
				root.position.copy(anchor)
				root.quaternion.copy(camera.quaternion)
				dial.rotation.set(0, dir * 0.1, 0)
				dial.scale.setScalar(unit)

				const tg = target(f.items, f.sel),
					cur = tg.cats[tg.cat] || CATS[0],
					c2 = p.cast
				if (cur.id !== catId) {
					catId = cur.id
					if (now - swapAt > 0) swapAt = now
				}
				const time = f.reduced ? 1e6 : open < 1 && !c2 ? open * OPEN_MS : 1e6,
					since = f.reduced ? 1e6 : now - swapAt,
					out = []
				/** 一道弧與它的字。place：弧心；o：狀態 */
				const draw = (n, place, o) => {
					const u = n.s.material.uniforms,
						hov = hover === o.key ? 1 : 0
					n.on = f.reduced ? o.on : n.on + (o.on - n.on) * k
					// 出招：沒選的縮回去，選中的飛向霸王
					const fly = o.on ? c2 * c2 * M.r2 * 0.9 : -c2 * 26,
						fade = (o.on ? 1 - c2 * c2 : 1 - Math.min(1, c2 * 1.6)) * o.ok
					n.s.visible = n.name.visible = o.show > 0.01
					u.uKind.value = kind
					u.uR.value = place.r + fly
					u.uA.value = place.a
					u.uDir.value = dir
					u.uOn.value = Math.max(n.on, hov * 0.45)
					u.uShow.value = o.show
					u.uFade.value = fade
					u.uW.value = (M.compact ? 1.7 : 2.3) * (1 + n.on * 0.65)
					u.uSpan.value = (o.span * (1 + n.on * 0.14) * Math.PI) / 180
					u.uHalf.value = M.compact ? 15 : 24
					u.uFlash.value = o.on ? c2 : 0
					const em = o.em * (1 + n.on * (o.move ? 0.2 : 0.12) + hov * 0.05),
						width = write(
							n.name,
							o.name,
							em,
							o.dim
								? ['#aab2c2', '#8790a2']
								: n.on > 0.5
									? ['#ffffff', '#fff3d6']
									: ['#e3eaf6', '#bcc8dc'],
						)
					const gap = M.compact ? 5 : 10,
						x = place.x + dir * (gap + width / 2 - em * 0.2 + n.on * 3 + fly),
						y = place.y,
						a = fade * smooth(0.35, 1, o.show)
					n.name.position.set(x, y, 4)
					n.name.material.opacity = a * (0.82 + 0.18 * n.on)
					const line = !!o.sub && (!M.compact || !o.on)
					n.sub.visible = line && n.name.visible
					if (line) {
						const sw = write(
							n.sub,
							o.sub,
							M.sub,
							o.danger ? ['#ffb09a', '#ff7a5c'] : ['#cfe0f5', '#a9c2e2'],
						)
						n.sub.position.set(
							place.x + dir * (gap + sw / 2 - M.sub * 0.2 + n.on * 3 + fly),
							y - em * 0.62 - M.sub * 0.62,
							4,
						)
						n.sub.material.opacity = a * 0.95
					}
					if (o.show < 0.3) return
					const c = toScreen(place.x + dir * width * 0.42, y - (line ? M.sub * 0.5 : 0))
					out.push(
						Object.assign(
							{
								x: c.x,
								y: c.y,
								hw: Math.max(24, width / 2 + 10),
								hh: Math.max(22, Math.min(o.room, 34)),
							},
							o.move ? { id: o.key } : { cat: o.key },
						),
					)
				}
				CATS.forEach((c, i) => {
					const has = tg.cats.includes(c),
						pl = spot(M, 1, i, 4, dir),
						on = c === cur ? 1 : 0
					draw(catNodes[i], pl, {
						key: c.id,
						name: c.name,
						em: M.f1,
						on,
						ok: 1,
						span: M.compact ? 9 : 7.5,
						show: has ? smooth(i * 35, i * 35 + 190, time) : 0,
						room: M.r1 * 0.19,
					})
				})
				const mine = f.items.filter((x) => x.cat === cur.id)
				moveNodes.forEach((n, i) => {
					const it = mine[i]
					if (!it) {
						n.s.visible = n.name.visible = n.sub.visible = false
						n.on = 0
						return
					}
					const lead = Math.abs(i - tg.idx) * 45,
						show = Math.min(smooth(120 + lead, 330 + lead, time), smooth(lead, lead + 180, since))
					draw(n, spot(M, 2, i, mine.length, dir), {
						key: it.id,
						move: true,
						name: it.name,
						sub: it.sub,
						danger: it.danger,
						em: M.f2,
						on: i === tg.idx ? 1 : 0,
						ok: it.ok ? 1 : 0.6,
						dim: !it.ok,
						span: 8,
						show,
						room: M.r2 * 0.2,
					})
				})
				// 命中格：排在選中那道弧的內側，投入專注的亮起
				const at = spot(M, 2, tg.idx, Math.max(1, mine.length), dir)
				gems.forEach((g, i) => {
					g.g.visible = i < f.slots && !c2
					if (!g.g.visible) return
					const a = at.a + (((f.slots - 1) / 2 - i) * M.gem * 3) / M.r2,
						r = M.r2 - M.gem * 3.2,
						lit = i < f.focus
					g.lit += ((lit ? 1 : 0) - g.lit) * k
					g.g.position.set(Math.cos(a) * r * dir, Math.sin(a) * r, 6)
					g.g.scale.setScalar(M.gem * (1 + g.lit * 0.35) * smooth(260, 440, time))
					g.g.rotation.y = t * (1.2 + g.lit * 3) + i
					g.m.color.copy(col).lerp(tint.setHex(0xffffff), g.lit * 0.5)
					g.m.emissive.copy(g.m.color)
					g.m.emissiveIntensity = 0.3 + g.lit * 1.2
					g.m.opacity = 0.6 + g.lit * 0.4
				})
				spots = this.open ? out : []
				center = toScreen(0, 0)
				const ed = toScreen(dir * (M.r2 + M.f2 * 6.7), 0)
				edge = { x: ed.x, y: ed.y, dir }
			},
		}
	}
	return { CATS, metrics, target, spot, roll, createFlow, create, OPEN_MS, CAST_MS }
})()
