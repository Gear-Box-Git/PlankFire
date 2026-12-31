import { Captain, type Level } from '../ai/captain';
import { missionById } from '../campaign/missions';
import { Story } from '../campaign/story';
import type { Sound } from '../audio/sound';
import { BattleView, type Ghost } from '../render/view';
import { claimTime, middle, stillJoined } from '../sim/claims';
import { BUILDS, CLAIM, ECONOMY, KITE, LAY, PIECES, TICKS, secs, type BuildType, type CompanyId, type MapStyle } from '../sim/rules';
import type { Command, Dir, GameMap, Limits, Twist } from '../sim/state';
import { World } from '../sim/world';
import { BUILD_ORDER, el, GIFT, Hud, type Tool } from '../ui/hud';
import { fits, guessDir, reach, type Fit } from './aim';
import { actionFor, kbd, type Action } from './keys';
import { Coach } from './coach';
import { Guide } from './guide';
import type { Feed } from './feed';
import type { SavedBattle } from './saves';
import { settings } from './settings';
import { escapeHtml, sides, type Side } from './sides';

/** One side of a battle. With a `level` the computer plays it; without one, a person does. */
export interface Seat {
  company: CompanyId;
  /** Seats with the same number share bridges and win together. Left out, everyone is alone. */
  team?: number;
  level?: Level;
  /** What to call them on screen. */
  name?: string;
  /** A coat of their own, in place of the company's colour. */
  color?: number;
  /** Timber and hall strength at the start, where they are not the usual. */
  timber?: number;
  hall?: number;
  limits?: Limits;
  /** The computer sits still for this many seconds. */
  wake?: number;
}

/** Plain data: it is stored with a saved battle. `mode` names the menu entry the battle belongs to. */
export interface BattlePlan {
  mode?: string;
  seed: number;
  /** Everyone in the battle. Seat 0 is player 0 in the World, and so on. */
  seats: Seat[];
  /** The seat of the person at this screen; the first one if left out. */
  me?: number;
  /** A finished map. Left out, one is scattered from the seed to suit the number of seats. */
  map?: GameMap;
  /** Rules that differ from the usual. */
  twist?: Twist;
  /** The mission whose script runs beside this battle, and how hard it was asked to be. */
  mission?: { id: string; level: Level };
  /** The kind of map to scatter, if there is no `map`. Any kind if left out. */
  style?: MapStyle;
  coach?: boolean;
  /** Nobody at this screen plays. Every seat needs a level. */
  watch?: boolean;
}

/** Not `crypto.randomUUID`: that is missing on plain http, which people use at home. */
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** One battle on screen: runs the match, turns input into commands, and keeps the picture and page current. */
export class Battle {
  /** Names this battle across saving and loading. */
  readonly id: string;
  readonly world: World;
  readonly hud: Hud;
  tool: Tool = null;
  paused = false;
  over = false;
  /** A menu lies over the battle, so keys are not for us. */
  covered = () => false;
  /** Called the moment the battle is decided, some seconds before the end screen. */
  onOver: ((won: boolean) => void) | null = null;
  /** The end screen has been shown. */
  shown = false;
  speed = 1;
  private captains: Captain[];
  private lag = 0;
  private hover = -1;
  private dir: Dir | null = null;
  /** The way round the player last chose for each piece, kept wherever it still fits. */
  private ways = new Map<string, number>();
  private choices: Fit[] = [];
  private fit: Fit | null = null;
  /** Actions whose key is held down. */
  private keys = new Set<Action>();
  private drag: { x: number; y: number; moved: number } | null = null;
  private pointer = { x: 0, y: 0, inside: false };
  private onPage = false;
  private held = new Map<string, Action>();
  private coach: Coach | null;
  /** The mission being played, if this is one. Its `memory` belongs with a saved battle. */
  readonly story: Story | null;
  private guide: Guide | null;
  readonly sides: Side[];
  private warned = new Map<string, number>();
  private why = ''; // what to say if the last order is refused
  private halt = el('div', 'panel halt');
  private off = new AbortController();
  /** The player at this screen. */
  readonly me: number;

  constructor(private canvas: HTMLCanvasElement, readonly view: BattleView, private sound: Sound, readonly plan: BattlePlan, private onEnd: (won: boolean) => void, onPause: () => void, saved?: SavedBattle, private feed: Feed | null = null) {
    this.id = saved?.id ?? newId();
    this.me = plan.me ?? 0;
    // The match changes its map as wrecks are stripped, so the plan's own copy is left alone for a rematch.
    const given = saved?.state ?? feed?.adopt();
    this.world = given ? new World(given) : World.create({ seed: plan.seed, players: plan.seats, map: plan.map && structuredClone(plan.map), style: plan.style, twist: plan.twist });
    this.story = plan.mission ? new Story(missionById(plan.mission.id), this.world, this.me, plan.mission.level, saved?.story) : null;
    view.setWorld(this.world);
    let mind = 0;
    // With a feed, the computer's orders come through it too.
    this.captains = feed ? [] : plan.seats.flatMap((s, i) => (s.level ? [new Captain(i, s.level, plan.seed, saved?.minds[mind++])] : []));
    if (!saved) for (const c of this.captains) c.memory.wake += secs(plan.seats[c.player].wake ?? 0);
    this.sides = sides(this.world, this.me, plan.seats.map(s => s.name));
    this.hud = new Hud(this.world, this.sides, plan.seats.map(s => !!s.name), {
      give: to => { this.order({ do: 'give', to, amount: GIFT }, `You need ${GIFT} timber to give`); },
      visit: p => this.visit(p),
      pick: t => { this.choose(t); sound.pick(); },
      discard: slot => this.order({ do: 'discard', slot }, this.world.state.players[this.me].hand[slot].piece ? 'Swapping a piece costs 1 timber' : 'The next piece is on its way'),
      pause: onPause,
      speed: () => (this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 0.5 : 1),
    });
    this.guide = this.story && new Guide(this.story, this.hud.root);
    this.coach = plan.coach && !plan.watch && !settings.taught ? new Coach(this.hud.coach) : null;
    if (plan.watch) { const mid = (this.world.size - 1) / 2; view.look.set(mid, mid); view.zoom = 0.62; }
    else { this.visit(this.me); view.zoom = 1; }
    sound.open(this.world, cell => view.project(cell), this.me, { behind: plan.watch });
    if (saved) { view.look.set(...saved.look); view.zoom = saved.zoom; this.speed = saved.speed; }
    this.halt.hidden = true;
    this.hud.root.append(this.halt);
    this.hud.root.classList.toggle('live', !!feed); // everyone's clock is the same: no changing the speed
    this.listen(onPause);
  }

  /** This battle as plain data, to go on with later. */
  save(): SavedBattle {
    return structuredClone({
      id: this.id, plan: this.plan, state: this.world.state, minds: this.captains.map(c => c.memory), story: this.story?.memory,
      look: [this.view.look.x, this.view.look.y] as [number, number], zoom: this.view.zoom, speed: this.speed,
    });
  }

  /** Look at somebody's hall, a little toward the middle of the map. */
  visit(player: number) {
    const w = this.world, hall = w.state.map.halls[player].cells[2], mid = (w.size - 1) / 2;
    const dx = mid - w.x(hall), dz = mid - w.z(hall), far = Math.hypot(dx, dz) || 1;
    this.view.look.set(w.x(hall) + (dx / far) * 4, w.z(hall) + (dz / far) * 4);
  }

  dispose() { this.off.abort(); this.hud.root.remove(); this.view.setGhost(null, null); }

  choose(t: Tool) {
    const same = JSON.stringify(t) === JSON.stringify(this.tool);
    this.tool = same ? null : t;
    this.dir = null;
  }

  private order(cmd: Command, why = ''): boolean {
    if (this.feed) { this.feed.order(cmd); this.why = why; return true; } // whether it is allowed shows when it comes back
    const ok = this.world.issue(this.me, cmd);
    if (!ok) { this.sound.refuse(); if (why) this.hud.say(why); }
    return ok;
  }

  // ---- input ----

  private listen(onPause: () => void) {
    const on = <K extends keyof WindowEventMap>(t: K, f: (e: WindowEventMap[K]) => void, target: EventTarget = window, passive = true) =>
      target.addEventListener(t, f as EventListener, { signal: this.off.signal, passive });
    on('keydown', e => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || this.over || this.covered()) return;
      if (e.key === 'Escape') { if (e.repeat) return; if (this.tool) this.choose(null); else onPause(); return; }
      const a = actionFor(e);
      if (!a) return;
      e.preventDefault();
      if (a === 'pause') { if (!e.repeat) onPause(); return; }
      if (this.paused) return;
      this.keys.add(a);
      this.held.set(e.code, a);
      if (e.repeat) return;
      if (a.startsWith('span')) this.choose({ kind: 'piece', slot: Number(a[4]) - 1 });
      else if (a.startsWith('build')) { const type = BUILD_ORDER[Number(a[5]) - 1]; if (type && this.world.allowed(this.me, type)) this.choose({ kind: 'build', type }); }
      else if (a === 'axe' || a === 'torch') this.choose({ kind: a });
      else if (a === 'turn') this.rotate(e.shiftKey ? -1 : 1);
      else if (a === 'speed') this.speed = this.speed === 1 ? 2 : 1;
      else if (a === 'home') this.visit(this.me);
    }, window, false);
    on('keyup', e => { const a = this.held.get(e.code); if (a) this.keys.delete(a); }); // by place: Shift may have changed the letter since
    on('mouseout', e => { if (!e.relatedTarget) this.onPage = false; });
    on('blur', () => { this.onPage = false; this.keys.clear(); this.drag = null; });
    on('pointermove', e => {
      this.onPage = true;
      this.pointer = { x: e.clientX, y: e.clientY, inside: e.target === this.canvas };
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      if (this.drag.moved > 5) { const k = this.perPixel(); this.view.pan(-dx * k, -dy * k); }
    });
    on('pointerdown', e => {
      if (e.button === 1 || e.button === 2 || (e.button === 0 && !this.tool)) this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      if (e.button === 0 && this.tool) this.click();
    }, this.canvas);
    on('pointerup', e => {
      const still = this.drag && this.drag.moved <= 5;
      this.drag = null;
      if (!still || e.target !== this.canvas) return;
      if (e.button === 2) this.choose(null);
      else if (e.button === 0 && !this.tool) this.click();
    });
    on('contextmenu', e => e.preventDefault(), this.canvas, false);
    on('wheel', e => { this.view.zoom = Math.min(2, Math.max(0.5, this.view.zoom * (e.deltaY > 0 ? 0.9 : 1.11))); }, this.canvas);
  }

  private perPixel = () => 17 / this.view.zoom / this.canvas.clientHeight;

  private rotate(by: number) {
    if (this.tool?.kind === 'build') this.dir = (((this.dir ?? guessDir(this.world, this.me, this.tool.type, Math.max(0, this.hover))) + by + 4) % 4) as Dir;
    else if (this.tool?.kind === 'piece' && this.fit) {
      const piece = this.world.state.players[this.me].hand[this.tool.slot].piece!;
      const ways = [...new Set(this.choices.map(f => f.variant))];
      this.ways.set(piece, ways[(ways.indexOf(this.fit.variant) + by + ways.length) % ways.length]);
    }
    this.sound.turn();
  }

  private click() {
    if (this.paused || this.over || this.plan.watch || !this.world.state.players[this.me].alive) return;
    this.aim();
    const w = this.world, cell = this.hover, t = this.tool;
    if (cell < 0) return;
    if (!t) {
      const tile = w.state.tiles[cell];
      if (tile && !w.hostile(tile.owner, this.me) && w.state.pieces[tile.piece]?.type === 'draw')
        this.order({ do: 'lift', cell }, w.state.pieces[tile.piece].cells.some(k => (w.state.tiles[k]?.liveAt ?? 0) > w.state.tick) ? 'Still being laid' : 'It cannot move now');
      return;
    }
    if (t.kind === 'piece') {
      const piece = w.state.players[this.me].hand[t.slot].piece;
      if (!piece) return;
      if (!this.fit) { this.sound.refuse(); this.hud.say('A span must start beside your island or bridge, over open sky'); return; }
      if (this.order({ do: 'lay', slot: t.slot, variant: this.fit.variant, cell: this.fit.cell }, 'A span costs 1 timber')) this.ways.set(piece, this.fit.variant);
    } else if (t.kind === 'build') {
      const why = w.whyNotBuild(this.me, t.type, cell);
      if (why) { this.sound.refuse(); this.hud.say(why); return; }
      this.order({ do: 'build', type: t.type, cell, dir: this.facing(t.type, cell) });
    } else if (this.order({ do: t.kind, cell }, t.kind === 'axe' ? 'Pick one of your own planks or builds' : 'Only your own planks will take a torch') && t.kind === 'axe') this.sound.chop(this.view.project(cell));
  }

  private facing = (type: BuildType, cell: number): Dir => this.dir ?? guessDir(this.world, this.me, type, cell);

  /** Work out what the pointer is over and what would happen on a click. */
  private aim() {
    const r = this.canvas.getBoundingClientRect(), w = this.world;
    this.hover = this.pointer.inside ? this.view.pick((this.pointer.x - r.left) / r.width, (this.pointer.y - r.top) / r.height) : -1;
    this.fit = null;
    let ghost: Ghost | null = null, marks: { cells: number[]; color: number } | null = null;
    const t = this.tool, c = this.hover;
    if (t?.kind === 'piece' && c >= 0) {
      const piece = w.state.players[this.me].hand[t.slot].piece;
      const all = piece ? fits(w, this.me, piece, c) : [];
      if (all.length) {
        this.choices = all;
        this.fit = all.find(f => f.variant === this.ways.get(piece!)) ?? all[0];
        ghost = { cells: this.fit.cells, ok: w.state.players[this.me].timber >= LAY.cost };
      } else if (piece && w.state.map.ground[c] < 0 && !w.state.tiles[c]) ghost = { cells: [c], ok: false };
    } else if (t?.kind === 'build' && c >= 0) {
      const dir = this.facing(t.type, c);
      const near = w.supply[w.team(this.me)][c] || w.state.tiles[c] || w.state.map.ground[c] >= 0;
      if (near) {
        const ok = !w.whyNotBuild(this.me, t.type, c);
        ghost = { cells: [c], ok, build: { type: t.type, dir, owner: this.me } };
        marks = { cells: reach(w, t.type, c, dir), color: t.type === 'pump' ? 0x9fe0ff : 0xffe28a };
      }
    } else if ((t?.kind === 'axe' || t?.kind === 'torch') && c >= 0 && w.state.tiles[c]?.owner === this.me) ghost = { cells: [c], ok: false };
    else if (!t && c >= 0) {
      const b = w.state.builds[c];
      if (b) marks = { cells: reach(w, b.type, c, b.dir), color: w.hostile(b.owner, this.me) ? 0xff7a5a : 0xffe28a };
    }
    this.view.setGhost(ghost, marks);
  }

  private describe() {
    const w = this.world, t = this.hud.hovered ?? this.tool, c = this.hover;
    if (t?.kind === 'piece') {
      const p = w.state.players[this.me].hand[t.slot].piece;
      return p ? `<b>${PIECES[p].name}</b>${PIECES[p].blurb} Costs 1 timber. ${kbd('turn')} turns it.` : null;
    }
    if (t?.kind === 'build') {
      const b = BUILDS[t.type], why = !this.hud.hovered && c >= 0 ? w.whyNotBuild(this.me, t.type, c) : null;
      return `<b>${b.name}, ${b.cost} timber</b>${b.blurb} Beaten by ${b.beatenBy}.${t.type === 'longtom' || t.type === 'palisade' ? ` ${kbd('turn')} turns it.` : ''}${why ? `<br><span class="bad">${why}</span>` : ''}`;
    }
    if (t?.kind === 'axe') return `<b>Axe</b>Cut one of your planks to stop a fire, or pull down a build and get ${(w.state.twist.scrap ?? ECONOMY.scrap) >= 1 ? 'all' : 'half'} its timber back as wreckage.`;
    if (t?.kind === 'torch') return '<b>Torch</b>Set your own bridge alight. The fire will not care whose planks it reaches next.';
    const b = c >= 0 ? w.state.builds[c] : null;
    if (b) {
      const rule = BUILDS[b.type];
      const supply = rule.gun && !b.supplied ? (b.ammo ? `<span class="bad">Cut off: ${b.ammo} shots left</span>` : '<span class="bad">Out of shot</span>') : w.state.kites.some(k => k.post === b.id && k.phase === 'sewing') ? '<span class="bad">Sewing a new kite.</span>' : '';
      return `<b>${escapeHtml(this.sides[b.owner].whose)} ${rule.name}</b>${Math.ceil((b.hp / rule.hp) * 100)}% strength. ${supply || `Beaten by ${rule.beatenBy}.`}`;
    }
    const i = c >= 0 ? w.state.map.islands[w.state.map.ground[c]] : undefined;
    if (i && w.closedTo(c) < 0) {
      const name = i.wreck ? 'Shipwreck' : 'Island', timber = i.wreck ? (i.wreck.timber > 0 ? `${i.wreck.timber} timber left. ` : 'Stripped bare. ') : '';
      return `<b>${name}</b>${timber}${this.standing(i.id)}`;
    }
    const tile = c >= 0 ? w.state.tiles[c] : null;
    if (tile && w.state.pieces[tile.piece]?.type === 'draw' && !w.hostile(tile.owner, this.me)) return `<b>${escapeHtml(this.sides[tile.owner].whose)} drawbridge</b>Click to lift or lower it.`;
    return null;
  }

  /** Who holds an island, who is taking it, and what to do about it. */
  private standing(island: number): string {
    const w = this.world, { owner, by, done } = w.state.claims[island], rent = w.state.twist.rent ?? CLAIM.rent;
    const who = (p: number) => escapeHtml(this.sides[p].label), foe = (p: number) => w.hostile(p, this.me);
    const left = by < 0 ? 0 : Math.ceil((claimTime(owner) - done) / TICKS);
    const isle = w.state.map.islands[island], here = middle(w, isle);
    if (owner < 0 && by < 0 && new Set(w.state.players.filter(p => p.alive && w.home[p.id][here]).map(p => p.team)).size > 1) return 'Nobody holds it yet: more than one side is here. It goes to whoever has the only guns on it.';
    if (owner < 0) return by < 0 ? `Nobody holds it. Keep a bridge to it for ${CLAIM.free} seconds to claim it.` : foe(by) ? `<span class="bad">${who(by)} will hold it in ${left} s.</span>` : `Yours in ${left} s.`;
    const both = stillJoined(w, isle);
    if (foe(owner)) return by >= 0 && !foe(by) ? (both ? `Their flag comes down in ${left} s. Then plant a gun at once: it goes to whoever has the only guns here.` : `${who(owner)} held it. Yours in ${left} s.`) : `<span class="bad">Held by ${who(owner)}.</span> Join it with a bridge and break every gun they have on it. Cut their own bridge to it as well, and it is yours.`;
    if (by >= 0) return `<span class="bad">You lose it in ${left} s. Plant a gun on it!</span>`;
    return `Held by ${owner === this.me ? 'you' : who(owner)}. Only your side can build here${isle.wreck?.timber ? ' or take its timber' : ''}${rent ? `, and it pays 1 timber every ${rent} seconds while joined to ${owner === this.me ? 'your' : 'their'} hall` : ''}. A gun on it keeps it safe.`;
  }

  // ---- running ----

  private once(key: string, gap: number, f: () => void) {
    const now = this.world.state.tick / TICKS;
    if (now - (this.warned.get(key) ?? -999) < gap) return;
    this.warned.set(key, now);
    f();
  }

  /** Watch a hall come down, then show the end screen. */
  finish(won: boolean, fell: number | null) {
    if (this.over) return;
    this.over = true;
    this.onOver?.(won);
    this.choose(null);
    if (!this.plan.watch) this.sound.end(won);
    const w = this.world;
    const { map } = w.state, sails = won && map.ship; // she flies away, which is worth watching
    const at = sails ? sails.cell : fell === null ? -1 : map.halls[fell].cells[2];
    if (at >= 0) this.view.look.set(w.x(at), w.z(at));
    setTimeout(() => { if (this.off.signal.aborted) return; this.shown = true; this.onEnd(won); }, sails ? 8000 : fell === null ? 2500 : 5000);
  }

  /** Run the match without drawing it: `frame` does this, and online play while the window is hidden. */
  advance(dt: number) {
    const w = this.world;
    const { feed } = this;
    this.lag = feed ? Math.min(this.lag + feed.pace(dt), 60) : Math.min(this.lag + dt * TICKS * this.speed, 8);
    const fresh = feed?.adopt();
    if (fresh) {
      w.state = fresh;
      w.refresh();
      this.view.setWorld(w);
      // It ended for us while we were away.
      if (w.state.players.every(p => !p.alive || w.hostile(p.id, this.me))) this.finish(false, this.me);
    }
    while (this.lag >= 1 && !this.over) {
      const orders = feed ? feed.next(w) : [];
      if (!orders) { this.lag = 1; break; }
      this.lag--;
      for (const c of this.captains) for (const cmd of c.think(w)) w.issue(c.player, cmd);
      for (const [player, cmd] of orders) if (!w.issue(player, cmd) && player === this.me) { this.sound.refuse(); if (this.why) this.hud.say(this.why); }
      w.step();
      const events = w.drain(), alive = w.state.players[this.me].alive;
      this.view.handle(events);
      for (const e of events) {
        const cell = e.e === 'fire' ? e.shot.from : e.e === 'lay' ? e.cells[0] : 'cell' in e ? e.cell : -1;
        this.sound.play(e, cell >= 0 ? this.view.project(cell) : null);
        if (this.plan.watch && e.e !== 'over') continue; // nobody is playing: no bells or messages
        if (e.e === 'deliver' && e.owner === this.me) this.sound.deliver();
        if (e.e === 'cutoff' && e.owner === this.me && alive) this.once('cut', 12, () => { this.hud.say('Your guns are cut off: 10 shots left each'); this.sound.alarm('cut'); });
        if (e.e === 'launch' && w.hostile(e.owner, this.me)) this.once('kites', 90, () => { this.hud.say('Rival kites! Swivels under the string can cut it'); this.sound.alarm(); });
        if (e.e === 'cut' && e.owner === this.me && e.by >= 0) this.once('string', 6, () => this.hud.say(`A kite is lost. The next takes ${KITE.sew} seconds to sew`));
        if (e.e === 'cut' && e.by === this.me) this.once('string2', 6, () => this.hud.say('You cut a kite string', true));
        if (e.e === 'cutoff' && w.hostile(e.owner, this.me)) this.once('cut2', 12, () => this.hud.say('Rival guns are cut off', true));
        if (e.e === 'ignite' && e.owner === this.me && alive) this.once('fire', 15, () => { this.hud.say('Your bridge is on fire'); this.sound.alarm(); });
        if (e.e === 'hallhit') {
          this.hud.hit(e.player);
          if (e.player === this.me && w.state.tick < 17 * 60 * TICKS) this.once('hall', 20, () => { this.hud.say('Your hall is under fire'); this.sound.alarm('hall'); });
        }
        if (e.e === 'hallfell' && w.state.winner < 0) {
          const lost = `${this.sides[e.player].whose} hall has burnt down`;
          this.hud.say(e.heir === this.me ? `${lost}. Their bridges and guns are yours now` : e.player === this.me && e.heir >= 0 ? `${lost}. ${this.sides[e.heir].label} fights on with your guns` : lost, w.hostile(e.player, this.me));
          if (e.player === this.me) this.choose(null);
          // With nobody of ours left standing there is nothing to wait for, even if others fight on.
          if (!this.plan.watch && w.state.players.every(p => !p.alive || w.hostile(p.id, this.me))) this.finish(false, this.me);
        }
        if (e.e === 'claim') {
          const ours = e.owner >= 0 && !w.hostile(e.owner, this.me);
          if (e.owner === this.me) { this.once('claim', 4, () => this.hud.say(e.from < 0 ? 'You claim an island' : 'You take an island from a rival', true)); this.sound.claim(); }
          else if (e.from >= 0 && !ours && !w.hostile(e.from, this.me)) this.once('unclaim', 4, () => {
            const whose = e.from === this.me ? 'your' : "your ally's";
            this.hud.say(e.owner < 0 ? `One of ${whose} islands is up for grabs. Plant a gun on it` : `${this.sides[e.owner].label} took one of ${whose} islands`);
            this.sound.alarm();
          });
          else if (e.owner < 0 && w.supply[w.team(this.me)][e.cell]) this.once('freed', 4, () => this.hud.say('A rival island is up for grabs. Plant a gun on it', true));
        }
        if (e.e === 'contest' && e.owner === this.me && w.hostile(e.by, this.me)) this.once('contest', 15, () => { this.hud.say('A rival is taking your island. Plant a gun on it'); this.sound.alarm(); });
        if (e.e === 'gift' && e.to === this.me) this.hud.say(`${this.sides[e.from].label} gave you ${e.amount} timber`, true);
        if (e.e === 'dry') this.hud.say('A dry wind rises. Fire spreads twice as fast');
        if (e.e === 'over') {
          const fell = events.findLast(f => f.e === 'hallfell');
          this.finish(e.winner === w.team(this.me), fell?.e === 'hallfell' ? fell.player : null);
        }
      }
      this.coach?.step(w, this.me, events);
      this.story?.step(events);
      if (this.story) this.regard();
    }
  }

  /** Somebody may change sides in a mission. The coats stay as they are; what we call them does not. */
  private regard() {
    const w = this.world;
    if (this.sides.every((s, i) => i === this.me || (s.side === 'foe') === w.hostile(i, this.me))) return;
    sides(w, this.me, this.plan.seats.map(s => s.name)).forEach((s, i) => Object.assign(this.sides[i], { ...s, livery: this.sides[i].livery }));
    this.hud.group();
  }

  frame(dt: number) {
    this.sound.follow(this.paused, this.speed);
    if (!this.paused) this.advance(dt);
    const k = dt * 16 * settings.scroll / this.view.zoom, on = (a: Action, edge: boolean) => (this.keys.has(a) || edge ? 1 : 0);
    const { x, y } = this.pointer, edge = settings.edge && this.onPage && !this.drag && !this.plan.watch && !this.covered();
    const right = on('right', edge && x >= innerWidth - 3) - on('left', edge && x <= 2), down = on('down', edge && y >= innerHeight - 3) - on('up', edge && y <= 2);
    if (!this.paused && (right || down)) this.view.pan(right * k, down * k);
    this.aim();
    this.canvas.style.cursor = this.drag && this.drag.moved > 5 ? 'grabbing' : this.tool ? 'crosshair' : 'default';
    this.hud.describe(this.paused ? null : this.describe());
    this.guide?.frame(this.view, !!this.tool);
    const halt = this.over ? null : (this.feed?.waiting ?? null);
    this.halt.hidden = !halt;
    if (halt && this.halt.textContent !== halt) this.halt.textContent = halt;
    this.hud.update(this.world, this.me, this.tool, this.speed, this.paused);
    this.view.draw(this.paused ? 0 : dt, this.over ? 0 : Math.min(1, this.lag));
  }
}
