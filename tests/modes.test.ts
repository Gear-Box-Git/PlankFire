import { describe, expect, it } from 'vitest';
import { Captain } from '../src/ai/captain';
import { liveries, colorOf } from '../src/game/livery';
import { LINEUPS, seatsFor, type Lineup } from '../src/game/lineup';
import { sides } from '../src/game/sides';
import { scatterMap } from '../src/sim/map';
import { BUILDS, HALL, MAPS, SUPPLY, TILE, TICKS, type BuildType, type MapStyle } from '../src/sim/rules';
import { World } from '../src/sim/world';

const duel = () => World.create({ seed: 3, players: [{ company: 'ironwrights' }, { company: 'tallow' }] });

describe('who is who', () => {
  it('is told from the chair of the person at the screen', () => {
    const w = duel();
    expect(sides(w, 0).map(s => s.side)).toEqual(['me', 'foe']);
    expect(sides(w, 1).map(s => s.label)).toEqual(['Rival', 'You']);
    expect(sides(w, 0, [undefined, 'Moss'])[1].whose).toBe("Moss's");
  });
});

describe('a hall burning down', () => {
  it('is told before the end of the war', () => {
    const w = duel();
    w.state.players[1].hall = 0;
    w.step();
    expect(w.drain().filter(e => e.e === 'hallfell' || e.e === 'over')).toEqual([{ e: 'hallfell', player: 1, heir: -1 }, { e: 'over', winner: 0 }]);
  });
});

const four = (lineup: Lineup = 'pairs', style: MapStyle = 'isles') => World.create({ seed: 4, style, players: seatsFor(lineup, 'ironwrights', 'steady', 0) });
function plank(w: World, owner: number, cell: number) {
  const id = w.state.nextId++;
  w.state.pieces[id] = { id, type: 'straight', owner, cells: [cell], slots: 9, raised: false };
  w.state.tiles[cell] = { iron: false, owner, piece: id, hp: TILE.plank, liveAt: 0, fire: -1, fuel: 0, wetUntil: 0, lifts: false };
  w.markStale();
}
function build(w: World, owner: number, type: BuildType, cell: number) {
  w.state.builds[cell] = { id: w.state.nextId++, type, owner, cell, dir: 0, hp: BUILDS[type].hp, readyAt: 0, reload: 0, ammo: SUPPLY.reserve, supplied: true, aim: -1 };
}
/** Open sky beside a player's home. */
const besideHome = (w: World, p: number) => {
  for (let c = 0; c < w.state.tiles.length; c++)
    for (let d = 0; d < 4; d++) if (w.state.map.ground[c] < 0 && w.near(c, d) >= 0 && w.homeOf(w.near(c, d)) === p) return c;
  return -1;
};
const grassAt = (w: World, p: number) => w.state.map.ground.findIndex((g, c) => g >= 0 && w.homeOf(c) === p && !w.state.map.solid.includes(c));
const burn = (w: World, p: number) => { w.state.players[p].hall = 0; w.step(); };

describe('four-cornered maps', () => {
  for (const style of Object.keys(MAPS.styles) as MapStyle[])
    it(`${MAPS.styles[style].name}: every corner is alike`, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const map = scatterMap({ s: seed }, 4, style), n = map.size;
        const solid = new Set(map.solid);
        const same = (f: (c: number) => number) => {
          for (let c = 0; c < n * n; c++) {
            expect(map.ground[f(c)] >= 0).toBe(map.ground[c] >= 0);
            expect(solid.has(f(c))).toBe(solid.has(c));
            const wreck = map.islands[map.ground[c]]?.wreck, other = map.islands[map.ground[f(c)]]?.wreck;
            expect(other?.timber).toBe(wreck?.timber);
          }
        };
        const overX = (c: number) => Math.floor(c / n) * n + n - 1 - (c % n), overZ = (c: number) => (n - 1 - Math.floor(c / n)) * n + (c % n);
        same(overX);
        same(overZ);
        expect(map.halls.length).toBe(4);
        expect(new Set(map.halls[0].cells.map(overX))).toEqual(new Set(map.halls[1].cells));
        expect(new Set(map.halls[1].cells.map(overX).map(overZ))).toEqual(new Set(map.halls[3].cells));
        expect(map.halls[1].door).toBe(overX(map.halls[0].door));
        for (const c of solid) expect(map.ground[c]).toBeGreaterThanOrEqual(0);
        // Middle, two shared kinds twice over, and four of each kind of wreck: nothing was left out for want of room.
        expect(map.islands.filter(i => i.wreck).length).toBe(1 + 4 + 4 * MAPS.styles[style].wrecks.length);
      }
    });
  it('leave a wreck where a third player has no fourth', () => {
    const { map } = World.create({ seed: 9, players: [{ company: 'ironwrights' }, { company: 'tallow' }, { company: 'kitehands' }] }).state;
    expect(map.halls.length).toBe(3);
    expect(map.islands.filter(i => i.home >= 0).length).toBe(3);
  });
});

describe('partners', () => {
  it('share bridges, building ground and drawbridges, but not the axe', () => {
    const w = four(), c = besideHome(w, 1);
    plank(w, 1, c);
    expect(w.supply[0][c]).toBe(1);
    expect(w.whyNotBuild(0, 'swivel', c)).toBe(null);
    expect(w.issue(0, { do: 'axe', cell: c })).toBe(false);
    expect(w.whyNotBuild(2, 'swivel', c)).not.toBe(null);
    w.state.pieces[w.state.tiles[c]!.piece].type = 'draw';
    w.state.tiles[c]!.lifts = true;
    expect(w.issue(2, { do: 'lift', cell: c })).toBe(false);
    expect(w.issue(0, { do: 'lift', cell: c })).toBe(true);
  });
  it('can give each other timber, but never to a rival or more than they have', () => {
    const w = four(), t = () => w.state.players.map(p => p.timber);
    expect(w.issue(0, { do: 'give', to: 1, amount: 5 })).toBe(true);
    expect(t()).toEqual([7, 17, 12, 12]);
    for (const [to, amount] of [[2, 1], [0, 1], [1, 8], [1, -3], [1, 0.5], [9, 1]]) expect(w.issue(0, { do: 'give', to, amount })).toBe(false);
    expect(t()).toEqual([7, 17, 12, 12]);
  });
  it('inherit from a fallen hall, and fight on', () => {
    const w = four(), c = besideHome(w, 1);
    plank(w, 1, c);
    build(w, 1, 'swivel', c);
    burn(w, 1);
    expect(w.state.winner).toBe(-1);
    expect(w.drain().find(e => e.e === 'hallfell')).toEqual({ e: 'hallfell', player: 1, heir: 0 });
    expect(w.state.builds[c]!.owner).toBe(0);
    expect(w.state.tiles[c]!.owner).toBe(0);
    burn(w, 0);
    expect(w.state.winner).toBe(1);
  });
  it('replace a trundler that can reach only the other hall', () => {
    const w = four(), c = grassAt(w, 1);
    w.state.trundlers.push({ id: w.state.nextId++, owner: 0, cell: c, next: -1, step: 0, path: [], load: 2, timer: 0, lost: 0, job: null });
    for (let i = 0; i < 11 * TICKS; i++) w.step();
    expect(w.state.trundlers.some(t => t.owner === 0 && w.homeOf(t.cell) === 1)).toBe(false);
  });
  it('count their timber together when every hall falls at once', () => {
    const w = four();
    [100, 100, 150, 0].forEach((n, i) => { w.state.players[i].stats.hauled = n; w.state.players[i].hall = 0; });
    w.step();
    expect(w.state.winner).toBe(0);
  });
  it('are only partners if they say so', () => {
    const w = World.create({ seed: 1, players: [{ company: 'tallow', team: 1 }, { company: 'tallow' }] });
    expect(w.hostile(0, 1)).toBe(true);
  });
});

describe('a four-way war', () => {
  it('goes on when one hall falls; that town casts off its bridges and its island is open to all', () => {
    const w = four('four'), c = besideHome(w, 2), land = grassAt(w, 2);
    plank(w, 2, c);
    build(w, 2, 'longtom', land);
    burn(w, 2);
    expect(w.state.winner).toBe(-1);
    expect(w.state.tiles[c]).toBe(null);
    expect(w.state.builds[land]).toBe(null);
    expect(w.state.scrap[land]).toBe(3);
    expect(w.ours(land, 0)).toBe(true);
    expect(w.ours(grassAt(w, 1), 0)).toBe(false);
    burn(w, 1); burn(w, 3);
    expect(w.state.winner).toBe(0);
  });
  it('is played to an end by computers, never leaving orders to the dead', () => {
    const w = four('four'), captains = [0, 1, 2, 3].map(p => new Captain(p, 'steady', 4));
    for (const p of w.state.players) p.hall = HALL.hp / 5;
    w.state.tick = 14 * 60 * TICKS;
    while (w.state.winner < 0 && w.state.tick < 21 * 60 * TICKS) { for (const c of captains) for (const o of c.think(w)) w.issue(c.player, o); w.step(); }
    expect(w.state.winner).toBeGreaterThanOrEqual(0);
  }, 60_000);
});

describe('colours', () => {
  it('are never shared, whoever turns up', () => {
    for (const lineup of Object.keys(LINEUPS) as Lineup[])
      for (const company of ['ironwrights', 'tallow', 'kitehands'] as const)
        for (const n of [0, 1]) { const all = liveries(seatsFor(lineup, company, 'steady', n).map(s => ({ ...s, team: s.team! }))).map(colorOf); expect(new Set(all).size).toBe(all.length); }
    expect(new Set(liveries(Array.from({ length: 4 }, (_, team) => ({ company: 'tallow' as const, team })))).size).toBe(4);
  });
});
