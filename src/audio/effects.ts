import { blank, decay, drive, filter, finish, loop, mix, noise, rand, saw, shape, strike, tone, type Rand, type Samples } from './dsp';

/**
 * Every sound effect, made from arithmetic. There are no recordings.
 * `takes` is how many different versions are made, so that a repeated sound does not stutter.
 */
interface Recipe { takes: number; level: number; make: (r: Rand) => Samples }

const near = (r: Rand, by = 0.08) => 1 + (r() * 2 - 1) * by;
const burst = (r: Rand, secs: number, from: number, to: number, fall: number, rise = 0.001) =>
  shape(filter(noise(secs, r), 'low', t => to + (from - to) * Math.exp(-t * 7 / secs)), decay(rise, fall));

/** A knock on timber: short, dull and slightly out of tune with itself. */
const wood = (out: Samples, at: number, r: Rand, pitch: number, gain: number, fall = 0.13) => {
  const p = pitch * near(r, 0.1);
  strike(out, at, [[p, fall, 0.9], [p * 2.41, fall * 0.6, 0.5], [p * 3.92, fall * 0.4, 0.35], [p * 6.3, fall * 0.22, 0.25]], gain);
  mix(out, burst(r, 0.03, 5000, 900, 0.025), at, gain * 0.5);
};
const iron = (out: Samples, at: number, r: Rand, pitch: number, gain: number, fall = 0.7) => {
  const p = pitch * near(r, 0.05);
  strike(out, at, [[p, fall, 0.6], [p * 1.51, fall * 0.8, 0.4], [p * 2.76, fall * 0.65, 0.45], [p * 4.07, fall * 0.45, 0.3], [p * 5.4, fall * 0.35, 0.3], [p * 8.1, fall * 0.2, 0.2]], gain);
  mix(out, burst(r, 0.02, 9000, 3000, 0.015), at, gain * 0.5);
};
/** Splinters: a scatter of small knocks. */
const splinters = (out: Samples, at: number, r: Rand, n: number, over: number, gain: number, pitch = 700) => {
  for (let i = 0; i < n; i++) wood(out, at + r() ** 1.6 * over, r, pitch * (0.5 + r() * 1.6), gain * (0.3 + r() * 0.7), 0.05 + r() * 0.05);
};
const crackle = (out: Samples, at: number, r: Rand, secs: number, perSec: number, gain: number) => {
  for (let i = 0; i < secs * perSec; i++) {
    const p = blank(0.012);
    strike(p, 0, [[1200 + r() * 4200, 0.004 + r() * 0.007, 1]]);
    mix(out, p, at + r() * secs, gain * (0.15 + r() ** 3));
  }
};
const cannon = (r: Rand, secs: number, low: number, crack: number, tail: number) => {
  const out = blank(secs), k = near(r);
  mix(out, burst(r, 0.12, 9000, 1500, 0.09), 0, crack);
  mix(out, shape(tone(secs * 0.7, t => low * k * (0.45 + 2.2 * Math.exp(-t * 26))), decay(0.002, secs * 0.45)), 0, 1.1);
  mix(out, burst(r, secs, 2600 * k, 130, tail), 0.006, 0.95);
  // The report rolls back off the undersides of the islands.
  mix(out, shape(filter(noise(secs * 0.7, r), 'low', 420), t => Math.sin(Math.min(1, t / 0.18) * Math.PI / 2) * Math.exp(-t * 6 / secs)), secs * 0.16, 0.42);
  return drive(out, 1.7);
};
const bell = (out: Samples, at: number, pitch: number, gain: number, fall: number) =>
  strike(out, at, [[pitch * 0.5, fall, 0.3], [pitch, fall * 0.8, 0.6], [pitch * 1.19, fall * 0.6, 0.35], [pitch * 1.5, fall * 0.45, 0.25], [pitch * 2, fall * 0.4, 0.4], [pitch * 2.74, fall * 0.25, 0.25], [pitch * 4.1, fall * 0.12, 0.2]], gain);
/** Rope and timber under strain: a stick and slip too slow to be a note. */
const creak = (r: Rand, secs: number, pitch: number) =>
  shape(filter(filter(saw(secs, t => pitch * (1 + 0.5 * Math.sin(t * 5 + r()) * Math.sin(t * 13)) * (0.8 + 0.4 * t / secs)), 'band', 640, 3), 'high', 200), t => Math.sin((Math.PI * t) / secs) ** 0.7);

const RECIPES = {
  // guns
  swivel: { takes: 4, level: 0.5, make: r => cannon(r, 0.55, 95, 1, 0.24) },
  longtom: { takes: 3, level: 0.95, make: r => cannon(r, 1.7, 52, 0.8, 0.95) },
  firepot: {
    takes: 3, level: 0.7, make: r => {
      const out = blank(1.2), k = near(r);
      mix(out, shape(tone(0.5, t => k * (62 + 95 * Math.exp(-t * 14))), decay(0.006, 0.42)), 0, 1.2);
      mix(out, shape(filter(noise(0.3, r), 'band', 210 * k, 2.5), decay(0.004, 0.25)), 0, 1.6);
      mix(out, shape(filter(noise(1.1, r), 'band', t => 900 + 1700 * t, 1.1), t => Math.min(1, t / 0.12) * Math.exp(-t * 4.5)), 0.05, 0.3);
      crackle(out, 0.08, r, 0.8, 22, 0.25);
      return drive(out, 1.3);
    },
  },
  whistle: { takes: 2, level: 0.12, make: r => { const f = 1250 * near(r); return shape(mix(tone(1, t => f * (1 - 0.52 * t * t) + 14 * Math.sin(t * 40)), filter(noise(1, r), 'band', t => f * (1 - 0.52 * t * t), 7), 0, 0.8), t => Math.sin(Math.PI * Math.min(1, t) ** 1.7) ** 1.3); } },
  // what shots do
  hit_wood: { takes: 4, level: 0.45, make: r => { const o = blank(0.45); mix(o, burst(r, 0.2, 3200, 300, 0.14), 0, 0.8); wood(o, 0, r, 210, 1.1, 0.16); splinters(o, 0.02, r, 6, 0.28, 0.35); return o; } },
  hit_gun: { takes: 3, level: 0.45, make: r => { const o = blank(0.6); mix(o, burst(r, 0.22, 4000, 300, 0.16), 0, 0.8); wood(o, 0, r, 180, 0.7); iron(o, 0.004, r, 620, 0.55, 0.4); return o; } },
  hit_wall: { takes: 3, level: 0.5, make: r => { const o = blank(0.5); wood(o, 0, r, 118, 1.3, 0.26); wood(o, 0.012, r, 165, 0.8, 0.18); mix(o, burst(r, 0.2, 1700, 200, 0.16), 0, 0.7); splinters(o, 0.03, r, 4, 0.25, 0.22); return o; } },
  hit_hall: { takes: 3, level: 0.6, make: r => { const o = blank(0.9); mix(o, burst(r, 0.7, 1800, 110, 0.5), 0, 1); wood(o, 0, r, 82, 1.4, 0.4); for (let i = 0; i < 9; i++) mix(o, burst(r, 0.05, 2400, 700, 0.04), 0.08 + r() * 0.6, 0.3 * r()); splinters(o, 0.05, r, 7, 0.5, 0.25, 420); return o; } },
  miss: { takes: 2, level: 0.12, make: r => shape(filter(noise(0.5, r), 'band', t => 1500 - 1900 * t, 1.5), t => Math.sin(Math.PI * Math.min(1, t / 0.5)) ** 2) },
  smash: { takes: 3, level: 0.65, make: r => { const o = blank(1.1); mix(o, burst(r, 0.8, 3400, 160, 0.5), 0, 1); wood(o, 0, r, 120, 1.1, 0.3); wood(o, 0.05, r, 180, 0.8, 0.2); splinters(o, 0.03, r, 18, 0.8, 0.42); return drive(o, 1.4); } },
  smash_gun: { takes: 3, level: 0.75, make: r => { const o = blank(1.6); mix(o, burst(r, 0.9, 3600, 140, 0.6), 0, 1); wood(o, 0, r, 110, 1, 0.3); splinters(o, 0.03, r, 14, 0.8, 0.38); iron(o, 0.05, r, 330, 0.7, 0.9); iron(o, 0.36, r, 390, 0.4, 0.7); iron(o, 0.58, r, 410, 0.22, 0.6); return drive(o, 1.4); } },
  blast: {
    takes: 2, level: 1.25, make: r => {
      const o = blank(3.4);
      mix(o, burst(r, 0.25, 12000, 1200, 0.2), 0, 1);
      mix(o, shape(tone(2.2, t => 27 + 70 * Math.exp(-t * 7)), decay(0.003, 1.9)), 0, 1.5);
      mix(o, burst(r, 3.3, 3000, 90, 2.3), 0.01, 1.4);
      mix(o, burst(r, 1.6, 2200, 120, 1), 0.17, 0.9);
      mix(o, shape(filter(noise(2.6, r), 'low', 260), t => Math.min(1, t / 0.3) * Math.exp(-t * 2)), 0.45, 0.8);
      splinters(o, 0.35, r, 26, 2, 0.35, 520);
      crackle(o, 0.2, r, 2.4, 16, 0.3);
      return drive(o, 1.9);
    },
  },
  // fire and water
  ignite: { takes: 3, level: 0.4, make: r => { const o = blank(1); mix(o, shape(filter(noise(1, r), 'low', t => 260 + 2400 * Math.sin(Math.min(1, t / 0.35) * Math.PI) ** 2, 1.2), t => Math.min(1, t / 0.13) * Math.exp(-t * 4.6)), 0, 1); crackle(o, 0.05, r, 0.85, 40, 0.5); return o; } },
  douse: { takes: 3, level: 0.3, make: r => { const o = blank(1.2); mix(o, shape(filter(noise(0.35, r), 'band', t => 900 + 1500 * t, 1.4), decay(0.03, 0.4)), 0, 0.8); mix(o, shape(filter(filter(noise(1.1, r), 'high', 2600), 'low', t => 9500 - 5200 * t), t => Math.min(1, t / 0.06) * Math.exp(-t * 4.2)), 0.08, 0.8); for (let i = 0; i < 7; i++) { const f = 500 + r() * 900; mix(o, shape(tone(0.05, t => f * (1 + t * 9)), decay(0.004, 0.05)), r() * 0.5, 0.2); } return o; } },
  // carpentry
  hammer: { takes: 5, level: 0.3, make: r => { const o = blank(0.42); wood(o, 0, r, 260, 0.8, 0.1); mix(o, burst(r, 0.04, 6000, 1800, 0.03), 0, 0.5); wood(o, 0.15 + r() * 0.03, r, 300, 1, 0.1); iron(o, 0.152, r, 2300, 0.1, 0.06); return o; } },
  hammer_iron: { takes: 4, level: 0.3, make: r => { const o = blank(0.9); iron(o, 0, r, 690, 0.55, 0.45); iron(o, 0.17 + r() * 0.03, r, 740, 0.9, 0.6); wood(o, 0.17, r, 150, 0.5, 0.12); return o; } },
  thud: { takes: 3, level: 0.38, make: r => { const o = blank(0.4); wood(o, 0, r, 95, 1.2, 0.22); wood(o, 0.045, r, 140, 0.7, 0.15); mix(o, burst(r, 0.1, 900, 200, 0.09), 0, 0.5); return o; } },
  fall: { takes: 4, level: 0.4, make: r => { const o = blank(1.1); mix(o, burst(r, 0.07, 5200, 900, 0.06), 0, 1); wood(o, 0, r, 190, 1, 0.16); for (let i = 1; i < 6; i++) wood(o, i * 0.12 + r() * 0.05, r, 330 - i * 32, 0.6 * 0.72 ** i, 0.12); mix(o, shape(filter(noise(0.8, r), 'band', t => 900 - 850 * t, 1.2), t => Math.sin(Math.PI * Math.min(1, t / 0.8)) ** 2), 0.2, 0.28); return o; } },
  fall_iron: { takes: 2, level: 0.45, make: r => { const o = blank(1.6); mix(o, creak(r, 0.5, 38), 0, 0.8); iron(o, 0.3, r, 210, 0.9, 1.1); iron(o, 0.52, r, 260, 0.4, 0.8); return o; } },
  winch: { takes: 2, level: 0.34, make: r => { const o = blank(1.3); for (let i = 0; i < 11; i++) { iron(o, i * 0.1 + r() * 0.012, r, 1150, 0.3, 0.05); wood(o, i * 0.1, r, 340, 0.4, 0.06); } mix(o, creak(r, 1.1, 46), 0.05, 0.9); wood(o, 1.12, r, 105, 1, 0.16); return o; } },
  axe: { takes: 3, level: 0.5, make: r => { const o = blank(0.4); mix(o, shape(filter(noise(0.09, r), 'band', t => 900 + 22000 * t, 1.5), decay(0.05, 0.09)), 0, 0.3); wood(o, 0.08, r, 240, 1.2, 0.12); mix(o, burst(r, 0.07, 7000, 1500, 0.05), 0.08, 0.9); splinters(o, 0.09, r, 5, 0.2, 0.3, 900); return o; } },
  // supply
  logs: { takes: 3, level: 0.26, make: r => { const o = blank(0.6); for (let i = 0; i < 4; i++) wood(o, i * 0.09 + r() * 0.03, r, 200 + i * 38, 0.9 - i * 0.12, 0.15); return o; } },
  snap: { takes: 2, level: 0.45, make: r => { const o = blank(0.7); mix(o, burst(r, 0.05, 11000, 2500, 0.04), 0, 1.1); mix(o, shape(filter(saw(0.6, t => 150 * (1 + 0.8 * Math.exp(-t * 18))), 'low', t => 3000 * Math.exp(-t * 9) + 250), decay(0.002, 0.45)), 0.008, 0.6); return o; } },
  squeak: { takes: 3, level: 0.2, make: r => { const f = 820 * near(r, 0.15), o = blank(0.4); mix(o, shape(tone(0.24, t => f * (1.7 - 3.6 * t) + 60 * Math.sin(t * 190)), decay(0.012, 0.24)), 0, 0.8); mix(o, burst(r, 0.2, 1700, 300, 0.16), 0.12, 0.6); return o; } },
  // kites
  kite_up: { takes: 2, level: 0.35, make: r => { const o = blank(1.1), n = filter(noise(1.1, r), 'band', t => 500 + 1300 * t, 0.9); mix(o, shape(n, t => Math.min(1, t / 0.15) * Math.exp(-t * 2.4) * (0.35 + 0.65 * Math.max(0, Math.sin(2 * Math.PI * (13 - 4 * t) * t)) ** 2)), 0, 1); for (let i = 0; i < 9; i++) wood(o, i * 0.07, r, 900, 0.12, 0.03); return o; } },
  kite_bomb: { takes: 3, level: 0.5, make: r => cannon(r, 0.8, 74, 0.9, 0.4) },
  // the sky
  gust: { takes: 1, level: 0.6, make: r => { const o = blank(5.5); for (const [f, g] of [[340, 1], [820, 0.45]]) mix(o, shape(filter(noise(5.5, r), 'band', t => f * (0.7 + 1.1 * Math.sin((Math.PI * t) / 5.5) + 0.12 * Math.sin(t * 4.3)), 2.6), t => Math.sin((Math.PI * t) / 5.5) ** 1.5), 0, g); return o; } },
  gull: { takes: 3, level: 0.09, make: r => { const o = blank(1.5), n = 2 + Math.floor(r() * 2); for (let i = 0; i < n; i++) { const f = 1050 * near(r, 0.1), d = 0.26 + r() * 0.1; mix(o, shape(filter(saw(d, t => f * (1 + 0.5 * Math.sin((Math.PI * t) / d)) * (1 + 0.012 * Math.sin(t * 210))), 'band', 2100, 1.6), t => Math.sin((Math.PI * Math.min(t, d)) / d) ** 0.8), i * 0.4, 1 - i * 0.2); } return filter(o, 'low', 4200); } },
  creak: { takes: 3, level: 0.12, make: r => creak(r, 0.7 + r() * 0.5, 26 + r() * 16) },
  // signals
  fire_bell: { takes: 1, level: 0.36, make: () => { const o = blank(1.6); for (let i = 0; i < 4; i++) bell(o, i * 0.17, 880, 1 - (i % 2) * 0.25, 0.9); return o; } },
  cut_bell: { takes: 1, level: 0.34, make: () => { const o = blank(1.7); bell(o, 0, 740, 0.9, 0.6); bell(o, 0.2, 554.4, 1, 1.1); return o; } },
  hall_bell: { takes: 1, level: 0.5, make: () => { const o = blank(2.8); bell(o, 0, 392, 1, 2); bell(o, 0.55, 392, 0.8, 2); return o; } },
  horn: { takes: 1, level: 0.42, make: r => { const o = blank(2.2); for (const [f, at, len] of [[146.8, 0, 0.6], [220, 0.5, 1.6]]) { const v = saw(len, t => f * (1 - 0.03 * Math.exp(-t * 16)) * (1 + 0.003 * Math.sin(t * 31))); mix(v, noise(len, r), 0, 0.05); filter(v, 'low', t => f * (2 + 5 * Math.min(1, t / 0.12)), 1.1); mix(o, shape(v, t => Math.min(1, t / 0.06) * Math.min(1, Math.max(0, len - t) / 0.35)), at); } return o; } },
  coin: { takes: 1, level: 0.16, make: () => { const o = blank(0.7); bell(o, 0, 1174.7, 0.7, 0.4); bell(o, 0.08, 1760, 1, 0.5); return o; } },
  // the page
  click: { takes: 3, level: 0.22, make: r => { const o = blank(0.09); wood(o, 0, r, 620, 1, 0.05); return o; } },
  pick: { takes: 3, level: 0.2, make: r => { const o = blank(0.16); wood(o, 0, r, 470, 0.7, 0.06); wood(o, 0.05, r, 700, 1, 0.06); return o; } },
  refuse: { takes: 1, level: 0.26, make: r => { const o = blank(0.3); wood(o, 0, r, 150, 1, 0.1); wood(o, 0.1, r, 118, 1.1, 0.14); return o; } },
  turn: { takes: 2, level: 0.16, make: r => { const o = blank(0.14); for (let i = 0; i < 3; i++) wood(o, i * 0.032, r, 820 + i * 90, 0.6 + i * 0.2, 0.03); return o; } },
  // these two repeat for as long as they are wanted
  wind: { takes: 1, level: 0.5, make: r => { const n = 9.5, o = blank(n); mix(o, shape(filter(noise(n, r), 'low', 300), t => 0.8 + 0.2 * Math.sin(t * 1.9))); mix(o, shape(filter(noise(n, r), 'band', t => 520 + 180 * Math.sin(t * 0.9) + 90 * Math.sin(t * 2.3), 3), t => 0.6 + 0.4 * Math.sin(t * 1.3)), 0, 0.8); return loop(o, 1.5); } },
  blaze: { takes: 1, level: 0.6, make: r => { const n = 6.8, o = blank(n); mix(o, shape(filter(noise(n, r), 'low', 380), t => 0.75 + 0.25 * Math.sin(t * 9 + 3 * Math.sin(t * 2.7))), 0, 1.6); mix(o, filter(noise(n, r), 'band', 1400, 0.6), 0, 0.2); crackle(o, 0, r, n, 34, 0.7); return loop(o, 0.8); } },
} satisfies Record<string, Recipe>;

export type Effect = keyof typeof RECIPES;
export const EFFECTS = Object.keys(RECIPES) as Effect[];
export const LOOPS: readonly Effect[] = ['wind', 'blaze'];
export const takes = (name: Effect): number => RECIPES[name].takes;
export const level = (name: Effect): number => RECIPES[name].level;

export function makeEffect(name: Effect, take: number): Samples {
  const b = RECIPES[name].make(rand(EFFECTS.indexOf(name) * 97 + take * 13 + 5));
  // A loop has no ends to smooth.
  if (!LOOPS.includes(name)) return finish(b);
  const top = b.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return b.map(v => (v * 0.9) / top);
}
