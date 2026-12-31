import { VARIANTS } from '../sim/pieces';
import { next } from '../sim/rng';
import { middle } from '../sim/claims';
import { BUILDS, COMPANIES, FIRE, LAY, secs, type BuildType, type CompanyId } from '../sim/rules';
import type { Build, Command, Dir } from '../sim/state';
import type { World } from '../sim/world';
import { kiteSites, stringWatch } from './kites';
import { AHEAD, Survey, harm } from './survey';

export type Level = 'gentle' | 'steady' | 'fierce';

interface Temper {
  think: number; // seconds between decisions
  noise: number; // how muddled its judgement is
  fireDrill: boolean; // cuts and lifts bridges ahead of a fire
  reserve: number; // timber it leaves unspent
  patience: number; // seconds of peace it grants at the start
  nerve: number; // how keen it is to go for the hall
  thrift: number; // how good a thing must be before it spends on it
  foresight: number; // how well it judges where a gun would be shot to pieces, 0 to 1
}

export const LEVELS: Record<Level, Temper> = {
  gentle: { think: 5, noise: 3, fireDrill: false, reserve: 4, patience: 240, nerve: 0.5, thrift: 0, foresight: 0 },
  steady: { think: 2.6, noise: 1.6, fireDrill: true, reserve: 1, patience: 60, nerve: 0.8, thrift: 0, foresight: 0.4 },
  fierce: { think: 0.9, noise: 0.25, fireDrill: true, reserve: 0, patience: 0, nerve: 1, thrift: 2, foresight: 1 },
};

/** What each company's captain likes to build. */
const TASTE: Record<CompanyId, Partial<Record<BuildType, number>>> = {
  ironwrights: { longtom: 1.25, palisade: 1.4, pump: 1.2 },
  tallow: { firepot: 1.15 },
  kitehands: { swivel: 1.05, longtom: 0.9, kite: 1.3 },
};

const FAR = 1e6;

export interface Memory {
  wake: number;
  rng: { s: number };
  way: number; // which way round it is attacking: -1, 0 or 1
  turnAt: number; // when it will think again about that
}

/**
 * A computer opponent. It sees the same state a person does and may only issue the same commands,
 * so it plays by the rules at every level: harder captains think faster and more clearly, never richer.
 */
export class Captain {
  private temper: Temper;
  private cells: number[] | null = null; // worked out once from the map, so it need not be saved
  /** All a captain remembers, as plain data. Save it beside the World's state and pass it back in. */
  readonly memory: Memory;

  constructor(readonly player: number, level: Level, seed: number, memory?: Memory) {
    this.temper = LEVELS[level];
    this.memory = memory ?? { wake: secs(1) + player * 3, rng: { s: (seed ^ (player * 7919 + 13)) | 0 }, way: 0, turnAt: 0 };
  }

  /** Orders for this tick; usually none. */
  think(w: World): Command[] {
    const s = w.state, me = s.players[this.player];
    if (s.tick < this.memory.wake || !me.alive || s.winner >= 0) return [];
    void w.supply; // brings each gun's `supplied` up to date before it is read, as loading a save would
    this.memory.wake = s.tick + secs(this.temper.think * (0.8 + 0.4 * next(this.memory.rng)));
    const drill = this.temper.fireDrill ? this.fireDrill(w) : null;
    if (drill) return [drill];
    const spite = this.spite(w);
    if (spite) return [spite];

    const look = new Survey(w, this.player);
    const build = this.bestBuild(w, look);
    const lay = this.bestLay(w, look);
    const purse = me.timber - this.temper.reserve;
    // A full purse is no use to anyone, so standards fall as it fills.
    const bar = this.temper.thrift * Math.max(0, 1 - me.timber / 16);
    if (Math.max(build?.score ?? 0, lay?.score ?? 0) < bar) return [];
    if (build && build.score > (lay?.score ?? 0)) {
      if (me.timber >= BUILDS[build.cmd.type].cost) return [build.cmd];
      return []; // worth saving for
    }
    if (lay && purse >= LAY.cost) return [lay.cmd];
    if (!lay && purse > LAY.discardCost + 4) {
      const slots = me.hand.map((h, i) => (h.piece ? i : -1)).filter(i => i >= 0);
      if (slots.length) return [{ do: 'discard', slot: slots[Math.floor(next(this.memory.rng) * slots.length)] }];
    }
    return [];
  }

  /** Easier captains leave you in peace at first, unless you bring the war to them. */
  private calm(w: World): boolean {
    const s = w.state, door = s.map.halls[this.player].door;
    return s.tick < secs(this.temper.patience) && s.players[this.player].hall >= s.players[this.player].full &&
      !s.builds.some(f => f && BUILDS[f.type].gun && w.hostile(f.owner, this.player) && w.dist(f.cell, door) < 15);
  }

  private jitter = () => (next(this.memory.rng) - 0.5) * 2 * this.temper.noise;

  // ---- fire ----

  /** Break the bridge ahead of a fire that no pump can reach, and put lifted bridges back down after. */
  private fireDrill(w: World): Command | null {
    const s = w.state, team = w.team(this.player);
    const pumped = (c: number) => s.builds.some(b =>
      b && b.type === 'pump' && b.readyAt <= s.tick && w.team(b.owner) === team && w.dist(b.cell, c) <= FIRE.pumpRange);
    let burning = 0;
    for (let c = 0; c < s.tiles.length; c++) {
      const t = s.tiles[c];
      if (!t || t.fire < 0 || t.owner !== this.player || t.iron) continue;
      burning++;
      if (pumped(c)) continue;
      for (let d = 0; d < 4; d++) {
        const a = w.near(c, d);
        const next1 = a >= 0 ? w.tile(a) : null;
        if (!next1 || next1.fire >= 0 || next1.owner !== this.player || next1.iron) continue;
        if (this.worth(w, a, c) < 4) continue;
        // Prefer to lift a drawbridge; otherwise cut the plank after next, or the next one if that holds a gun.
        if (next1.lifts) return { do: 'lift', cell: a };
        for (let e = 0; e < 4; e++) {
          const b = w.near(a, e);
          if (b < 0 || b === c) continue;
          const next2 = w.tile(b);
          if (!next2 || next2.owner !== this.player || next2.fire >= 0) continue;
          if (next2.iron) return null;
          if (next2.lifts) return { do: 'lift', cell: b };
        }
        if (!s.builds[a]) return { do: 'axe', cell: a };
      }
    }
    if (!burning)
      for (const p of Object.values(s.pieces))
        if (p.owner === this.player && p.raised) {
          const cell = p.cells.find(c => s.tiles[c]?.piece === p.id && s.tiles[c]!.lifts);
          if (cell !== undefined) return { do: 'lift', cell };
        }
    return null;
  }

  /** How much of ours would burn if the fire at `from` moved on to `start`. Stops counting at a dozen. */
  private worth(w: World, start: number, from: number): number {
    const s = w.state, seen = new Set([start, from]), queue = [start];
    let total = 0;
    for (let i = 0; i < queue.length && total < 12; i++) {
      const c = queue[i];
      total += s.builds[c] ? 1 + BUILDS[s.builds[c]!.type].cost : 1;
      for (let d = 0; d < 4; d++) {
        const n = w.near(c, d);
        const t = n >= 0 ? w.tile(n) : null;
        if (!t || seen.has(n) || t.owner !== this.player || t.iron || t.fire >= 0) continue;
        seen.add(n);
        queue.push(n);
      }
    }
    return total;
  }

  /** The Tallow Company burns its own bridge when it is lost and touches the enemy's. */
  private spite(w: World): Command | null {
    const s = w.state;
    if (s.players[this.player].company !== 'tallow') return null;
    for (const b of s.builds) {
      if (!b || b.owner !== this.player || b.supplied || b.ammo > 3) continue;
      for (let d = 0; d < 4; d++) {
        const n = w.near(b.cell, d);
        const t = n >= 0 ? s.tiles[n] : null;
        const mine = w.tile(b.cell);
        if (t && mine && !mine.iron && mine.fire < 0 && w.hostile(t.owner, this.player)) return { do: 'torch', cell: b.cell };
      }
    }
    return null;
  }

  /** Every cell, nearest home first. */
  private outward(w: World): number[] {
    if (!this.cells) {
      const home = w.state.map.halls[this.player].cells[1];
      const far = w.state.tiles.map((_, c) => w.dist(c, home));
      this.cells = far.map((_, c) => c).sort((a, b) => far[a] - far[b]);
    }
    return this.cells;
  }

  // ---- building ----

  /**
   * The best thing to build. Every offer is weighed in timber: what it should destroy or save over the
   * next while, for as long as it can expect to stand. A gun that would be shot down at once is worth little,
   * so a captain that is losing falls back and digs in rather than feeding guns to the enemy.
   */
  private bestBuild(w: World, look: Survey): { cmd: Command & { do: 'build' }; score: number } | null {
    const s = w.state, team = look.team, me = s.players[this.player], temper = this.temper;
    const { guns, foeGuns } = look;
    const calm = this.calm(w), taste = TASTE[me.company];
    const pots = guns.filter(b => b.type === 'firepot').length, lobbers = foeGuns.filter(b => b.type === 'firepot');
    const kiteSite = kiteSites(w, this.player), watch = stringWatch(w, this.player);
    // While nobody is shooting at us, early timber is better spent on reaching the next wreck.
    const fed = s.map.islands.filter(i => i.wreck && i.wreck.timber > 0 && w.home[this.player][i.wreck.cell] && w.heldAgainst(team, i.wreck.cell) < 0).length;
    const early = s.tick < secs(180) && !foeGuns.some(f => look.mine.some(m => look.reaches(f, m.cell))) ? (fed < 3 ? 0.15 : 0.5) : 1;
    let best: { cmd: Command & { do: 'build' }; score: number } | null = null;

    const offer = (type: BuildType, cell: number, dir: Dir, value: number) => {
      if (value <= 0 || !w.allowed(this.player, type)) return;
      const cost = BUILDS[type].cost;
      if (cost > me.timber + 6) return;
      const score = (value * (taste[type] ?? 1)) / Math.pow(cost, 0.7) + this.jitter();
      if (score > (best?.score ?? 0)) best = { cmd: { do: 'build', type, cell, dir }, score };
    };
    /** Worth to us of a share of a rival build, less if others are already seeing to it. */
    const target = (f: Build, damage: number) =>
      (look.prize.get(f)! * Math.min(1, damage / f.hp)) / (1 + look.bearing.get(f)! * 0.5);
    // Bolder as the day wears on: once the wind turns, somebody has to go for the hall.
    const bold = 1 + Math.max(0, (w.dryAt > 0 ? Math.min(1.6, s.tick / w.dryAt) : 1) - 0.6) * 2.5;
    const hallWorth = (cell: number) => temper.nerve * bold * (0.75 + (1 - s.players[look.foeHalls.get(cell)!].hall / s.players[look.foeHalls.get(cell)!].full) * 1.25);
    const burn = this.kindling(w, look), stake = this.stakes(w, look);

    // Outward from home, so that equal choices fall the same way in every corner.
    for (const c of this.outward(w)) {
      if (!w.supply[team][c]) continue;
      const canGun = !w.whyNotSite(team, 'swivel', c);
      if (!canGun && w.whyNotSite(team, 'pump', c)) continue;
      const near = look.away[c] <= 14;
      const heat = near ? look.incoming(c) * temper.foresight : 0;
      const stands = (hp: number) => Math.min(AHEAD, hp / Math.max(heat, 0.01));

      if (canGun && !calm && near) {
        // Swivel: what is within 4 tiles, nearest first.
        let time = stands(BUILDS.swivel.hp);
        const dps = harm('swivel');
        let value = 0, left = dps * time;
        const close = look.foes.filter(f => w.dist(f.cell, c) <= 4.5).sort((a, b) => w.dist(a.cell, c) - w.dist(b.cell, c));
        for (const f of close) {
          if (left <= 0) break;
          value += target(f, left);
          left -= f.hp;
        }
        if (left > 0) {
          let hall = -1, cut = 0, planks = 0;
          for (const h of look.foeHalls.keys()) if (w.dist(h, c) <= 4.5) hall = h;
          for (const k of look.foePlanks) if (w.dist(k, c) <= 4.5) { planks++; cut = Math.max(cut, look.theirLoss[k]); }
          if (hall >= 0) value += (left / dps) * (BUILDS.swivel.gun!.hall / BUILDS.swivel.gun!.reload) * hallWorth(hall);
          if (planks) value += Math.min(1, left / 120) * Math.min(6, 1 + cut * 0.4);
        }
        // Somebody has to stand guard where the enemy is coming.
        const company = guns.filter(g => w.dist(g.cell, c) < 4.5).length;
        const guard = look.away[c] <= 9 ? 2.2 / (1 + company * 1.2) : 0;
        offer('swivel', c, 0, (value + (stake.get(s.map.ground[c]) ?? 0) + guard * Math.min(1, time / 20)) * early + watch(c) - company * 0.25);
        offer('kite', c, 0, (kiteSite(c) * early * stands(BUILDS.kite.hp)) / AHEAD);

        // Long Tom: down each line, the first thing standing, then what is behind it.
        time = stands(BUILDS.longtom.hp);
        for (let d = 0; d < 4; d++) {
          let n = c, sum = 0, damage = harm('longtom') * Math.max(0, time - 4), plank = -1;
          for (let i = 1; i <= BUILDS.longtom.gun!.range && damage > 0; i++) {
            n = w.near(n, d);
            if (n < 0) break;
            const f = s.builds[n];
            if (f && w.hostile(f.owner, this.player)) {
              if (!look.prize.has(f)) continue;
              sum += target(f, damage) * (f.type === 'palisade' ? 0.7 : 1);
              damage -= f.hp;
              continue;
            }
            if (look.foeHalls.has(n)) {
              sum += (damage / BUILDS.longtom.gun!.damage) * BUILDS.longtom.gun!.hall * hallWorth(n);
              damage = 0;
              break;
            }
            const t = s.tiles[n];
            if (plank < 0 && t && w.hostile(t.owner, this.player)) plank = n;
          }
          if (damage > 0 && plank >= 0) sum += Math.min(1, damage / 200) * Math.min(7, 1.5 + look.theirLoss[plank] * 0.5);
          offer('longtom', c, d as Dir, sum * early);
        }

        // Firepot: what would burn.
        time = stands(BUILDS.firepot.hp);
        let shots = Math.max(0, time - 4) / BUILDS.firepot.gun!.reload, sum = 0;
        const reach = burn.filter(k => { const d = w.dist(k.cell, c); return d > 3 && d <= 9.5; });
        for (const k of reach) { if (shots <= 0) break; sum += k.value * Math.min(1, shots); shots--; }
        for (const h of look.foeHalls.keys()) {
          const d = w.dist(h, c);
          if (shots > 0 && d > 3 && d <= 9.5) { sum += shots * BUILDS.firepot.gun!.hall * hallWorth(h); break; }
        }
        offer('firepot', c, 0, (sum * early) / (1 + pots * 0.3));
      }

      // Palisade: in front of one of ours that a flat gun is hitting.
      if (!calm && near)
        for (const g of guns) {
          if (w.dist(g.cell, c) > 1.5) continue;
          for (const f of foeGuns) {
            if (f.type !== 'swivel' && f.type !== 'longtom') continue;
            if (!look.reaches(f, g.cell) || w.dist(f.cell, c) >= w.dist(f.cell, g.cell)) continue;
            if (f.type === 'longtom' && !look.reaches(f, c)) continue;
            const saved = Math.min(BUILDS.palisade.hp, harm(f.type) * AHEAD) / BUILDS[g.type].hp;
            const walls = look.walls.filter(p => w.dist(p.cell, g.cell) <= 1.5).length;
            offer('palisade', c, look.facing(c, f.cell), (Math.min(1, saved) * BUILDS[g.type].cost * 0.6) / (1 + walls));
          }
        }

      // Pump: where there is something to lose and something that could light it.
      let atRisk = 0, stores = 0, chain = 0;
      for (const g of look.mine) {
        const d = w.dist(g.cell, c);
        if (d <= FIRE.pumpRange && s.map.ground[g.cell] < 0 && !look.pumped(g.cell)) {
          const threats = lobbers.filter(l => look.reaches(l, g.cell)).length;
          atRisk += BUILDS[g.type].cost * (threats ? 0.7 : 0.12) + (s.tiles[g.cell]?.fire! >= 0 ? 2 : 0);
        }
        if (d <= 4 && BUILDS[g.type].gun && look.ourLoss[g.cell] < 90 && !look.mine.some(m => m.type === 'magazine' && w.dist(m.cell, g.cell) <= 5)) {
          stores += BUILDS[g.type].cost;
          chain = Math.max(chain, look.away[g.cell] <= 9 ? 1 : 0);
        }
      }
      const planks = lobbers.length && !look.pumped(c) && lobbers.some(l => look.reaches(l, c)) ? Math.min(3, look.ourLoss[c] * 0.2) : 0;
      offer('pump', c, 0, ((atRisk + planks) * stands(BUILDS.pump.hp)) / AHEAD);
      if (stores >= 9 && chain && heat < 1) offer('magazine', c, 0, stores * 0.22 - lobbers.length * 0.8);
    }
    return best;
  }

  /** What one gun would be worth on each island where it would keep a claim, or settle one: those with no gun of ours. */
  private stakes(w: World, look: Survey): Map<number, number> {
    const s = w.state, out = new Map<number, number>();
    for (const i of s.map.islands) {
      const c = s.claims[i.id], cell = middle(w, i);
      if (i.home >= 0 || !w.supply[look.team][cell] || w.heldAgainst(look.team, cell) >= 0) continue;
      if (look.guns.some(g => s.map.ground[g.cell] === i.id)) continue;
      const worth = 1 + Math.min(3, (i.wreck?.timber ?? 0) * 0.06);
      const pressed = (c.by >= 0 && w.hostile(c.by, this.player)) || s.players.some(p => p.alive && w.hostile(p.id, this.player) && w.home[p.id][cell]);
      if (pressed) out.set(i.id, worth * 1.6);
      else if (look.away[cell] <= 8) out.set(i.id, worth * 0.6);
    }
    return out;
  }

  /** What a pot of pitch would do to each rival cell, best first. */
  private kindling(w: World, look: Survey): { cell: number; value: number }[] {
    const s = w.state, out: { cell: number; value: number }[] = [];
    const seen = new Set<number>();
    const add = (cell: number) => {
      if (seen.has(cell)) return;
      seen.add(cell);
      const t = s.tiles[cell], b = s.builds[cell];
      const wood = !!t && !t.iron, pitch = COMPANIES[s.players[this.player].company].pitchBurn > 0;
      let value = 0;
      if (b && look.prize.has(b)) value += look.prize.get(b)! * Math.min(1, (10 + (wood || (t && pitch) ? 40 : 0)) / b.hp);
      if (wood) value += Math.min(5, 0.6 + look.theirLoss[cell] * 0.3);
      if (look.foePumped(cell)) value *= 0.35;
      out.push({ cell, value });
    };
    for (const f of look.foes) add(f.cell);
    for (const c of look.foePlanks) add(c);
    // Fire spreads, so near neighbours of one good target are not good targets again.
    out.sort((a, b) => b.value - a.value);
    const kept: typeof out = [];
    for (const k of out) if (!kept.some(o => w.dist(o.cell, k.cell) < 2.5)) kept.push(k);
    return kept;
  }

  // ---- laying ----

  /**
   * A captain picks a way round, left, right or up the middle, and keeps to it for a while. It makes an attack
   * something a person can see coming and answer, and makes one match unlike the next.
   */
  private route(w: World): number {
    const m = this.memory, s = w.state;
    if (s.tick >= m.turnAt) {
      m.way = Math.floor(next(m.rng) * 3) - 1;
      m.turnAt = s.tick + secs(70 + 80 * next(m.rng));
    }
    return m.way;
  }

  /** Cost of crossing each cell: open sky is slow, and dangerous or out of the way is worse. */
  private terrain(w: World, look: Survey): { step: Float32Array; danger: Float32Array } {
    const s = w.state, n = s.tiles.length;
    const danger = new Float32Array(n), step = new Float32Array(n);
    for (const f of look.foeGuns) {
      if (f.type === 'swivel') {
        for (let c = 0; c < n; c++) if (w.dist(c, f.cell) <= 4.5) danger[c] += 0.7;
      } else if (f.type === 'longtom') {
        let c = f.cell;
        for (let i = 0; i < 12; i++) { c = w.near(c, f.dir); if (c < 0) break; danger[c] += 1.5; }
      }
    }
    const way = this.route(w), home = s.map.halls[this.player].cells[1];
    let foe = -1;
    for (const h of look.foeHalls.keys()) if (foe < 0 || w.dist(h, home) < w.dist(foe, home)) foe = h;
    const ax = w.x(home), az = w.z(home), dx = foe < 0 ? 0 : w.x(foe) - ax, dz = foe < 0 ? 0 : w.z(foe) - az;
    const len = Math.sqrt(dx * dx + dz * dz) || 1;
    for (let c = 0; c < n; c++) {
      const t = s.tiles[c], shut = w.closedTo(c);
      if ((t && w.hostile(t.owner, this.player)) || (shut >= 0 && shut !== look.team)) { step[c] = FAR; continue; }
      if (s.map.ground[c] >= 0 || t) { step[c] = 0.15; continue; }
      const off = ((w.x(c) - ax) * dz - (w.z(c) - az) * dx) / len; // tiles to one side of the straight way
      const stray = way === 0 ? Math.abs(off) > 5 : off * way < -2;
      step[c] = 1 + danger[c] + (stray ? 0.5 : 0);
    }
    return { step, danger };
  }

  /** Cost of reaching each cell from the goals. */
  private field(w: World, goals: number[], step: Float32Array): Float32Array {
    const n = step.length, dist = new Float32Array(n).fill(FAR), waiting = new Uint8Array(n);
    let open = goals;
    for (const g of goals) dist[g] = 0;
    while (open.length) {
      const after: number[] = [];
      for (const c of open) {
        waiting[c] = 0;
        for (let d = 0; d < 4; d++) {
          const k = w.near(c, d);
          if (k < 0 || step[k] >= FAR || dist[c] + step[k] >= dist[k] - 1e-3) continue;
          dist[k] = dist[c] + step[k];
          if (!waiting[k]) { waiting[k] = 1; after.push(k); }
        }
      }
      open = after;
    }
    return dist;
  }

  private nearest(w: World, cell: number, team: number, start: number): number {
    let d = w.dist(start, cell);
    const reach = w.supply[team];
    for (let c = 0; c < reach.length; c++) if (reach[c]) d = Math.min(d, w.dist(c, cell));
    return d;
  }

  /** Places worth reaching, and how much each matters. */
  private aims(w: World, look: Survey): { goals: number[]; weight: number }[] {
    const s = w.state, team = look.team, out: { goals: number[]; weight: number }[] = [];
    const wrecks = s.map.islands.filter(i => i.wreck && i.wreck.timber > 0);
    const reached = wrecks.filter(i => w.home[this.player][i.wreck!.cell] && w.heldAgainst(team, i.wreck!.cell) < 0);
    // The nearest few are enough to choose from: a four-cornered map has twenty.
    const home = s.map.halls[this.player].cells[1];
    const unreached = wrecks.filter(i => !w.supply[team][i.wreck!.cell])
      .map(i => ({ i, d: this.nearest(w, i.wreck!.cell, team, home) })).sort((a, b) => a.d - b.d).slice(0, 6).map(o => o.i);
    const left = reached.reduce((sum, i) => sum + i.wreck!.timber, 0);
    for (const i of unreached) out.push({ goals: [i.wreck!.cell], weight: reached.length === 0 ? 9 : reached.length === 1 || left < 30 ? 4 : 1.8 });

    // Any other island is worth a little: it pays its holder, and only they can stand guns on it.
    const open = s.map.islands.filter(i => i.home < 0 && !i.wreck?.timber && s.claims[i.id].owner !== this.player && !w.supply[team][middle(w, i)])
      .map(i => ({ i, d: this.nearest(w, middle(w, i), team, home) })).sort((a, b) => a.d - b.d).slice(0, 2);
    if (reached.length) for (const { i } of open) out.push({ goals: [middle(w, i)], weight: 1.2 });

    // Guns that have been cut off: join them up again.
    const lost = look.guns.filter(g => g.owner === this.player && !w.supply[team][g.cell]);
    if (lost.length) out.push({ goals: lost.map(g => g.cell), weight: Math.min(8, 2 + lost.reduce((sum, g) => sum + BUILDS[g.type].cost, 0) * 0.5) });

    if ((reached.length || !unreached.length) && !this.calm(w))
      for (const p of s.players) {
        if (!p.alive || p.team === team) continue;
        // First to where a gun could reach the hall, and from there on to the island itself.
        const battery: number[] = [], shore: number[] = [], hall = s.map.halls[p.id].cells;
        for (let c = 0; c < s.tiles.length; c++) {
          const shut = w.closedTo(c);
          if (shut >= 0 && shut !== team) continue;
          const d = Math.min(...hall.map(h => w.dist(h, c)));
          if (d > 11) continue;
          if (d <= 9 || hall.some(h => w.x(h) === w.x(c) || w.z(h) === w.z(c))) battery.push(c);
          if (s.map.ground[c] < 0 && !s.tiles[c] && [0, 1, 2, 3].some(k => { const n = w.near(c, k); return n >= 0 && w.homeOf(n) === p.id; })) shore.push(c);
        }
        const there = battery.some(c => w.supply[team][c]);
        out.push({ goals: there ? shore : battery, weight: (there ? 1.4 : 2.6) * this.temper.nerve });
      }
    return out;
  }

  private bestLay(w: World, look: Survey): { cmd: Command; score: number } | null {
    const s = w.state, team = look.team, me = s.players[this.player];
    if (!me.hand.some(h => h.piece)) return null;
    // Wait for spans still going down, unless rich: plans change when they land.
    const laying = Object.values(s.pieces).some(p => p.owner === this.player && s.tiles[p.cells.at(-1)!]?.liveAt! > s.tick);
    if (laying && me.timber < 12) return null;

    const { step, danger } = this.terrain(w, look);
    let best: { cmd: Command; score: number } | null = null;
    const net: number[] = [];
    for (const c of this.outward(w)) if (w.supply[team][c]) net.push(c);
    const frontier = [...new Set(net.flatMap(c => [0, 1, 2, 3].map(d => w.near(c, d))))]
      .filter(c => c >= 0 && s.map.ground[c] < 0 && !s.tiles[c]);
    const options: { slot: number; variant: number; cell: number; cells: number[]; risk: number }[] = [];
    me.hand.forEach((h, slot) => {
      if (!h.piece || me.hand.findIndex(o => o.piece === h.piece) !== slot) return;
      VARIANTS[h.piece].forEach((_, variant) => {
        for (const cell of frontier) {
          const cells = w.canLay(this.player, h.piece!, variant, cell);
          if (cells) options.push({ slot, variant, cell, cells, risk: cells.reduce((sum, c) => sum + danger[c], 0) });
        }
      });
    });
    if (!options.length) return null;

    for (const { goals, weight } of this.aims(w, look)) {
      if (!goals.length) continue;
      const f = this.field(w, goals, step);
      const now = net.reduce((least, c) => Math.min(least, f[c]), FAR);
      if (now >= FAR) continue;
      // Touching an island counts as being on it.
      const landing = f.slice();
      for (let n = 0; n < f.length; n++)
        if (s.map.ground[n] >= 0)
          for (let d = 0; d < 4; d++) { const c = w.near(n, d); if (c >= 0 && f[n] < landing[c]) landing[c] = f[n]; }
      const pull = weight / (1 + now / 14); // near things are worth more than far ones
      for (const o of options) {
        let then = FAR;
        for (const c of o.cells) if (landing[c] < then) then = landing[c];
        const gain = now - then;
        if (gain < 0.9) continue;
        const piece = me.hand[o.slot].piece;
        const fit = piece === 'deck' && now < 14 ? 0.3 : piece === 'fork' ? 0.05 : 0;
        const score = pull * (gain / 4 + fit) - o.risk * 0.12 + this.jitter() * 0.3;
        if (score > (best?.score ?? 0)) best = { cmd: { do: 'lay', slot: o.slot, variant: o.variant, cell: o.cell }, score };
      }
    }
    return best;
  }
}
