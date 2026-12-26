import type { CompanyId } from '../sim/rules';
import type { Player } from './instruments';
import { TUNES, chord, read, type Sung, type Tune, type TuneId } from './tunes';

/** One thing for one player to do. Times are in eighths from the start of the bar. */
export interface Note { who: Player; midi: number; at: number; len: number; gain: number; pan: number }

export type Mood = 'title' | 'camp' | 'battle' | 'final' | 'win' | 'lose' | 'quiet';

/** Heat from 0 to 1 at which each part of the band joins in. */
export const JOINS = { fiddle: 0.12, bass: 0.3, spoons: 0.3, second: 0.52, snare: 0.52, war: 0.68, octave: 0.8 };

const cache = new Map<Tune, { melody: Sung[][]; chords: number[][] }[]>();
export function parts(t: Tune) {
  let p = cache.get(t);
  if (!p) cache.set(t, (p = t.parts.map(x => ({ melody: read(x.melody, t), chords: x.chords.split(' ').map(chord) }))));
  return p;
}
export const length = (t: Tune) => t.form.reduce((n, p) => n + parts(t)[p].melody.length, 0);

/** The nearest note of a chord at or above `low`. */
const above = (pc: number, low: number) => low + ((((pc - low) % 12) + 12) % 12);

type Pattern = readonly number[];
const REEL = { frame: [1, 0, 0, 0.5, 0, 0, 0.65, 0], rim: [0, 0, 0.45, 0, 0.5, 0, 0, 0.4], tom: [0, 0, 0, 0.7, 0, 0.35, 0.8, 0.45], snare: [0, 0.25, 0.7, 0.2, 0.1, 0.25, 0.75, 0.35] };
const JIG = { frame: [1, 0, 0.35, 0.65, 0, 0.35], rim: [0, 0.3, 0, 0, 0.3, 0.5], tom: [0.5, 0, 0.35, 0.7, 0, 0.6], snare: [0.35, 0.2, 0.3, 0.7, 0.2, 0.35] };
const SLOW = { frame: [0.6, 0, 0, 0, 0.25, 0], rim: [0, 0, 0, 0, 0, 0], tom: [0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 0, 0] };

/**
 * What the whole band plays in one bar. `bar` counts from the start of the tune, and past the end of it
 * the band just keeps time. `pass` is how many times the tune has been round.
 */
export function arrange(t: Tune, bar: number, pass: number, heat: number): Note[] {
  const out: Note[] = [], p = parts(t);
  const slow = t.bar === 6 && t.beat === 2, jig = t.beat === 3;
  const beat: typeof REEL = slow ? SLOW : jig ? JIG : REEL;
  let part = 0, at = bar;
  const vamp = bar >= length(t);
  if (vamp) at = 0;
  else while (at >= p[t.form[part]].melody.length) at -= p[t.form[part++]].melody.length;
  const score = p[t.form[vamp ? 0 : part]], ch = score.chords[at], last = at === score.melody.length - 1;
  const swing = (n: number) => (jig || slow || n % 2 === 0 ? n : n + 0.07);
  // A few players alone play up, so that the quiet is quiet and not missing.
  const lift = slow ? 1.7 : t.lead === 'cittern' ? 1.9 : (1 + 0.9 * (1 - heat) ** 6) * (0.8 + 0.4 * heat);
  const put = (who: Player, midi: number, when: number, len: number, gain: number, pan = 0) => out.push({ who, midi, at: when, len, gain: gain * lift, pan });
  const hit = (who: Player, pattern: Pattern, gain: number, pan = 0) => pattern.forEach((g, i) => { if (g) put(who, 0, swing(i), 1, g * gain, pan); });

  // Drums first: they are always there, and most of what grows.
  hit('frame', beat.frame, slow ? 0.35 : 0.5 + heat * 0.25, -0.1);
  if (heat > 0.06) hit('rim', beat.rim, 0.36 + heat * 0.3, 0.15);
  if (!slow) {
    if (heat > JOINS.spoons) for (let i = 0; i < t.bar; i++) put('shaker', 0, swing(i), 1, (i % t.beat === 0 ? 0.1 : 0.2) + heat * 0.06, 0.4);
    if (heat > JOINS.bass) hit('tom', beat.tom, 0.2 + heat * 0.32, -0.3);
    if (heat > JOINS.snare) hit('snare', beat.snare, 0.24 + heat * 0.4, 0.2);
    if (heat > JOINS.war) { put('war', 0, 0, 1, 0.55 + heat * 0.35); if (heat > JOINS.octave) put('war', 0, t.bar / 2 + (jig ? 0 : 2), 1, 0.5, 0); }
    if (last && heat > JOINS.snare) put('roll', 0, t.bar - 1.05 / t.step, 1, 0.34 + heat * 0.36, 0.2);
    if (t.mark && heat > JOINS.fiddle) {
      const g = 0.16 + heat * 0.24;
      if (t.mark === 'anvil') { put('anvil', 0, 2, 1, g * 0.7, 0.45); put('anvil', 0, 6, 1, g, 0.45); }
      else if (t.mark === 'spoons') for (const i of [0, 2, 3, 4, 5]) put('spoons', 0, i, 1, g * (i % 3 ? 0.6 : 1), 0.45);
      else for (const i of [0, 3, 6]) put(t.mark, 0, i, 1, g * 0.9, 0.35);
    }
  }

  // Then what the tune stands on.
  put('drone', t.drone, 0, t.bar + 0.4, slow ? 0.16 : 0.13 - heat * 0.04, -0.2);
  const strings = [above(ch[0], 50), above(ch[1], 54), above(ch[2], 58), above(ch[0], 62)];
  const strum = (i: number, gain: number, len: number) => strings.forEach((m, k) => put('cittern', m, i + k * 0.05, len, gain * (1 - k * 0.12), 0.3));
  if (slow) [0, 1, 2, 3, 2, 1].forEach((k, i) => put('cittern', strings[k], i, 3, i ? 0.17 : 0.24, 0.3));
  else if (heat < JOINS.fiddle || t.lead === 'cittern') {
    const roll = jig ? [0, 2, 3, 1, 2, 3] : [0, -1, 2, 1, 3, -1, 2, 1];
    roll.forEach((k, i) => { if (k >= 0) put('cittern', strings[k], swing(i), 2, i ? 0.15 : 0.22, 0.3); });
  } else for (let i = 0; i < t.bar; i += t.beat) { strum(i, 0.12, 0.8); strum(swing(i + t.beat - 1), 0.17 + heat * 0.05, 0.9); }
  if (heat > JOINS.bass || slow) {
    const root = above(ch[0], 38), fifth = above(ch[2], 38);
    if (slow) put('bass', root, 0, t.bar * 0.9, 0.35);
    else { put('bass', root, 0, t.bar / 2 - 0.6, 0.42 + heat * 0.12); put('bass', heat > JOINS.second ? fifth : root, t.bar / 2, t.bar / 2 - 0.6, 0.36 + heat * 0.1); }
  }

  // And the tune.
  if (vamp) return out;
  // While it is quiet a lone cittern picks it out, and rests every other time round.
  const lead = heat < JOINS.fiddle ? 'cittern' : t.lead;
  if (heat < JOINS.fiddle && (pass + part) % 2 === 0) return out;
  const loud = lead === 'cittern' ? 0.4 : lead === 'whistle' ? 0.2 : 0.32 + heat * 0.08;
  for (const n of score.melody[at]) {
    const accent = n.at % t.beat === 0 ? 1 : 0.82, len = n.len * (n.len === 1 ? 0.86 : 0.93);
    let start = swing(n.at), held = len;
    // The second time through a part, some notes are nipped by the one above.
    const again = part % 2 === 1 || pass > 0;
    if (again && !slow && lead !== 'cittern' && n.len >= 2 && (n.at + at * 3 + part) % 4 === 0) {
      put(lead, higher(t, n.midi), start, 0.2, loud * 0.7, -0.15);
      start += 0.2; held -= 0.2;
    }
    put(lead, n.midi, start, held, loud * accent, -0.15);
    // The second fiddle keeps to the chord, just under the tune.
    if (heat > JOINS.second || (slow && part % 2 === 1)) {
      const under = [3, 4, 5, 6, 7, 8, 9].map(d => n.midi - d).find(m => m >= 55 && ch.includes(m % 12));
      if (under && (n.len > 1 || n.at % 2 === 0)) put('viol', under, start, held, 0.2 + heat * 0.05, 0.35);
    }
    if (heat > JOINS.octave && n.len >= 1 && n.midi + 12 <= 93) put(t.lead === 'whistle' ? 'fiddle' : 'whistle', n.midi + (t.lead === 'whistle' ? 0 : 12), start, held, t.lead === 'whistle' ? 0.26 : 0.13, 0.05);
  }
  return out;
}

/** The next note up in the key. */
function higher(t: Tune, midi: number): number {
  const scale = [['C', 0], ['D', 2], ['E', 4], ['F', 5], ['G', 7], ['A', 9], ['B', 11]].map(([l, s]) => ((s as number) + (t.key[l as string] ?? 0) + 12) % 12);
  let m = midi + 1;
  while (!scale.includes(m % 12)) m++;
  return m;
}

/** Every note a tune can call for, so that they can be made before it starts. */
const wanted = new Map<Tune, [Player, number][]>();
export function needs(t: Tune): [Player, number][] {
  const known = wanted.get(t);
  if (known) return known;
  const seen = new Map<string, [Player, number]>();
  for (const heat of [0, 0.2, 0.4, 0.6, 0.75, 1])
    for (const pass of [0, 1]) for (let b = 0; b <= length(t); b++)
      for (const n of arrange(t, b, pass, heat)) seen.set(`${n.who} ${n.midi}`, [n.who, n.midi]);
  const all = [...seen.values()];
  wanted.set(t, all);
  return all;
}

/** Decides what is played next. Knows nothing of sound cards. */
export class Bandleader {
  private list: TuneId[] = ['air'];
  private turn = 0;
  private bar = 0;
  private pass = 0;
  private done = false;
  mood: Mood = 'quiet';
  dry = false;

  /** `companies` are those fighting, the listener's own first. */
  set(mood: Mood, companies: CompanyId[] = []) {
    this.mood = mood;
    this.turn = this.bar = this.pass = 0;
    this.done = mood === 'quiet';
    this.dry = false;
    const own = [...new Set(companies)];
    this.list = mood === 'title' ? ['air'] : mood === 'camp' ? ['camp'] : mood === 'win' ? ['win'] : mood === 'lose' ? ['lose']
      : mood === 'final' ? ['ironwrights', 'tallow', 'kitehands', 'drywind'] : [own[0] ?? 'crossing', 'crossing', ...own.slice(1)];
  }

  /** From here on the wind's own tune comes round every other time, starting now. */
  wind() {
    if (this.dry || (this.mood !== 'battle' && this.mood !== 'final')) return;
    this.dry = true;
    this.list = ['drywind', ...this.list.filter(t => t !== 'drywind').flatMap(t => [t, 'drywind'] as TuneId[]).slice(0, -1)];
    this.turn = this.bar = this.pass = 0;
  }

  get id(): TuneId { return this.list[this.turn % this.list.length]; }
  get tune(): Tune { return TUNES[this.id]; }
  get over() { return this.done; }
  /** Tunes that may be wanted, soonest first. */
  get programme(): TuneId[] { return [...new Set(this.list.map((_, i) => this.list[(this.turn + i) % this.list.length]))]; }

  /** The next bar, or null when there is no more to play. */
  next(guns: number): { notes: Note[]; bar: number; step: number } | null {
    if (this.done) return null;
    const t = this.tune, battle = this.mood === 'battle' || this.mood === 'final';
    const floor = this.mood === 'final' ? 0.55 : this.dry ? 0.35 : 0;
    const heat = battle ? Math.max(floor, Math.min(1, guns)) : this.mood === 'win' ? 0.9 : 0.25;
    const notes = arrange(t, this.bar, this.pass, heat);
    this.bar++;
    // Between times round, a few bars of drums let the ear rest: longer when little is happening.
    const rest = this.mood === 'win' || this.mood === 'lose' ? 0 : heat > 0.5 ? 0 : battle ? 4 : 2;
    if (this.bar >= length(t) + rest) {
      this.bar = 0;
      this.pass++;
      if (this.mood === 'win' || this.mood === 'lose') this.done = true;
      else if (this.pass >= 2) { this.pass = 0; this.turn++; }
    }
    return { notes, bar: t.bar, step: t.step * (this.dry && this.id !== 'drywind' ? 0.93 : 1) };
  }
}
