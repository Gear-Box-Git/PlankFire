import type { SimEvent } from '../sim/state';

/** All sound is made here from oscillators and noise: there are no recordings. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private beat = 0;
  private nextBeat = 0;
  private heat = 0;
  private lastAt = new Map<string, number>();
  volume = 0.7;
  music = 0.5;
  /** How many guns are firing lately; the music fills out as this rises. */
  guns = 0;
  playing = false;

  /** Browsers only allow sound after a click. */
  wake() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    const squash = c.createDynamicsCompressor();
    this.master = c.createGain();
    this.musicBus = c.createGain();
    this.musicBus.connect(this.master);
    this.master.connect(squash).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.nextBeat = c.currentTime + 0.2;
    this.levels();
  }

  levels() {
    if (!this.ctx) return;
    this.master.gain.value = this.volume;
    this.musicBus.gain.value = this.music * 0.5;
  }

  private hiss(at: number, len: number, freq: number, gain: number, q = 0.8, type: BiquadFilterType = 'lowpass', out: AudioNode = this.master, slide = 0.3) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), at + len);
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 0.9);
    s.stop(at + len);
  }

  private tone(at: number, len: number, from: number, to: number, gain: number, type: OscillatorType = 'sine', out: AudioNode = this.master) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len);
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + len);
  }

  /** `near` is 0..1: how close the event is to the middle of the view. */
  play(e: SimEvent, near: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = 0.25 + 0.75 * near;
    const key = e.e === 'fire' ? `fire ${e.shot.type}` : e.e;
    if (t - (this.lastAt.get(key) ?? -1) < 0.06) return; // a volley is one sound, not twenty
    this.lastAt.set(key, t);
    const r = 0.92 + Math.random() * 0.16;
    switch (e.e) {
      case 'fire':
        this.guns = Math.min(14, this.guns + 1);
        if (e.shot.type === 'swivel') { this.hiss(t, 0.16, 2600 * r, 0.3 * v); this.tone(t, 0.12, 190 * r, 60, 0.35 * v); }
        else if (e.shot.type === 'kite') this.tone(t, 0.55, 1500 * r, 420, 0.1 * v); // a falling whistle
        else if (e.shot.type === 'longtom') { this.hiss(t, 0.7, 1500 * r, 0.6 * v); this.tone(t, 0.45, 120 * r, 32, 0.95 * v); }
        else { this.tone(t, 0.3, 90 * r, 180, 0.5 * v); this.hiss(t, 0.9, 700, 0.2 * v, 1, 'bandpass', this.master, 2); }
        break;
      case 'hit': this.hiss(t, 0.22, 1200 * r, 0.28 * v); if (e.what !== 'miss') this.tone(t, 0.09, 330 * r, 120, 0.2 * v, 'triangle'); break;
      case 'destroyed': this.hiss(t, 0.6, 1000, 0.5 * v); for (let i = 0; i < 4; i++) this.tone(t + i * 0.06, 0.08, 420 * r - i * 60, 130, 0.18 * v, 'triangle'); break;
      case 'blast': this.hiss(t, 2.2, 1800, 1, 0.6); this.tone(t, 1.3, 95, 22, 1); break;
      case 'ignite': this.hiss(t, 0.6, 500, 0.22 * v, 0.7, 'bandpass', this.master, 3); break;
      case 'douse': this.hiss(t + 0.45, 0.7, 5200, 0.16 * v, 0.6, 'highpass', this.master, 0.6); break;
      case 'fall': for (let i = 0; i < 3; i++) this.tone(t + i * 0.07, 0.12, 260 * r - i * 40, 90, 0.16 * v, 'triangle'); break;
      case 'lay': for (let i = 0; i < 3; i++) { this.tone(t + i * 0.13, 0.07, e.iron ? 900 * r : 300 * r, e.iron ? 700 : 150, 0.22 * v, e.iron ? 'square' : 'triangle'); this.hiss(t + i * 0.13, 0.05, 2400, 0.14 * v); } break;
      case 'build': for (let i = 0; i < 4; i++) this.tone(t + i * 0.11, 0.05, 520 * r, 300, 0.16 * v, 'triangle'); break;
      case 'lift': this.tone(t, 0.6, 130, 210, 0.13 * v, 'sawtooth'); break;
      case 'launch': for (let i = 0; i < 4; i++) this.hiss(t + i * 0.09, 0.08, 1500 * r, 0.13 * v, 1, 'bandpass'); break;
      case 'snag': this.tone(t, 0.14, 880 * r, 820, 0.12 * v, 'triangle'); break;
      case 'cut': this.tone(t, 0.3, 1250 * r, 260, 0.22 * v, 'triangle'); this.hiss(t, 0.7, 900, 0.15 * v, 1, 'bandpass'); break;
      case 'dry': this.hiss(t, 3.5, 300, 0.5, 2.5, 'bandpass', this.master, 4); break;
      case 'splat': this.tone(t, 0.25, 700, 160, 0.13 * v, 'square'); break;
      case 'over': [0, 4, 7, 12].forEach((n, i) => this.pluck(t + i * 0.22, 293.7 * 2 ** (n / 12), 0.9, 0.3, this.master)); break;
    }
  }

  deliver() { if (this.ctx) { const t = this.ctx.currentTime; this.tone(t, 0.1, 587, 587, 0.07, 'triangle'); this.tone(t + 0.08, 0.16, 880, 880, 0.07, 'triangle'); } }
  click() { if (this.ctx) this.tone(this.ctx.currentTime, 0.05, 420, 260, 0.13, 'triangle'); }
  refuse() { if (this.ctx) this.tone(this.ctx.currentTime, 0.14, 170, 120, 0.13, 'square'); }
  alarm() { if (this.ctx) { const t = this.ctx.currentTime; for (const d of [0, 0.22]) this.tone(t + d, 0.35, 660, 640, 0.13, 'triangle'); } }

  /** A fiddle note: two saws, a slow vibrato and a soft bow. */
  private pluck(at: number, f: number, len: number, gain: number, out: AudioNode) {
    const c = this.ctx!, g = c.createGain(), lp = c.createBiquadFilter(), vib = c.createOscillator(), depth = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = Math.min(4200, f * 4.5); lp.Q.value = 1.2;
    vib.frequency.value = 5.6; depth.gain.value = f * 0.006;
    vib.connect(depth);
    for (const cents of [-4, 5]) {
      const o = c.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents;
      depth.connect(o.frequency);
      o.connect(lp);
      o.start(at); o.stop(at + len + 0.05);
    }
    g.gain.setValueAtTime(0.001, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.05);
    g.gain.setValueAtTime(gain * 0.8, at + len * 0.7);
    g.gain.linearRampToValueAtTime(0.0008, at + len);
    lp.connect(g).connect(out);
    vib.start(at); vib.stop(at + len + 0.05);
  }

  /** Call every frame. Drums keep time; more guns bring in more drums, then the fiddles. */
  tick(dt: number) {
    if (!this.ctx) return;
    this.guns = Math.max(0, this.guns - dt * 0.9);
    this.heat += (Math.min(1, this.guns / 9) - this.heat) * Math.min(1, dt * 0.25);
    if (!this.playing) { this.nextBeat = this.ctx.currentTime + 0.1; return; }
    const step = 60 / 104 / 2; // eighth notes
    if (this.nextBeat < this.ctx.currentTime - 1) this.nextBeat = this.ctx.currentTime + 0.05; // back from a long sleep
    while (this.nextBeat < this.ctx.currentTime + 0.2) { this.score(this.beat++, this.nextBeat, step); this.nextBeat += step; }
  }

  // An original tune in D dorian: 0 is D4, null holds the last note.
  private static TUNE: (number | null)[] = [
    0, null, 3, 5, 7, null, 5, 3, 2, null, 5, 2, 0, null, null, null,
    0, null, 3, 5, 7, null, 9, 10, 12, null, 10, 9, 7, null, null, null,
    12, null, 10, 9, 10, null, 7, 5, 9, null, 7, 5, 3, null, 2, null,
    0, null, 3, 5, 7, 5, 3, 2, 0, null, -2, null, 0, null, null, null,
  ];
  private static ROOTS = [0, -2, 0, 3, 5, -2, 0, 0]; // one for each bar

  private score(n: number, at: number, step: number) {
    const out = this.musicBus, h = this.heat, i = n % 8, bar = Math.floor(n / 8) % 8;
    const drum = (g: number, f = 95) => { this.tone(at, 0.32, f, 42, g, 'sine', out); this.hiss(at, 0.05, 900, g * 0.3, 1, 'lowpass', out); };
    if (i === 0) drum(0.75);
    if (i === 3 || i === 6) drum(0.3 + h * 0.3, 120);
    if (h > 0.2 && (i === 2 || i === 4 || i === 7)) this.hiss(at, 0.09, 3200, 0.1 + h * 0.18, 0.8, 'bandpass', out);
    if (h > 0.55 && i % 2) this.hiss(at, 0.04, 6000, 0.12, 0.8, 'highpass', out);
    const pitch = (s: number, oct = 0) => 293.66 * 2 ** (s / 12 + oct);
    if (i === 0) this.pluck(at, pitch(Sound.ROOTS[bar], -2), step * 7.6, 0.1 + h * 0.1, out);
    // The fiddles play on alternate turns through the tune while it is quiet, and always once guns join in.
    const turn = Math.floor(n / 64) % 2;
    if (h < 0.15 && turn === 0) return;
    const note = Sound.TUNE[n % 64];
    if (note === null) return;
    let hold = 1;
    while (hold < 4 && Sound.TUNE[(n + hold) % 64] === null) hold++;
    this.pluck(at, pitch(note), step * hold * 0.94, 0.09 + h * 0.08, out);
    if (h > 0.45) this.pluck(at, pitch(note, 1), step * hold * 0.9, 0.05 * h, out);
    if (h > 0.7 && i % 4 === 0) this.pluck(at, pitch(Sound.ROOTS[bar] + 7, -1), step * 3.6, 0.07, out);
  }
}
