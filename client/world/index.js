// 哪一關用哪個場景
import { CradleWorld } from './cradle.js'
import { FreightWorld } from './freight.js'
import { GateWorld } from './gate.js'
import { HallWorld } from './hall.js'
import { OldTownWorld } from './oldtown.js'
import { QueueWorld } from './queue.js'
import { QuartersWorld } from './quarters.js'
import { SealedWorld } from './sealed.js'
import { ShaftWorld } from './shaft.js'
import { TunnelWorld } from './tunnel.js'
import { WellWorld } from './well.js'
import { YardWorld } from './yard.js'

const WORLDS = {
	warden: TunnelWorld,
	oldtown: OldTownWorld,
	yard: YardWorld,
	hall: HallWorld,
	quarters: QuartersWorld,
	shaft: ShaftWorld,
	cradle: CradleWorld,
	queue: QueueWorld,
	freight: FreightWorld,
	sealed: SealedWorld,
	well: WellWorld,
}
export const openWorld = (bossId, env) => new (WORLDS[bossId] || GateWorld)(env).open()
