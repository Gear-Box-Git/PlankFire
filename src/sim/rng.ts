/** Small seeded generator (mulberry32). Its whole state is one number, so it saves and syncs with the match. */
export interface RngState { s: number }

export function next(r: RngState): number {
  r.s = (r.s + 0x6d2b79f5) | 0;
  let t = Math.imul(r.s ^ (r.s >>> 15), 1 | r.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const range = (r: RngState, a: number, b: number) => a + (b - a) * next(r);
export const int = (r: RngState, n: number) => Math.floor(next(r) * n);

/** Pick a key with probability proportional to its weight. */
export function weighted<K extends string>(r: RngState, weights: Record<K, number>): K {
  const keys = Object.keys(weights) as K[];
  let total = 0;
  for (const k of keys) total += weights[k];
  let roll = next(r) * total;
  for (const k of keys) if ((roll -= weights[k]) < 0) return k;
  return keys[keys.length - 1];
}
