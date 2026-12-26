/**
 * Writes the sounds and tunes to playtest-out/sound as .wav files, and prints how loud each is.
 * npx vite-node tools/listen.ts [effects] [tune or mood ...]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { arrange, length } from '../src/audio/band';
import { RATE, type Samples } from '../src/audio/dsp';
import { EFFECTS, level, makeEffect, takes } from '../src/audio/effects';
import { RELEASE, isStruck, makeNote } from '../src/audio/instruments';
import { TUNES, type TuneId } from '../src/audio/tunes';

const dir = 'playtest-out/sound';
mkdirSync(dir, { recursive: true });
const db = (v: number) => (20 * Math.log10(v || 1e-9)).toFixed(1).padStart(6);
const peak = (b: Samples) => b.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (b: Samples) => Math.sqrt(b.reduce((m, v) => m + v * v, 0) / b.length);

function wav(name: string, left: Samples, right = left) {
  const n = left.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) [left, right].forEach((c, k) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, c[i])) * 32767), 44 + i * 4 + k * 2));
  writeFileSync(`${dir}/${name}.wav`, b);
}

const want = process.argv.slice(2);
if (!want.length || want.includes('effects')) for (const e of EFFECTS) for (let i = 0; i < takes(e); i++) {
  const b = makeEffect(e, i).map(v => v * level(e));
  wav(`${e}-${i}`, b);
  if (!i) console.log(e.padEnd(12), `${(b.length / RATE).toFixed(2)}s peak${db(peak(b))} rms${db(rms(b))}`);
}

const made = new Map<string, Samples>();
/** A tune once round, with the band growing from nothing to everything as it goes. */
for (const id of Object.keys(TUNES) as TuneId[]) {
  if (want.length && !want.includes(id)) continue;
  const t = TUNES[id], bars = length(t), n = Math.ceil((bars * t.bar * t.step + 3) * RATE), L = new Float32Array(n), R = new Float32Array(n);
  const by: Record<string, number> = {}, heatOf = (b: number) => (id === 'air' || id === 'camp' || id === 'lose' ? 0.25 : id === 'win' ? 0.9 : b / (bars - 1));
  for (let b = 0; b < bars; b++) for (const q of arrange(t, b, 1, heatOf(b))) {
    const key = `${q.who} ${isStruck(q.who) ? 0 : q.midi}`;
    let s = made.get(key);
    if (!s) made.set(key, (s = makeNote(q.who, q.midi)));
    const at = Math.round((b * t.bar + q.at) * t.step * RATE), fade = RELEASE[q.who] * RATE, end = fade ? q.len * t.step * RATE : s.length;
    const a = (q.pan + 1) * Math.PI / 4;
    for (let i = 0; i < Math.min(s.length, end + fade) && at + i < n; i++) {
      const v = s[i] * q.gain * (i < end ? 1 : 1 - (i - end) / fade);
      by[q.who] = (by[q.who] ?? 0) + v * v;
      L[at + i] += v * Math.cos(a); R[at + i] += v * Math.sin(a);
    }
  }
  const slice = (k: number) => rms(L.slice(Math.floor(k * n / 4), Math.floor((k + 1) * n / 4)));
  console.log(id.padEnd(12), `${(n / RATE).toFixed(0)}s peak${db(Math.max(peak(L), peak(R)))} rms by quarter${[0, 1, 2, 3].map(k => db(slice(k))).join('')} |`, Object.entries(by).sort((a, b) => b[1] - a[1]).map(([w, e]) => `${w}${db(Math.sqrt(e / n))}`).join(' '));
  wav(`tune-${id}`, L.map(v => v * 0.5), R.map(v => v * 0.5));
}
