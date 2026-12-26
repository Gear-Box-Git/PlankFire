/** Print a match between computers as text: npx vite-node tools/show.ts <seed> <minutes> */
import { Captain } from '../src/ai/captain';
import { TICKS } from '../src/sim/rules';
import { World } from '../src/sim/world';

const seed = Number(process.argv[2] ?? 1000), mins = Number(process.argv[3] ?? 3);
const w = World.create({ seed, players: [{ company: 'ironwrights' }, { company: 'tallow' }] });
const caps = [new Captain(0, 'fierce', seed), new Captain(1, 'fierce', seed)];
while (w.state.tick < mins * 60 * TICKS && w.state.winner < 0) {
  for (const c of caps) for (const cmd of c.think(w)) w.issue(c.player, cmd);
  w.step();
}
const { map, tiles, builds, players } = w.state;
for (let z = 0; z < map.size; z++) {
  let line = '';
  for (let x = 0; x < map.size; x++) {
    const c = z * map.size + x, b = builds[c], t = tiles[c], g = map.ground[c];
    const wreck = map.islands.some(i => i.wreck?.cell === c);
    line += b ? (b.owner ? b.type[0].toUpperCase() : b.type[0]) : t ? (t.fire >= 0 ? '*' : t.owner ? 'O' : 'o') : wreck ? '$' : map.solid.includes(c) ? 'H' : g >= 0 ? ':' : ' ';
  }
  console.log(line.trimEnd());
}
console.log(players.map(p => JSON.stringify({ timber: p.timber, hall: p.hall, hand: p.hand.map(h => h.piece), lay: (caps[p.id] as any).bestLay(w), build: (caps[p.id] as any).bestBuild(w) })).join('\n'));
