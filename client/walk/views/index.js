// 哪一段路用哪個場景。沒登記的用灰盒，規則與手感可以先驗證
import { DimmingView } from './dimming.js'
import { GreyView } from './grey.js'
import { PassageView } from './passage.js'

const VIEWS = { passage: PassageView, dimming: DimmingView }
export const walkViewOf = (id) => VIEWS[id] || GreyView
