// 遭遇戰、場地與敵人由哪些資料組成。規則核心只讀這份，不認得任何一隻魔王。
import type { StageEvent } from './events.js'
import type { Casting } from './openings.js'
import type { Act } from './acts.js'
import type { Agenda } from './agenda.js'
import type { Rect, Shape, Vec } from './arena.js'
import type { ArenaChange } from './arenaChanges.js'
import type { Lamp, DeviceSpot, Layout } from './layout.js'
import type { Age, GearId } from './gear.js'
import type { Goal } from './goals.js'
import type { Pack } from './items.js'
import type { Lesson } from './lessons.js'
import type { FoeGuard } from './guards.js'
import type { MoveEffect } from './moves.js'
import type { PropKind } from './props.js'
import type { Rail } from './rails.js'
import type { Resists } from './resist.js'
import type { Flasks } from './sources.js'
import type { SpringSpot } from './springs.js'
import type { TautString } from './strings.js'
import type { Throng } from './throng.js'
import type { IdlePower, PowerSpec } from './power.js'
import type { TrapSpec } from './traps.js'
import type { GaleSpec } from './wind.js'

/** 場地上有名字的落點：招式與階段變化只說名字，換一個場地就落在別處 */
export type Marks = Readonly<Record<string, readonly Vec[]>>

/** 選招與瞄準時看得到的局勢 */
export interface Scene {
	boss: Vec
	/** 面向：固定不動的魔王是 -1 左、0 正中、1 右；站在地上的敵人是角度 */
	facing: number
	/** 還站著的人；stay 是連續幾回合沒走動 */
	heroes: { uid: string; x: number; z: number; stay: number }[]
	/** 場地上有名字的落點 */
	marks: Marks
	/** 牠站的地方和那裡之間有沒有屋子擋著；沒寫就當作都看得到 */
	open?: (to: Vec) => boolean
	/** 手邊推得動的車會輾過哪些地方，近的在前；沒寫就是沒有 */
	carts?: readonly Shape[]
	/** 還沒斷的弦；沒寫就是沒有 */
	strings?: readonly TautString[]
	/** 停著、而且有人去得了繩子那裡重開的動力；沒寫就是沒有 */
	idle?: readonly IdlePower[]
	/** 這回合的亂數，同一個 i 每次相同 */
	rnd: (i: number) => number
}

/** 有個性的一塊地。沒被任何區域涵蓋的地方就是普通地面 */
export interface Zone {
	id: string
	name: string
	at: Rect
	/** 走上來多花幾點 */
	climb?: number
	/** 高度（公尺），只影響畫面 */
	y?: number
	/** 遠程傷害倍率 */
	ranged?: number
	/** 從這裡出手的傷害倍率 */
	out?: number
	/** 可以替人擋掉第一段攻擊幾次 */
	cover?: number
	/** 疊在別的地上面：底下的地敵人照走 */
	over?: boolean
}

export interface BossMove {
	id: string
	name: string
	hitOffsetsMs: number[]
	dmg: number
	/** 兩個候選範圍，實際打哪個到魔王出手才決定 */
	aim: (s: Scene) => [Shape[], Shape[]]
	/**
	 * 照現在的局勢有多偏好這一招；沒寫的話整階段照輪替。
	 * 只管偏好：打不打得到人由核心照結算那一套判斷，打不到的不會出
	 */
	fit?: (s: Scene) => number
	/** 貼著地打的：站在高處的人碰不到 */
	low?: boolean
	/** 往上最多打得到離牠腳底多高的人（公尺）；沒寫就多高都行 */
	up?: number
	effects?: readonly MoveEffect[]
	/** 第幾段是重擊：閃不掉，只能格擋 */
	heavy?: readonly number[]
	/** 不看站位、全場都會挨到的餘波段數；沒寫就照階段 */
	reach?: number
}

/** 血量降到 below 以下進入的階段 */
export interface BossPhase {
	below: number
	/** 這個階段會用的招 */
	moves: readonly string[]
	/** 固定的節奏：第幾回合從哪幾招裡挑，輪完重來。沒寫就是把 moves 洗牌輪替 */
	cycle?: readonly (readonly string[])[]
	/** 提前公布行程的敵人；這一階段每招的 aim 不可以看人站在哪，也只有第一個候選算數 */
	agenda?: Agenda
	/** 進入這個階段後的第一招，只出一次；平常輪不到 */
	opener?: string
	/** 每招最後幾段掃過全場，站在範圍外也要擋 */
	reach: number
	/** 出快刀的機率 */
	quick: number
	/** 玩家想太久時，蓄力多久就先出手（毫秒）；沒寫就一直等 */
	patience?: number
	/** 血打不進來，只有換幕（Rise）才會到這一階段；below 從這一幕滿血算起 */
	gated?: boolean
	/** 進入這個階段時場地怎麼變 */
	enter?: readonly ArenaChange[]
}

export interface PropSet {
	kind: PropKind
	/** 最多同時幾個 */
	count: number
	/** 開場先擺幾個，其餘留給之後；沒寫就擺滿 */
	opening?: number
	/** 開場可能的位置；空的代表開場沒有，靠招式生出來 */
	spots: readonly Vec[]
}

/** 每回合預告之前，沿著路走向要對付的人 */
export interface Gait {
	/** 一回合最多走幾公尺 */
	pace: number
	/** 走到離他多近就停 */
	gap: number
	/** 至少要多寬的路才擠得進去（公尺） */
	girth: number
}
/** 一種敵人：魔王與小怪同一套，只差在資料 */
export interface FoeDef {
	id: string
	name: string
	/** 依人數（1～4）的血量 */
	hp: readonly [number, number, number, number]
	/** 一到四人時的傷害倍率：人多能救援、輪流補血，單擊要更重 */
	power: readonly [number, number, number, number]
	/** 面向偏轉的角度 */
	turn: number
	/** 頭頂多高（公尺）：站得太高的人近戰搆不著。巨人不用寫 */
	tall?: number
	/** 站在地上、會佔位置的敵人佔多大（公尺），牠會真的轉身；沒寫就是嵌在場景裡的魔王 */
	body?: number
	/** 撲到人面前時，中心離他多遠；沒寫就是貼著身體 */
	berth?: number
	/** 卡在場地邊緣外面：站的地方本來就不在地上，不會被挪回來 */
	wedged?: boolean
	/** 會用走的靠過來；沒寫就只靠招式移動 */
	gait?: Gait
	/** 反擊牠的演出多長（毫秒），也是下一個敵人要等多久 */
	reel?: number
	/** 近身：近戰全額、遠程打折、反擊加倍 */
	near: number
	/** 身體邊緣離中心多遠：丟得到牠的距離與身上爆開的波及都從這裡量起 */
	foot: number
	/** 近戰最遠打得到的距離 */
	reach: number
	/** 有方向的防護；沒寫就是哪一面都打得動 */
	guard?: FoeGuard
	/** 天生的抗性與弱點 */
	resists?: Resists
	moves: readonly BossMove[]
	/** 由血多到血少；每個階段內的招式輪替，同一招不會連出 */
	phases: readonly [BossPhase, ...BossPhase[]]
}

/** 打鬥的地方 */
export interface ArenaDef {
	floor: readonly Rect[]
	zones: readonly Zone[]
	/** 開場站位，依座位 */
	start: readonly Vec[]
	/** 場上立著的東西，每種一組 */
	props: readonly PropSet[]
	/** 場景裡一直燒著的火，走到旁邊就能沾；畫面也照這份擺 */
	flames?: readonly Vec[]
	/** 地底會冒東西的地方，見 springs.ts */
	springs?: readonly SpringSpot[]
	/** 懸空的地方：被推出地面、落在這裡面就掉下去。沒列到的場外都是牆 */
	drops?: readonly Rect[]
	/** 繫繩點：站在旁邊就吹不動，掉下去也從這裡拉回來 */
	moorings?: readonly Vec[]
	/** 每回合敵人出完手之後吹的風 */
	gale?: GaleSpec
	/** 在這裡打的敵人用得到的落點；少了哪個，test/arenas.spec.ts 會擋下來 */
	marks?: Marks
	/** 燈：照得到的地方看得出分身 */
	lamps?: readonly Lamp[]
	/** 全黑的地方看不清楚，站在那裡的不管敵我挨打都少幾成；燈或火照著就照亮多少算多少 */
	murk?: number
	/** 每個階段一份；沒寫就是地面從頭到尾不變 */
	layouts?: readonly Layout[]
	/** 軌道：車只在上面跑，見 rails.ts */
	rails?: readonly Rail[]
	/** 繃緊的弦，見 strings.ts；有弦的場地要有 layouts */
	strings?: readonly TautString[]
	/** 玩家能操作的機關 */
	devices?: readonly DeviceSpot[]
	/** 照節拍自己發動的陷阱，見 traps.ts */
	traps?: readonly TrapSpec[]
	/** 帶動機關與陷阱的動力 */
	powers?: readonly PowerSpec[]
}

/** 場上的一個敵人：同一種可以放好幾個，id 不可重複 */
export interface FoePlacement {
	id: string
	foe: FoeDef
	at: Vec
	/** 比同類多忍多久（毫秒），才不會一起出手 */
	lag?: number
	/** 長得和同類哪裡不同，見前端 BossLook.shades；沒寫就是本尊 */
	shade?: string
	/** 是哪一個（編號）的分身 */
	echo?: string
	/** 幾個人以上才來；沒寫就是一定在 */
	crew?: number
	/** 開場還沒到，等換幕叫牠進來 */
	absent?: boolean
	/** 傷兵：開場與被叫起來時都只有這個比例的血；沒寫就是滿血進場 */
	share?: number
}

/** 一場遭遇戰：在哪裡、對上誰、怎樣算贏 */
export interface Encounter extends ArenaDef {
	id: string
	name: string
	/** 依出手順序；第一個是主角，教學的進度也記在牠的血量上 */
	foes: readonly [FoePlacement, ...FoePlacement[]]
	/** 沒寫就是全部打倒 */
	goal?: Goal
	/** 一大群人，輪流提燈、輪流動手 */
	throng?: Throng
	/** 分成幾幕；有寫就不看 goal */
	acts?: readonly [Act, ...Act[]]
	/** 最多幾人，含 AI；沒寫就是滿隊 */
	seats?: number
	/** 進場時每位英雄帶著什麼，照英雄的 id；沒寫就是空的 */
	packs?: Readonly<Record<string, Pack>>
	/** 這一場多給的瓶子，加在角色自己的上面 */
	flasks?: Readonly<Record<string, Flasks>>
	/** 塔的哪一代；沒寫就是最早的石頭地城 */
	age?: Age
	/** 有好幾種開場；沒寫就照 start 與 foes */
	casting?: Casting
	/** 打到一半發生的事 */
	events?: readonly StageEvent[]
	/** 第一次打贏拿到的裝備 */
	loot?: readonly GearId[]
	/** 教學裡倒在場上等人救的隊友 */
	mate?: Vec
	/** 有課程的是教學關：照課程出招，不會死，學完才算打倒 */
	lessons?: readonly Lesson[]
}
