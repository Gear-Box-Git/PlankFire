import type { Level } from '../ai/captain';
import type { Twist } from '../sim/state';
import type { Stage } from './stage';

/** The player's seat, and the first rival's, in every mission. */
export const HOME = 0;
export const RIVAL = 1;

/** Seconds for each timber a rival's hall gives, where the odds are against the player. The usual is 4. */
export const PINCH: Record<Level, number> = { gentle: 16, steady: 11, fierce: 6 };

/** Battles for a hall in the campaign are shorter than a skirmish: dry roofs, dry wind and embers all come sooner. */
export const BRISK: Twist = { dewUntil: 150, dryAt: 7 * 60, emberAt: 12 * 60 };

/** Far enough off that it never comes. */
export const NEVER = 1e5;

/** Minutes and seconds left. */
export function clock(seconds: number): string {
  const t = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** Open sky just off an island, nearest to a place: somewhere to point at for the first span. */
export function shore(s: Stage, from: number, x: number, z: number): number {
  const { w } = s, to = s.cell(x, z);
  let best = -1, near = Infinity;
  for (let c = 0; c < w.state.tiles.length; c++) {
    if (w.state.map.ground[c] >= 0 || w.state.tiles[c]) continue;
    if (![0, 1, 2, 3].some(d => { const n = w.near(c, d); return n >= 0 && w.supply[w.team(s.me)][n] && (from < 0 || w.state.map.ground[n] === from || w.state.map.ground[n] < 0); })) continue;
    const d = w.dist(c, to);
    if (d < near) { near = d; best = c; }
  }
  return best;
}
