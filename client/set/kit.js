/** 載入、換材質、合併、快取。零件都從這裡拿模型 */
export class SetKit {
	constructor(env) {
		Object.assign(this, env)
		this.cache = new Map()
	}
	fetch(name) {
		if (!this.cache.has(name)) this.cache.set(name, this.load(name))
		return this.cache.get(name)
	}
}
