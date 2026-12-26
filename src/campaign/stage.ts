import { ignite } from '../sim/fire';
import { BUILDS, SUPPLY, TILE, type BuildType } from '../sim/rules';
import type { Build, Dir, SimEvent } from '../sim/state';
import type { Line } from './mission';
import type { World } from '../sim/world';

/** All that a mission remembers, as plain data. It is saved beside the World's state. */
export interface Memory {
  /** Tick at which each beat last happened. */
  beats: Record<string, number>;
  /** Tick at which each goal was met. */
  goals: Record<string, number>;
  /** Anything a mission counts for itself. */
  n: Record<string, number>;
  /** Lines waiting to be spoken, oldest first, and the tick at which the first one has been read. */
  lines: Line[];
  until: number;
  /** Why it was lost, when that was not the hall burning. */
  lost: string;
}

export const freshMemory = (): Memory => ({ beats: {}, goals: {}, n: {}, lines: [], until: 0, lost: '' });

type Spot = readonly [x: number, z: number];

/** What a mission's script can see and do. Scripts are given one and use nothing else. */
export class Stage {
  events: SimEvent[] = [];

  constructor(readonly w: World, readonly me: number, readonly memory: Memory) {}

  // ---- asking ----

  /** Seconds since the battle began. */
  get time() { return this.w.state.tick / 20; }
  get my() { return this.w.state.players[this.me]; }
  player(id: number) { return this.w.state.players[id]; }
  cell = (x: number, z: number) => z * this.w.size + x;
  /** Seconds since a beat happened, or -1 if it has not. */
  since(beat: string) { const at = this.memory.beats[beat]; return at === undefined ? -1 : (this.w.state.tick - at) / 20; }
  /** Can this player's people walk from their hall to an island? */
  reached(island: number, player = this.me) { return this.island(island).some(c => this.w.supply[this.w.team(player)][c]); }
  /** Do this player's bridges join up with those of a partner? */
  linked(partner: number) { return !!this.w.home[this.me][this.w.state.map.halls[partner].door]; }
  island(id: number) { return this.w.state.map.ground.flatMap((g, c) => (g === id ? [c] : [])); }
  /** Finished builds of a kind, or every gun. */
  builds(owner: number, type: BuildType | 'gun' | 'any' = 'any'): Build[] {
    return this.w.state.builds.filter((b): b is Build => !!b && b.owner === owner && b.readyAt <= this.w.state.tick && (type === 'any' || (type === 'gun' ? !!BUILDS[b.type].gun : b.type === type)));
  }
  /** Timber in hand, on the way home, and lying where our trundlers can walk to it. */
  wealth() {
    const { scrap, trundlers } = this.w.state, reach = this.w.supply[this.w.team(this.me)];
    return this.my.timber + trundlers.reduce((n, t) => n + (t.owner === this.me ? t.load : 0), 0) + scrap.reduce((n, t, c) => n + (reach[c] ? t : 0), 0);
  }
  burning(owner = this.me) { return this.w.state.tiles.flatMap((t, c) => (t && t.fire >= 0 && t.owner === owner ? [c] : [])); }
  happened<K extends SimEvent['e']>(e: K): Extract<SimEvent, { e: K }>[] { return this.events.filter((x): x is Extract<SimEvent, { e: K }> => x.e === e); }

  // ---- doing ----

  /** A finished bridge along a line of corners, for what stood before the battle. Parts over land are left out. */
  bridge(owner: number, corners: Spot[], iron = false) {
    const s = this.w.state, cells = new Set<number>();
    for (let i = 1; i < corners.length; i++) {
      let [x, z] = corners[i - 1];
      const [tx, tz] = corners[i];
      if (x !== tx && z !== tz) throw new Error('A bridge turns only at its corners');
      for (;;) {
        cells.add(this.cell(x, z));
        if (x === tx && z === tz) break;
        x += Math.sign(tx - x); z += Math.sign(tz - z);
      }
    }
    this.planks(owner, [...cells].filter(c => s.map.ground[c] < 0 && !s.tiles[c]), iron);
  }

  /** Finished tiles, as spans of up to four. */
  planks(owner: number, cells: number[], iron = false) {
    const s = this.w.state;
    for (let i = 0; i < cells.length; i += 4) {
      const part = cells.slice(i, i + 4), id = s.nextId++;
      s.pieces[id] = { id, type: iron ? 'iron' : 'straight', owner, cells: part, slots: part.length, raised: false };
      for (const c of part) s.tiles[c] = { iron, owner, piece: id, hp: iron ? TILE.iron : TILE.plank, liveAt: s.tick, fire: -1, fuel: 0, wetUntil: 0, lifts: false };
    }
    this.w.markStale();
  }

  /** A finished gun or work. */
  plant(owner: number, type: BuildType, x: number, z: number, dir: Dir = 0, hp = BUILDS[type].hp) {
    const s = this.w.state, cell = this.cell(x, z);
    if ((s.map.ground[cell] < 0 && !s.tiles[cell]) || s.map.solid.includes(cell)) throw new Error(`Nothing to stand a ${type} on at ${x}, ${z}`);
    // A kite is made in the step in which its post is finished, so that one has still to come.
    s.builds[cell] = { id: s.nextId++, type, owner, cell, dir, hp, readyAt: s.tick + (type === 'kite' ? 1 : 0), reload: 0, ammo: SUPPLY.reserve, supplied: true, aim: -1 };
    this.w.markStale();
  }

  light(cell: number) { return ignite(this.w, cell, this.me); }
  /** The flagship stands here, five tiles along x and three deep. */
  berth(x: number, z: number) {
    const { map } = this.w.state;
    map.ship = { cell: this.cell(x, z), wings: 0 };
    for (let dz = -1; dz <= 1; dz++) for (let dx = -2; dx <= 2; dx++) map.solid.push(this.cell(x + dx, z + dz));
  }
  wings(n: number) { if (this.w.state.map.ship) this.w.state.map.ship.wings = n; }
  /** Lightning. */
  strike(cell: number) { this.w.events.push({ e: 'bolt', cell }); this.light(cell); }
  give(timber: number, player = this.me) { this.player(player).timber += timber; }
  /** Pim's camp moves here: it is supplied, and timber can be brought to it. */
  camp(cell: number) { this.my.camps = [cell]; this.w.markStale(); }
  sides(player: number, team: number) { this.player(player).team = team; this.w.markStale(); }
}
