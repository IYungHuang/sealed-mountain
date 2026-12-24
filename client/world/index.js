// 哪一關用哪個場景
import { GateWorld } from './gate.js'
import { HallWorld } from './hall.js'
import { TunnelWorld } from './tunnel.js'
import { YardWorld } from './yard.js'

const WORLDS = { warden: TunnelWorld, yard: YardWorld, hall: HallWorld }
export const openWorld = (bossId, env) => new (WORLDS[bossId] || GateWorld)(env).open()
