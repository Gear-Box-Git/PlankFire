/** Small signal tools for making sounds as plain arrays of samples. No browser needed, so they can be tested. */
export const RATE = 44100;
export type Samples = Float32Array;
export type Rand = () => number;

/** Repeatable random numbers, so that a sound is the same on every machine. */
export function rand(seed: number): Rand {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export const blank = (secs: number): Samples => new Float32Array(Math.ceil(secs * RATE));

export function noise(secs: number, r: Rand): Samples {
  const b = blank(secs);
  for (let i = 0; i < b.length; i++) b[i] = r() * 2 - 1;
  return b;
}

/** Multiply by a curve of time in seconds. */
export function shape(b: Samples, f: (t: number) => number): Samples {
  for (let i = 0; i < b.length; i++) b[i] *= f(i / RATE);
  return b;
}

/** A fast rise, then a fall that has all but gone (-60 dB) after `fall` seconds. */
export const decay = (rise: number, fall: number) => (t: number) => (t < rise ? t / rise : Math.exp((-6.9 * (t - rise)) / fall));

export function mix(out: Samples, b: Samples, at = 0, gain = 1): Samples {
  const o = Math.round(at * RATE), n = Math.min(b.length, out.length - o);
  for (let i = Math.max(0, -o); i < n; i++) out[o + i] += b[i] * gain;
  return out;
}

export type Pass = 'low' | 'high' | 'band';

/** A filter whose frequency may move. `q` is how sharply it rings. */
export function filter(b: Samples, pass: Pass, freq: number | ((t: number) => number), q = 0.7): Samples {
  let ic1 = 0, ic2 = 0, a1 = 0, a2 = 0, a3 = 0;
  const k = 1 / q;
  for (let i = 0; i < b.length; i++) {
    if (i % 16 === 0 && (i === 0 || typeof freq === 'function')) {
      const f = typeof freq === 'function' ? freq(i / RATE) : freq;
      const g = Math.tan((Math.PI * Math.min(RATE * 0.45, Math.max(10, f))) / RATE);
      a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
    }
    const v0 = b[i], v3 = v0 - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
    b[i] = pass === 'low' ? v2 : pass === 'band' ? k * v1 : v0 - k * v1 - v2;
  }
  return b;
}

/** Add resonances of a body on top of a sound. */
export function body(b: Samples, peaks: [freq: number, q: number, gain: number][]): Samples {
  const dry = b.slice();
  for (const [f, q, g] of peaks) mix(b, filter(dry.slice(), 'band', f, q), 0, g);
  return b;
}

/** A pure tone whose pitch may move. */
export function tone(secs: number, freq: (t: number) => number): Samples {
  const b = blank(secs);
  for (let i = 0, p = 0; i < b.length; i++) { b[i] = Math.sin(p); p += (2 * Math.PI * freq(i / RATE)) / RATE; }
  return b;
}

/** A bright buzzing tone without the harsh false notes of a plain sawtooth. */
export function saw(secs: number, freq: (t: number) => number, phase = 0): Samples {
  const b = blank(secs);
  let p = phase;
  for (let i = 0; i < b.length; i++) {
    const d = freq(i / RATE) / RATE;
    let v = 2 * p - 1;
    if (p < d) { const x = p / d; v -= x + x - x * x - 1; } else if (p > 1 - d) { const x = (p - 1) / d; v -= x * x + x + x + 1; }
    b[i] = v;
    p += d;
    if (p >= 1) p -= 1;
  }
  return b;
}

/** A struck object: each part of it rings at its own pitch and dies away in its own time. */
export function strike(out: Samples, at: number, modes: [freq: number, fall: number, gain: number][], gain = 1): Samples {
  const from = Math.max(0, Math.round(at * RATE));
  for (const [f, fall, g] of modes) {
    if (f > RATE * 0.45) continue;
    const r = Math.exp(-6.9 / (fall * RATE)), w = (2 * Math.PI * f) / RATE, c = 2 * r * Math.cos(w), r2 = r * r;
    let y1 = Math.sin(w) * g * gain, y2 = 0;
    const end = Math.min(out.length, from + Math.ceil(fall * 1.3 * RATE));
    for (let i = from; i < end; i++) { out[i] += y1; const y = c * y1 - r2 * y2; y2 = y1; y1 = y; }
  }
  return out;
}

export function drive(b: Samples, amount: number): Samples {
  for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * amount);
  return b;
}

/** Take out any standing offset, smooth the two ends, and set the loudest point. */
export function finish(b: Samples, peak = 0.9): Samples {
  let dc = 0, top = 0;
  for (const v of b) dc += v;
  dc /= b.length;
  const n = Math.min(Math.round(0.012 * RATE), b.length >> 1);
  for (let i = 0; i < b.length; i++) {
    b[i] -= dc;
    if (i < 32) b[i] *= i / 32;
    if (i >= b.length - n) b[i] *= (b.length - 1 - i) / n;
    top = Math.max(top, Math.abs(b[i]));
  }
  if (top > 0) for (let i = 0; i < b.length; i++) b[i] *= peak / top;
  return b;
}

/** Turn a sound into one that repeats with no seam, by folding `over` seconds of its end into its start. */
export function loop(b: Samples, over: number): Samples {
  const n = Math.round(over * RATE), out = b.slice(0, b.length - n);
  for (let i = 0; i < n; i++) { const k = i / n; out[i] = out[i] * Math.sqrt(k) + b[out.length + i] * Math.sqrt(1 - k); }
  return out;
}
