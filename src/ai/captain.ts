import { VARIANTS } from '../sim/pieces';
import { next } from '../sim/rng';
import { BUILDS, FIRE, LAY, secs, type BuildType, type CompanyId } from '../sim/rules';
import type { Build, Command, Dir } from '../sim/state';
import { DX, DZ } from '../sim/state';
import type { World } from '../sim/world';
import { kiteSites, stringWatch } from './kites';

export type Level = 'gentle' | 'steady' | 'fierce';

interface Temper {
  think: number; // seconds between decisions
  noise: number; // how muddled its judgement is
  fireDrill: boolean; // cuts and lifts bridges ahead of a fire
  reserve: number; // timber it leaves unspent
  patience: number; // seconds of peace it grants at the start
}

const LEVELS: Record<Level, Temper> = {
  gentle: { think: 4.5, noise: 2.2, fireDrill: false, reserve: 4, patience: 240 },
  steady: { think: 2, noise: 0.8, fireDrill: true, reserve: 1, patience: 60 },
  fierce: { think: 0.9, noise: 0.25, fireDrill: true, reserve: 0, patience: 0 },
};

/** What each company's captain likes to build. */
const TASTE: Record<CompanyId, Partial<Record<BuildType, number>>> = {
  ironwrights: { longtom: 1.25, palisade: 1.4, pump: 1.2 },
  tallow: { firepot: 1.5, pump: 0.6, magazine: 1.3 },
  kitehands: { swivel: 1.05, longtom: 0.9, kite: 1.3 },
};

const FAR = 1e6;

export interface Memory { wake: number; rng: { s: number } }

/**
 * A computer opponent. It sees the same state a person does and may only issue the same commands,
 * so it plays by the rules at every level: harder captains think faster and more clearly, never richer.
 */
export class Captain {
  private temper: Temper;
  /** All a captain remembers, as plain data. Save it beside the World's state and pass it back in. */
  readonly memory: Memory;

  constructor(readonly player: number, level: Level, seed: number, memory?: Memory) {
    this.temper = LEVELS[level];
    this.memory = memory ?? { wake: secs(1) + player * 3, rng: { s: (seed ^ (player * 7919 + 13)) | 0 } };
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

    const build = this.bestBuild(w);
    const lay = this.bestLay(w);
    const purse = me.timber - this.temper.reserve;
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
      !this.foes(w).some(f => BUILDS[f.type].gun && w.dist(f.cell, door) < 15);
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

  // ---- building ----

  private foes(w: World): Build[] {
    return w.state.builds.filter((b): b is Build => !!b && w.hostile(b.owner, this.player));
  }

  private bestBuild(w: World): { cmd: Command & { do: 'build' }; score: number } | null {
    const s = w.state, team = w.team(this.player), me = s.players[this.player];
    const foes = this.foes(w);
    const mine = s.builds.filter((b): b is Build => !!b && w.team(b.owner) === team);
    const guns = mine.filter(b => BUILDS[b.type].gun);
    const foeGuns = foes.filter(b => BUILDS[b.type].gun);
    const calm = this.calm(w);
    const taste = TASTE[me.company];
    const foeHalls = s.players.filter(p => p.alive && p.team !== team).flatMap(p => s.map.halls[p.id].cells);
    const lobbers = foeGuns.filter(b => b.type === 'firepot').length;
    const pots = guns.filter(b => b.type === 'firepot').length;
    const kiteSite = kiteSites(w, this.player), watch = stringWatch(w, this.player);
    let best: { cmd: Command & { do: 'build' }; score: number } | null = null;

    const offer = (type: BuildType, cell: number, dir: Dir, value: number) => {
      if (value <= 0 || !w.allowed(this.player, type)) return;
      const cost = BUILDS[type].cost;
      if (cost > me.timber + 6) return;
      const score = (value * (taste[type] ?? 1)) / Math.pow(cost, 0.7) + this.jitter();
      if (score > (best?.score ?? 0)) best = { cmd: { do: 'build', type, cell, dir }, score };
    };
    const inLine = (gun: Build, cell: number): number => {
      const dx = w.x(cell) - w.x(gun.cell), dz = w.z(cell) - w.z(gun.cell);
      const along = dx * DX[gun.dir] + dz * DZ[gun.dir], off = Math.abs(dx * DZ[gun.dir]) + Math.abs(dz * DX[gun.dir]);
      return off === 0 && along > 0 && along <= 12 ? along : 0;
    };
    const tomTargets = new Set(guns.filter(g => g.type === 'longtom').map(g => g.aim));

    for (let c = 0; c < s.tiles.length; c++) {
      if (!w.supply[team][c]) continue;
      const canGun = !w.whyNotSite(team, 'swivel', c), canAny = canGun || !w.whyNotSite(team, 'pump', c);
      if (!canAny) continue;
      let danger = 0;
      for (const f of foeGuns) {
        if (f.type === 'swivel' && w.dist(f.cell, c) <= 4.5) danger += 0.9;
        if (f.type === 'longtom' && inLine(f, c)) danger += 2.5;
      }

      if (canGun && !calm) {
        // Swivel
        let near = 0, planks = 0, front = 0;
        for (const f of foes) {
          const d = w.dist(f.cell, c);
          if (d <= 4.5) near += BUILDS[f.type].gun ? 4 : 2;
          else if (d <= 8) front = 1;
          if (f.type === 'longtom' && d <= 4.5 && !inLine(f, c)) near += 3;
        }
        const x = w.x(c), z = w.z(c);
        for (let dz = -4; dz <= 4; dz++)
          for (let dx = -4; dx <= 4; dx++) {
            const nx = x + dx, nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= w.size || nz >= w.size || dx * dx + dz * dz > 20) continue;
            const t = s.tiles[nz * w.size + nx];
            if (t && w.hostile(t.owner, this.player)) planks++;
          }
        const hall = foeHalls.some(h => w.dist(h, c) <= 4.5) ? 9 : 0;
        const crowd = guns.filter(g => g.type === 'swivel' && w.dist(g.cell, c) < 3).length;
        offer('swivel', c, 0, Math.min(near, 12) + hall + Math.min(planks * 0.4, 3) + front + watch(c) - danger - crowd * 0.8);
        offer('kite', c, 0, kiteSite(c) - danger * 1.5);

        // Long Tom
        for (let d = 0; d < 4; d++) {
          let n = c, value = 0;
          for (let i = 1; i <= 12; i++) {
            n = w.near(n, d);
            if (n < 0) break;
            const f = s.builds[n];
            if (f && w.hostile(f.owner, this.player)) {
              value = (BUILDS[f.type].gun ? 8 : 3) - (tomTargets.has(n) ? 4 : 0);
              if (f.type === 'longtom' && inLine(f, c)) value -= 2;
              break;
            }
            if (foeHalls.includes(n)) { value = 20; break; }
            const t = s.tiles[n];
            if (t && w.hostile(t.owner, this.player)) value = Math.max(value, 3.5) + 0.3;
          }
          offer('longtom', c, d as Dir, value - danger * 0.8);
        }

        // Firepot
        let burnable = 0, prize = 0;
        for (let kz = Math.max(0, z - 9); kz <= Math.min(w.size - 1, z + 9); kz++) for (let kx = Math.max(0, x - 9); kx <= Math.min(w.size - 1, x + 9); kx++) {
          const k = kz * w.size + kx, d2 = (kx - x) ** 2 + (kz - z) ** 2;
          if (d2 <= 9 || d2 > 9.5 * 9.5) continue;
          const t = s.tiles[k];
          if (t && !t.iron && w.hostile(t.owner, this.player)) burnable++;
          const f = s.builds[k];
          if (f && w.hostile(f.owner, this.player)) prize = Math.max(prize, f.type === 'magazine' ? 6 : 4);
        }
        if (foeHalls.some(h => w.dist(h, c) <= 9.5 && w.dist(h, c) > 3)) prize = Math.max(prize, 11);
        offer('firepot', c, 0, (Math.min(burnable * 0.4, 6) + prize) / (1 + pots * 0.6) - danger);
      }

      // Palisade: in front of one of ours that a flat gun is hitting.
      if (!calm && danger > 0)
        for (const g of guns)
          for (const f of foeGuns) {
            if (f.type === 'firepot' || f.type === 'kite') continue;
            if (f.type === 'longtom' ? !inLine(f, g.cell) : w.dist(f.cell, g.cell) > 4.5) continue;
            if (w.dist(g.cell, c) > 1.5 || w.dist(f.cell, c) >= w.dist(f.cell, g.cell)) continue;
            const dx = w.x(f.cell) - w.x(c), dz = w.z(f.cell) - w.z(c);
            const dir = (Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 0 : 2) : dz >= 0 ? 1 : 3) as Dir;
            offer('palisade', c, dir, f.type === 'longtom' ? 3.2 : 1.6);
          }

      // Pump and magazine: among our own guns.
      let bare = 0, far = 0;
      for (const g of guns) {
        const d = w.dist(g.cell, c);
        if (d <= 3 && s.tiles[g.cell] && !mine.some(m => m.type === 'pump' && w.dist(m.cell, g.cell) <= 3)) bare++;
        if (d <= 4 && s.tiles[g.cell] && !mine.some(m => m.type === 'magazine' && w.dist(m.cell, g.cell) <= 5)) far++;
      }
      offer('pump', c, 0, bare * (lobbers ? 2.2 : 0.7) - danger);
      if (far >= 3) offer('magazine', c, 0, far * 0.9 - danger * 2 - lobbers);
    }
    return best;
  }

  // ---- laying ----

  /** Cost of reaching each cell from the goal over open sky, going round enemy guns. */
  private field(w: World, goals: number[], danger: Float32Array): Float32Array {
    const s = w.state, n = s.tiles.length, size = w.size, team = w.team(this.player);
    const cost = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const t = s.tiles[k], land = s.map.ground[k] >= 0, shut = land ? w.closedTo(k) : -1;
      cost[k] = (t && w.hostile(t.owner, this.player)) || (shut >= 0 && shut !== team) ? FAR : land || t ? 0.15 : 1 + danger[k];
    }
    // Cells to look at again, in rounds; `waiting` keeps one from being listed twice.
    const dist = new Float32Array(n).fill(FAR), waiting = new Uint8Array(n);
    let open: number[] = [];
    for (const g of goals) { dist[g] = 0; open.push(g); }
    while (open.length) {
      const after: number[] = [];
      for (const c of open) {
        waiting[c] = 0;
        const x = c % size, from = dist[c];
        for (let d = 0; d < 4; d++) {
          const k = d === 0 ? (x + 1 < size ? c + 1 : -1) : d === 1 ? c + size : d === 2 ? (x > 0 ? c - 1 : -1) : c - size;
          if (k < 0 || k >= n || cost[k] >= FAR || from + cost[k] >= dist[k] - 1e-4) continue;
          dist[k] = from + cost[k];
          if (!waiting[k]) { waiting[k] = 1; after.push(k); }
        }
      }
      open = after;
    }
    return dist;
  }

  private dangerMap(w: World): Float32Array {
    const s = w.state, out = new Float32Array(s.tiles.length);
    for (const f of this.foes(w)) {
      if (f.type === 'swivel') {
        for (let c = 0; c < out.length; c++) if (w.dist(c, f.cell) <= 4.5) out[c] += 0.7;
      } else if (f.type === 'longtom') {
        let c = f.cell;
        for (let i = 0; i < 12; i++) { c = w.near(c, f.dir); if (c < 0) break; out[c] += 1.5; }
      }
    }
    return out;
  }

  private bestLay(w: World): { cmd: Command; score: number } | null {
    const s = w.state, team = w.team(this.player), me = s.players[this.player];
    if (!me.hand.some(h => h.piece)) return null;
    // Wait for spans still going down, unless rich: plans change when they land.
    const laying = Object.values(s.pieces).some(p => p.owner === this.player && s.tiles[p.cells.at(-1)!]?.liveAt! > s.tick);
    if (laying && me.timber < 12) return null;

    const reached = s.map.islands.filter(i => i.wreck && i.wreck.timber > 0 && w.home[this.player][i.wreck.cell]);
    const richness = reached.reduce((sum, i) => sum + i.wreck!.timber, 0);
    const net: number[] = [];
    for (let c = 0; c < s.tiles.length; c++) if (w.supply[team][c]) net.push(c);
    // The nearest few are enough to choose from: a four-cornered map has twenty.
    const unreached = s.map.islands.filter(i => i.wreck && i.wreck.timber > 0 && !w.supply[team][i.wreck.cell])
      .map(i => ({ i, d: Math.min(...net.map(c => w.dist(c, i.wreck!.cell))) })).sort((a, b) => a.d - b.d).slice(0, 6).map(o => o.i);
    const danger = this.dangerMap(w);

    const plans: { goals: number[]; weight: number }[] = [];
    for (const i of unreached) plans.push({ goals: [i.wreck!.cell], weight: reached.length === 0 ? 9 : reached.length === 1 || richness < 30 ? 4 : 1.8 });
    if (reached.length || !unreached.length) {
      const calm = this.calm(w);
      for (const p of s.players) {
        if (!p.alive || p.team === team || calm) continue;
        const shore: number[] = [];
        for (let c = 0; c < s.tiles.length; c++)
          if (s.map.ground[c] < 0 && !s.tiles[c])
            for (let d = 0; d < 4; d++) { const n = w.near(c, d); if (n >= 0 && w.homeOf(n) === p.id) { shore.push(c); break; } }
        plans.push({ goals: shore, weight: 2.4 });
      }
    }

    let best: { cmd: Command; score: number } | null = null;
    const frontier = [...new Set(net.flatMap(c => [0, 1, 2, 3].map(d => w.near(c, d))))]
      .filter(c => c >= 0 && s.map.ground[c] < 0 && !s.tiles[c]);
    const options: { slot: number; variant: number; cell: number; cells: number[] }[] = [];
    me.hand.forEach((h, slot) => {
      if (!h.piece || me.hand.findIndex(o => o.piece === h.piece) !== slot) return;
      VARIANTS[h.piece].forEach((_, variant) => {
        for (const cell of frontier) {
          const cells = w.canLay(this.player, h.piece!, variant, cell);
          if (cells) options.push({ slot, variant, cell, cells });
        }
      });
    });

    for (const plan of plans) {
      if (!plan.goals.length) continue;
      const f = this.field(w, plan.goals, danger);
      const now = Math.min(...net.map(c => f[c]));
      if (now >= FAR) continue;
      // Near things are worth more than far ones.
      const pull = plan.weight / (1 + now / 14);
      for (const o of options) {
        let then = FAR, risk = 0;
        for (const c of o.cells) {
          risk += danger[c];
          then = Math.min(then, f[c]);
          // Touching an island counts as being on it.
          for (let d = 0; d < 4; d++) {
            const n = w.near(c, d);
            if (n >= 0 && s.map.ground[n] >= 0) then = Math.min(then, f[n]);
          }
        }
        const gain = now - then;
        if (gain < 0.9) continue;
        const piece = me.hand[o.slot].piece;
        const fit = piece === 'deck' && now < 14 ? 0.3 : piece === 'fork' ? 0.05 : 0;
        const score = pull * (gain / 4 + fit) - risk * 0.12 + this.jitter() * 0.3;
        if (score > (best?.score ?? 0)) best = { cmd: { do: 'lay', slot: o.slot, variant: o.variant, cell: o.cell }, score };
      }
    }
    return best;
  }
}
