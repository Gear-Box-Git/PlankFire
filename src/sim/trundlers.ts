import { BUILDS, ECONOMY, MAPS, secs, TICKS } from './rules';
import type { Island, Player, Trundler } from './state';
import type { World } from './world';

/** Shortest walk between cells, as the cells after `from`; null if there is none. */
export function walk(w: World, from: number, goal: (c: number) => boolean, team: number, trespass: boolean, shun?: Uint8Array): number[] | null {
  const came = new Map<number, number>([[from, -1]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    if (goal(c)) {
      const path: number[] = [];
      for (let k = c; k !== from; k = came.get(k)!) path.push(k);
      return path.reverse();
    }
    for (let d = 0; d < 4; d++) {
      const n = w.near(c, d);
      if (n < 0 || came.has(n) || shun?.[n] || !open(w, n, team, trespass)) continue;
      came.set(n, c);
      queue.push(n);
    }
  }
  return null;
}

function open(w: World, c: number, team: number, trespass: boolean): boolean {
  const t = w.tile(c);
  if (t && t.fire >= 0) return false;
  return w.ours(c, team) || (trespass && !!t);
}

export function stepTrundlers(w: World) {
  const s = w.state;
  for (const p of s.players) if (p.alive) spawn(w, p);
  const alive: Trundler[] = [];
  for (const t of s.trundlers) {
    const under = w.tile(t.cell);
    if (s.map.ground[t.cell] < 0 && !under) {
      w.events.push({ e: 'splat', cell: t.cell, owner: t.owner });
      continue;
    }
    // One caught in the flames does not get out.
    if (under && under.fire > secs(2)) {
      w.events.push({ e: 'splat', cell: t.cell, owner: t.owner });
      continue;
    }
    // Stranded for good: it climbs down a rope and turns up at the hall again.
    t.lost = w.home[t.owner][t.cell] ? 0 : t.lost + 1;
    if (t.lost > secs(ECONOMY.stranded)) {
      s.scrap[t.cell] += t.load;
      continue;
    }
    move(w, t);
    alive.push(t);
  }
  s.trundlers = alive;
}

/** How many of one player's trundlers work a wreck at once. */
const crewFor = (i: Island) => ECONOMY.perWreck * (i.wreck!.max >= MAPS.great ? 2 : 1);

function wrecksInReach(w: World, player: number) {
  return w.state.map.islands.filter(i => i.wreck && i.wreck.timber > 0 && w.home[player][i.wreck.cell] && w.heldAgainst(w.team(player), i.wreck.cell) < 0);
}

function spawn(w: World, p: Player) {
  const s = w.state;
  if (s.tick < p.spawnAt) return;
  const mine = s.trundlers.filter(t => t.owner === p.id).length;
  const want = Math.min(ECONOMY.maxTrundlers, 1 + wrecksInReach(w, p.id).reduce((n, i) => n + crewFor(i), 0));
  if (mine >= want) return;
  p.spawnAt = s.tick + secs(ECONOMY.spawnEvery);
  const door = p.camps.at(-1) ?? s.map.halls[p.id].door;
  s.trundlers.push({ id: s.nextId++, owner: p.id, cell: door, next: -1, step: 0, path: [], load: 0, timer: 0, lost: 0, job: null });
}

/** Cells that rival Swivels cover. Trundlers will not set out along these, though they may be caught by a new gun. */
function covered(w: World, team: number): Uint8Array | undefined {
  if (!ECONOMY.wary) return undefined;
  const s = w.state, out = new Uint8Array(s.tiles.length), reach = BUILDS.swivel.gun!.range, r = Math.ceil(reach);
  for (const b of s.builds) {
    if (!b || b.type !== 'swivel' || b.ammo <= 0 || b.readyAt > s.tick || w.team(b.owner) === team || !s.players[b.owner].alive) continue;
    const x = w.x(b.cell), z = w.z(b.cell);
    for (let k = Math.max(0, z - r); k <= Math.min(w.size - 1, z + r); k++)
      for (let i = Math.max(0, x - r); i <= Math.min(w.size - 1, x + r); i++)
        if (w.dist(b.cell, k * w.size + i) <= reach + 0.5) out[k * w.size + i] = 1;
  }
  return out;
}

function findJob(w: World, t: Trundler) {
  const s = w.state, team = w.team(t.owner);
  const claimed = new Set<number>();
  const crew = new Map<number, number>();
  for (const o of s.trundlers) {
    if (o === t || w.team(o.owner) !== team || !o.job) continue;
    if (o.job.kind === 'scrap') claimed.add(o.job.cell);
    else if (o.owner === t.owner) crew.set(o.job.island, (crew.get(o.job.island) ?? 0) + 1);
  }
  const shun = covered(w, team);
  const scrapPath = walk(w, t.cell, c => s.scrap[c] > 0 && !claimed.has(c), team, true, shun);
  if (scrapPath) {
    t.job = { kind: 'scrap', cell: scrapPath.at(-1) ?? t.cell };
    t.path = scrapPath;
    return;
  }
  let best: number[] | null = null, island = -1, bestLen = Infinity;
  for (const i of wrecksInReach(w, t.owner)) {
    const n = crew.get(i.id) ?? 0;
    if (n >= crewFor(i)) continue;
    const path = walk(w, t.cell, c => c === i.wreck!.cell, team, false, shun);
    if (path && path.length < bestLen) { best = path; bestLen = path.length; island = i.id; }
  }
  if (best) {
    t.job = { kind: 'wreck', island };
    t.path = best;
  }
}

function move(w: World, t: Trundler) {
  const s = w.state, team = w.team(t.owner);
  if (t.next >= 0) {
    t.step += (t.load ? ECONOMY.loadedSpeed : ECONOMY.speed) / TICKS;
    if (t.step < 1) return;
    t.cell = t.next;
    t.next = -1;
    t.step = 0;
  }
  if (t.timer > 0) { t.timer--; return; }

  if (t.path.length) {
    const to = t.path[0];
    if (open(w, to, team, true)) {
      t.path.shift();
      t.next = to;
      return;
    }
    t.path = []; // the way is cut: think again
    if (!t.load) t.job = null;
  }

  if (t.load) {
    const home = [...s.map.halls[t.owner].cells, ...s.players[t.owner].camps];
    if (home.includes(t.cell)) {
      s.players[t.owner].timber += t.load;
      s.players[t.owner].stats.hauled += t.load;
      w.events.push({ e: 'deliver', owner: t.owner, amount: t.load });
      t.load = 0;
      t.job = null;
      return;
    }
    const path = walk(w, t.cell, c => home.includes(c), team, true);
    if (path) t.path = path;
    else t.timer = secs(1);
    return;
  }

  if (t.job?.kind === 'scrap') {
    if (t.cell === t.job.cell) {
      const take = s.scrap[t.cell];
      s.scrap[t.cell] = 0;
      t.load = take;
      if (take) t.timer = secs(ECONOMY.loadTime / 2);
    }
    t.job = null;
    return;
  }
  if (t.job?.kind === 'wreck') {
    const wreck = s.map.islands[t.job.island].wreck!;
    if (t.cell === wreck.cell && wreck.timber > 0 && w.heldAgainst(team, t.cell) < 0) {
      t.load = Math.min(ECONOMY.load, wreck.timber);
      wreck.timber -= t.load;
      t.timer = secs(ECONOMY.loadTime);
    } else t.job = null;
    return;
  }
  findJob(w, t);
  if (t.job) return;
  // Nothing safe to do: go home and wait there, rather than stand about on the bridge.
  t.timer = secs(1);
  if (w.homeOf(t.cell) !== t.owner && !s.players[t.owner].camps.length) t.path = walk(w, t.cell, c => w.homeOf(c) === t.owner, team, true) ?? [];
}
