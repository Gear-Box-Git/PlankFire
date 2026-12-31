import { describe, expect, it } from 'vitest';
import { Captain } from '../src/ai/captain';
import { buildMap } from '../src/sim/map';
import { VARIANTS } from '../src/sim/pieces';
import { destroyBuild } from '../src/sim/guns';
import { BLAST, BUILDS, FIRE, HALL, LAY, SUPPLY, TICKS, TILE, WIND, secs, type BuildType, type CompanyId, type PieceType } from '../src/sim/rules';
import type { Dir } from '../src/sim/state';
import { World, fingerprint } from '../src/sim/world';

/** Two homes with nothing but sky between them, so that each rule can be tried alone. */
function arena(companies: CompanyId[] = ['ironwrights', 'tallow'], wreck = false): World {
  const half = [{ x: 5, z: 25, r: 3.9, home: true }, ...(wreck ? [{ x: 14, z: 24, r: 2.2, timber: 30 }] : [])];
  const map = buildMap({ name: 'test', size: 31, half }, { s: 1 });
  const w = World.create({ seed: 1, players: companies.map(company => ({ company })), map });
  for (const p of w.state.players) p.timber = 200;
  return w;
}
const at = (w: World, x: number, z: number) => z * w.size + x;
const run = (w: World, seconds: number) => { for (let i = 0; i < seconds * TICKS; i++) w.step(); };

/** Put finished planks down by hand. */
function planks(w: World, owner: number, cells: number[], iron = false) {
  const id = w.state.nextId++;
  w.state.pieces[id] = { id, type: iron ? 'iron' : 'straight', owner, cells, slots: 99, raised: false };
  for (const c of cells) w.state.tiles[c] = { iron, owner, piece: id, hp: iron ? TILE.iron : TILE.plank, fire: -1, fuel: 0, wetUntil: 0, lifts: false };
  w.refresh();
}
const row = (w: World, x: number, z: number, n: number) => Array.from({ length: n }, (_, i) => at(w, x + i, z));
const shore = (w: World, z: number) => { let x = 5; while (w.state.map.ground[at(w, x, z)] >= 0) x++; return x; };
/** A finished build, wherever we like. */
function put(w: World, owner: number, type: BuildType, cell: number, dir: Dir = 0) {
  w.state.builds[cell] = { id: w.state.nextId++, type, owner, cell, dir, hp: BUILDS[type].hp, readyAt: 0, reload: 0, ammo: SUPPLY.reserve, supplied: true, aim: -1 };
  w.refresh();
  return w.state.builds[cell]!;
}

describe('maps', () => {
  it('are the same from both sides', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const { map } = World.create({ seed, players: [{ company: 'ironwrights' }, { company: 'tallow' }] }).state;
      const last = map.size ** 2 - 1;
      map.ground.forEach((g, c) => expect(g >= 0).toBe(map.ground[last - c] >= 0));
      const solid = new Set(map.solid);
      for (const c of solid) { expect(solid.has(last - c)).toBe(true); expect(map.ground[c]).toBeGreaterThanOrEqual(0); }
      expect(new Set(map.halls[0].cells.map(c => last - c))).toEqual(new Set(map.halls[1].cells));
      expect(map.islands.filter(i => i.wreck).length).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('laying spans', () => {
  it('starts at your network, costs timber, and stands at once', () => {
    const w = arena(), x = shore(w, 25), p = w.state.players[0];
    p.hand[0] = 'straight';
    expect(w.issue(0, { do: 'lay', slot: 0, piece: 'straight', variant: 0, cell: at(w, x + 3, 25) })).toBe(false);
    expect(w.issue(0, { do: 'lay', slot: 0, piece: 'straight', variant: 0, cell: at(w, x, 25) })).toBe(true);
    expect(p.timber).toBe(200 - LAY.cost);
    expect(p.hand[0]).toBe(null);
    expect(w.supply[0][at(w, x + 3, 25)]).toBe(1);
    expect(w.issue(0, { do: 'build', type: 'swivel', cell: at(w, x + 3, 25), dir: 0 })).toBe(true);
  });
  it('offers nine pieces, and nine new ones every five seconds or once they are used up', () => {
    const w = arena(), p = w.state.players[0];
    expect(p.hand.length).toBe(9);
    p.hand[4] = null;
    run(w, LAY.cycle - 0.1);
    expect(p.hand[4]).toBe(null);
    run(w, 0.1);
    expect(p.hand.every(h => h)).toBe(true);
    run(w, 2);
    p.hand.fill(null);
    w.step();
    expect(p.hand.every(h => h)).toBe(true);
    const next = p.dealAt;
    expect(next).toBe(w.state.tick + secs(LAY.cycle)); // the five seconds start again
  });
  it('always has a straight to go on with', () => {
    const w = arena(), p = w.state.players[0];
    for (let i = 0; i < 200; i++) { p.hand.fill(null); w.step(); expect(p.hand[0]).toBe('straight'); }
  });
  it('lays the piece that was asked for even if the hand has changed since, or nothing', () => {
    const w = arena(), x = shore(w, 25), p = w.state.players[0];
    p.hand = [null, 'deck', 'elbow', 'straight', null, null, null, null, null];
    expect(w.issue(0, { do: 'lay', slot: 1, piece: 'fork', variant: 0, cell: at(w, x, 25) })).toBe(false);
    expect(w.issue(0, { do: 'lay', slot: 1, piece: 'straight', variant: 0, cell: at(w, x, 25) })).toBe(true);
    expect(p.hand.slice(0, 4)).toEqual([null, 'deck', 'elbow', null]);
  });
  it('rests on planks already there, so short gaps can be closed', () => {
    const w = arena(), x = shore(w, 25);
    planks(w, 0, row(w, x + 1, 25, 5));
    expect(w.canLay(0, 'straight', 0, at(w, x, 25))).toEqual([at(w, x, 25)]);
  });
  it('never covers a rival span', () => {
    const w = arena(), x = shore(w, 25);
    planks(w, 1, [at(w, x + 2, 25)]);
    expect(w.canLay(0, 'straight', 0, at(w, x, 25))).toBe(null);
  });
  it('has a sane set of turns for every piece', () => {
    const counts = Object.fromEntries((Object.keys(VARIANTS) as PieceType[]).map(k => [k, VARIANTS[k].length]));
    expect(counts).toEqual({ straight: 4, elbow: 8, fork: 12, deck: 8, draw: 4, iron: 4 });
  });
});

describe('fire', () => {
  it('takes the next plank every few seconds and drops each in the end', () => {
    const w = arena(), x = shore(w, 25), line = row(w, x, 25, 8);
    planks(w, 0, line);
    expect(w.issue(0, { do: 'torch', cell: line[7] })).toBe(true);
    run(w, FIRE.spread + 0.1);
    expect(w.state.tiles[line[6]]!.fire).toBeGreaterThanOrEqual(0);
    expect(w.state.tiles[line[5]]!.fire).toBe(-1);
    run(w, FIRE.burn - FIRE.spread);
    expect(w.state.tiles[line[7]]).toBe(null);
  });
  it('stops at iron', () => {
    const w = arena(), x = shore(w, 25), line = row(w, x, 25, 6);
    planks(w, 0, line);
    planks(w, 0, [line[3]], true);
    w.issue(0, { do: 'torch', cell: line[5] });
    run(w, 40);
    expect(line.map(c => !!w.state.tiles[c])).toEqual([true, true, true, true, false, false]);
  });
  it('stops at a lifted drawbridge', () => {
    const w = arena(), x = shore(w, 25), p = w.state.players[0];
    p.hand[0] = 'draw';
    w.issue(0, { do: 'lay', slot: 0, piece: 'draw', variant: 0, cell: at(w, x, 25) });
    run(w, 5);
    planks(w, 0, row(w, x + 4, 25, 3));
    expect(w.issue(0, { do: 'lift', cell: at(w, x + 1, 25) })).toBe(true);
    w.step();
    expect(w.supply[0][at(w, x + 4, 25)]).toBe(0);
    w.issue(0, { do: 'torch', cell: at(w, x + 6, 25) });
    run(w, 40);
    expect(!!w.state.tiles[at(w, x, 25)]).toBe(true);
    expect(!!w.state.tiles[at(w, x + 3, 25)]).toBe(false);
  });
  it('is held by one pump on one front', () => {
    const w = arena(), x = shore(w, 25), line = row(w, x, 25, 8);
    planks(w, 0, line);
    put(w, 0, 'pump', line[2]);
    w.issue(0, { do: 'torch', cell: line[7] });
    run(w, 60);
    expect(!!w.state.tiles[line[2]]).toBe(true);
    expect(!!w.state.tiles[line[0]]).toBe(true);
  });
  it('runs twice as fast in the dry wind', () => {
    const w = arena(), x = shore(w, 25), line = row(w, x, 25, 6);
    planks(w, 0, line);
    w.state.tick = secs(WIND.dryAt) + 1;
    w.issue(0, { do: 'torch', cell: line[5] });
    run(w, FIRE.spread + 0.1);
    expect(w.state.tiles[line[3]]!.fire).toBeGreaterThanOrEqual(0);
  });
});

describe('guns', () => {
  it('fall silent ten shots after being cut off, unless a magazine is near', () => {
    for (const magazine of [false, true]) {
      const w = arena(), x = shore(w, 25);
      planks(w, 0, row(w, x + 3, 25, 4)); // adrift
      planks(w, 1, [at(w, x + 6, 23)], true);
      const g = put(w, 0, 'swivel', at(w, x + 4, 25));
      if (magazine) put(w, 0, 'magazine', at(w, x + 3, 25));
      let shots = 0;
      for (let i = 0; i < 40 * TICKS; i++) {
        w.state.tiles[at(w, x + 6, 23)]!.hp = 99;
        w.step();
        shots += w.drain().filter(e => e.e === 'fire').length;
      }
      if (magazine) expect(shots).toBeGreaterThan(20);
      else { expect(shots).toBe(SUPPLY.reserve); expect(g.ammo).toBe(0); }
    }
  });
  it('Long Tom only fires straight ahead', () => {
    const w = arena(), x = shore(w, 25);
    planks(w, 0, row(w, x, 25, 3));
    planks(w, 1, row(w, x + 8, 25, 1));
    planks(w, 1, row(w, x + 2, 23, 1));
    const ahead = put(w, 1, 'palisade', at(w, x + 8, 25), 0), side = put(w, 1, 'pump', at(w, x + 2, 23));
    put(w, 0, 'longtom', at(w, x + 2, 25), 0);
    run(w, 6);
    expect(ahead.hp).toBeLessThan(BUILDS.palisade.hp);
    expect(side.hp).toBe(BUILDS.pump.hp);
  });
  it('a palisade stops flat shots from the front but not from the side', () => {
    for (const [dir, stopped] of [[2, true], [0, false]] as [Dir, boolean][]) {
      const w = arena(), x = shore(w, 25);
      planks(w, 0, row(w, x, 25, 3));
      planks(w, 1, row(w, x + 4, 25, 3));
      const wall = put(w, 1, 'palisade', at(w, x + 5, 25), dir);
      const gun = put(w, 1, 'pump', at(w, x + 6, 25));
      put(w, 0, 'swivel', at(w, x + 2, 25));
      run(w, 3);
      expect(wall.hp < BUILDS.palisade.hp).toBe(stopped);
      expect(gun.hp < BUILDS.pump.hp).toBe(!stopped);
    }
  });
  it('a magazine takes its neighbours with it, and wreckage is left of what was shot', () => {
    const w = arena(), x = shore(w, 25);
    planks(w, 0, row(w, x, 25, 3), true);
    planks(w, 1, row(w, x + 5, 25, 4), true);
    put(w, 1, 'magazine', at(w, x + 5, 25)).hp = 1;
    put(w, 1, 'swivel', at(w, x + 6, 25));
    put(w, 0, 'swivel', at(w, x + 1, 25)); // the magazine is in reach, the gun behind it is not
    run(w, 3);
    expect(w.state.builds[at(w, x + 6, 25)]).toBe(null);
    expect(w.state.scrap[at(w, x + 6, 25)]).toBe(1);
  });
});

describe('timber', () => {
  it('comes home from a wreck once a bridge reaches it, until the wreck is bare', () => {
    const w = arena(undefined, true), x = shore(w, 24);
    let far = x;
    while (w.state.map.ground[at(w, far, 24)] < 0) far++;
    planks(w, 0, row(w, x, 24, far - x));
    w.state.players[0].timber = 0;
    run(w, 60);
    const early = w.state.players[0].stats.hauled;
    expect(early).toBeGreaterThan(5);
    run(w, 240);
    expect(w.state.players[0].stats.hauled).toBe(30);
  });
});

describe('things a review once found', () => {
  it('nothing can be built on a plank that has just gone', () => {
    const w = arena(), x = shore(w, 25);
    planks(w, 0, row(w, x, 25, 4));
    expect(w.issue(0, { do: 'axe', cell: at(w, x + 1, 25) })).toBe(true);
    expect(w.issue(0, { do: 'build', type: 'pump', cell: at(w, x + 1, 25), dir: 0 })).toBe(false);
    expect(w.issue(0, { do: 'build', type: 'pump', cell: at(w, x + 3, 25), dir: 0 })).toBe(false); // cut off, at once
  });
  it('a drawbridge resting on planks still lifts in its middle, or cannot be laid', () => {
    const w = arena(), x = shore(w, 25), hand = w.state.players[0].hand;
    planks(w, 0, [at(w, x + 1, 25)]);
    hand[0] = 'draw';
    expect(w.issue(0, { do: 'lay', slot: 0, piece: 'draw', variant: 0, cell: at(w, x, 25) })).toBe(true);
    expect(row(w, x, 25, 4).map(c => w.state.tiles[c]!.lifts)).toEqual([false, false, true, false]);
    const v = arena();
    planks(v, 0, [at(v, x + 1, 25), at(v, x + 2, 25)]);
    expect(v.canLay(0, 'draw', 0, at(v, x, 25))).toBe(null);
  });
  it('stranded trundlers are replaced', () => {
    const w = arena(undefined, true), x = shore(w, 24);
    let far = x;
    while (w.state.map.ground[at(w, far, 24)] < 0) far++;
    planks(w, 0, row(w, x, 24, far - x));
    const lost = () => w.state.trundlers.filter(t => t.owner === 0 && !w.supply[0][t.cell]).length;
    for (let i = 0; i < 60 * TICKS && !w.state.trundlers.some(t => t.owner === 0 && w.x(t.cell) > far); i++) w.step();
    w.issue(0, { do: 'axe', cell: at(w, x, 24) });
    w.step();
    expect(lost()).toBeGreaterThan(0);
    run(w, 11);
    expect(lost()).toBe(0);
  });
  it('one blast hurts a hall once', () => {
    const w = arena(), door = w.state.map.halls[0].door;
    w.state.tick = secs(HALL.dewUntil);
    const m = put(w, 0, 'magazine', door + 1);
    m.hp = 0;
    destroyBuild(w, m, true);
    expect(w.state.players[0].hall).toBe(HALL.hp - BLAST.hall);
  });
});

describe('whole matches', () => {
  const play = (seed: number, minutes: number) => {
    const w = World.create({ seed, players: [{ company: 'ironwrights' }, { company: 'tallow' }] });
    const captains = [new Captain(0, 'fierce', seed), new Captain(1, 'steady', seed)];
    while (w.state.winner < 0 && w.state.tick < minutes * 60 * TICKS) {
      for (const c of captains) for (const cmd of c.think(w)) w.issue(c.player, cmd);
      w.step();
    }
    return { w };
  };
  it('always end', () => {
    for (const seed of [11, 12]) expect(play(seed, 26).w.state.winner).toBeGreaterThanOrEqual(0);
  }, 90_000);
  it('replay exactly from the same seed', () => {
    expect(fingerprint(play(5, 3).w.state)).toBe(fingerprint(play(5, 3).w.state));
  }, 60_000);
  it('carry on identically from a save, computers and all', () => {
    const w = World.create({ seed: 5, players: [{ company: 'ironwrights' }, { company: 'tallow' }] });
    const go = (v: World, captains: Captain[], ticks: number) => {
      for (let i = 0; i < ticks; i++) { for (const c of captains) for (const cmd of c.think(v)) v.issue(c.player, cmd); v.step(); }
      return fingerprint(v.state);
    };
    const first = [0, 1].map(p => new Captain(p, 'fierce', 5));
    go(w, first, 2000);
    const saved = JSON.parse(JSON.stringify({ state: w.state, minds: first.map(c => c.memory) }));
    const again = [0, 1].map(p => new Captain(p, 'fierce', 5, saved.minds[p]));
    expect(go(new World(saved.state), again, 1500)).toBe(go(w, first, 1500));
  }, 60_000);
  it('refuse nonsense orders without harm', () => {
    const w = arena(), before = fingerprint(w.state);
    for (const cmd of [
      { do: 'lay', slot: 9, piece: 'boat', variant: 0, cell: 5 }, { do: 'lay', slot: 0, variant: 0, cell: 5 }, { do: 'lay', slot: 0, piece: null, variant: 0, cell: 5 }, { do: 'lay', slot: 0, piece: 'straight', variant: 99, cell: 5 }, { do: 'build', type: 'toString', cell: 5, dir: 0 },
      { do: 'axe', cell: -1 }, { do: 'axe', cell: 1.5 }, { do: 'torch', cell: 1e9 }, { do: 'lift', cell: 3 }, { do: 'discard', slot: 0 }, { do: 'win' }, null, { do: 'lay', slot: 0, piece: 'straight', variant: 'length', cell: 700 },
    ]) expect(w.issue(0, cmd as never)).toBe(false);
    expect(fingerprint(w.state)).toBe(before);
  });
});
