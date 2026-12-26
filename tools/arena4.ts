/**
 * Four computers fight, for tuning: npx vite-node tools/arena4.ts <pairs|four> [matches] [level] [skip] [map]
 * Prints who wins from which corner, when halls fall and how long a match lasts.
 */
import { Captain, type Level } from '../src/ai/captain';
import { LINEUPS, seatsFor, type Lineup } from '../src/game/lineup';
import { TICKS, type CompanyId, type MapStyle } from '../src/sim/rules';
import { World } from '../src/sim/world';

const [kind = 'four', n = '4', level = 'fierce', skip = '0', map] = process.argv.slice(2);
const wins: Record<string, number> = {}, lengths: number[] = [], began = Date.now();
let ticks = 0;
for (let k = 0; k < Number(n); k++) {
  const seed = 2000 + Number(skip) + k;
  const seats = seatsFor(kind as Lineup, (['ironwrights', 'tallow', 'kitehands'] as CompanyId[])[k % 3], level as Level, seed);
  const w = World.create({ seed, players: seats, style: map as MapStyle | undefined });
  const captains = seats.map((_, i) => new Captain(i, level as Level, seed));
  const falls: string[] = [];
  while (w.state.winner < 0 && w.state.tick < 30 * 60 * TICKS) {
    for (const c of captains) for (const cmd of c.think(w)) w.issue(c.player, cmd);
    w.step();
    for (const e of w.drain()) if (e.e === 'hallfell') falls.push(`${e.player}@${(w.state.tick / TICKS / 60).toFixed(1)}`);
  }
  const s = w.state, mins = s.tick / TICKS / 60;
  ticks += s.tick;
  lengths.push(mins);
  const seat = LINEUPS[kind as Lineup].teams.indexOf(s.winner);
  wins[seat] = (wins[seat] ?? 0) + 1;
  console.log(`${seed} ${s.map.name} ${mins.toFixed(1)}m winner ${seat} (${s.players.filter(p => p.team === s.winner).map(p => p.company).join('+')}) falls ${falls.join(' ')} | ${s.players.map(p => `hauled ${p.stats.hauled} built ${p.stats.built} lost ${p.stats.lost}`).join(' | ')}`);
}
lengths.sort((a, b) => a - b);
console.log(`wins by seat ${JSON.stringify(wins)} | median ${lengths[lengths.length >> 1].toFixed(1)}m, ${lengths[0].toFixed(1)} to ${lengths.at(-1)!.toFixed(1)} | ${((Date.now() - began) / 1000).toFixed(0)}s, ${((Date.now() - began) / ticks).toFixed(2)}ms a tick`);
