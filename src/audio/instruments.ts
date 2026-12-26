import { blank, body, decay, filter, finish, mix, noise, rand, RATE, saw, shape, strike, tone, type Samples } from './dsp';

/** The band. Pitched players are made one long note at a time and cut to length when played. */
export type Pitched = 'fiddle' | 'viol' | 'cittern' | 'bass' | 'whistle' | 'drone';
export type Struck = 'frame' | 'rim' | 'war' | 'tom' | 'snare' | 'roll' | 'spoons' | 'shaker' | 'anvil';
export type Player = Pitched | Struck;

export const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** How long each player goes on ringing once its note is over. */
export const RELEASE: Record<Player, number> = {
  fiddle: 0.07, viol: 0.1, cittern: 0.25, bass: 0.16, whistle: 0.05, drone: 0.5,
  frame: 0, rim: 0, war: 0, tom: 0, snare: 0, roll: 0, spoons: 0, shaker: 0, anvil: 0,
};
export const isStruck = (p: Player): p is Struck => RELEASE[p] === 0;

function bowed(f: number, secs: number, seed: number, bright: number, vibrato: number): Samples {
  const r = rand(seed), wob = r() * 6;
  // The bow bites, the pitch settles, and the vibrato only comes in on a held note.
  const pitch = (t: number) => f * (1 - 0.012 * Math.exp(-t * 38)) * (1 + vibrato * Math.min(1, Math.max(0, t - 0.16) / 0.3) * Math.sin(2 * Math.PI * 5.4 * t + wob)) * (1 + 0.0012 * Math.sin(t * 17 + wob));
  const b = saw(secs, pitch);
  mix(b, saw(secs, t => pitch(t) * 1.0012, 0.4), 0, 0.35);
  mix(b, filter(noise(secs, r), 'band', 2600, 0.8), 0, 0.09);
  filter(b, 'low', t => Math.min(9000, f * bright * (0.55 + 0.75 * Math.exp(-t * 14) + 0.25 * Math.min(1, t / 0.4))), 0.6);
  body(b, [[285, 5, 0.9], [460, 6, 1.1], [710, 5, 0.5], [1150, 4, 0.35], [2700, 2.4, 0.7]]);
  filter(b, 'high', Math.min(180, f * 0.6));
  return shape(b, t => Math.min(1, t / 0.035) ** 0.8 * (0.72 + 0.28 * Math.exp(-t * 5)) * (1 + 0.05 * Math.sin(t * 34 + wob) * Math.min(1, t)));
}

/** A plucked string: a burst of noise going round a loop that dulls it a little each time. */
function plucked(f: number, secs: number, seed: number, dull: number, hold: number): Samples {
  const r = rand(seed), b = blank(secs), period = RATE / f - 0.5, n = Math.floor(period), frac = period - n;
  const line = new Float32Array(n + 1);
  let low = 0;
  for (let i = 0; i < line.length; i++) { low += (r() * 2 - 1 - low) * dull; line[i] = low; }
  const keep = 10 ** (-3 / (hold * f));
  let at = 0, last = 0;
  for (let i = 0; i < b.length; i++) {
    const a = line[at], next = line[(at + 1) % line.length], v = a * frac + next * (1 - frac);
    b[i] = v;
    line[at] = keep * 0.5 * (v + last);
    last = v;
    at = (at + 1) % line.length;
  }
  return b;
}

function pitched(p: Pitched, midi: number): Samples {
  const f = hertz(midi);
  switch (p) {
    case 'fiddle': return bowed(f, 2.4, midi, 9, 0.0065);
    case 'viol': return bowed(f, 2.6, midi + 200, 7, 0.004);
    case 'drone': { const b = bowed(f, 4.6, midi + 400, 6, 0.001); mix(b, bowed(f * 1.4983, 4.6, midi + 500, 6, 0.001), 0, 0.6); return shape(b, t => Math.min(1, t / 0.5)); }
    case 'cittern': {
      // Two strings to a course, never quite in tune.
      const b = plucked(f, 1.8, midi, 0.75, 1.9);
      mix(b, plucked(f * 1.0025, 1.8, midi + 77, 0.75, 1.7), 0.004, 0.8);
      body(b, [[210, 3, 0.5], [420, 3, 0.5], [1900, 2, 0.5]]);
      return filter(b, 'high', 110);
    }
    case 'bass': { const b = plucked(f, 1.6, midi, 0.3, 2.2); mix(b, shape(tone(1.6, () => f), decay(0.006, 1.3)), 0, 0.35); return filter(body(b, [[95, 2, 0.6]]), 'low', 1300); }
    case 'whistle': {
      const r = rand(midi), pitch = (t: number) => f * (1 - 0.02 * Math.exp(-t * 45)) * (1 + 0.004 * Math.min(1, Math.max(0, t - 0.2) / 0.3) * Math.sin(t * 33));
      const b = tone(2, pitch);
      mix(b, tone(2, t => pitch(t) * 2), 0, 0.22);
      mix(b, tone(2, t => pitch(t) * 3), 0, 0.07);
      mix(b, filter(noise(2, r), 'band', Math.min(9000, f * 2), 2), 0, 0.12);
      mix(b, shape(filter(noise(0.05, r), 'band', 3800, 1), decay(0.004, 0.045)), 0, 0.5);
      return shape(b, t => Math.min(1, t / 0.022) * (0.85 + 0.15 * Math.exp(-t * 7)));
    }
  }
}

function skin(secs: number, f: number, bend: number, fall: number, slap: number, seed: number): Samples {
  const b = shape(tone(secs, t => f * (1 + bend * Math.exp(-t * 32))), decay(0.002, fall)), r = rand(seed);
  strike(b, 0, [[f * 1.59, fall * 0.5, 0.35], [f * 2.14, fall * 0.35, 0.25], [f * 2.65, fall * 0.25, 0.18]]);
  mix(b, shape(filter(noise(0.08, r), 'band', 1300, 0.7), decay(0.001, 0.06)), 0, slap);
  return b;
}

function struck(p: Struck): Samples {
  const r = rand(p.length * 31 + p.charCodeAt(0));
  switch (p) {
    case 'frame': return skin(0.55, 82, 0.5, 0.42, 0.5, 3);
    case 'rim': return skin(0.25, 176, 0.25, 0.15, 1.1, 4);
    case 'war': return skin(1.3, 54, 0.75, 1, 0.7, 5);
    case 'tom': return skin(0.6, 104, 0.45, 0.45, 0.6, 6);
    case 'snare': { const b = skin(0.26, 205, 0.2, 0.12, 0.6, 7); mix(b, shape(filter(noise(0.26, r), 'high', 1700), decay(0.001, 0.17)), 0, 0.75); return b; }
    case 'roll': { const b = blank(1.05), one = struck('snare'); for (let i = 0; i < 16; i++) mix(b, one, i * 0.05 + r() * 0.006, 0.2 + 0.8 * (i / 15) ** 1.6); return b; }
    case 'spoons': { const b = blank(0.09); strike(b, 0, [[2350, 0.045, 0.7], [3720, 0.03, 0.6], [5900, 0.02, 0.4]]); strike(b, 0.011, [[2480, 0.045, 0.6], [3900, 0.03, 0.5]]); return b; }
    case 'shaker': return shape(filter(noise(0.09, r), 'high', 5200), t => Math.sin(Math.min(1, t / 0.09) * Math.PI) ** 1.4);
    case 'anvil': { const b = blank(1.1); strike(b, 0, [[1130, 0.8, 0.6], [1710, 0.7, 0.4], [3090, 0.5, 0.45], [4600, 0.3, 0.3], [6200, 0.2, 0.25]]); return b; }
  }
}

export const makeNote = (p: Player, midi: number): Samples => finish(isStruck(p) ? struck(p) : pitched(p, midi), 0.8);
