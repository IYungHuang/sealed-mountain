// 教學搬到舊地城之後，兩關課程要能照原本的方式從頭教到尾：同一組測試，換場地與對手再跑一次
import { ENCOUNTERS } from '../src/rules/battle.js'
import { DRILL, HARD_DRILL } from '../src/rules/bosses/quintain.js'

ENCOUNTERS[DRILL.id] = DRILL
ENCOUNTERS[HARD_DRILL.id] = HARD_DRILL
await import('./lessons.spec.js')
await import('./fieldLessons.spec.js')
