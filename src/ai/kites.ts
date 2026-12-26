import { guards, nearString, prize, swivelsAgainst } from '../sim/kites';
import { BUILDS } from '../sim/rules';
import type { Build } from '../sim/state';
import type { World } from '../sim/world';

const GUN = BUILDS.kite.gun!;

/**
 * How good each cell would be for a Kite post: soft targets in reach, by ways no Swivel covers.
 * Made once for each decision, then asked about many cells.
 */
export function kiteSites(w: World, player: number): (cell: number) => number {
  const s = w.state;
  if (s.players[player].company !== BUILDS.kite.only) return () => 0;
  const swivels = swivelsAgainst(w, player);
  const posts = s.builds.filter(b => b?.type === 'kite' && b.owner === player).length;
  const targets: { cell: number; worth: number }[] = [];
  for (let c = 0; c < s.tiles.length; c++) {
    const worth = prize(w, player, c);
    if (worth >= 10) targets.push({ cell: c, worth: Math.min(worth, 40) / 10 });
  }
  return cell => {
    let best = 0, sum = 0;
    for (const t of targets) {
      const d = w.dist(cell, t.cell);
      if (d <= GUN.min || d > GUN.range + 0.5) continue;
      const v = t.worth / (1 + guards(w, player, cell, t.cell, swivels) * 0.8);
      best = Math.max(best, v);
      sum += v;
    }
    return (best * 1.5 + Math.min(sum * 0.4, 4)) / (1 + posts * 0.6);
  };
}

/** How much a Swivel on each cell would help against the kites that have been troubling us. */
export function stringWatch(w: World, player: number): (cell: number) => number {
  const s = w.state, reach = BUILDS.swivel.gun!.range + 0.5;
  const mine = s.builds.filter((b): b is Build => !!b && b.type === 'swivel' && s.players[b.owner].alive && !w.hostile(b.owner, player));
  const passes = (k: { cell: number; to: number }, c: number) =>
    nearString(w.x(k.cell), w.z(k.cell), w.x(k.to), w.z(k.to), w.x(c), w.z(c)).d <= reach;
  // Two Swivels under a string are enough.
  const strings = s.kites
    .filter(k => k.to >= 0 && s.players[k.owner].alive && w.hostile(k.owner, player))
    .map(k => ({ cell: k.cell, to: k.to, need: Math.max(0, 5 - 2.5 * mine.filter(b => passes(k, b.cell)).length) }))
    .filter(k => k.need > 0);
  return cell => strings.reduce((sum, k) => sum + (passes(k, cell) ? k.need : 0), 0);
}
