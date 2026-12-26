import { destroyBuild } from './guns';
import { BUILDS, COMPANIES, FIRE, TICKS, secs } from './rules';
import type { World } from './world';

/** Set a tile alight. `by` is whoever threw the fire; their company decides how pitch behaves. */
export function ignite(w: World, cell: number, by: number, pitch = false): boolean {
  const s = w.state, t = w.tile(cell);
  if (!t || t.fire >= 0 || t.wetUntil > s.tick) return false;
  const pitchBurn = pitch ? COMPANIES[s.players[by].company].pitchBurn : 0;
  if (t.iron && !pitchBurn) return false;
  t.fire = 0;
  t.fuel = secs(pitchBurn);
  w.events.push({ e: 'ignite', cell, owner: t.owner });
  return true;
}

export function stepFire(w: World) {
  const s = w.state;
  const spread = secs(w.dry ? FIRE.drySpread : FIRE.spread);
  // Collected first, so a flame lit this tick does not also travel this tick.
  const lit: number[] = [], gone: number[] = [];
  for (let cell = 0; cell < s.tiles.length; cell++) {
    const t = s.tiles[cell];
    if (!t || t.fire < 0) continue;
    t.fire++;
    const b = s.builds[cell];
    if (b) {
      b.hp -= FIRE.damage / TICKS;
      if (b.hp <= 0) destroyBuild(w, b, true);
    }
    if (s.tiles[cell] !== t) continue; // a magazine took it down
    if (t.iron) {
      // Pitch burns out on iron: it hurts the gun there, but goes nowhere.
      if (t.fire >= t.fuel) t.fire = -1;
      continue;
    }
    if (t.fire % spread === 0) for (let d = 0; d < 4; d++) lit.push(w.near(cell, d));
    if (t.fire >= secs(FIRE.burn) + t.fuel) gone.push(cell);
  }
  for (const c of lit) if (c >= 0 && !s.tiles[c]?.iron) ignite(w, c, s.tiles[c]?.owner ?? 0);
  for (const c of gone) {
    const t = s.tiles[c];
    if (!t || t.fire < 0) continue;
    s.players[t.owner].stats.burnt++;
    w.dropTile(c);
  }
  pumps(w);
}

function pumps(w: World) {
  const s = w.state;
  for (const b of s.builds) {
    if (!b || b.type !== 'pump' || b.readyAt > s.tick) continue;
    if (b.reload > 0) { b.reload--; continue; }
    let best = -1, bestScore = Infinity;
    for (let c = 0; c < s.tiles.length; c++) {
      const t = s.tiles[c];
      if (!t || t.fire < 0 || w.hostile(t.owner, b.owner)) continue;
      const d = w.dist(c, b.cell);
      if (d > FIRE.pumpRange + 0.01) continue;
      // Save guns first, then whatever is closest.
      const on = s.builds[c];
      const score = d - (on && BUILDS[on.type].gun ? 10 : 0) - (on?.type === 'magazine' ? 20 : 0);
      if (score < bestScore) { best = c; bestScore = score; }
    }
    if (best < 0) continue;
    const t = s.tiles[best]!;
    t.fire = -1;
    t.fuel = 0;
    t.wetUntil = s.tick + secs(FIRE.wet);
    b.reload = secs(FIRE.pumpEvery);
    b.aim = best;
    w.events.push({ e: 'douse', cell: best, from: b.cell });
  }
}
