import { scatterMap } from './map';
import { LIFTS, VARIANTS } from './pieces';
import { next, weighted } from './rng';
import {
  BUILDS, COMPANIES, ECONOMY, HALL, LAND, LAY, PIECES, SUPPLY, TILE, WIND, secs,
  type BuildType, type CompanyId, type MapStyle, type PieceType,
} from './rules';
import type { Build, Command, GameMap, Limits, Piece, Player, SimEvent, State, Tile, Twist } from './state';
import { DX, DZ } from './state';
import { stepClaims } from './claims';
import { stepFire, ignite } from './fire';
import { stepGuns, destroyBuild } from './guns';
import { stepKites } from './kites';
import { stepTrundlers } from './trundlers';

export interface Setup {
  seed: number;
  /** Timber and hall strength are the usual ones unless given. */
  players: { company: CompanyId; team?: number; color?: number; timber?: number; hall?: number; limits?: Limits }[];
  twist?: Twist;
  map?: GameMap;
  /** The kind of map to scatter when no map is given; any kind if left out. */
  style?: MapStyle;
}

/**
 * A running match: the plain state, plus lookups that can always be rebuilt from it.
 * The only way in is `issue` (commands) and `step` (one tick); the only way out is `state` and `events`.
 */
export class World {
  events: SimEvent[] = [];
  private reachable: Uint8Array[] = [];
  private fromHome: Uint8Array[] = [];
  private stale = true;
  readonly size: number;
  private readonly beside: Int32Array;

  constructor(public state: State) {
    this.size = state.map.size;
    this.beside = neighbours(this.size);
    this.refresh();
  }

  static create(setup: Setup): World {
    const rng = { s: setup.seed | 0 };
    const map = setup.map ?? scatterMap(rng, setup.players.length, setup.style);
    const n = map.size * map.size;
    // Anyone without a team gets a number that nobody else has, so that they really are alone.
    const taken = new Set(setup.players.map(p => p.team));
    const alone = () => { let t = 0; while (taken.has(t)) t++; taken.add(t); return t; };
    const players: Player[] = setup.players.map((p, id) => ({
      id, team: p.team ?? alone(), company: p.company, ...(p.color !== undefined && { color: p.color }), timber: p.timber ?? ECONOMY.start, hall: p.hall ?? HALL.hp, full: p.hall ?? HALL.hp, alive: true,
      hand: Array.from({ length: LAY.handSize }, () => ({ piece: null, dealAt: 0 })),
      spawnAt: 0, limits: structuredClone(p.limits ?? {}), camps: [],
      stats: { laid: 0, built: 0, hauled: 0, lost: 0, burnt: 0 },
    }));
    const state: State = {
      tick: 0, twist: { ...setup.twist }, rng, nextId: 1, map, players,
      tiles: new Array(n).fill(null), builds: new Array(n).fill(null), scrap: new Array(n).fill(0),
      pieces: {}, trundlers: [], shots: [], kites: [], claims: map.islands.map(() => ({ owner: -1, by: -1, done: 0 })), winner: -1,
    };
    const w = new World(state);
    for (const p of players) {
      for (const slot of p.hand) slot.piece = w.deal(p);
      if (p.limits.pieces?.straight !== 0) p.hand[0].piece = 'straight'; // nobody opens with nothing but corners
    }
    return w;
  }

  // ---- lookups ----

  /** Per team: 1 where the hall can reach by its own bridges and islands. Always up to date. */
  get supply(): Uint8Array[] {
    if (this.stale) this.refresh();
    return this.reachable;
  }

  /** Per player: 1 where their own hall can be walked to. Partners' halls may be joined to other places. */
  get home(): Uint8Array[] {
    if (this.stale) this.refresh();
    return this.fromHome;
  }

  x = (cell: number) => cell % this.size;
  z = (cell: number) => Math.floor(cell / this.size);

  /** The neighbouring cell in a direction, or -1 off the edge. */
  near = (cell: number, d: number): number => this.beside[cell * 4 + d];

  dist(a: number, b: number): number {
    const dx = this.x(a) - this.x(b), dz = this.z(a) - this.z(b);
    return Math.sqrt(dx * dx + dz * dz);
  }

  team = (player: number) => this.state.players[player].team;
  hostile = (a: number, b: number) => this.team(a) !== this.team(b);
  get dryAt() { return secs(this.state.twist.dryAt ?? WIND.dryAt); }
  get emberAt() { return secs(this.state.twist.emberAt ?? WIND.emberAt); }
  get dry() { return this.state.tick >= this.dryAt; }

  /** A finished tile that is down flat, or null. */
  tile(cell: number): Tile | null {
    const t = this.state.tiles[cell];
    return t && t.liveAt <= this.state.tick && !this.raised(t) ? t : null;
  }

  raised = (t: Tile) => t.lifts && this.state.pieces[t.piece].raised;

  /** Whose home island a cell is on, or -1. */
  homeOf(cell: number): number {
    const g = this.state.map.ground[cell];
    return g < 0 ? -1 : this.state.map.islands[g].home;
  }

  /** Does anyone on this team still have a hall? */
  standing = (team: number) => this.state.players.some(p => p.alive && p.team === team);

  /** The team that keeps everyone else off a cell, or -1. A home belongs to nobody once its whole team is gone. */
  closedTo(cell: number): number {
    const p = this.homeOf(cell);
    return p >= 0 && this.standing(this.team(p)) ? this.team(p) : -1;
  }

  /** The rival who holds the island a cell is on, or -1 if this team may use it as its own. */
  heldAgainst(team: number, cell: number): number {
    const g = this.state.map.ground[cell], owner = g < 0 ? -1 : this.state.claims[g].owner;
    return owner >= 0 && this.team(owner) !== team ? owner : -1;
  }

  /** Whose hall stands on a cell, or -1. */
  hallAt(cell: number): number {
    const p = this.homeOf(cell);
    return p >= 0 && this.state.players[p]?.alive && this.state.map.halls[p].cells.includes(cell) ? p : -1;
  }

  /** Can this team's people and supplies use a cell? */
  ours(cell: number, team: number): boolean {
    if (this.state.map.ground[cell] >= 0) {
      const t = this.closedTo(cell);
      return t < 0 || t === team;
    }
    const t = this.tile(cell);
    return !!t && this.team(t.owner) === team;
  }

  /** Call after anything that changes which cells connect. */
  markStale() { this.stale = true; }

  refresh() {
    this.stale = false;
    const n = this.size * this.size, teams = Math.max(...this.state.players.map(p => p.team)) + 1;
    this.reachable = Array.from({ length: teams }, () => new Uint8Array(n));
    this.fromHome = this.state.players.map(p => {
      const seen = new Uint8Array(n), team = this.reachable[p.team];
      if (!p.alive) return seen;
      const queue = [...this.state.map.halls[p.id].cells, ...p.camps];
      for (const c of queue) seen[c] = team[c] = 1;
      for (let i = 0; i < queue.length; i++)
        for (let d = 0; d < 4; d++) {
          const c = this.near(queue[i], d);
          if (c < 0 || seen[c] || !this.ours(c, p.team)) continue;
          seen[c] = team[c] = 1;
          queue.push(c);
        }
      return seen;
    });
    for (const b of this.state.builds) {
      if (!b) continue;
      const was = b.supplied;
      b.supplied = this.isSupplied(b);
      if (was && !b.supplied && BUILDS[b.type].gun) this.events.push({ e: 'cutoff', cell: b.cell, owner: b.owner });
    }
  }

  private isSupplied(b: Build): boolean {
    const team = this.team(b.owner);
    if (this.reachable[team][b.cell]) return true;
    if (!BUILDS[b.type].gun) return false;
    return this.state.builds.some(m =>
      m && m.type === 'magazine' && m.readyAt <= this.state.tick && this.team(m.owner) === team &&
      this.dist(m.cell, b.cell) <= SUPPLY.magazineRange);
  }

  // ---- what a player may do (used by commands, the ghost preview and the computer) ----

  /**
   * Cells a span would cover, or null if it cannot go there. Parts that come down on an island or on
   * your own planks simply rest there and are left out, so a gap of any length can be closed.
   */
  canLay(player: number, type: PieceType, variant: number, anchor: number): number[] | null {
    const v = VARIANTS[type][variant];
    if (!v || anchor < 0) return null;
    const { map, tiles } = this.state;
    const ax = this.x(anchor), az = this.z(anchor);
    const team = this.team(player);
    if (map.ground[anchor] >= 0 || tiles[anchor]) return null;
    const cells: number[] = [];
    for (const [ox, oz] of v.cells) {
      const x = ax + ox, z = az + oz;
      if (x < 0 || z < 0 || x >= this.size || z >= this.size) return null;
      const c = z * this.size + x;
      const t = tiles[c];
      if (t && this.team(t.owner) !== team) return null;
      if (!t && map.ground[c] < 0) cells.push(c);
    }
    // A drawbridge that could never lift is no drawbridge.
    if (type === 'draw' && !this.lifting(v.cells, ax, az).some(c => cells.includes(c))) return null;
    const tip = this.state.players[player].limits.chain ? this.tip(player) : null;
    for (let d = 0; d < 4; d++) {
      const n = this.near(anchor, d);
      if (n < 0 || !this.supply[team][n] || (tip && !tip.has(n))) continue;
      const t = tiles[n];
      if (t && t.fire >= 0) continue;
      return cells;
    }
    return null;
  }

  /** Where a player who may only have one bridge can go on from, or null if none of it stands. */
  private tip(player: number): Set<number> | null {
    const { pieces, tiles, map } = this.state;
    // Only what still joins the hall counts, so a bridge cut in the middle goes on from the cut.
    const joined = (p: Piece) => p.cells.filter(c => tiles[c]?.piece === p.id && this.supply[this.team(player)][c]);
    const newest = Object.values(pieces).filter(p => p.owner === player).sort((a, b) => b.id - a.id).find(p => joined(p).length);
    if (!newest) return null;
    const out = new Set(joined(newest));
    const islands = new Set<number>();
    for (const c of out) for (let d = 0; d < 4; d++) {
      const n = this.near(c, d);
      if (n >= 0 && map.ground[n] >= 0 && this.homeOf(n) < 0) islands.add(map.ground[n]);
    }
    map.ground.forEach((i, c) => { if (islands.has(i)) out.add(c); });
    return out;
  }

  /** The cells of a drawbridge that lift: always its middle, whatever parts of it rest on something. */
  private lifting = (cells: readonly (readonly [number, number])[], ax: number, az: number) =>
    LIFTS.map(i => (az + cells[i][1]) * this.size + ax + cells[i][0]);

  /** Why a build cannot go on a cell, or null if it can. */
  whyNotBuild(player: number, type: BuildType, cell: number): string | null {
    const s = this.state, team = this.team(player);
    const only = BUILDS[type].only;
    if (only && s.players[player].company !== only) return `Only ${COMPANIES[only].name.replace('The ', 'the ')} can build this`;
    if (!this.allowed(player, type)) return 'You have none of these here';
    if (s.players[player].timber < BUILDS[type].cost) return `Needs ${BUILDS[type].cost} timber`;
    return this.whyNotSite(team, type, cell);
  }

  /** Can this player ever build one? A company may be the only one to have it, and a mission may take it away. */
  allowed(player: number, type: BuildType): boolean {
    const p = this.state.players[player], company = BUILDS[type].only;
    return (!company || company === p.company) && (!p.limits.builds || p.limits.builds.includes(type));
  }

  whyNotSite(team: number, type: BuildType, cell: number): string | null {
    const s = this.state;
    if (!this.supply[team][cell] || (s.map.ground[cell] < 0 && !this.tile(cell))) return 'Must be on your own bridge or an island you have reached';
    if (this.heldAgainst(team, cell) >= 0) return 'A rival holds this island. Break their guns on it, and it can be yours';
    if (s.builds[cell]) return 'Something is already there';
    if (s.map.solid.includes(cell)) return 'No room here';
    if (BUILDS[type].gun && this.crowded(team, cell)) return `An island away from home holds ${LAND.guns} guns a side`;
    const t = s.tiles[cell];
    if (t) {
      if (t.fire >= 0) return 'It is on fire';
      if (t.lifts) return 'Not on the lifting part';
      if (BUILDS[type].gun && !this.freeSlot(t.piece)) return 'This piece holds no more guns';
    }
    return null;
  }

  /** Has this team as many guns on an island as may stand there? */
  private crowded(team: number, cell: number): boolean {
    const { map, builds } = this.state, island = map.ground[cell];
    if (island < 0 || this.closedTo(cell) === team) return false;
    let guns = 0;
    for (const b of builds) if (b && map.ground[b.cell] === island && BUILDS[b.type].gun && this.team(b.owner) === team) guns++;
    return guns >= LAND.guns;
  }

  freeSlot(piece: number): boolean {
    const p = this.state.pieces[piece];
    let guns = 0;
    for (const c of p.cells) {
      const b = this.state.builds[c];
      if (b && this.state.tiles[c]?.piece === piece && BUILDS[b.type].gun) guns++;
    }
    return guns < p.slots;
  }

  // ---- commands ----

  /** Carry out an order. Returns false, and changes nothing, if it is not allowed. */
  issue(player: number, cmd: Command): boolean {
    const s = this.state, p = s.players[player];
    if (!p?.alive || s.winner >= 0 || typeof cmd !== 'object' || !cmd) return false;
    if ('slot' in cmd && !Number.isInteger(cmd.slot)) return false;
    if ('variant' in cmd && !Number.isInteger(cmd.variant)) return false;
    const cell = 'cell' in cmd ? cmd.cell : 0;
    if (!Number.isInteger(cell) || cell < 0 || cell >= s.tiles.length) return false;

    switch (cmd.do) {
      case 'lay': {
        const slot = p.hand[cmd.slot];
        if (!slot?.piece || p.timber < LAY.cost) return false;
        const type = slot.piece;
        const cells = this.canLay(player, type, cmd.variant, cell);
        if (!cells) return false;
        p.timber -= LAY.cost;
        p.stats.laid++;
        const iron = type === 'iron';
        const id = s.nextId++;
        const perTile = LAY.perTile * COMPANIES[p.company].layTime;
        const slots = iron ? COMPANIES[p.company].ironSlots : PIECES[type].slots;
        const lifts = type === 'draw' ? this.lifting(VARIANTS.draw[cmd.variant].cells, this.x(cell), this.z(cell)) : [];
        s.pieces[id] = { id, type, owner: player, cells, slots, raised: false };
        cells.forEach((c, i) => {
          s.tiles[c] = {
            iron, owner: player, piece: id, hp: iron ? TILE.iron : TILE.plank * COMPANIES[p.company].plank,
            liveAt: s.tick + secs(perTile * (i + 1)), fire: -1, fuel: 0, wetUntil: 0,
            lifts: lifts.includes(c),
          };
        });
        slot.piece = null;
        slot.dealAt = s.tick + secs(perTile * cells.length);
        this.events.push({ e: 'lay', cells, owner: player, iron });
        return true;
      }
      case 'discard': {
        const slot = p.hand[cmd.slot];
        if (!slot?.piece || p.timber < LAY.discardCost) return false;
        p.timber -= LAY.discardCost;
        slot.piece = this.deal(p, slot.piece);
        return true;
      }
      case 'build': {
        const rule = Object.hasOwn(BUILDS, cmd.type) ? BUILDS[cmd.type] : null;
        if (!rule || ![0, 1, 2, 3].includes(cmd.dir) || this.whyNotBuild(player, cmd.type, cell)) return false;
        p.timber -= rule.cost;
        p.stats.built++;
        s.builds[cell] = {
          id: s.nextId++, type: cmd.type, owner: player, cell, dir: cmd.dir, hp: rule.hp,
          readyAt: s.tick + secs(rule.time), reload: 0, ammo: SUPPLY.reserve, supplied: true, aim: -1,
        };
        this.events.push({ e: 'build', cell, type: cmd.type, owner: player });
        return true;
      }
      case 'axe': {
        const b = s.builds[cell];
        if (b) {
          if (b.owner !== player) return false;
          destroyBuild(this, b, true);
          return true;
        }
        const t = s.tiles[cell];
        if (!t || t.owner !== player || t.liveAt > s.tick) return false;
        this.dropTile(cell);
        return true;
      }
      case 'torch': {
        const t = this.tile(cell);
        if (!t || t.owner !== player || t.iron || t.fire >= 0) return false;
        t.wetUntil = 0;
        ignite(this, cell, player);
        return true;
      }
      case 'lift': {
        const t = s.tiles[cell];
        const piece = t && s.pieces[t.piece];
        if (!t || !piece || piece.type !== 'draw' || this.hostile(t.owner, player) || t.liveAt > s.tick) return false;
        const span = piece.cells.filter(c => s.tiles[c]?.piece === piece.id && s.tiles[c]!.lifts);
        if (!span.length || span.some(c => s.tiles[c]!.liveAt > s.tick || s.tiles[c]!.fire >= 0)) return false;
        piece.raised = !piece.raised;
        this.markStale();
        this.events.push({ e: 'lift', cell, raised: piece.raised });
        return true;
      }
      case 'give': {
        const to = s.players[cmd.to];
        if (!to?.alive || cmd.to === player || to.team !== p.team || !Number.isInteger(cmd.amount) || cmd.amount <= 0 || cmd.amount > p.timber) return false;
        p.timber -= cmd.amount;
        to.timber += cmd.amount;
        this.events.push({ e: 'gift', from: player, to: cmd.to, amount: cmd.amount });
        return true;
      }
    }
    return false;
  }

  /** Deal a piece, never the one just thrown away. */
  private deal(p: Player, not?: PieceType): PieceType {
    const weights = {} as Record<PieceType, number>;
    for (const k of Object.keys(PIECES) as PieceType[])
      weights[k] = PIECES[k].weight * (k === 'iron' ? COMPANIES[p.company].ironWeight : 1) * (p.limits.pieces?.[k] ?? 1);
    // Unless it is the only piece they are ever dealt.
    if (not && Object.entries(weights).some(([k, v]) => k !== not && v > 0)) weights[not] = 0;
    return weighted(this.state.rng, weights);
  }

  /** A tile breaks and falls, with everything on it. */
  dropTile(cell: number) {
    const s = this.state, t = s.tiles[cell];
    if (!t) return;
    const b = s.builds[cell];
    s.tiles[cell] = null;
    if (b) destroyBuild(this, b, false);
    s.scrap[cell] = 0;
    s.players[t.owner].stats.lost++;
    if (s.pieces[t.piece].cells.every(c => s.tiles[c]?.piece !== t.piece)) delete s.pieces[t.piece];
    this.markStale();
    this.events.push({ e: 'fall', cell, owner: t.owner, iron: t.iron });
  }

  /** Morning dew: thatch and tar are slow to catch in the opening minutes. */
  get dew() { return !this.dry && this.state.tick < secs(this.state.twist.dewUntil ?? HALL.dewUntil); }

  hurtHall(player: number, amount: number) {
    const p = this.state.players[player];
    if (!p.alive) return;
    p.hall = Math.max(0, p.hall - amount * (this.dew ? HALL.dew : this.dry ? HALL.dry : 1));
    this.events.push({ e: 'hallhit', player, hp: p.hall });
  }

  // ---- one tick ----

  step() {
    const s = this.state;
    if (s.winner >= 0) return;
    s.tick++;
    for (const p of s.players) {
      if (!p.alive) continue;
      const busy = s.trundlers.some(t => t.owner === p.id && (t.job || t.load));
      const share = Math.min(busy ? 1 : ECONOMY.idle, 1 - (1 - p.hall / p.full) * (1 - ECONOMY.plight));
      const trickle = secs((p.limits.trickle ?? ECONOMY.trickle) * share);
      if (trickle && s.tick % trickle === 0) p.timber++;
      for (const h of p.hand) if (!h.piece && s.tick >= h.dealAt) h.piece = this.deal(p);
    }
    for (const t of s.tiles) if (t && t.liveAt === s.tick) this.stale = true;
    for (const b of s.builds) if (b && b.readyAt === s.tick && b.type === 'magazine') this.stale = true;
    if (this.stale) this.refresh();

    stepFire(this);
    stepGuns(this);
    stepKites(this);
    stepTrundlers(this);
    stepClaims(this);

    if (s.tick === this.dryAt) this.events.push({ e: 'dry' });
    if (s.tick > this.emberAt && s.tick % secs(WIND.emberEvery) === 0)
      for (const p of s.players) if (p.alive) this.hurtHall(p.id, 1);
    this.checkHalls();
  }

  private checkHalls() {
    const s = this.state;
    const standing = s.players.filter(p => p.alive);
    if (standing.every(p => p.hall > 0)) return;
    // If the last halls fall on the same tick, the side that hauled more timber takes it, or else the toss of a coin.
    const best = Math.max(...standing.map(p => p.hall));
    let spared: Player | null = null;
    if (best <= 0) {
      const hauled = (team: number) => s.players.reduce((n, p) => n + (p.team === team ? p.stats.hauled : 0), 0);
      const teams = [...new Set(standing.map(p => p.team))], most = Math.max(...teams.map(hauled));
      const level = teams.filter(t => hauled(t) === most), lucky = level[Math.floor(next(s.rng) * level.length)];
      spared = standing.find(p => p.team === lucky)!;
    }
    for (const p of standing) {
      if (p.hall > 0 || p === spared) continue;
      p.alive = false;
      s.trundlers = s.trundlers.filter(t => t.owner !== p.id);
    }
    const fallen = standing.filter(p => !p.alive);
    const teams = new Set(s.players.filter(p => p.alive).map(p => p.team));
    for (const p of fallen) {
      const heir = s.players.find(q => q.alive && q.team === p.team);
      this.events.push({ e: 'hallfell', player: p.id, heir: heir?.id ?? -1 });
      if (heir) this.bequeath(p.id, heir.id);
      else if (teams.size > 1) this.castOff(p.id);
    }
    this.markStale();
    if (teams.size === 1) {
      s.winner = [...teams][0];
      this.events.push({ e: 'over', winner: s.winner });
    }
  }

  /** Stop the match here, won by a team. For missions with a goal other than burning a hall. */
  end(team: number) {
    if (this.state.winner >= 0) return;
    this.state.winner = team;
    this.events.push({ e: 'over', winner: team });
  }

  /** A partner takes over the bridges, guns and timber of a fallen hall. */
  private bequeath(from: number, to: number) {
    const s = this.state;
    for (const o of [...s.tiles, ...s.builds, ...Object.values(s.pieces), ...s.kites, ...s.claims]) if (o && o.owner === from) o.owner = to;
    s.players[to].timber += s.players[from].timber;
    s.players[from].timber = 0;
  }

  /** A town with no friends left cuts its bridges loose as it sails. Its guns on land are left as wreckage. */
  private castOff(player: number) {
    const s = this.state;
    for (let c = 0; c < s.tiles.length; c++) {
      if (s.tiles[c]?.owner === player) this.dropTile(c);
      const b = s.builds[c];
      if (b && b.owner === player) destroyBuild(this, b, true);
    }
  }

  /** Take the events since the last call. */
  drain(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }
}

/** The four cells beside each cell, or -1 off the edge. Looked up so often that it is worked out once. */
function neighbours(size: number): Int32Array {
  const out = new Int32Array(size * size * 4);
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++)
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], nz = z + DZ[d];
        out[(z * size + x) * 4 + d] = nx < 0 || nz < 0 || nx >= size || nz >= size ? -1 : nz * size + nx;
      }
  return out;
}

/** A short fingerprint of a match, to check that two machines agree. */
export function fingerprint(s: State): string {
  const text = JSON.stringify(s);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}

