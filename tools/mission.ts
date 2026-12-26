/**
 * Print a mission's map as text, and let a computer play it for the player:
 * npx vite-node tools/mission.ts [mission id, or "all"] [level] [tries] [level of the stand-in]
 */
import { Captain, type Level } from '../src/ai/captain';
import { MISSIONS, missionById, planFor } from '../src/campaign/missions';
import { Story } from '../src/campaign/story';
import { World } from '../src/sim/world';
import { toward } from './route';

const [id = 'all', level = 'steady', tries = '4', skill = 'fierce'] = process.argv.slice(2);

export function picture(w: World): string {
  const { map, tiles, builds } = w.state, rows: string[] = [];
  for (let z = 0; z < map.size; z++) {
    let line = String(z).padStart(2) + ' ';
    for (let x = 0; x < map.size; x++) {
      const c = z * map.size + x, b = builds[c], t = tiles[c];
      const wreck = map.islands.some(i => i.wreck?.cell === c);
      const letter = b && (b.type === 'pump' ? 'u' : b.type[0]);
      line += b ? (b.owner ? letter!.toUpperCase() : letter) : t ? (t.fire >= 0 ? '*' : t.iron ? '=' : t.owner ? 'O' : 'o') : wreck ? '$' : map.solid.includes(c) ? 'H' : map.ground[c] >= 0 ? ':' : ' ';
    }
    rows.push(line.trimEnd());
  }
  return rows.join('\n');
}

for (const m of id === 'all' ? MISSIONS : [missionById(id)]) {
  const won: string[] = [];
  for (let k = 0; k < Number(tries); k++) {
    const plan = planFor(m, level as Level, 7 + k);
    const w = World.create({ seed: plan.seed, players: plan.seats, map: plan.map, twist: plan.twist });
    const story = new Story(m, w, 0, level as Level);
    if (k === 0 && id !== 'all') console.log(picture(w));
    const caps = plan.seats.flatMap((s, i) => (s.level ? [new Captain(i, s.level, plan.seed)] : []));
    for (const c of caps) c.memory.wake += (plan.seats[c.player].wake ?? 0) * 20;
    // A walker only lays bridges to wherever the guide points, one span at a time, as somebody in a hurry would.
    const walker = m.id === 'burning-behind', think = { gentle: 80, steady: 50, fierce: 20 }[skill as Level];
    if (!walker) caps.push(new Captain(0, skill as Level, plan.seed + 99));
    const marks: string[] = [];
    while (w.state.winner < 0 && w.state.tick < 25 * 60 * 20) {
      for (const c of caps) for (const cmd of c.think(w)) w.issue(c.player, cmd);
      if (walker && w.state.tick % think === 0 && !Object.values(w.state.pieces).some(p => p.owner === 0 && p.cells.some(c => (w.state.tiles[c]?.liveAt ?? 0) > w.state.tick))) {
        const cmd = toward(w, 0, story.current!.point!(story.stage)!.cell!);
        if (cmd) w.issue(0, cmd);
      }
      w.step();
      story.step(w.drain());
      if (w.state.tick % 4800 === 0) marks.push(w.state.players.map(p => Math.ceil(p.hall)).join('/'));
    }
    const s = w.state;
    won.push(`${s.winner === 0 ? 'WON ' : s.winner < 0 ? 'open' : 'lost'} ${(s.tick / 1200).toFixed(1)}m halls ${s.players.map(p => Math.ceil(p.hall)).join('/')} every 4m ${marks.join(' ')} hauled ${s.players.map(p => p.stats.hauled).join('/')} goals ${Object.entries(story.memory.goals).map(([g, t]) => `${g}@${Math.round(t / 20)}`).join(' ')}${story.memory.lost ? ` (${story.memory.lost})` : ''}`);
    if (k === 0 && id !== 'all') console.log(picture(w));
  }
  console.log(`${m.id}\n  ${won.join('\n  ')}`);
}
