// 姿勢層：動作檔播完之後，再對骨頭做即時修正（布料、拉弓、之後的攀爬與持械）。
// 每一層只管自己宣告的骨頭；儲存、還原與先後順序由這裡統一處理。

export interface PoseContext {
	/** 畫面時間（秒），頓幀時為 0 */
	dt: number
	/** 腳下地面的世界高度 */
	floorY: number
	/** 目前姿勢有多少來自動捕（0～1）；修手臂的層要讓位 */
	captured?: number
	/** 武器要指著哪裡（世界座標）；沒有就照動作檔 */
	aim?: { x: number; y: number; z: number } | null
}

/** three 沒有附型別，只列出姿勢層用得到的部分 */
export interface BoneLike {
	name: string
	position: any
	quaternion: any
	matrixWorld: any
	parent: any
	updateWorldMatrix(parents: boolean, children: boolean): void
}

export abstract class PoseLayer {
	private kept: { bone: BoneLike; p: any; q: any }[] = []
	private dirty = false

	protected constructor(
		protected readonly root: any,
		bones: readonly BoneLike[],
	) {
		this.kept = bones.map((bone) => ({
			bone,
			p: bone.position.clone(),
			q: bone.quaternion.clone(),
		}))
	}

	/** 動作混合器寫入前先還原：它只在數值有變時才寫，否則會疊在上一幀的結果上 */
	restore(): void {
		if (!this.dirty) return
		for (const k of this.kept) {
			k.bone.position.copy(k.p)
			k.bone.quaternion.copy(k.q)
		}
		this.dirty = false
	}

	/** 動作混合器寫入後呼叫 */
	step(ctx: PoseContext): void {
		this.root.updateWorldMatrix(true, true)
		for (const k of this.kept) {
			k.p.copy(k.bone.position)
			k.q.copy(k.bone.quaternion)
		}
		this.dirty = true
		this.solve(ctx)
	}

	protected abstract solve(ctx: PoseContext): void
}

/** 一個角色身上的所有姿勢層。依加入順序解算，反序還原 */
export class PoseStack {
	private readonly layers: PoseLayer[]
	constructor(layers: readonly (PoseLayer | null)[]) {
		this.layers = layers.filter((l) => l !== null)
	}
	restore(): void {
		for (let i = this.layers.length - 1; i >= 0; i--) this.layers[i].restore()
	}
	step(ctx: PoseContext): void {
		for (const l of this.layers) l.step(ctx)
	}
}

export function bonesByName(root: any): Record<string, BoneLike> {
	const out: Record<string, BoneLike> = {}
	root.traverse((o: any) => {
		if (o.isBone) out[o.name] = o
	})
	return out
}
