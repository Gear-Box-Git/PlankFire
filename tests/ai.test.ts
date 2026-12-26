import { describe, expect, it } from 'vitest';
import { Captain, type Level } from '../src/ai/captain';
import { Survey, hangingBy } from '../src/ai/survey';
import { buildMap } from '../src/sim/map';
import { BUILDS, ECONOMY, HALL, LAND, SUPPLY, TICKS, TILE, WIND, secs, type BuildType } from '../src/sim/rules';
import type { Dir } from '../src/sim/state';
import { World } from '../src/sim/world';

/** Two homes, and a wreck beside each. */
function arena(): World {
  const map = buildMap({ name: 'test', size: 31, half: [{ x: 5, z: 25, r: 3.9, home: true }, { x: 14, z: 25, r: 2.2, timber: 30 }] }, { s: 1 });
  return World.create({ seed: 1, players: [{ company: 'ironwrights' }, { company: 'ironwrights' }], map });
}
const at = (w: World, x: number, z: number) => z * w.size + x;
function planks(w: World, owner: number, cells: number[]) {
  const id = w.state.nextId++;
  w.state.pieces[id] = { id, type: 'straight', owner, cells, slots: 99, raised: false };
  for (const c of cells) w.state.tiles[c] = { iron: false, owner, piece: id, hp: TILE.plank, liveAt: 0, fire: -1, fuel: 0, wetUntil: 0, lifts: false };
  w.refresh();
}
function put(w: World, owner: number, type: BuildType, cell: number, dir: Dir = 0) {
  w.state.builds[cell] = { id: w.state.nextId++, type, owner, cell, dir, hp: BUILDS[type].hp, readyAt: 0, reload: 0, ammo: SUPPLY.reserve, supplied: true, aim: -1 };
  w.refresh();
  return w.state.builds[cell]!;
}
/** Open sky between home and the wreck, along the row that both stand on. */
const gap = (w: World) => Array.from({ length: 31 }, (_, x) => at(w, x, 25)).filter(c => w.state.map.ground[c] < 0 && w.x(c) > 5 && w.x(c) < 14);
const run = (w: World, seconds: number) => { for (let i = 0; i < seconds * TICKS; i++) w.step(); };

describe('rules that keep a battle alive', () => {
  it('lets a side stand only so many guns on an island away from home', () => {
    const w = arena(), p = w.state.players[0];
    planks(w, 0, gap(w));
    p.timber = 99;
    const isle = w.state.map.islands.findIndex(i => i.wreck && i.x < 15);
    const free = w.state.map.ground.map((g, c) => (g === isle && !w.state.map.solid.includes(c) ? c : -1)).filter(c => c >= 0);
    expect(free.length).toBeGreaterThan(LAND.guns);
    const placed = free.filter(cell => w.issue(0, { do: 'build', type: 'swivel', cell, dir: 0 }));
    expect(placed.length).toBe(LAND.guns);
    // Walls and pumps are not guns, and a home has no such limit.
    expect(w.whyNotSite(0, 'pump', free.at(-1)!)).toBe(null);
    const home = w.state.map.ground.map((g, c) => (w.homeOf(c) === 0 && !w.state.map.solid.includes(c) ? c : -1)).filter(c => c >= 0);
    expect(home.slice(0, LAND.guns + 3).every(cell => w.issue(0, { do: 'build', type: 'swivel', cell, dir: 0 }))).toBe(true);
  });

  it('keeps that limit on the empty home of a town that has fallen', () => {
    const w = arena();
    const home = w.state.map.ground.map((_, c) => c).filter(c => w.homeOf(c) === 1 && !w.state.map.solid.includes(c));
    w.state.players[1].alive = false;
    planks(w, 0, Array.from({ length: 961 }, (_, c) => c).filter(c => w.state.map.ground[c] < 0));
    w.state.players[0].timber = 99;
    expect(home.filter(cell => w.issue(0, { do: 'build', type: 'swivel', cell, dir: 0 })).length).toBe(LAND.guns);
  });

  it('gives timber faster to a town with no work, but never as fast as working a wreck', () => {
    const w = arena();
    const before = w.state.players[0].timber;
    run(w, 60);
    const idle = w.state.players[0].timber - before;
    expect(idle).toBeGreaterThan(60 / ECONOMY.trickle);
    const busy = arena();
    planks(busy, 0, gap(busy));
    run(busy, 60);
    expect(busy.state.players[0].timber - before).toBeGreaterThan(idle);
  });

  it('gives timber faster to a town whose hall is burning', () => {
    const [a, b] = [arena(), arena()].map((w, i) => {
      planks(w, 0, gap(w));
      w.state.players[0].hall = i ? 10 : 100;
      run(w, 60);
      return w.state.players[0].timber;
    });
    expect(b).toBeGreaterThan(a);
  });

  it('protects halls early and exposes them in the dry wind', () => {
    const w = arena();
    const harm = (minute: number) => {
      w.state.tick = secs(minute * 60);
      w.state.players[1].hall = 100;
      w.hurtHall(1, 10);
      return 100 - w.state.players[1].hall;
    };
    expect(harm(1)).toBeCloseTo(10 * HALL.dew);
    expect(harm(HALL.dewUntil / 60 + 1)).toBeCloseTo(10);
    expect(harm(WIND.dryAt / 60)).toBeCloseTo(10 * HALL.dry);
    w.state.twist = { ...w.state.twist, dryAt: 0 };
    expect(harm(1)).toBeCloseTo(10 * HALL.dry); // a dry wind leaves no dew
  });

  it('keeps trundlers from setting out under a rival Swivel, until it is gone', () => {
    const w = arena(), sky = gap(w);
    planks(w, 0, sky);
    const above = at(w, w.x(sky[1]), 22);
    planks(w, 1, [above]);
    const gun = put(w, 1, 'swivel', above);
    run(w, 8); // less than its ten shots
    expect(w.state.players[0].stats.hauled).toBe(0);
    expect(w.state.trundlers.filter(t => t.owner === 0).every(t => w.homeOf(t.cell) === 0)).toBe(true);
    expect(w.drain().some(e => e.e === 'splat')).toBe(false);
    w.state.builds[gun.cell] = null;
    planks(w, 0, sky); // the idle gun has been chewing the planks
    run(w, 40);
    expect(w.state.players[0].stats.hauled).toBeGreaterThan(0);
  });
});

describe('what a captain sees', () => {
  it('knows what hangs by a plank, and that a second way round makes it safe', () => {
    const w = arena(), sky = gap(w);
    planks(w, 0, sky);
    const far = at(w, 14, 23);
    put(w, 0, 'longtom', far);
    const alone = hangingBy(w, 0);
    expect(alone[sky[1]]).toBeGreaterThanOrEqual(BUILDS.longtom.cost);
    expect(alone[far]).toBe(0);
    planks(w, 0, sky.map(c => c + w.size).filter(c => w.state.map.ground[c] < 0));
    expect(hangingBy(w, 0)[sky[1]]).toBe(0);
  });

  it('expects fire down the barrel of a Long Tom, but none to the side of it', () => {
    const w = arena(), sky = gap(w);
    planks(w, 0, sky);
    const tom = at(w, w.x(sky[1]), 17);
    planks(w, 1, [tom]);
    put(w, 1, 'longtom', tom, 1);
    const look = new Survey(w, 0);
    expect(look.incoming(sky[1])).toBeGreaterThan(5);
    expect(look.incoming(sky[2])).toBe(0);
  });

  it('does not count a partner as lost when only the bridge between two homes would fall', () => {
    const map = buildMap({ name: 'test', size: 31, half: [{ x: 5, z: 25, r: 3.9, home: true }] }, { s: 1 });
    const w = World.create({ seed: 1, players: [{ company: 'ironwrights', team: 0 }, { company: 'ironwrights', team: 0 }], map });
    const link = Array.from({ length: 31 }, (_, x) => at(w, x, 25)).concat(Array.from({ length: 31 }, (_, z) => at(w, 25, z))).filter(c => map.ground[c] < 0 && w.x(c) > 5 && w.x(c) < 26 && w.z(c) > 5 && w.z(c) < 26);
    planks(w, 0, link);
    const spare = map.ground.map((_, c) => c).find(c => w.homeOf(c) === 1 && !map.solid.includes(c))!;
    put(w, 1, 'longtom', spare);
    expect(w.home[0][spare]).toBe(1); // the two homes are joined
    expect(hangingBy(w, 0)[link[3]]).toBe(0);
  });

  it('goes after a rival who does nothing at all', () => {
    const w = World.create({ seed: 1, players: [{ company: 'ironwrights' }, { company: 'tallow' }] });
    const c = new Captain(0, 'fierce', 1);
    while (w.state.winner < 0) { for (const cmd of c.think(w)) w.issue(0, cmd); w.step(); }
    expect(w.state.winner).toBe(0);
    expect(w.state.tick).toBeLessThan(secs(9 * 60));
  }, 60000);

  it('is beaten when it is gentle and its rival is fierce', () => {
    const wins = [4, 5].filter(seed => {
      const w = World.create({ seed, players: [{ company: 'ironwrights' }, { company: 'tallow' }] });
      const captains = (['fierce', 'gentle'] as Level[]).map((l, i) => new Captain(i, l, seed));
      while (w.state.winner < 0) { for (const c of captains) for (const cmd of c.think(w)) w.issue(c.player, cmd); w.step(); w.drain(); }
      return w.state.winner === 0;
    });
    expect(wins.length).toBe(2);
  }, 60000);
});
