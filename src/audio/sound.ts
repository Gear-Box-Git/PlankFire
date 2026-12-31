import { TICKS, type CompanyId } from '../sim/rules';
import type { SimEvent } from '../sim/state';
import type { World } from '../sim/world';
import { Bandleader, needs, type Mood, type Note } from './band';
import { RATE, noise, rand, type Samples } from './dsp';
import { EFFECTS, level, takes, type Effect } from './effects';
import { RELEASE, isStruck, type Player } from './instruments';
import { make, type Ask } from './maker';
import { TUNES, type TuneId } from './tunes';
import Workshop from './worker?worker&inline';

/** Where something is on the screen: 0 to 1 across and down. */
export interface Spot { u: number; v: number }

/** Sounds the pages and menus can ask for by name. */
export type Alarm = 'fire' | 'hall' | 'cut';

const MOST = 30; // voices at once, not counting music
const AHEAD = 0.35; // seconds of music handed over early, so a slow frame is not heard

/**
 * Plays everything. All of it is made in this folder from arithmetic: there are no recordings.
 * Set the volumes, 0 to 1, then call `levels`.
 */
export class Sound {
  /** Everything. */
  volume = 0.7;
  music = 0.5;
  effects = 0.8;
  /** Wind, gulls and burning. */
  ambience = 0.7;
  mute = false;
  /** Off, and the band stops. */
  playing = true;

  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private last!: AudioNode;
  private bus!: Record<'effects' | 'ambience' | 'signals' | 'music', GainNode>;
  private duck!: GainNode;
  private stage: GainNode | null = null;
  private echo!: ConvolverNode;
  private loops: Partial<Record<Effect, GainNode>> = {};
  private made = new Map<string, AudioBuffer>();
  private waiting = new Map<string, Ask>();
  private workshop: Worker | null = null;

  private leader = new Bandleader();
  private queue: { note: Note; when: number; step: number }[] = [];
  private nextBar = 0;
  /** The tune whose notes are known to be ready. */
  private checked: string | null = null;

  private world: World | null = null;
  private spotOf: ((cell: number) => Spot) | null = null;
  private clock = 0; // seconds of battle heard
  private pace = 1;
  private paused = false;
  private later: { at: number; act: () => void }[] = [];
  private guns = new Map<number, number>();
  private heat = 0;
  private listenAt = 0;
  private voices = 0;
  private lastAt = new Map<string, number>();
  private lastTake = new Map<Effect, number>();

  constructor() {
    if (typeof document === 'undefined') return;
    try {
      const w = (this.workshop = new Workshop());
      w.onmessage = (m: MessageEvent<{ key: string; samples: Samples }>) => this.keep(m.data.key, m.data.samples);
      w.onerror = () => { this.workshop = null; }; // then `tick` makes what is still wanted
    } catch { /* the same */ }
    for (const e of EFFECTS) for (let i = 0; i < takes(e); i++) this.prepare(`${e} ${i}`, { effect: e, take: i });
    // Browsers only allow sound after a click or a key.
    for (const t of ['pointerdown', 'keydown'] as const) addEventListener(t, () => this.wake());
    document.addEventListener('visibilitychange', () => { if (this.ctx) void (document.hidden ? this.ctx.suspend() : this.ctx.resume()); });
  }

  wake() {
    if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume(); return; }
    let c: AudioContext;
    try { c = this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; } // no sound card: play on in silence
    const gain = (to: AudioNode, v = 1) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    // A limiter, then a soft ceiling for whatever gets past it.
    const ceiling = c.createWaveShaper(), squash = c.createDynamicsCompressor();
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1, a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); });
    ceiling.connect(c.destination);
    this.last = ceiling;
    squash.threshold.value = -14; squash.knee.value = 10; squash.ratio.value = 8; squash.attack.value = 0.003; squash.release.value = 0.2;
    squash.connect(gain(ceiling, 0.62));
    this.out = gain(squash);
    this.duck = gain(this.out);
    this.bus = { effects: gain(this.out), ambience: gain(this.out), signals: gain(this.out), music: gain(this.duck) };
    this.echo = c.createConvolver();
    this.echo.buffer = this.sky(c.sampleRate) /* it must match the sound card, unlike the rest */;
    this.echo.connect(gain(this.out, 0.5));
    this.duck.connect(gain(this.echo, 0.16));
    this.levels(true);
    this.restage(0.05);
  }

  /** A short wash of far-off reflections: open air, with islands in it. */
  private sky(rate: number): AudioBuffer {
    const b = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(rate * 1.5), sampleRate: rate });
    for (const ch of [0, 1]) {
      const n = noise((b.length - 1) / RATE, rand(ch + 60));
      let low = 0;
      for (let i = 0; i < n.length; i++) { const t = i / rate; low += (n[i] - low) * Math.max(0.06, 0.45 - t * 0.5); n[i] = low * Math.exp(-t * 4.6) * Math.min(1, t / 0.02); }
      b.copyToChannel(n as Float32Array<ArrayBuffer>, ch);
    }
    return b;
  }

  /** Call after changing a volume. */
  levels(now = false) {
    const c = this.ctx;
    if (!c) return;
    // The ear hears in ratios, so half way along the slider should sound like half.
    const set = (g: GainNode, v: number) => { if (now) g.gain.value = v; else g.gain.setTargetAtTime(v, c.currentTime, 0.03); };
    const behind = this.leader.mood === 'title' ? 0.3 : 1; // the battle behind the title stays behind it
    set(this.out, this.mute ? 0 : this.volume ** 1.7 * 1.4);
    set(this.bus.music, this.music ** 1.7 * 1.5);
    set(this.bus.effects, this.effects ** 1.7 * behind);
    set(this.bus.signals, this.effects ** 1.7);
    set(this.bus.ambience, this.ambience ** 1.7 * (behind + 1) / 2 * (this.paused ? 0.35 : 1));
  }

  // ---- getting samples made ----

  private prepare(key: string, ask: Ask) {
    if (this.made.has(key) || this.waiting.has(key)) return;
    this.waiting.set(key, ask);
    this.workshop?.postMessage({ key, ask });
  }

  private keep(key: string, s: Samples) {
    const b = new AudioBuffer({ length: s.length, sampleRate: RATE });
    b.copyToChannel(s as Float32Array<ArrayBuffer>, 0);
    this.made.set(key, b);
    this.waiting.delete(key);
  }

  private static key = (who: Player, midi: number) => `${who} ${isStruck(who) ? 0 : midi}`;

  // ---- music ----

  /** Change what the band is about. `companies` are those fighting, the listener's own first. */
  mood(mood: Mood, companies: CompanyId[] = []) {
    if (mood === this.leader.mood && mood !== 'battle' && mood !== 'final') return;
    this.leader.set(mood, companies);
    this.enrol();
    if (mood === 'battle' || mood === 'final') for (const id of ['win', 'lose'] as const) this.want(id);
    this.restage(mood === 'win' || mood === 'lose' ? 0.25 : 0.8);
    this.levels();
  }

  /** Get the notes made for everything on the programme, soonest first. */
  private enrol() {
    this.checked = null;
    for (const id of this.leader.programme) this.want(id);
  }
  private want(id: TuneId) { for (const [who, midi] of needs(TUNES[id])) this.prepare(Sound.key(who, midi), { who, midi }); }

  /** Fade the band out where it stands and bring it back in on a new first beat. */
  private restage(fade: number) {
    const c = this.ctx;
    this.queue = [];
    if (!c) return;
    const old = this.stage;
    if (old) { old.gain.setTargetAtTime(0, c.currentTime, fade / 4); setTimeout(() => old.disconnect(), fade * 1000 + 3000); }
    this.stage = c.createGain();
    this.stage.connect(this.bus.music);
    this.nextBar = c.currentTime + fade;
  }

  private ready(): boolean {
    return needs(this.leader.tune).every(([who, midi]) => this.made.has(Sound.key(who, midi)));
  }

  private perform() {
    const c = this.ctx!, now = c.currentTime;
    if (!this.playing) { this.queue = []; this.nextBar = now + 0.1; return; }
    if (this.nextBar < now - 0.5) { this.nextBar = now + 0.1; this.queue = []; } // back from a long sleep
    while (this.nextBar < now + AHEAD && !this.leader.over) {
      if (!this.checked) { if (!this.ready()) { this.nextBar = now + 0.2; break; } this.checked = this.leader.id; }
      const b = this.leader.next(this.heat);
      if (!b) break;
      if (this.leader.id !== this.checked) this.checked = null;
      for (const note of b.notes) this.queue.push({ note, when: this.nextBar + note.at * b.step, step: b.step });
      this.nextBar += b.bar * b.step;
    }
    this.queue = this.queue.filter(q => {
      if (q.when < now - 0.05) return false; // missed in a long frame: better lost than all at once
      if (q.when > now + AHEAD) return true;
      this.strikeUp(q.note, q.when + (Math.random() - 0.5) * 0.009, q.step);
      return false;
    });
  }

  private strikeUp(n: Note, when: number, step: number) {
    const c = this.ctx!, b = this.made.get(Sound.key(n.who, n.midi));
    if (!b || !this.stage) return;
    const at = Math.max(c.currentTime, when), s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = b;
    s.detune.value = (Math.random() - 0.5) * (isStruck(n.who) ? 50 : 6);
    const loud = n.gain * (0.92 + Math.random() * 0.16), fade = RELEASE[n.who];
    g.gain.setValueAtTime(loud, at);
    s.start(at);
    if (fade) {
      const end = at + Math.max(0.05, n.len * step);
      g.gain.setValueAtTime(loud, end);
      g.gain.linearRampToValueAtTime(0, end + fade);
      s.stop(end + fade + 0.02);
    }
    p.pan.value = n.pan;
    s.connect(g).connect(p).connect(this.stage);
    s.onended = () => p.disconnect();
  }

  // ---- effects ----

  /** Play one effect now. Louder and clearer the nearer it is to the middle of the view. */
  private hit(name: Effect, spot: Spot | null, o: { gain?: number; rate?: number; gap?: number; bus?: 'effects' | 'signals' | 'ambience' } = {}) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    if (t - (this.lastAt.get(name) ?? -9) < (o.gap ?? 0.05)) return; // a volley is a few sounds, not twenty
    const far = spot ? Math.min(1, Math.hypot(spot.u - 0.5, spot.v - 0.5) * 1.15) : 0;
    if (this.voices >= MOST && name !== 'blast' && o.bus !== 'signals') return;
    if (this.voices >= MOST * 0.7 && far > 0.6) return;
    this.lastAt.set(name, t);
    const n = takes(name), last = this.lastTake.get(name) ?? -1;
    let k = Math.floor(Math.random() * n);
    if (n > 1 && k === last) k = (k + 1) % n;
    this.lastTake.set(name, k);
    const made = this.made.get(`${name} ${k}`);
    if (!made) return; // only in the first second or so

    const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = made;
    s.playbackRate.value = (o.rate ?? 1) * (o.bus === 'signals' ? 1 : 0.95 + Math.random() * 0.1);
    g.gain.value = level(name) * (o.gain ?? 1) * (1 - far * 0.72);
    p.pan.value = spot ? Math.max(-0.8, Math.min(0.8, (spot.u - 0.5) * 1.5)) : 0;
    let from: AudioNode = s;
    if (far > 0.25) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 9000 * (1 - far) ** 1.5 + 700; from = s.connect(f); }
    from.connect(g).connect(p).connect(this.bus[o.bus ?? 'effects']);
    const send = c.createGain();
    send.gain.value = (0.1 + far * 0.25) * this.bus[o.bus ?? 'effects'].gain.value;
    p.connect(send).connect(this.echo);
    this.voices++;
    s.onended = () => { this.voices--; p.disconnect(); send.disconnect(); };
    s.start(t);
  }

  /** Do something after so many seconds of battle: it waits while the battle is paused. */
  private wait(secs: number, act: () => void) { this.later.push({ at: this.clock + secs, act }); }

  private hush(to: number, secs: number) {
    const c = this.ctx!;
    this.duck.gain.cancelScheduledValues(c.currentTime);
    this.duck.gain.setTargetAtTime(to, c.currentTime, 0.02);
    this.duck.gain.setTargetAtTime(this.paused ? 0.45 : 1, c.currentTime + secs, secs * 0.6);
  }
  /** Bring the music to where it belongs, whatever it was in the middle of. */
  private settle() {
    if (!this.ctx) return;
    this.duck.gain.cancelScheduledValues(this.ctx.currentTime);
    this.duck.gain.setTargetAtTime(this.paused ? 0.45 : 1, this.ctx.currentTime, 0.15);
  }

  /** Something happened in the battle. `spot` is where it is on the screen, if it is anywhere. */
  play(e: SimEvent, spot: Spot | null = null) {
    if (e.e === 'fire') this.guns.set(e.shot.from, this.clock);
    if (e.e === 'dry') this.leader.wind(), this.enrol();
    if (!this.ctx) return;
    switch (e.e) {
      case 'fire': {
        const kind = e.shot.type;
        if (kind === 'longtom') this.hit('longtom', spot, { gap: 0.07 });
        else if (kind === 'firepot') {
          this.hit('firepot', spot, { gap: 0.07 });
          const to = e.shot.to, flight = (e.shot.lands - e.shot.born) / TICKS;
          this.wait(Math.max(0, flight - this.pace), () => this.hit('whistle', this.spotOf?.(to) ?? spot, { gap: 0.3 }));
        } else if (kind === 'kite') this.hit('whistle', spot, { gain: 0.6, rate: 1.5, gap: 0.2 });
        else this.hit('swivel', spot, { gap: 0.045 });
        break;
      }
      case 'hit': {
        if (e.type === 'kite') { this.hit('kite_bomb', spot); break; }
        const metal = e.what === 'tile' && this.world?.state.tiles[e.cell]?.iron;
        const name: Effect = e.what === 'hall' ? 'hit_hall' : e.what === 'wall' ? 'hit_wall' : e.what === 'build' || metal ? 'hit_gun' : e.what === 'miss' ? 'miss' : 'hit_wood';
        this.hit(name, spot, { gain: e.type === 'longtom' ? 1.3 : 0.8, rate: e.type === 'longtom' ? 0.85 : 1.05 });
        break;
      }
      case 'destroyed': this.hit(e.type === 'swivel' || e.type === 'longtom' || e.type === 'firepot' ? 'smash_gun' : 'smash', spot, { rate: e.type === 'longtom' ? 0.85 : 1 }); break;
      case 'bolt': this.hit('blast', spot, { rate: 0.7, gain: 0.6 }); break;
      case 'blast': this.hit('blast', spot, { gap: 0.12 }); this.hush(0.3, 0.9); break;
      case 'ignite': this.hit('ignite', spot, { gap: 0.12 }); break;
      case 'douse': this.hit('douse', spot, { gap: 0.15 }); break;
      case 'fall': this.hit(e.iron ? 'fall_iron' : 'fall', spot, { gap: 0.07 }); break;
      // One plank a second, as they go down.
      case 'lay': e.cells.forEach((cell, i) => this.wait(i + 0.45, () => { if (this.world?.state.tiles[cell]) this.hit(e.iron ? 'hammer_iron' : 'hammer', this.spotOf?.(cell) ?? spot); })); break;
      case 'build': this.hit('thud', spot); for (const d of [0.5, 1.1]) this.wait(d, () => { if (this.world?.state.builds[e.cell]) this.hit('hammer', spot, { gain: 0.8, rate: 1.15 }); }); break;
      case 'lift': this.hit('winch', spot, { rate: e.raised ? 1 : 1.12 }); break;
      case 'splat': this.hit('squeak', spot, { gap: 0.1 }); break;
      case 'cutoff': this.hit('snap', spot, { gap: 0.3 }); break;
      case 'launch': this.hit('kite_up', spot); break;
      case 'snag': this.hit('creak', spot, { gain: 2, gap: 0.2 }); break;
      case 'cut': this.hit('snap', spot); break;
      case 'hallfell': {
        const at = this.world ? this.spotOf?.(this.world.state.map.halls[e.player].cells[0]) ?? null : null;
        this.hit('blast', at, { rate: 0.8 }); this.hit('smash', at, { rate: 0.6, gain: 1.3 }); this.hush(0.3, 1.2);
        break;
      }
      case 'dry': this.hit('gust', null); if (this.leader.mood !== 'title') this.hit('horn', null, { bus: 'signals' }); break;
    }
  }

  // ---- signals to the player ----

  deliver() { this.hit('logs', null, { gap: 0.25 }); this.hit('coin', null, { bus: 'signals', gap: 0.25 }); }
  /** An island is ours. */
  claim() { this.hit('horn', null, { bus: 'signals', gap: 1, gain: 0.5, rate: 1.3 }); }
  click() { this.hit('click', null, { bus: 'signals' }); }
  /** A piece or a tool taken in hand. */
  pick() { this.hit('pick', null, { bus: 'signals' }); }
  turn() { this.hit('turn', null, { bus: 'signals' }); }
  chop(spot: Spot | null = null) { this.hit('axe', spot); }
  refuse() { this.hit('refuse', null, { bus: 'signals', gap: 0.12 }); }
  alarm(what: Alarm = 'fire') {
    if (!this.ctx) return;
    this.hit(what === 'hall' ? 'hall_bell' : what === 'cut' ? 'cut_bell' : 'fire_bell', null, { bus: 'signals', gap: 1 });
    this.hush(0.55, 0.7);
  }
  /** Any effect by name, for pages and pieces this file does not know about. */
  cue(name: Effect, spot: Spot | null = null) { this.hit(name, spot); }
  /** The battle is over for the listener. */
  end(won: boolean) { this.mood(won ? 'win' : 'lose'); }

  // ---- running ----

  /** Begin listening to a battle. With `behind`, it is only the view behind the title. */
  open(world: World, spotOf: (cell: number) => Spot, me: number, o: { behind?: boolean; final?: boolean } = {}) {
    this.world = world;
    this.spotOf = spotOf;
    this.later = [];
    this.guns.clear();
    this.heat = 0;
    this.paused = false;
    this.settle();
    this.levels();
    const companies = world.state.players.map(p => p.company);
    this.mood(o.behind ? 'title' : o.final ? 'final' : 'battle', [companies[me], ...companies]);
    if (world.dry) { this.leader.wind(); this.enrol(); } // a loaded save
  }

  /** Tell the sound how the battle is running. Call every frame. */
  follow(paused: boolean, speed: number) {
    this.pace = speed;
    if (paused === this.paused) return;
    this.paused = paused;
    this.levels();
    this.settle();
  }

  /** Call every frame. */
  tick(dt: number) {
    // With no workshop to do it, sounds are made here, one a frame until all are there.
    if (!this.workshop && this.ctx) for (const [key, ask] of this.waiting) { this.keep(key, make(ask)); break; }
    if (!this.paused) {
      this.clock += dt * this.pace;
      if (this.later.length) {
        const due = this.later.filter(l => l.at <= this.clock);
        this.later = this.later.filter(l => l.at > this.clock);
        for (const l of due) l.act();
      }
      // A gun counts as fighting for a while after each shot. The tenth adds less than the first.
      for (const [cell, at] of this.guns) if (this.clock - at > 10) this.guns.delete(cell);
      const want = 1 - Math.exp(-this.guns.size / 5);
      this.heat += (want - this.heat) * Math.min(1, dt * (want > this.heat ? 0.6 : 0.14));
    }
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.perform();
    if ((this.listenAt -= dt) <= 0) { this.listenAt = 0.25; this.surround(); }
  }

  /** Set the wind and the roar of whatever is burning in view. */
  private surround() {
    const w = this.world, c = this.ctx!;
    if (!w) return;
    let blaze = 0, side = 0;
    const flame = (cell: number, size: number) => {
      const s = this.spotOf!(cell), near = Math.max(0, 1.1 - Math.hypot(s.u - 0.5, s.v - 0.5) * 1.3) * size;
      blaze += near; side += near * (s.u - 0.5);
    };
    w.state.tiles.forEach((t, cell) => { if (t && t.fire >= 0) flame(cell, 1); });
    for (const p of w.state.players) if (p.hall < 60) flame(w.state.map.halls[p.id].cells[0], p.alive ? (60 - p.hall) / 15 : 8);
    this.sustain('blaze', this.paused ? 0 : 1 - Math.exp(-blaze / 5), blaze ? (side / blaze) * 1.4 : 0);
    this.sustain('wind', (w.dry ? 0.6 : 0.26) + 0.05 * Math.sin(c.currentTime * 0.2), 0);
    if (this.paused) return;
    if (Math.random() < 0.012 && this.heat < 0.4) this.hit('gull', { u: Math.random(), v: 0.1 }, { bus: 'ambience', gap: 9 });
    if (Math.random() < 0.02 && w.state.tiles.some(t => t)) this.hit('creak', { u: Math.random(), v: 0.7 }, { bus: 'ambience', gap: 5 });
  }

  private sides: Partial<Record<Effect, StereoPannerNode>> = {};
  private sustain(name: Effect, gain: number, pan: number) {
    const c = this.ctx!;
    let g = this.loops[name];
    if (!g) {
      const made = this.made.get(`${name} 0`);
      if (gain < 0.01 || !made) return;
      const s = c.createBufferSource(), p = c.createStereoPanner();
      g = c.createGain();
      g.gain.value = 0;
      s.buffer = made;
      s.loop = true;
      s.connect(g).connect(p).connect(this.bus.ambience);
      s.start();
      this.loops[name] = g;
      this.sides[name] = p;
    }
    g.gain.setTargetAtTime(gain * level(name), c.currentTime, 0.3);
    this.sides[name]!.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, pan)), c.currentTime, 0.3);
  }

  /** What is going on in here, for tests. */
  get state() { return { heat: this.heat, tune: this.leader.id, mood: this.leader.mood, voices: this.voices, left: this.waiting.size, made: this.made.size, running: this.ctx?.state === 'running', apart: !!this.workshop }; }
  /** The last point before the speakers, for measuring. */
  get tap(): AudioNode | null { return this.ctx ? this.last : null; }
}
