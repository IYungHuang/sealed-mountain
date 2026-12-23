// 哪一關用哪個場景
import { GateWorld } from './gate.js'
import { TunnelWorld } from './tunnel.js'

const WORLDS = { warden: TunnelWorld }
export const openWorld = (bossId, env) => new (WORLDS[bossId] || GateWorld)(env).open()
