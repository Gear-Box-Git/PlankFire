import { describe, expect, it } from 'vitest';
import { Bandleader, JOINS, arrange, length, needs } from '../src/audio/band';
import { RATE, type Samples } from '../src/audio/dsp';
import { EFFECTS, LOOPS, makeEffect, takes } from '../src/audio/effects';
import { hertz, makeNote, type Player } from '../src/audio/instruments';
import { Sound } from '../src/audio/sound';
import { TUNES, chord, read, type TuneId } from '../src/audio/tunes';

const ids = Object.keys(TUNES) as TuneId[];
const peak = (b: Samples) => b.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

/** How far a note is from the pitch it should have, in hundredths of a semitone. */
function cents(b: Samples, f: number): number {
  const from = Math.round(0.4 * RATE), n = Math.round(0.4 * RATE);
  const power = (hz: number) => { let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n), a = (2 * Math.PI * hz * i) / RATE; re += b[from + i] * w * Math.cos(a); im += b[from + i] * w * Math.sin(a); } return re * re + im * im; };
  let best = 0, most = -1;
  for (let c = -60; c <= 60; c += 2) { const p = power(f * 2 ** (c / 1200)); if (p > most) { most = p; best = c; } }
  return best;
}

describe('effects', () => {
  it('are all sound: finite, loud enough, never clipped, and silent at both ends', () => {
    for (const e of EFFECTS) for (let i = 0; i < takes(e); i++) {
      const b = makeEffect(e, i);
      expect(b.every(Number.isFinite), e).toBe(true);
      expect(peak(b), e).toBeCloseTo(0.9, 2);
      if (!LOOPS.includes(e)) { expect(Math.abs(b[0]), e).toBeLessThan(0.01); expect(Math.abs(b[b.length - 1]), e).toBeLessThan(0.01); }
    }
  });
  it('repeat without a click at the seam', () => {
    for (const e of LOOPS) {
      const b = makeEffect(e, 0);
      let jump = 0;
      for (let i = 1; i < b.length; i++) jump = Math.max(jump, Math.abs(b[i] - b[i - 1]));
      expect(Math.abs(b[0] - b[b.length - 1]), e).toBeLessThan(jump * 0.5);
    }
  });
  it('come out the same every time', () => expect(makeEffect('smash', 1)).toEqual(makeEffect('smash', 1)));
});

describe('players', () => {
  it('are in tune with each other', () => {
    for (const [who, notes] of [['fiddle', [62, 74, 86]], ['viol', [57, 69]], ['cittern', [50, 62, 74]], ['bass', [38, 48]], ['whistle', [74, 88]]] as [Player, number[]][])
      for (const m of notes) expect(Math.abs(cents(makeNote(who, m), hertz(m))), `${who} ${m}`).toBeLessThanOrEqual(6);
  });
});

describe('tunes', () => {
  it('fill every bar, with a chord for each', () => {
    for (const id of ids) for (const p of TUNES[id].parts) {
      const bars = read(p.melody, TUNES[id]);
      expect(p.chords.split(' ').map(chord).length, id).toBe(bars.length);
      expect(bars.length % 4, id).toBe(0);
      for (const n of bars.flat()) { expect(n.midi).toBeGreaterThanOrEqual(55); expect(n.midi).toBeLessThanOrEqual(86); }
    }
  });
  it('notice a bar that is too short', () => expect(() => read('D2 A2 | D8', { bar: 8, key: {}, name: 'x' })).toThrow(/bar 1/));
  it('put a note of the chord on most first beats', () => {
    for (const id of ids) {
      let good = 0, all = 0;
      for (const p of TUNES[id].parts) read(p.melody, TUNES[id]).forEach((bar, i) => { all++; if (chord(p.chords.split(' ')[i]).includes(bar[0].midi % 12)) good++; });
      expect(good / all, id).toBeGreaterThan(0.7);
    }
  });
});

describe('the band', () => {
  it('grows as more guns join in, and no part ever drops out for it', () => {
    for (const id of ['ironwrights', 'tallow', 'kitehands', 'crossing', 'drywind'] as TuneId[]) {
      let before = 0, count = 0, loud = 0;
      for (const heat of [0.05, 0.2, 0.4, 0.6, 0.75, 1]) {
        const notes = Array.from({ length: length(TUNES[id]) }, (_, b) => arrange(TUNES[id], b, 1, heat)).flat(), players = new Set(notes.map(n => n.who)).size;
        expect(players, `${id} at ${heat}`).toBeGreaterThanOrEqual(before);
        expect(notes.length, `${id} at ${heat}`).toBeGreaterThan(count);
        // Bowed and blown notes last; plucked and struck ones are mostly over at once.
        const holds = ['fiddle', 'viol', 'whistle', 'drone'];
        const power = notes.reduce((n, q) => n + q.gain ** 2 * (holds.includes(q.who) ? q.len : 1), 0);
        // Below this it is a plucked tune against a bowed one, which only a recording can compare: see tools/listen.ts.
        if (heat > 0.2) expect(power, `${id} at ${heat}`).toBeGreaterThan(loud);
        before = players; count = notes.length; loud = power;
      }
      expect(arrange(TUNES[id], 0, 0, JOINS.fiddle - 0.01).some(n => n.who === 'fiddle')).toBe(false);
    }
  });
  it('never calls for a note that was not made ready', () => {
    const bad: string[] = [];
    for (const id of ids) {
      const ready = new Set(needs(TUNES[id]).map(n => n.join()));
      for (let h = 0; h <= 1; h += 0.05) for (let b = 0; b < length(TUNES[id]) + 4; b++) for (const pass of [0, 1, 2])
        for (const n of arrange(TUNES[id], b, pass, h)) if (!ready.has([n.who, n.midi].join()) || n.at < 0 || n.len <= 0) bad.push(`${id} ${n.who} ${n.midi}`);
    }
    expect(bad).toEqual([]);
  });
  it('goes round the tunes, turns to the wind, and ends', () => {
    const b = new Bandleader(), heard = new Set<string>();
    b.set('battle', ['tallow', 'tallow', 'kitehands']);
    expect(b.id).toBe('tallow');
    for (let i = 0; i < 400; i++) { heard.add(b.id); b.next(0.5); }
    expect([...heard].sort()).toEqual(['crossing', 'kitehands', 'tallow']);
    b.wind();
    expect(b.id).toBe('drywind');
    heard.clear();
    for (let i = 0; i < 700; i++) { heard.add(b.id); b.next(0.5); }
    expect(heard.size).toBe(4);
    b.set('win');
    let n = 0;
    while (b.next(0)) n++;
    expect(n).toBe(length(TUNES.win));
    expect(b.next(0)).toBe(null);
  });
});

describe('without a sound card', () => {
  it('stays silent and does not fall over', () => {
    const s = new Sound();
    s.levels(); s.click(); s.alarm('hall'); s.deliver(); s.end(true);
    s.play({ e: 'dry' }); s.play({ e: 'blast', cell: 3 }, { u: 0.1, v: 0.9 });
    s.follow(true, 2); s.follow(false, 1);
    expect(s.state.running).toBe(false);
  });
});
