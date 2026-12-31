import { BUILDS, CLAIM, secs } from './rules';
import type { Island } from './state';
import type { World } from './world';

/**
 * Who holds each island. One that nobody holds goes to the first side to keep a bridge to it.
 * To take one that is held, join it while no gun of its holders stands there. If they are still joined to it
 * themselves, it is only set free, and then goes to whoever has the only guns there: else it would change hands for ever.
 */
export function stepClaims(w: World) {
  const s = w.state, every = secs(CLAIM.every);
  if (s.tick % every) return;
  for (const i of s.map.islands) {
    if (i.home >= 0 && w.closedTo(middle(w, i)) >= 0) continue; // a town is not to be claimed while it stands
    const c = s.claims[i.id], cell = middle(w, i);
    if (c.owner >= 0 && !s.players[c.owner].alive) c.owner = -1;
    const taker = claimant(w, i, cell);
    if (taker < 0) {
      // Nobody is taking it now, so what was won of it slips away again.
      c.done = Math.max(0, c.done - every);
      if (!c.done) c.by = -1;
    } else {
      if (c.by < 0 || w.hostile(c.by, taker)) c.done = 0;
      if (!c.done && c.owner >= 0) w.events.push({ e: 'contest', cell, by: taker, owner: c.owner });
      c.by = taker;
      c.done += every;
      if (c.done >= claimTime(c.owner)) {
        const to = stillJoined(w, i) ? -1 : taker;
        w.events.push({ e: 'claim', cell, owner: to, from: c.owner });
        c.owner = to; c.by = -1; c.done = 0;
      }
    }
    const rent = secs(s.twist.rent ?? CLAIM.rent);
    if (rent && c.owner >= 0 && s.tick % rent === 0 && w.home[c.owner][cell]) s.players[c.owner].timber++;
  }
}

/** Ticks it takes to claim an island from somebody, or from nobody. */
export const claimTime = (owner: number) => secs(owner < 0 ? CLAIM.free : CLAIM.take);

/** Can the holders of an island still walk to it? */
export function stillJoined(w: World, i: Island): boolean {
  const { owner } = w.state.claims[i.id];
  return owner >= 0 && w.supply[w.team(owner)][middle(w, i)] === 1;
}

/** Every cell of an open island joins every other, so its middle speaks for all of it. */
export const middle = (w: World, i: Island) => Math.round(i.z) * w.size + Math.round(i.x);

/** Who is taking an island at this moment, or -1. */
function claimant(w: World, i: Island, cell: number): number {
  const s = w.state, { owner } = s.claims[i.id];
  const armed = new Set<number>(); // teams with a gun there that can still fire
  for (const b of s.builds)
    if (b && s.map.ground[b.cell] === i.id && BUILDS[b.type].gun && b.readyAt <= s.tick && b.ammo > 0 && s.players[b.owner].alive) armed.add(w.team(b.owner));
  if (owner >= 0 && armed.has(w.team(owner))) return -1;
  const near = s.players.filter(p => p.alive && w.home[p.id][cell]);
  if (owner >= 0) {
    const rivals = near.filter(p => w.hostile(p.id, owner));
    return only(w, rivals.map(p => p.id), armed);
  }
  return only(w, near.map(p => p.id), armed);
}

/** The first of these players, if they are all on one side or only one side has guns there. */
function only(w: World, players: number[], armed: Set<number>): number {
  const teams = new Set(players.map(p => w.team(p)));
  if (teams.size === 1) return [...armed].every(t => teams.has(t)) ? players[0] : -1;
  const strong = players.filter(p => armed.has(w.team(p)));
  return new Set(strong.map(p => w.team(p))).size === 1 && armed.size === 1 ? strong[0] : -1;
}
