import { describe, expect, it } from 'vitest';
import { Captain } from '../src/ai/captain';
import { MISSIONS, planFor } from '../src/campaign/missions';
import { Story } from '../src/campaign/story';
import type { Command } from '../src/sim/state';
import { World, type Setup } from '../src/sim/world';
import { toward } from '../tools/route';

const LEVELS = ['gentle', 'steady', 'fierce'] as const;

function open(id: string, seed = 7) {
  const m = MISSIONS.find(q => q.id === id)!, plan = planFor(m, 'steady', seed);
  const w = World.create({ seed, players: plan.seats, map: plan.map, twist: plan.twist });
  const story = new Story(m, w, 0, 'steady');
  const caps = plan.seats.flatMap((s, i) => (s.level ? [new Captain(i, s.level, seed)] : []));
  const run = (secs: number, orders: () => Command | null = () => null) => {
    for (let i = 0; i < secs * 20 && w.state.winner < 0; i++) {
      for (const c of caps) for (const cmd of c.think(w)) w.issue(c.player, cmd);
      const cmd = orders();
      if (cmd) w.issue(0, cmd);
      w.step();
      story.step(w.drain());
    }
  };
  /** Lay bridges toward wherever the guide points. */
  const follow = () => {
    const at = story.current?.point?.(story.stage)?.cell;
    return at === undefined || w.state.tick % 40 ? null : toward(w, 0, at);
  };
  return { w, story, run, follow };
}

const duel = (extra: Partial<Setup['players'][number]> = {}, twist: Setup['twist'] = {}) =>
  World.create({ seed: 3, players: [{ company: 'ironwrights', ...extra }, { company: 'tallow' }], twist });

describe('rules a mission may change', () => {
  it('deals only the pieces allowed, and swaps them too', () => {
    const w = duel({ timber: 99, limits: { pieces: { straight: 0, elbow: 0, fork: 0, deck: 0, draw: 0 } } });
    expect(w.state.players[0].hand.map(h => h.piece)).toEqual(['iron', 'iron', 'iron']);
    expect(w.issue(0, { do: 'discard', slot: 0 })).toBe(true);
    expect(w.state.players[0].hand[0].piece).toBe('iron');
  });
  it('allows only the builds given', () => {
    const w = duel({ limits: { builds: ['pump'] } }), cell = w.state.tiles.findIndex((_, c) => !w.whyNotSite(0, 'pump', c));
    expect(w.issue(0, { do: 'build', type: 'swivel', cell, dir: 0 })).toBe(false);
    expect(w.issue(0, { do: 'build', type: 'pump', cell, dir: 0 })).toBe(true);
  });
  it('can stop the hall giving timber', () => {
    const w = duel({ timber: 5, limits: { trickle: 0 } });
    for (let i = 0; i < 400; i++) w.step();
    expect(w.state.players[0].timber).toBe(5);
    expect(w.state.players[1].timber).toBeGreaterThan(12);
  });
  it('can bring the dry wind at once', () => {
    expect(duel().dry).toBe(false);
    expect(duel({}, { dryAt: 0 }).dry).toBe(true);
  });
  it('lets a single bridge go on only from its end', () => {
    const w = duel({ timber: 50, limits: { chain: true } });
    const lay = (chain: boolean) => {
      w.state.players[0].limits.chain = chain;
      let n = 0;
      for (let c = 0; c < w.state.tiles.length; c++) if (w.canLay(0, 'straight', 0, c)) n++;
      return n;
    };
    const first = toward(w, 0, w.state.map.halls[1].door)!;
    w.issue(0, first);
    for (let i = 0; i < 120; i++) w.step();
    expect(lay(true)).toBeGreaterThan(0);
    expect(lay(true)).toBeLessThan(lay(false));
  });
});

describe('a single bridge cut in the middle', () => {
  it('goes on from the cut', () => {
    const w = duel({ timber: 50, limits: { chain: true, pieces: { elbow: 0, fork: 0, deck: 0, draw: 0, iron: 0 } } });
    const to = w.state.map.halls[1].door;
    for (let k = 0; k < 3; k++) { w.issue(0, toward(w, 0, to)!); for (let i = 0; i < 120; i++) w.step(); }
    const ours = Object.values(w.state.pieces).filter(p => p.owner === 0);
    expect(ours.length).toBe(3);
    w.dropTile(ours[1].cells[1]);
    w.step();
    expect(w.canLay(0, 'straight', 0, ours[1].cells[1]) ?? w.canLay(0, 'straight', 1, ours[1].cells[1]) ?? w.canLay(0, 'straight', 2, ours[1].cells[1]) ?? w.canLay(0, 'straight', 3, ours[1].cells[1])).toBeTruthy();
  });
});

describe('every mission', () => {
  it('has its own name and is complete', () => {
    expect(new Set(MISSIONS.map(m => m.id)).size).toBe(MISSIONS.length);
    for (const m of MISSIONS) {
      expect(m.brief.length && m.won.length && m.lost.length && m.goals.length).toBeTruthy();
      expect(new Set(m.goals.map(g => g.id)).size).toBe(m.goals.length);
    }
  });
  it.each(MISSIONS.map(m => m.id))('%s: begins undecided, on solid ground, at every level', id => {
    const m = MISSIONS.find(q => q.id === id)!;
    for (const level of LEVELS) {
      const plan = planFor(m, level);
      expect(JSON.parse(JSON.stringify(plan))).toEqual(plan); // it is stored with a saved battle
      const w = World.create({ seed: 7, players: plan.seats, map: plan.map, twist: plan.twist }), story = new Story(m, w, 0, level);
      for (const b of w.state.builds) if (b) {
        expect(w.state.map.ground[b.cell] >= 0 || w.state.tiles[b.cell], `a ${b.type} hangs in the sky`).toBeTruthy();
        expect(w.state.map.solid.includes(b.cell), `a ${b.type} stands in a wall`).toBe(false);
        if (b.type !== 'magazine') expect(b.supplied, `a ${b.type} has no supply`).toBe(true);
      }
      for (let i = 0; i < 200; i++) { w.step(); story.step(w.drain()); }
      expect(w.state.winner).toBe(-1);
      expect(story.memory.goals).toEqual({});
    }
  });
  it.each(MISSIONS.map(m => m.id))('%s: every scripted event finds the place it needs', id => {
    for (const b of MISSIONS.find(m => m.id === id)!.beats ?? []) {
      const { story, w, run } = open(id);
      run(1);
      expect(() => b.run?.(story.stage), b.id).not.toThrow();
      w.refresh();
      for (const o of w.state.builds) expect(!o || o.type === 'magazine' || o.supplied, `${b.id} plants a gun with no supply`).toBe(true);
    }
  });
  it.each(MISSIONS.map(m => m.id))('%s: goes on the same after being saved and loaded', id => {
    const a = open(id);
    a.run(20, a.follow);
    const w = new World(JSON.parse(JSON.stringify(a.w.state)));
    const story = new Story(a.story.mission, w, 0, 'steady', JSON.parse(JSON.stringify(a.story.memory)));
    for (let i = 0; i < 400; i++) { a.w.step(); a.story.step(a.w.drain()); w.step(); story.step(w.drain()); }
    expect(story.memory).toEqual(a.story.memory);
    expect(w.state).toEqual(a.w.state);
  });
});

describe('First Planks', () => {
  it('can be won by doing what the lessons say', () => {
    const { w, story, run, follow } = open('first-planks');
    run(120, () => (story.memory.goals.toward ? null : follow()));
    expect(Object.keys(story.memory.goals)).toEqual(['span', 'reach', 'haul', 'toward']);
    // Swivels at the end of the bridge, a little nearer each time.
    const goal = w.state.map.halls[1].cells[1];
    run(600, () => {
      if (w.state.tick % 40) return null;
      if (w.state.players[0].timber >= 3) {
        const spots = w.state.tiles.flatMap((t, c) => (t?.owner === 0 && !w.whyNotBuild(0, 'swivel', c) ? [c] : []));
        const best = spots.sort((a, b) => w.dist(a, goal) - w.dist(b, goal))[0];
        if (best !== undefined) return { do: 'build', type: 'swivel', cell: best, dir: 0 };
      }
      return w.state.players[0].timber > 5 ? toward(w, 0, goal) : null;
    });
    expect(w.state.winner).toBe(0);
  });
});

describe('Powder Row', () => {
  it('goes up from one Long Tom in the right place', () => {
    const { w, run } = open('powder-row');
    const spot = 22 * w.size + 17;
    run(60, () => {
      if (w.state.tick % 10) return null;
      if (!w.whyNotBuild(0, 'longtom', spot)) return { do: 'build', type: 'longtom', cell: spot, dir: 3 };
      return w.supply[0][spot] ? null : toward(w, 0, spot);
    });
    run(90);
    expect(w.state.winner).toBe(0);
  });
});

describe('Powder Row, when the timber runs out', () => {
  it('waits for timber on its way home, and is lost once nothing more can happen', () => {
    const { w, story, run } = open('powder-row');
    const me = w.state.players[0], land = w.state.map.ground.findIndex((g, c) => g === 0 && !w.whyNotSite(0, 'longtom', c));
    w.issue(0, { do: 'build', type: 'longtom', cell: land, dir: 2 });
    me.timber = 1;
    run(8);
    w.issue(0, { do: 'axe', cell: land });
    run(2);
    expect(w.state.winner).toBe(-1);
    run(40);
    expect(me.timber).toBe(4);
    expect(w.state.winner).toBe(-1);
    w.issue(0, { do: 'build', type: 'pump', cell: land, dir: 0 });
    me.timber = 0;
    run(30);
    expect(story.memory.lost).toMatch('timber is spent');
  });
});

describe('Burning Behind', () => {
  it('is won by hurrying and lost by standing still', () => {
    const quick = open('burning-behind');
    quick.run(300, quick.follow);
    expect(quick.w.state.winner).toBe(0);
    const slow = open('burning-behind');
    slow.run(300);
    expect(slow.w.state.winner).toBe(1);
    expect(slow.story.memory.lost).toBe('The fire caught up.');
  });
});

describe('the last two acts', () => {
  const quiet = (id: string) => {
    // The script alone, with nobody thinking.
    const m = MISSIONS.find(q => q.id === id)!, plan = planFor(m, 'steady');
    const w = World.create({ seed: 7, players: plan.seats, map: plan.map, twist: plan.twist }), story = new Story(m, w, 0, 'steady');
    const run = (secs: number) => { for (let i = 0; i < secs * 20 && w.state.winner < 0; i++) { w.step(); story.step(w.drain()); } };
    return { w, story, s: story.stage, run };
  };
  it('a kite from the bare island blows up the Magazine', () => {
    const { w, story, s, run } = quiet('strings');
    s.bridge(0, [[8, 26], [9, 26], [9, 20]]);
    s.plant(0, 'kite', 6, 24);
    run(5);
    expect(story.current?.id).toBe('post'); // from home it reaches nothing, so it does not count
    s.plant(0, 'kite', 9, 20);
    let cut = 0;
    for (let i = 0; i < 90 && story.memory.goals.store === undefined; i++) { run(1); if (w.state.kites.some(k => k.phase === 'sewing')) cut++; }
    expect([story.memory.goals.store !== undefined, cut]).toEqual([true, 0]);
    expect(w.state.players[0].hall).toBe(100);
  });
  it('the race is lost if they get there first', () => {
    const { w, story, run } = quiet('the-long-haul');
    w.state.players[1].stats.hauled = 120;
    run(1);
    expect([w.state.winner === 0, story.memory.lost]).toEqual([false, 'The Tallow Company got there first.']);
  });
  it('Ottoline warns, then turns, and only the Tallow hall must fall', () => {
    const { w, run } = quiet('turncoat');
    run(239);
    expect(w.hostile(0, 2)).toBe(false);
    run(20);
    expect(w.hostile(0, 2)).toBe(false);
    run(10);
    expect([w.hostile(0, 2), w.hostile(1, 2)]).toEqual([true, false]);
    w.hurtHall(1, 999);
    run(1);
    expect([w.state.winner, w.state.players[2].alive]).toEqual([0, true]);
  });
  it("Poor Man's War counts her broken guns, not walls or pumps", () => {
    const { w, story, s, run } = quiet('poor-mans-war');
    for (let i = 0; i < 25; i++) {
      for (const type of ['swivel', 'pump'] as const) { s.plant(1, type, 16, 16); w.events.push({ e: 'destroyed', cell: 0, type, owner: 1 }); w.state.builds[s.cell(16, 16)] = null; }
      if (i === 23) { run(0.1); expect(story.memory.n.broken).toBe(24); }
    }
    expect(w.state.winner).toBe(-1);
    run(0.1);
    expect(w.state.winner).toBe(0);
  });
  it('Turncoat is lost with your own hall, before she turns or after', () => {
    const { w, run } = quiet('turncoat');
    w.hurtHall(0, 999);
    run(1);
    expect([w.state.winner, w.state.players[2].alive]).toEqual([1, true]);
  });
  it('burning every hall ticks the goals and gives the flagship her wings', () => {
    const { w, story, run } = quiet('the-flagship');
    for (const p of [1, 2, 3]) w.hurtHall(p, 999);
    run(1);
    expect([w.state.winner, w.state.map.ship?.wings, story.memory.goals.refit !== undefined]).toEqual([0, 2, true]);
  });
  it('the middle is held with a gun and a bridge, and not while a rival gun is there', () => {
    const { w, story, s, run } = quiet('the-middle-wrecks');
    s.bridge(0, [[8, 30], [18, 30], [18, 22]], true);
    s.plant(0, 'swivel', 18, 20);
    run(10);
    expect(story.memory.n.mine).toBeGreaterThan(7);
    s.plant(1, 'palisade', 20, 16);
    s.plant(1, 'longtom', 20, 15, 3);
    const had = story.memory.n.mine;
    run(1);
    expect(story.memory.n.mine - had).toBeLessThanOrEqual(1);
    w.state.builds.forEach((b, c) => { if (b?.owner === 1) w.state.builds[c] = null; });
    run(160);
    expect(w.state.winner).toBe(0);
  });
  it('lightning strikes both sides', () => {
    const { w, s } = quiet('the-middle-wrecks');
    s.bridge(0, [[9, 31], [13, 31]]);
    s.bridge(1, [[27, 5], [23, 5]]);
    const m = MISSIONS.find(q => q.id === 'the-middle-wrecks')!, bolt = m.beats!.find(b => b.id === 'bolt')!, before = w.drain().length;
    bolt.run!(s); bolt.run!(s);
    const hit = w.drain().filter(e => e.e === 'bolt').map(e => (e.e === 'bolt' ? w.state.tiles[e.cell]!.owner : -1));
    expect([before >= 0, hit.sort()]).toEqual([true, [0, 1]]);
  });
  it('the flagship gains her wings and wins the campaign', () => {
    const { w, run } = quiet('the-flagship');
    expect(w.state.map.ship?.wings).toBe(0);
    w.state.players[0].stats.hauled = 90;
    run(0.1);
    expect(w.state.map.ship?.wings).toBe(1);
    w.state.players[0].stats.hauled = 160;
    run(0.1);
    expect([w.state.map.ship?.wings, w.state.winner]).toEqual([2, 0]);
  });
});
