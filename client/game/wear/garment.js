// 軟的穿戴：跟著骨架變形。說明蓋住身體哪一區，穿上時藏起對應區域，拆下時恢復。
import { Wearable, bindTo } from './wearable.js'

export class Garment extends Wearable {
	constructor(part) {
		super(part)
		this.covers = [...(part.covers || [])]
	}

	don(rig, root) {
		this.doff()
		this.rig = rig
		this.root = root
		this.nodes = [root]
		bindTo(rig, root)
		rig.root.add(root)
		if (this.covers.length) rig.cover(this.covers, true)
		this.fade(this.opacity)
		rig.root.updateWorldMatrix(true, true)
	}

	doff() {
		if (this.rig && this.covers.length) this.rig.cover(this.covers, false)
		super.doff()
	}
}
