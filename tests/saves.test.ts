import { beforeEach, describe, expect, it } from 'vitest';
import { Captain } from '../src/ai/captain';
import * as store from '../src/game/saves';
import { FRESH, readSettings } from '../src/game/settings';
import { World, fingerprint } from '../src/sim/world';

class Box implements store.Shelf {
  map = new Map<string, string>();
  room = Infinity;
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { if (v.length > this.room) throw new Error('full'); this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}
let box: Box;
beforeEach(() => { store.useShelf(box = new Box()); store.reloadProgress(); });

const run = (w: World, minds: Captain[], ticks: number) => { for (let i = 0; i < ticks; i++) { for (const c of minds) for (const cmd of c.think(w)) w.issue(c.player, cmd); w.step(); } };
function battle(id = 'a', ticks = 0) {
  const w = World.create({ seed: 7, players: [{ company: 'ironwrights' }, { company: 'tallow' }] });
  const minds = [new Captain(0, 'fierce', 7), new Captain(1, 'fierce', 7)];
  run(w, minds, ticks);
  const saved: store.SavedBattle = { id, plan: { seed: 7, seats: [{ company: 'ironwrights', level: 'fierce' }, { company: 'tallow', level: 'fierce' }] }, state: w.state, minds: minds.map(c => c.memory), look: [3, 4], zoom: 1, speed: 1 };
  return { w, minds, saved };
}

describe('saved battles', () => {
  it('go on exactly as if never put away', () => {
    const { w, minds, saved } = battle('a', 1500);
    expect(store.keep(saved, 'mine', false)).toBe('saved');
    const [s] = store.saves();
    expect(store.playable(s)).toBe(true);
    const again = new World(s.battle.state), mindsAgain = s.battle.minds.map((m, p) => new Captain(p, 'fierce', 7, m));
    run(w, minds, 800);
    run(again, mindsAgain, 800);
    expect(fingerprint(again.state)).toBe(fingerprint(w.state));
  }, 60_000);
  it('keep one autosave a battle, for the newest few battles, apart from the ones kept on purpose', () => {
    const { saved } = battle();
    store.keep(saved, 'kept', false, 1);
    ['a', 'b', 'a', 'c', 'd'].forEach((id, i) => store.keep({ ...saved, id }, id, true, 10 + i));
    expect(store.saves().map(s => s.name)).toEqual(['d', 'c', 'a', 'kept']);
    store.dropAuto('a');
    expect(store.saves().map(s => s.name)).toEqual(['d', 'c', 'kept']);
  });
  it('say so when there is no room', () => {
    const { saved } = battle();
    for (let i = 0; i < store.LIMITS.kept; i++) expect(store.keep(saved, 'x', false, i)).toBe('saved');
    expect(store.keep(saved, 'x', false, 99)).toBe('full');
    expect(store.keep(saved, 'x', true)).toBe('saved');
    box.room = 10;
    const before = store.saves().length;
    expect(store.keep({ ...saved, id: 'other' }, 'x', true)).toBe('failed');
    expect(store.saves().length).toBe(before);
    store.useShelf(null);
    expect(store.keep(saved, 'x', true)).toBe('failed');
    expect(store.saves()).toEqual([]);
  });
  it('are left alone when damaged, and refused when from another version', () => {
    const { saved } = battle();
    box.map.set('plankfire.save.bad', '{"battle":');
    box.map.set('plankfire.save.worse', 'null');
    store.keep(saved, 'fine', false, 1);
    const old = structuredClone(saved);
    delete (old.state.players[0] as Partial<typeof old.state.players[0]>).stats;
    store.keep(old, 'old', false, 2);
    expect(store.saves().map(s => [s.name, store.playable(s)])).toEqual([['old', false], ['fine', true]]);
    const [key, text] = [...box.map].find(([, v]) => v.includes('"fine"'))!;
    box.map.set(key, text.replace('"version":1', '"version":0'));
    expect(store.saves().some(store.playable)).toBe(false);
  });
});

describe('campaign progress', () => {
  it('remembers wins, the quickest time and the hardest level', () => {
    store.missionWon('m1', 900, 'steady');
    store.missionWon('m1', 1200, 'gentle');
    store.progress.flags.met = true;
    store.saveProgress();
    store.reloadProgress();
    expect(store.progress).toEqual({ missions: { m1: { wins: 2, best: 900, level: 'steady' } }, flags: { met: true } });
  });
  it('starts afresh from nonsense', () => {
    box.map.set('plankfire.progress', '{"missions":{"m1":{"wins":"lots"},"m2":null},"flags":[1]}');
    store.reloadProgress();
    expect(store.progress.missions).toEqual({});
  });
});

describe('settings', () => {
  it('put anything missing or odd back to its usual value', () => {
    expect(readSettings('{"volume":0.1,"pixel":"big","junk":1}')).toEqual({ ...FRESH, volume: 0.1 });
    for (const bad of [null, '', 'null', '[', '7']) expect(readSettings(bad)).toEqual(FRESH);
  });
});
