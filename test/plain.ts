// 只測物理規則時用：把天生抗性歸零，人物數值怎麼調都不會弄壞這些測試。抗性本身見 innate.spec.ts。
import { GUARD } from '../src/rules/bosses/court.js'
import { HEROES } from '../src/rules/heroes.js'
import type { Resists } from '../src/rules/resist.js'

for (const who of [...HEROES, GUARD]) (who as { resists?: Resists }).resists = {}
