import type { Level } from '../ai/captain';
import type { BattlePlan } from '../game/battle';
import { ACT1 } from './act1';
import { ACT2 } from './act2';
import { ACT3 } from './act3';
import { ACT4 } from './act4';
import type { Mission } from './mission';

export const ACTS: { name: string; missions: Mission[] }[] = [
  { name: 'Iron and Oak', missions: ACT1 },
  { name: 'Pitch and Candlelight', missions: ACT2 },
  { name: 'String and Bedsheets', missions: ACT3 },
  { name: 'Nobody\'s Pay', missions: ACT4 },
];

/** Every mission in the order it is played. */
export const MISSIONS: Mission[] = ACTS.flatMap(a => a.missions);

export function missionById(id: string): Mission {
  const m = MISSIONS.find(q => q.id === id);
  if (!m) throw new Error(`There is no mission called ${id}`);
  return m;
}

/** The battle for a mission. The same mission always has the same map and the same first pieces. */
export function planFor(m: Mission, level: Level, seed = 7): BattlePlan {
  return { mode: 'campaign', mission: { id: m.id, level }, seed, seats: m.seats(level), map: m.map(), twist: { rent: 0, ...m.rules } };
}
