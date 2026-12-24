/** 兩種地面怎麼接。遮罩用雜訊與石縫決定，邊緣是破口，不是漸層 */
export class Blend {
	constructor(a, b) {
		this.a = a
		this.b = b
	}
	get id() {
		return `${this.a}-${this.b}`
	}
}
