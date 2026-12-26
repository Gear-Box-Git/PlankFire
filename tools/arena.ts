/**
 * Computer against computer, for tuning: npm run arena -- [matches] [levelA] [levelB]
 * Prints how long matches last, who wins, and what fire and shot did.
 */
import { Captain, type Level } from '../src/ai/captain';
import { TICKS, type CompanyId } from '../src/sim/rules';
import { World } from '../src/sim/world';

const [n = '20', a = 'fierce', b = 'fierce', skip = '0', ca = 'ironwrights', cb = 'tallow'] = process.argv.slice(2);
const wins = [0, 0];
const lengths: number[] = [];
const began = Date.now();
for (let k = 0; k < Number(n); k++) {
  const seed = 1000 + Number(skip) + k;
  // Companies swap ends every other match, so a lopsided corner would show up.
  const flip = k % 2 === 1;
  const companies = [ca, cb] as CompanyId[], levels = [a, b] as Level[];
  if (flip) { companies.reverse(); levels.reverse(); }
  const w = World.create({ seed, players: companies.map(company => ({ company })) });
  const captains = levels.map((l, i) => new Captain(i, l, seed));
  const first: Record<string, number> = {};
  const count: Record<string, number> = {};
  while (w.state.winner < 0 && w.state.tick < 30 * 60 * TICKS) {
    for (const c of captains) for (const cmd of c.think(w)) {
      if (!w.issue(c.player, cmd)) count[`refused ${cmd.do}`] = (count[`refused ${cmd.do}`] ?? 0) + 1;
      if (cmd.do === 'build') count[cmd.type] = (count[cmd.type] ?? 0) + 1;
      if (cmd.do === 'axe' || cmd.do === 'torch' || cmd.do === 'lift') count[cmd.do] = (count[cmd.do] ?? 0) + 1;
    }
    w.step();
    for (const e of w.drain()) {
      if (e.e === 'fire' || e.e === 'hallhit' || e.e === 'blast' || e.e === 'deliver') first[e.e] ??= w.state.tick / TICKS;
      if (e.e === 'blast' || e.e === 'cutoff') count[e.e] = (count[e.e] ?? 0) + 1;
    }
  }
  const s = w.state, mins = s.tick / TICKS / 60;
  lengths.push(mins);
  const side = s.winner < 0 ? -1 : flip ? 1 - s.winner : s.winner;
  if (side >= 0) wins[side]++;
  const p = s.players.map(q => `${q.hall.toFixed(0)}hp laid ${q.stats.laid} built ${q.stats.built} hauled ${q.stats.hauled} lost ${q.stats.lost}/${q.stats.burnt} left ${q.timber}`);
  console.log(`${seed} ${mins.toFixed(1)}m win=${side} | ${p.join(' | ')} | ${Object.entries(first).map(([q, t]) => `${q}@${t.toFixed(0)}`).join(' ')} | ${JSON.stringify(count)}`);
}
lengths.sort((x, y) => x - y);
console.log(`wins ${ca}/${a}: ${wins[0]}, ${cb}/${b}: ${wins[1]} | length median ${lengths[lengths.length >> 1].toFixed(1)}m, ${lengths[0].toFixed(1)} to ${lengths.at(-1)!.toFixed(1)} | ${((Date.now() - began) / 1000).toFixed(0)}s`);
