import type { CompanyId } from '../sim/rules';
import type { Pitched, Struck } from './instruments';

/**
 * Every tune in the game, written for it, as text.
 * Letters are notes: C is middle C, c the octave above, c' above that and C, below. ^ sharpens and _ flattens one note.
 * A number is a length in eighths, z is a rest, and | ends a bar.
 */
export interface Tune {
  name: string;
  /** Eighths in a bar, and in a beat: 8/2 is a march or reel, 6/3 a jig, 6/2 a slow air. */
  bar: number; beat: number;
  /** Seconds for an eighth. */
  step: number;
  /** Semitones added to a letter by the key. */
  key: Record<string, number>;
  /** Note under everything, as a midi number. */
  drone: number;
  lead: Pitched;
  /** The sound that marks out this company. */
  mark?: Struck;
  parts: { melody: string; chords: string }[];
  /** Order the parts are played in. */
  form: number[];
}

const D_DORIAN = {}, D_MINOR = { B: -1 }, E_PHRYGIAN = {}, D_MIXO = { F: 1 }, A_MINOR = {}, G_MAJOR = { F: 1 }, D_MAJOR = { F: 1, C: 1 };

export type TuneId = CompanyId | 'crossing' | 'drywind' | 'air' | 'camp' | 'win' | 'lose';

export const TUNES: Record<TuneId, Tune> = {
  // A heavy walk with a hammer on the back foot.
  ironwrights: {
    name: "Dame Ottoline's Walk", bar: 8, beat: 2, step: 0.292, key: D_DORIAN, drone: 50, lead: 'fiddle', mark: 'anvil', form: [0, 0, 1, 1],
    parts: [
      { melody: 'D2 A2 A2 GF | E2 C2 E2 GE | D2 A2 A2 Bc | d2 A2 F2 ED | D2 A2 A2 GF | E2 C2 E2 G2 | F2 ED E2 C2 | D6 z2', chords: 'Dm C Dm Dm Dm C Dm Dm' },
      { melody: 'd2 dc d2 ef | e2 c2 A2 c2 | d2 dc A2 GF | G2 E2 C2 E2 | F2 FG A2 AB | c2 A2 G2 E2 | F2 ED C2 E2 | D6 z2', chords: 'Dm Am Dm C F Am Dm Dm' },
    ],
  },
  // Sly and quick, on a scale with a sour second step.
  tallow: {
    name: "Tam's Kettle", bar: 8, beat: 2, step: 0.238, key: E_PHRYGIAN, drone: 52, lead: 'fiddle', mark: 'tom', form: [0, 0, 1, 1],
    parts: [
      { melody: 'E2 EF E2 G2 | A2 GF E2 D2 | E2 EF G2 AB | c2 BA B4 | E2 EF E2 G2 | A2 GF E2 D2 | G2 FE D2 F2 | E6 z2', chords: 'Em Dm Em Em Em Dm Dm Em' },
      { melody: 'e2 eB c2 BA | B2 BG A2 GF | G2 GE F2 ED | E2 GA B4 | e2 eB c2 BA | B2 BG A2 GF | G2 FE D2 F2 | E6 z2', chords: 'Am G C Em Am G Dm Em' },
    ],
  },
  // A jig with a whistle on top, all wrist.
  kitehands: {
    name: "Hob's String", bar: 6, beat: 3, step: 0.186, key: D_MIXO, drone: 50, lead: 'whistle', mark: 'spoons', form: [0, 0, 1, 1],
    parts: [
      { melody: 'DFA dAF | GBd cBA | FAd fed | ecA GEC | DFA dAF | GBd cBA | dcB AGE | D3 D2z', chords: 'D G D C D G G D' },
      { melody: 'f2d fga | gfe dcB | cBc ecA | GAB c2A | f2d fga | gfe dcB | cAG EGE | D3 D2z', chords: 'D G Am G D G C D' },
    ],
  },
  // Nobody's own: the tune of the bridge itself.
  crossing: {
    name: 'The Long Crossing', bar: 8, beat: 2, step: 0.262, key: A_MINOR, drone: 45, lead: 'fiddle', form: [0, 0, 1, 1],
    parts: [
      { melody: 'A2 AB c2 BA | G2 E2 E4 | F2 FG A2 GF | E6 E2 | A2 AB c2 d2 | e2 dc B2 G2 | A2 GE F2 G2 | A6 z2', chords: 'Am C F C Am G F Am' },
      { melody: "e2 ed c2 d2 | e2 a2 g2 e2 | f2 fe d2 c2 | d2 B2 G2 B2 | c2 cB A2 B2 | c2 d2 e2 dc | B2 AG E2 G2 | A6 z2", chords: 'Am Am Dm G Am Am Em Am' },
    ],
  },
  drywind: {
    name: 'The Dry Wind', bar: 8, beat: 2, step: 0.22, key: D_MINOR, drone: 50, lead: 'fiddle', mark: 'war', form: [0, 0, 1, 1],
    parts: [
      { melody: 'D2 FA d2 AF | G2 BG A2 FD | D2 FA d2 ef | e2 ^cA e4 | f2 ed e2 dc | d2 cB A2 GF | G2 FE F2 E^C | D6 z2', chords: 'Dm Gm Dm A Dm Bb A Dm' },
      { melody: 'dAdf edcA | BGBd cBAG | AFAc BAGF | EGFE ^C2 A,2 | dAdf edcA | BGBd cBAG | FAGF EFG^C | D6 z2', chords: 'Dm Gm F A Dm Gm A Dm' },
    ],
  },
  // For the title: the fleet that went down.
  air: {
    name: 'Air for a Wrecked Fleet', bar: 6, beat: 2, step: 0.385, key: D_DORIAN, drone: 50, lead: 'fiddle', form: [0, 1, 0, 1],
    parts: [
      { melody: 'A2 d2 e2 | f3 e d2 | c2 A2 G2 | A6 | F2 G2 A2 | d3 c A2 | G2 F2 E2 | D6', chords: 'Dm Dm F Am F Dm C Dm' },
      { melody: 'f2 f2 g2 | a3 g f2 | e2 c2 d2 | e6 | d2 c2 A2 | G3 A c2 | A2 F2 E2 | D6', chords: 'F Dm C C Dm C F Dm' },
    ],
  },
  // Between battles: Pim, with a cup of something, by the tool chest.
  camp: {
    name: "Pim's Planks", bar: 8, beat: 2, step: 0.262, key: G_MAJOR, drone: 43, lead: 'cittern', form: [0, 0, 1, 0],
    parts: [
      { melody: 'G2 B2 d2 BG | A2 c2 e2 cA | B2 d2 g2 dB | A2 AB A2 D2 | G2 B2 d2 BG | c2 e2 d2 BG | A2 BA F2 A2 | G6 z2', chords: 'G Am G D G C D G' },
      { melody: 'e2 ed e2 g2 | d2 BG B4 | c2 cB c2 e2 | d2 BA A4 | e2 ed e2 g2 | d2 BG B2 d2 | c2 BA F2 A2 | G6 z2', chords: 'C G Am D C G D G' },
    ],
  },
  win: {
    name: 'Their Roofs Are Boats Again', bar: 8, beat: 2, step: 0.2, key: D_MAJOR, drone: 50, lead: 'fiddle', form: [0],
    parts: [{ melody: 'D2 FA d2 d2 | e2 dc d2 f2 | g2 fe f2 ed | e2 c2 A2 c2 | d2 dA B2 AF | G2 FE F2 A2 | d2 fe d2 c2 | d8', chords: 'D A G A D G A D' }],
  },
  lose: {
    name: 'Sailing Away', bar: 6, beat: 2, step: 0.4, key: D_DORIAN, drone: 50, lead: 'viol', form: [0],
    parts: [{ melody: 'f3 e d2 | c3 A G2 | F2 G2 A2 | E6 | d3 c A2 | G2 F2 E2 | D6 | D6', chords: 'Dm F F C Dm C Dm Dm' }],
  },
};

export interface Sung { midi: number; at: number; len: number }

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Text to notes, bar by bar. Throws if a bar is not full, so a slip of the pen cannot reach the game. */
export function read(melody: string, tune: Pick<Tune, 'bar' | 'key' | 'name'>): Sung[][] {
  return melody.split('|').map((text, n) => {
    const notes: Sung[] = [];
    let at = 0;
    const rest = text.replace(/([_^]?)([A-Ga-gz])([,']*)(\d*)/g, (_, bend: string, letter: string, octave: string, size: string) => {
      const len = Number(size || 1), up = letter.toUpperCase();
      if (letter !== 'z') {
        let midi = 60 + STEPS[up] + (letter === up ? 0 : 12);
        midi += bend === '^' ? 1 : bend === '_' ? -1 : (tune.key[up] ?? 0);
        for (const o of octave) midi += o === ',' ? -12 : 12;
        notes.push({ midi, at, len });
      }
      at += len;
      return '';
    });
    if (rest.trim() || at !== tune.bar) throw new Error(`${tune.name}: bar ${n + 1} is ${at} long, not ${tune.bar}${rest.trim() ? `, and "${rest.trim()}" means nothing` : ''}`);
    return notes;
  });
}

/** The note names of a chord, as steps above C, root first. */
export function chord(name: string): number[] {
  const m = /^([A-G])(b?)(m?)$/.exec(name);
  if (!m) throw new Error(`No such chord: ${name}`);
  const root = (STEPS[m[1]] - (m[2] ? 1 : 0) + 12) % 12;
  return [root, (root + (m[3] ? 3 : 4)) % 12, (root + 7) % 12];
}
