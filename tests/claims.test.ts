import { describe, expect, it } from 'vitest';
import { isles } from '../src/campaign/isles';
import { Stage, freshMemory } from '../src/campaign/stage';
import { CLAIM } from '../src/sim/rules';
import { World } from '../src/sim/world';

/** Two halls with one island between them, ten tiles or so from each. */
function field(rent = 0, timber = 40, teams = [0, 1]) {
  const map = isles('Test', 31, [{ x: 5, z: 15, r: 3.9, home: 0 }, { x: 25, z: 15, r: 3.9, home: 1 }, { x: 15, z: 15, r: 2.3, timber }]);
  const w = World.create({ seed: 1, players: teams.map(team => ({ company: 'ironwrights' as const, team, limits: { trickle: 0 } })), map, twist: { rent } });
  const s = new Stage(w, 0, freshMemory());
  const run = (secs: number) => { for (let i = 0; i < secs * 20; i++) w.step(); };
  return { w, s, run, claim: () => w.state.claims[2], left: () => s.bridge(0, [[8, 15], [13, 15]]), right: () => s.bridge(1, [[17, 15], [22, 15]]), on: s.cell(15, 17) };
}

describe('claiming an island', () => {
  it('goes to whoever keeps a bridge to it', () => {
    const { w, run, claim, left } = field();
    run(10);
    expect(claim().owner).toBe(-1);
    left(); run(CLAIM.free - 1);
    expect(claim().owner).toBe(-1);
    run(1.5);
    expect(claim().owner).toBe(0);
    expect(w.drain().filter(e => e.e === 'claim')).toEqual([{ e: 'claim', cell: 15 * 31 + 15, owner: 0, from: -1 }]);
  });
  it('waits while both sides are there, until one has the only guns', () => {
    const { s, run, claim, left, right } = field();
    left(); right(); run(20);
    expect(claim().owner).toBe(-1);
    s.plant(1, 'swivel', 15, 17); run(CLAIM.free + 1);
    expect(claim().owner).toBe(1);
  });
  it('leaves town islands alone', () => {
    const { w, run, left } = field();
    left(); run(20);
    expect(w.state.claims.slice(0, 2).map(c => c.owner)).toEqual([-1, -1]);
  });
});

describe('a held island', () => {
  it('is closed to rival builders and their trundlers, but not to partners', () => {
    const { w, run, left, right, on } = field();
    left(); run(CLAIM.free + 1); right(); run(1);
    expect(w.whyNotSite(0, 'pump', on)).toBeNull();
    expect(w.whyNotSite(1, 'pump', on)).toMatch(/holds this island/);
    const pals = field(0, 40, [0, 0]);
    pals.left(); pals.right(); pals.run(CLAIM.free + 1);
    expect(pals.claim().owner).toBeGreaterThanOrEqual(0);
    expect(pals.w.whyNotSite(0, 'pump', on)).toBeNull();
  });
  it('gives its timber to its holder alone', () => {
    const { w, s, run, left, right } = field();
    left(); run(CLAIM.free + 1);
    s.plant(0, 'swivel', 15, 17); right(); run(60);
    expect(w.state.players[0].stats.hauled).toBeGreaterThan(0);
    expect(w.state.players[1].stats.hauled).toBe(0);
  });
  it('pays rent only while it is joined to the hall', () => {
    const { w, run, left } = field(5, 0);
    left(); run(CLAIM.free + 1);
    const was = w.state.players[0].timber; run(20);
    expect(w.state.players[0].timber).toBe(was + 4);
    for (let c = 0; c < w.state.tiles.length; c++) if (w.state.tiles[c]) w.dropTile(c);
    const now = w.state.players[0].timber; run(20);
    expect(w.state.players[0].timber).toBe(now);
    expect(w.state.claims[2].owner).toBe(0);
  });
  it('is safe behind a gun, and can be taken without one', () => {
    const { w, s, run, claim, left, right, on } = field();
    left(); run(CLAIM.free + 1);
    s.plant(0, 'longtom', 15, 17, 3); right(); run(30); // looking the other way, so it spares the bridge
    expect(claim().owner).toBe(0);
    w.state.builds[on] = null; run(CLAIM.take - 2);
    expect(claim()).toMatchObject({ owner: 0, by: 1 });
    run(3);
    expect(claim()).toEqual({ owner: -1, by: -1, done: 0 }); // both are still there, so it is only free
    run(30);
    expect(claim().owner).toBe(-1);
    s.plant(1, 'longtom', 15, 17, 3); run(CLAIM.free + 1);
    expect(claim().owner).toBe(1);
  });
  it('is taken outright once its holder is cut off', () => {
    const { w, run, claim, left, right } = field();
    left(); run(CLAIM.free + 1); right();
    w.dropTile(15 * 31 + 10); run(CLAIM.take + 1);
    expect(claim().owner).toBe(1);
  });
  it('slips back when the attack is broken off', () => {
    const { w, run, claim, left, right } = field();
    left(); run(CLAIM.free + 1); right(); run(5);
    expect(claim().by).toBe(1);
    w.dropTile(15 * 31 + 20); run(6);
    expect(claim()).toEqual({ owner: 0, by: -1, done: 0 });
  });
  it('is free again when its holder falls with others still fighting', () => {
    const map = isles('Test', 31, [{ x: 5, z: 15, r: 3.9, home: 0 }, { x: 25, z: 15, r: 3.9, home: 1 }, { x: 15, z: 15, r: 2.3 }, { x: 15, z: 26, r: 3.4, home: 2 }]);
    const w = World.create({ seed: 1, players: [0, 1, 2].map(() => ({ company: 'ironwrights' as const })), map });
    new Stage(w, 0, freshMemory()).bridge(0, [[8, 15], [13, 15]]);
    for (let i = 0; i < 160; i++) w.step();
    expect(w.state.claims[2].owner).toBe(0);
    w.hurtHall(0, 1e6);
    for (let i = 0; i < 20; i++) w.step();
    expect(w.state.claims[2].owner).toBe(-1);
  });
});
