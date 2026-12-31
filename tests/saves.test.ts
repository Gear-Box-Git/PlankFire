import { beforeEach, describe, expect, it } from 'vitest';
import { Captain } from '../src/ai/captain';
import * as store from '../src/game/saves';
import { ACTIONS, actionFor, bind, keyFor, untangle } from '../src/game/keys';
import { FRESH, readSettings, settings } from '../src/game/settings';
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
    box.map.set(key, text.replace(/"version":\d+/, '"version":1'));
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

describe('keys', () => {
  it('swap when one is already taken, and always leave the fixed ones alone', () => {
    settings.keys = {};
    expect(bind('axe', 'q')).toBe(true);
    expect([actionFor({ key: 'Q', code: 'KeyQ' }), actionFor({ key: 'x', code: 'KeyX' })]).toEqual(['axe', null]);
    expect(bind('torch', 'q')).toBe(true);
    expect([keyFor('torch'), keyFor('axe')]).toEqual(['q', 't']);
    for (const k of ['escape', 'space', 'arrowup', 'f11', 'shift']) expect(bind('axe', k)).toBe(false);
    settings.keys = {};
    expect(actionFor({ key: '&', code: 'Digit1' })).toBe('build1'); // a French keyboard
  });
  it('tell the number pad from the top row, whatever Num Lock says, and Shift stands in for it', () => {
    settings.keys = {};
    expect(actionFor({ key: '5', code: 'Numpad5' })).toBe('span5');
    expect(actionFor({ key: 'End', code: 'Numpad1' })).toBe('span1');
    expect(actionFor({ key: '(', code: 'Digit9', shiftKey: true })).toBe('span9');
    expect(actionFor({ key: '2', code: 'Digit2' })).toBe('build2');
  });
  it('kept from an earlier version never leave two actions on one key', () => {
    settings.keys = { span1: '4', build1: '1', axe: '4', build2: 'x' };
    untangle();
    const all = (Object.keys(ACTIONS) as (keyof typeof ACTIONS)[]).map(keyFor);
    expect(new Set(all).size).toBe(all.length);
    settings.keys = {};
  });
});

describe('settings', () => {
  it('put anything missing or odd back to its usual value', () => {
    expect(readSettings('{"volume":0.1,"pixel":"big","junk":1,"keys":{"axe":7,"torch":"q"}}')).toEqual({ ...FRESH, volume: 0.1, keys: { torch: 'q' } });
    for (const bad of [null, '', 'null', '[', '7']) expect(readSettings(bad)).toEqual(FRESH);
  });
});
