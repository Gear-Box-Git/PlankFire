import { describe, expect, it } from 'vitest';
import { Captain } from '../src/ai/captain';
import { buildMap } from '../src/sim/map';
import { guards, pickTarget } from '../src/sim/kites';
import { BUILDS, KITE, SUPPLY, TICKS, TILE, type BuildType, type CompanyId } from '../src/sim/rules';
import type { SimEvent } from '../src/sim/state';
import { World, fingerprint } from '../src/sim/world';

function arena(companies: CompanyId[] = ['kitehands', 'tallow']): World {
  const map = buildMap({ name: 'test', size: 31, half: [{ x: 5, z: 25, r: 3.9, home: true }] }, { s: 1 });
  const w = World.create({ seed: 1, players: companies.map(company => ({ company })), map });
  for (const p of w.state.players) p.timber = 200;
  return w;
}
const at = (w: World, x: number, z: number) => z * w.size + x;
function run(w: World, seconds: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < seconds * TICKS; i++) { w.step(); out.push(...w.drain()); }
  return out;
}
function planks(w: World, owner: number, cells: number[]) {
  const id = w.state.nextId++;
  w.state.pieces[id] = { id, type: 'iron', owner, cells, slots: 99, raised: false };
  for (const c of cells) w.state.tiles[c] = { iron: true, owner, piece: id, hp: TILE.iron, liveAt: 0, fire: -1, fuel: 0, wetUntil: 0, lifts: false };
  w.refresh();
}
function put(w: World, owner: number, type: BuildType, cell: number) {
  const b = (w.state.builds[cell] = { id: w.state.nextId++, type, owner, cell, dir: 0 as const, hp: BUILDS[type].hp, readyAt: w.state.tick + 1, reload: 0, ammo: SUPPLY.reserve, supplied: true, aim: -1 });
  w.refresh();
  return b;
}
const count = (events: SimEvent[], e: SimEvent['e']) => events.filter(v => v.e === e).length;
const bombs = (events: SimEvent[]) => events.filter(v => v.e === 'fire' && v.shot.type === 'kite').length;

/** A post on the home island, with rival planks well inside its reach and nothing on them yet. */
function flight() {
  const w = arena();
  planks(w, 1, [12, 13, 14, 15].map(x => at(w, x, 25)));
  const post = put(w, 0, 'kite', at(w, 6, 25));
  return { w, post, target: at(w, 13, 25) };
}

describe('kites', () => {
  it('are only for the Kitehands', () => {
    const w = arena(['ironwrights', 'kitehands']), mine = at(w, 6, 27), last = w.size ** 2 - 1;
    expect(w.issue(0, { do: 'build', type: 'kite', cell: mine, dir: 0 })).toBe(false);
    expect(w.issue(1, { do: 'build', type: 'kite', cell: last - mine, dir: 0 })).toBe(true);
  });
  it('drop their bombs over a wall and come home for more', () => {
    const { w, target } = flight();
    const pump = put(w, 1, 'pump', target);
    put(w, 1, 'palisade', at(w, 12, 25)).dir = 0;
    w.state.builds[at(w, 12, 25)]!.hp = 1e6;
    pump.hp = 1000;
    const first = run(w, 9);
    expect(bombs(first)).toBe(KITE.bombs);
    expect(pump.hp).toBe(1000 - KITE.bombs * BUILDS.kite.gun!.damage);
    run(w, 1);
    expect(w.state.kites[0].phase).not.toBe('out');
    expect(bombs(run(w, 12))).toBeGreaterThan(0);
  });
  it('are lost when Swivels cut the string, and take time to replace', () => {
    const { w, target } = flight();
    put(w, 1, 'swivel', target).hp = 1e6;
    const events = run(w, 12);
    expect(count(events, 'snag')).toBe(KITE.string - 1);
    expect(count(events, 'cut')).toBe(1);
    expect(w.state.kites[0].phase).toBe('sewing');
    expect(bombs(run(w, KITE.sew - 10))).toBe(0);
    expect(bombs(run(w, 15))).toBeGreaterThan(0);
  });
  it('get through while a gun keeps the Swivel busy', () => {
    const { w, target } = flight();
    put(w, 1, 'swivel', target).hp = 1e6;
    planks(w, 0, [at(w, 13, 22)]);
    put(w, 0, 'palisade', at(w, 13, 22)); // a wall is no distraction
    expect(count(run(w, 12), 'cut')).toBe(1);
    const again = flight();
    put(again.w, 1, 'swivel', again.target).hp = 1e6;
    planks(again.w, 0, [at(again.w, 13, 22)]);
    put(again.w, 0, 'swivel', at(again.w, 13, 22)).hp = 1e6;
    const events = run(again.w, 12);
    expect(count(events, 'cut')).toBe(0);
    expect(bombs(events)).toBe(KITE.bombs);
  });
  it('fall when their post does', () => {
    const { w, post } = flight();
    run(w, 2);
    expect(w.state.kites.length).toBe(1);
    w.issue(0, { do: 'axe', cell: post.cell });
    expect(count(run(w, 0.1), 'cut')).toBe(1);
    expect(w.state.kites.length).toBe(0);
  });
  it('cannot be had sooner by pulling the post down and building another', () => {
    const { w, post, target } = flight();
    put(w, 1, 'swivel', target).hp = 1e6;
    while (w.state.kites[0]?.phase !== 'sewing') w.step();
    w.drain();
    w.issue(0, { do: 'axe', cell: post.cell });
    expect(w.issue(0, { do: 'build', type: 'kite', cell: at(w, 6, 27), dir: 0 })).toBe(true);
    expect(bombs(run(w, KITE.sew - 1))).toBe(0);
    expect(w.state.kites.length).toBe(1);
    expect(bombs(run(w, 8))).toBeGreaterThan(0);
  });
  it('still pick the best target when everything is guarded', () => {
    const { w } = flight();
    const pump = put(w, 1, 'pump', at(w, 15, 25));
    planks(w, 1, [13, 14, 15, 16].map(x => at(w, x, 27)));
    for (const x of [13, 14, 15, 16]) put(w, 1, 'swivel', at(w, x, 27));
    expect(pickTarget(w, 0, at(w, 6, 25))).toBe(pump.cell);
    w.state.players[1].alive = false;
    expect(guards(w, 0, at(w, 6, 25), pump.cell)).toBe(0);
  });
  it('go on flying for a partner when their hall falls', () => {
    const w = World.create({ seed: 3, players: [{ company: 'kitehands', team: 0 }, { company: 'tallow', team: 1 }, { company: 'ironwrights', team: 0 }, { company: 'tallow', team: 1 }] });
    const spot = w.state.tiles.findIndex((_, c) => w.homeOf(c) === 0 && !w.whyNotBuild(0, 'kite', c));
    put(w, 0, 'kite', spot);
    run(w, 1);
    expect(w.state.kites[0].owner).toBe(0);
    w.state.players[0].hall = 0;
    run(w, 1);
    expect(w.state.kites.map(k => k.owner)).toEqual([2]);
  });
  it('run out of bombs when cut off', () => {
    const w = arena();
    planks(w, 0, [at(w, 14, 14)]);
    planks(w, 1, [at(w, 20, 14)]);
    w.state.tiles[at(w, 20, 14)]!.hp = 1e6;
    put(w, 0, 'kite', at(w, 14, 14));
    expect(bombs(run(w, 120))).toBe(SUPPLY.reserve);
  });
  it('knock trundlers down, and they drop their load', () => {
    const { w, target } = flight();
    w.state.trundlers.push({ id: 9999, owner: 1, cell: target, next: -1, step: 0, path: [], load: 2, timer: 1e6, lost: -1e6, job: null });
    while (w.state.scrap[target] === 0 && w.state.tick < 10 * TICKS) w.step();
    const t = w.state.trundlers.find(o => o.id === 9999)!;
    expect(t.load).toBe(0);
    expect(t.timer).toBeGreaterThan((KITE.stun - 1) * TICKS);
    expect(w.state.scrap[target]).toBe(2);
  });
});

describe('a Kitehands computer', () => {
  it('flies kites, and carries on identically from a save', () => {
    const w = World.create({ seed: 17, players: [{ company: 'kitehands' }, { company: 'ironwrights' }] });
    const go = (v: World, captains: Captain[], done: (n: number) => boolean) => {
      for (let i = 0; !done(i); i++) { for (const c of captains) for (const cmd of c.think(v)) v.issue(c.player, cmd); v.step(); }
      return fingerprint(v.state);
    };
    const first = [0, 1].map(p => new Captain(p, 'fierce', 17));
    go(w, first, () => w.state.tick > 12 * 60 * TICKS || w.state.winner >= 0 || w.state.kites.some(k => k.phase === 'out'));
    expect(w.state.kites.length).toBeGreaterThan(0);
    w.drain();
    const saved = JSON.parse(JSON.stringify({ state: w.state, minds: first.map(c => c.memory) }));
    const again = [0, 1].map(p => new Captain(p, 'fierce', 17, saved.minds[p]));
    expect(go(new World(saved.state), again, n => n >= 1200)).toBe(go(w, first, n => n >= 1200));
  }, 90_000);
});
