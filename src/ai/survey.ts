import { BUILDS, FIRE, type BuildType } from '../sim/rules';
import type { Build, Dir } from '../sim/state';
import { DX, DZ } from '../sim/state';
import type { World } from '../sim/world';

/** Seconds a captain looks ahead when it asks what a gun would achieve. */
export const AHEAD = 50;

/** Damage a second a gun does to builds, near enough. */
export function harm(type: BuildType): number {
  const gun = BUILDS[type].gun;
  if (!gun) return 0;
  if (gun.kite) return 2.4; // three bombs, and then a while away
  // What a pot hits on planks also burns for a while.
  return (gun.damage + (gun.lob ? FIRE.damage * 6 : 0)) / gun.reload;
}

/** How far along a Long Tom's line a cell is, or 0 if it is not on it. */
export function inLine(w: World, gun: Build, cell: number): number {
  const dx = w.x(cell) - w.x(gun.cell), dz = w.z(cell) - w.z(gun.cell);
  if (dx * DZ[gun.dir] + dz * DX[gun.dir] !== 0) return 0;
  const along = dx * DX[gun.dir] + dz * DZ[gun.dir];
  return along > 0 && along <= BUILDS.longtom.gun!.range ? along : 0;
}

/**
 * What a side would lose at each of its cells if that one cell fell: everything that hangs by it.
 * One pass, by the usual low-link method for finding the cut points of a graph.
 */
export function hangingBy(w: World, team: number): Float32Array {
  const s = w.state, n = s.tiles.length, reach = w.supply[team];
  const weight = (c: number) => {
    const b = s.builds[c], g = s.map.ground[c];
    let v = b && w.team(b.owner) === team ? BUILDS[b.type].cost : 0;
    const wreck = g >= 0 ? s.map.islands[g].wreck : null;
    if (wreck && wreck.cell === c) v += Math.min(4, wreck.timber * 0.15);
    return v;
  };
  const out = new Float32Array(n), total = new Float32Array(n);
  const order = new Int32Array(n), low = new Int32Array(n), from = new Int32Array(n).fill(-1), turn = new Uint8Array(n);
  let clock = 0;
  // Every hall and camp of the side counts as one source: what one partner cannot supply, another may.
  const roots = s.players.filter(p => p.alive && p.team === team).flatMap(p => [...s.map.halls[p.id].cells, ...p.camps]).filter(c => reach[c]);
  clock = 1;
  for (const root of roots) order[root] = low[root] = 1;
  for (const root of roots) {
    const stack = [root];
    total[root] = weight(root);
    while (stack.length) {
      const c = stack[stack.length - 1];
      if (turn[c] < 4) {
        const k = w.near(c, turn[c]++);
        if (k < 0 || !reach[k] || k === from[c]) continue;
        if (order[k]) { low[c] = Math.min(low[c], order[k]); continue; }
        from[k] = c;
        order[k] = low[k] = ++clock;
        total[k] = weight(k);
        stack.push(k);
      } else {
        stack.pop();
        const up = from[c];
        if (up < 0) continue;
        low[up] = Math.min(low[up], low[c]);
        total[up] += total[c];
        if (low[c] >= order[up]) out[up] += total[c];
      }
    }
  }
  return out;
}

/** Everything a captain works out once before deciding: who can hit what, and what matters. */
export class Survey {
  readonly team: number;
  readonly foes: Build[] = [];
  readonly foeGuns: Build[] = [];
  readonly mine: Build[] = [];
  readonly guns: Build[] = [];
  readonly walls: Build[] = [];
  /** What each rival cell would cost them, and each of ours would cost us. */
  readonly theirLoss: Float32Array;
  readonly ourLoss: Float32Array;
  /** Steps over open sky to the nearest rival plank, gun or hall. */
  readonly away: Int16Array;
  readonly foeHalls = new Map<number, number>(); // cell -> player
  readonly foePlanks: number[] = [];
  /** How many of our guns bear on each rival build already. */
  readonly bearing = new Map<Build, number>();
  /** What each rival build is worth to destroy: more if it is hurting us. */
  readonly prize = new Map<Build, number>();
  private watched = new Map<Build, number>(); // how many of our guns share a rival gun's attention

  constructor(readonly w: World, readonly player: number) {
    const s = w.state, team = (this.team = w.team(player));
    for (const b of s.builds) {
      if (!b) continue;
      if (w.team(b.owner) === team) {
        this.mine.push(b);
        if (BUILDS[b.type].gun) this.guns.push(b);
        if (b.type === 'palisade') this.walls.push(b);
      } else if (s.players[b.owner].alive) {
        this.foes.push(b);
        if (BUILDS[b.type].gun && b.ammo > 0) this.foeGuns.push(b);
      }
    }
    for (const p of s.players) if (p.alive && p.team !== team) for (const c of s.map.halls[p.id].cells) this.foeHalls.set(c, p.id);
    this.ourLoss = hangingBy(w, team);
    this.theirLoss = new Float32Array(s.tiles.length);
    for (const t of new Set(s.players.filter(p => p.alive && p.team !== team).map(p => p.team)))
      hangingBy(w, t).forEach((v, c) => { if (v > this.theirLoss[c]) this.theirLoss[c] = v; });

    this.away = new Int16Array(s.tiles.length).fill(999);
    const queue: number[] = [];
    for (let c = 0; c < s.tiles.length; c++) {
      const t = s.tiles[c], b = s.builds[c];
      if (t && w.hostile(t.owner, player)) this.foePlanks.push(c);
      if ((t && w.hostile(t.owner, player)) || (b && w.hostile(b.owner, player)) || this.foeHalls.has(c)) { this.away[c] = 0; queue.push(c); }
    }
    for (let i = 0; i < queue.length; i++)
      for (let d = 0; d < 4; d++) {
        const k = w.near(queue[i], d);
        if (k >= 0 && this.away[k] > this.away[queue[i]] + 1) { this.away[k] = this.away[queue[i]] + 1; queue.push(k); }
      }

    const home = s.map.halls[player].cells[1];
    for (const f of this.foes) {
      this.bearing.set(f, this.guns.filter(g => this.reaches(g, f.cell)).length);
      let v = BUILDS[f.type].cost;
      if (BUILDS[f.type].gun) {
        const hits = this.mine.filter(m => this.reaches(f, m.cell));
        v += Math.min(4, hits.length * 0.8);
        if (this.reaches(f, home)) v += 5;
        this.watched.set(f, hits.filter(m => BUILDS[m.type].gun).length);
      }
      if (f.type === 'magazine')
        for (const o of this.foes) if (o !== f && w.dist(o.cell, f.cell) <= 1.5) v += BUILDS[o.type].cost;
      // The gun that holds an island we could walk onto.
      const isle = s.map.ground[f.cell];
      if (isle >= 0 && BUILDS[f.type].gun && w.supply[team][f.cell] && w.heldAgainst(team, f.cell) >= 0) v += 1.5;
      this.prize.set(f, v);
    }
  }

  reaches(gun: Build, cell: number): boolean {
    const g = BUILDS[gun.type].gun;
    if (!g) return false;
    if (g.line) return inLine(this.w, gun, cell) > 0;
    const d = this.w.dist(gun.cell, cell);
    return d > g.min && d <= g.range + 0.5;
  }

  /** Damage a second a new gun on a cell could expect to take. */
  incoming(cell: number): number {
    const { w } = this, onWood = w.state.map.ground[cell] < 0 && !w.state.tiles[cell]?.iron;
    let sum = 0;
    for (const f of this.foeGuns) {
      if (!this.reaches(f, cell)) continue;
      let v = harm(f.type);
      if (f.type === 'longtom') {
        // It hits whatever stands first on its line.
        const at = inLine(w, f, cell);
        if (this.mine.some(m => { const k = inLine(w, f, m.cell); return k > 0 && k < at; })) continue;
      } else {
        v /= 1 + (this.watched.get(f) ?? 0) * 0.6;
        if (f.type === 'firepot') v *= onWood ? (this.pumped(cell) ? 0.35 : 1) : 0.25;
        else if (f.type === 'swivel' && this.walls.some(p => this.shields(p, cell, f.cell))) v *= 0.2;
      }
      sum += v;
    }
    return sum;
  }

  /** Does a wall of ours stand between a cell and a rival gun, facing it? */
  private shields(p: Build, cell: number, from: number): boolean {
    const { w } = this;
    if (w.dist(p.cell, cell) > 1.5 || w.dist(p.cell, from) >= w.dist(cell, from)) return false;
    return (w.x(from) - w.x(p.cell)) * DX[p.dir] + (w.z(from) - w.z(p.cell)) * DZ[p.dir] > 0;
  }

  pumped = (cell: number) => this.mine.some(m => m.type === 'pump' && this.w.dist(m.cell, cell) <= FIRE.pumpRange);
  foePumped = (cell: number) => this.foes.some(m => m.type === 'pump' && this.w.dist(m.cell, cell) <= FIRE.pumpRange);

  facing(from: number, to: number): Dir {
    const dx = this.w.x(to) - this.w.x(from), dz = this.w.z(to) - this.w.z(from);
    return (Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 0 : 2) : dz >= 0 ? 1 : 3) as Dir;
  }
}
