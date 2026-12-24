import { newView, toward } from './layer.js'

/** 由下往上疊：排在後面的層蓋過前面的 */
export class CameraDirector {
	constructor(layers) {
		this.layers = layers
		this.view = newView()
	}
	step(f) {
		for (const layer of this.layers) {
			layer.step(f)
			const k = layer.share
			if (k > 0) toward(this.view, layer.shot(f, this.view), k)
		}
		return this.view
	}
	of(id) {
		return this.layers.find((x) => x.id === id)
	}
	/** 現在畫面算誰的 */
	get lead() {
		return (this.layers.findLast((x) => x.leads) || this.layers[0]).id
	}
}
