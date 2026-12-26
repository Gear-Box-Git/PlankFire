import { Captain, type Level } from '../ai/captain';
import type { BattlePlan } from '../game/battle';
import type { Feed } from '../game/feed';
import { TICKS } from '../sim/rules';
import type { Command, State } from '../sim/state';
import { fingerprint, type World } from '../sim/world';
import type { Link } from './link';
import { cleanOrder, soundSeats, soundState, type Msg, type Order, type Sitter, type Turn } from './messages';

const PER_TURN = 2; // ticks
const CHECK = 50; // turns between fingerprints: every 5 seconds
const SILENT = 12000; // ms without a word before somebody counts as gone
const GRACE = 30000; // ms a duel waits for a rival who dropped out
const PATIENCE = 20000; // ms the host waits for somebody whose game has stopped
const BEHIND = 50; // turns somebody may lag before the host waits for them
const TAIL = 150; // turns kept for people who missed some

export interface MatchEvents {
  /** Something to tell the person at this screen. `good` is for good news. */
  news(text: string, good?: boolean): void;
  /** The last rival has gone, so we have won. */
  forfeit(seat: number): void;
  /** A chair may be free for somebody who was turned away. */
  vacated(): void;
  /** We have lost everybody and cannot go on. */
  lost(): void;
}

/**
 * Keeps one battle the same on every machine. Only orders are sent, never results.
 *
 * One person's game is the host: it gathers everybody's orders, puts them in turns of a tenth of a second and
 * sends each turn to all. Everybody, the host too, plays exactly those turns. The host also plays the computer's
 * seats, so a computer's thinking never has to agree between machines. If the host goes, the next person in
 * the list takes over, and `term` goes up by one so that nobody listens to the old host by mistake.
 */
export class Match implements Feed {
  readonly me: number;
  term: number;
  hosting: boolean;
  private turns = new Map<number, Turn>();
  private newest: number; // the latest turn we know
  private at: number; // the turn we play next
  private whole: State | null = null;
  // As host
  private captains = new Map<number, Captain>();
  private inbox: Order[] = [];
  private mine: { cmd: Command; at: number }[] = [];
  private reached = new Map<string, number>(); // the turn each person has played up to
  private wants = new Set<string>();
  private trip = new Map<string, number>(); // ms there and back
  private holdUntil = 0;
  private waitedFrom = 0; // since when we have waited for somebody who is too far behind
  private former = new Map<string, number>(); // the seats of people who dropped out
  // As guest
  private host: string;
  private cushion = 3; // ticks kept in hand against uneven delivery
  private askedAt = 0;
  private stuckSince = 0;
  // Taking over
  private gathering = 0; // until when we wait for the others' turns, or 0
  private tails = new Set<string>(); // who has sent theirs
  private heard = new Map<string, number>();
  private pinged = 0;
  private tended = 0;
  private world: World | null = null;
  private closed = false;
  private quit = false; // we left while it went on

  constructor(private link: Link, readonly plan: BattlePlan, public seats: Sitter[], term: number, host: string, private say: MatchEvents, private now: () => number = () => performance.now(), state: State | null = null) {
    this.me = seats.findIndex(s => s.peer === link.me);
    this.term = term;
    this.host = host;
    this.hosting = host === link.me;
    this.whole = state;
    this.at = state ? Math.ceil(state.tick / PER_TURN) : 0;
    this.newest = this.at - 1;
    for (const s of seats) if (s.peer) this.heard.set(s.peer, now());
    if (this.hosting) for (const s of seats) if (s.peer && s.peer !== link.me) this.reached.set(s.peer, this.at);
  }

  // ---- what the battle on screen asks for ----

  /** How many ticks to run for `dt` seconds. A guest hurries or dawdles a little to stay just behind the host. */
  pace(dt: number): number {
    this.tend();
    if (this.hosting) return dt * TICKS;
    const spare = (this.newest + 1 - this.at) * PER_TURN - this.cushion;
    if (spare > 30) return spare;
    return dt * TICKS * (1 + Math.max(-0.15, Math.min(1, spare * 0.04)));
  }

  /** Orders to carry out before the next tick, or null if it is not known yet what happens in it. */
  next(w: World): Order[] | null {
    this.world = w;
    if (w.state.tick % PER_TURN) return [];
    const n = (this.at = w.state.tick / PER_TURN);
    if (this.hosting) {
      if (this.gathering) return null;
      for (const p of this.wants) this.send({ t: 'whole', term: this.term, state: w.state, seats: this.seats }, p);
      this.wants.clear();
      if (n > this.newest) {
        if (this.waitingFor()) { this.waitedFrom ||= this.now(); return null; }
        const sum = n % CHECK === 0 ? this.print(w) : undefined; // before the captains look
        this.tell({ n, orders: this.collect(w), ...(sum ? { sum } : {}) });
      }
    }
    const turn = this.turns.get(n);
    if (!turn) { this.stuck(n); return null; }
    this.stuckSince = 0;
    this.cushion = Math.max(2, this.cushion - 0.002);
    if (!this.hosting) {
      if (turn.sum && turn.sum !== this.print(w)) this.ask(-1);
      if (n % 5 === 0) this.send({ t: 'ack', n }, this.host);
    }
    this.turns.delete(n - TAIL);
    return turn.orders;
  }

  /** Looking at the supply lines brings them up to date, and that shows in the state. So everyone looks first. */
  private print(w: World) { void w.supply; return fingerprint(w.state); }

  /** A fresh copy of the whole match to go on from, if one has come. */
  adopt(): State | null {
    const s = this.whole;
    this.whole = null;
    if (s) this.at = Math.ceil(s.tick / PER_TURN);
    return s;
  }

  order(cmd: Command) {
    if (this.hosting) this.mine.push({ cmd, at: this.now() + this.handicap() });
    else this.send({ t: 'do', cmd }, this.host);
  }

  /** Why the battle stands still, or null if it does not. */
  get waiting(): string | null {
    if (this.closed) return null;
    if (this.gathering) return 'Picking up where the host left off';
    if (this.hosting) { const p = this.waitingFor(); return p && `Waiting for ${p}`; }
    return this.stuckSince && this.now() - this.stuckSince > 800 ? `Waiting for ${this.nameOf(this.host)}` : null;
  }

  /** Stop taking part. Unless the war is over for everyone, the others are told, and one of them takes over. */
  leave() {
    if (!this.over) { this.send({ t: 'bye' }); this.quit = true; }
    this.closed = true;
  }

  // ---- hosting ----

  /** The host's orders wait as long as a guest's take to arrive, so that hosting gives no head start. */
  private handicap() {
    let worst = 0;
    for (const [p, ms] of this.trip) if (this.reached.has(p)) worst = Math.max(worst, ms / 2);
    return Math.min(250, worst);
  }

  private collect(w: World): Order[] {
    const orders: Order[] = [];
    this.plan.seats.forEach((s, i) => {
      if (this.seats[i].peer) { this.captains.delete(i); return; }
      let c = this.captains.get(i);
      if (!c) {
        c = new Captain(i, (s.level ?? 'steady') as Level, this.plan.seed + this.term);
        if (w.state.tick) c.memory.wake = w.state.tick + 40;
        this.captains.set(i, c);
      }
      for (const cmd of c.think(w)) orders.push([i, cmd]);
    });
    const now = this.now();
    while (this.mine.length && this.mine[0].at <= now) orders.push([this.me, this.mine.shift()!.cmd]);
    // At most four orders a person a turn. The rest keep their place in the line.
    const count = new Map<number, number>(), later: Order[] = [];
    for (const o of this.inbox) {
      const c = count.get(o[0]) ?? 0;
      count.set(o[0], c + 1);
      (c < 4 ? orders : later).push(o);
    }
    this.inbox = later;
    return orders;
  }

  private tell(turn: Turn) {
    this.turns.set(turn.n, turn);
    this.newest = Math.max(this.newest, turn.n);
    for (const p of this.reached.keys()) this.send({ t: 'turn', term: this.term, turn }, p);
  }

  /** The name of somebody the battle has to wait for, or null. */
  private waitingFor(): string | null {
    if (this.holdUntil) return this.nameOfSeat(this.plan.seats.findIndex((_, i) => i !== this.me));
    for (const [p, n] of this.reached) if (this.at - n > BEHIND) return this.nameOf(p);
    this.waitedFrom = 0;
    return null;
  }

  private nameOfSeat = (i: number) => this.plan.seats[i]?.name || 'your rival';
  private nameOf = (peer: string) => (peer && this.seats.find(s => s.peer === peer)?.name) || 'the host';

  /** A person has gone. The computer looks after their side, except in a duel, which is over. */
  private vacate(peer: string, forGood: boolean) {
    const i = this.seats.findIndex(s => s.peer === peer);
    this.reached.delete(peer);
    this.wants.delete(peer);
    if (i < 0) {
      // Their line broke first and the goodbye came after.
      const was = this.former.get(peer);
      if (forGood && this.holdUntil && was !== undefined) this.win(was);
      return;
    }
    this.former.set(peer, i);
    const { name } = this.seats[i];
    this.inbox = this.inbox.filter(o => o[0] !== i);
    if (this.plan.seats.length === 2) {
      if (forGood) this.win(i);
      else if (!this.holdUntil) { this.holdUntil = this.now() + GRACE; this.say.news(`${name} lost the connection`); }
    } else if (this.world?.state.players[i].alive) this.say.news(`${name} ${forGood ? 'has left' : 'lost the connection'}. The computer takes over`);
    this.seats = this.seats.map((s, k) => (k === i ? { peer: '', name: '' } : s));
    this.announce();
    if (!this.holdUntil) this.say.vacated();
  }

  /** We left while it went on. */
  get left() { return this.quit; }
  /** Has the war ended for everybody? */
  get over() { return !this.quit && (this.closed || (this.world?.state.winner ?? -1) >= 0); }
  /** The other side of a duel is not coming back. */
  private win(seat: number) {
    this.holdUntil = 0;
    this.closed = true;
    this.say.news(`${this.nameOfSeat(seat)} has left the battle. You win`, true);
    this.say.forfeit(seat);
  }

  /** The host has no place for us any more. */
  giveUp() {
    if (this.closed || this.hosting) return;
    this.closed = true;
    this.say.lost();
  }

  /** Who is the host, as far as we know. */
  get leader() { return this.host; }
  /** Did somebody at this address drop out of this match? Their copy of it may still be running. */
  knew = (peer: string) => this.former.has(peer);

  announce(to?: string) {
    const msg: Msg = { t: 'seats', term: this.term, seats: this.seats };
    if (to) this.send(msg, to);
    else for (const p of this.reached.keys()) this.send(msg, p);
  }

  /** Give an empty chair to somebody who came back, or who comes late. With `own`, only the chair they had. Returns false if there is none. */
  welcome(peer: string, name: string, own = false): boolean {
    if (!this.hosting || this.closed || !this.world) return false;
    let i = this.seats.findIndex(s => s.peer === peer);
    // Only chairs that a person had. Their own if the name fits, or else the first.
    const free = this.seats.flatMap((s, k) => (!s.peer && !this.plan.seats[k].level ? [k] : []));
    if (i < 0 && own) i = free.find(k => k === this.former.get(peer)) ?? -1;
    if (i < 0 && !own) {
      // Nobody is given a hall that has burnt down.
      const standing = free.filter(k => this.world!.state.players[k].alive);
      i = standing.find(k => k === this.former.get(peer)) ?? standing.find(k => this.plan.seats[k].name === name) ?? standing[0] ?? -1;
    }
    if (i < 0) return false;
    const back = !this.seats[i].peer;
    name ||= this.plan.seats[i].name!;
    this.former.delete(peer);
    this.seats = this.seats.map((s, k) => (k === i ? { peer, name } : s));
    this.heard.set(peer, this.now());
    this.reached.set(peer, this.at);
    this.holdUntil = 0;
    if (back) { this.say.news(`${name} is back`, true); this.announce(); }
    return true;
  }

  /** What somebody needs to start playing in the middle of a match. */
  invitation(): Msg {
    return { t: 'go', plan: { ...this.plan, map: undefined }, seats: this.seats, term: this.term, state: this.world!.state };
  }

  // ---- being a guest ----

  private stuck(n: number) {
    const now = this.now();
    if (!this.stuckSince) {
      this.stuckSince = now;
      this.cushion = Math.min(12, this.cushion + 1);
    }
    if (now - this.stuckSince > 1500) this.ask(n);
  }

  private ask(from: number) {
    if (this.now() - this.askedAt < 1500) return;
    this.askedAt = this.now();
    // Somebody who has lost sight of the host asks everyone who it is.
    for (const p of this.host ? [this.host] : this.link.peers()) this.send({ t: 'need', from: this.host ? from : -1 }, p);
  }

  // ---- everyone ----

  /** Called often, also while nothing moves: notices silence and ends waits. */
  tend() {
    if (this.closed) return;
    const now = this.now();
    // We were frozen ourselves, so the silence was ours.
    if (now - this.tended > 5000) for (const p of this.heard.keys()) this.heard.set(p, now);
    this.tended = now;
    if (now - this.pinged > 2000) {
      this.pinged = now;
      for (const s of this.seats) if (s.peer && s.peer !== this.link.me) this.send({ t: 'ping', at: now }, s.peer);
      if (!this.hosting && this.host) this.send({ t: 'ack', n: this.at }, this.host);
    }
    if (this.hosting) for (const p of [...this.reached.keys()]) if (now - (this.heard.get(p) ?? 0) > SILENT) this.gone(p);
    if (!this.hosting && this.host && now - (this.heard.get(this.host) ?? 0) > SILENT) this.gone(this.host);
    // Somebody whose game has frozen may not hold up everyone for ever. They can come back like anybody else.
    if (this.hosting && this.waitedFrom && !this.holdUntil && now - this.waitedFrom > PATIENCE) {
      this.waitedFrom = 0;
      for (const [p, n] of [...this.reached]) if (this.at - n > BEHIND) this.gone(p);
    }
    if (this.holdUntil && now > this.holdUntil) this.win(this.plan.seats.findIndex((_, i) => i !== this.me));
    if (this.gathering && now > this.gathering) this.takeOver();
    if (!this.hosting && !this.host && this.stuckSince && now - this.stuckSince > GRACE) this.giveUp();
  }

  /** The line to somebody broke, or they said goodbye. */
  gone(peer: string, forGood = false) {
    if (this.closed) return;
    if (this.hosting) { this.vacate(peer, forGood); return; }
    if (peer !== this.host) return; // the host will tell us who is missing
    const here = new Set([this.link.me, ...this.link.peers()]);
    const heir = this.seats.find(s => s.peer && s.peer !== peer && here.has(s.peer));
    this.host = '';
    this.stuckSince = this.now(); // the search for a host begins
    if (heir?.peer !== this.link.me) {
      if (heir) this.send({ t: 'tail', turns: [...this.turns.values()].slice(-TAIL) }, heir.peer);
      return;
    }
    this.hosting = true;
    this.host = this.link.me;
    this.term++;
    for (const s of this.seats) if (s.peer && s.peer !== peer && s.peer !== this.link.me && here.has(s.peer)) this.reached.set(s.peer, this.at);
    const absent = this.seats.filter(s => s.peer && s.peer !== this.link.me && !this.reached.has(s.peer)).map(s => s.peer);
    this.gathering = this.now() + 2000;
    for (const p of absent) this.vacate(p, forGood && p === peer);
    this.ready();
  }

  private ready() { if (this.gathering && [...this.reached.keys()].every(p => this.tails.has(p))) this.takeOver(); }

  /** Everyone left has told us what they know: make sure all have the same turns, then carry on as host. */
  private takeOver() {
    this.gathering = 0;
    this.tails.clear();
    this.stuckSince = 0;
    this.announce();
    for (const p of this.reached.keys()) for (const turn of this.turns.values()) this.send({ t: 'turn', term: this.term, turn }, p);
  }

  private keep(turn: Turn) {
    if (!turn || !Number.isInteger(turn.n) || !Array.isArray(turn.orders) || turn.n < this.at) return;
    this.turns.set(turn.n, turn);
    // Only an unbroken line of turns counts as known.
    while (this.turns.has(this.newest + 1)) this.newest++;
  }

  /** The host says who sits where. */
  private reseat(seats: Sitter[]) {
    seats.forEach((s, i) => {
      const was = this.seats[i];
      // Remembered by all, since any of us may be the host when they come back.
      if (was.peer && was.peer !== s.peer) this.former.set(was.peer, i);
      if (s.peer) this.former.delete(s.peer);
      if (was.peer && !s.peer && was.peer !== this.link.me && this.world?.state.players[i].alive) this.say.news(`${was.name} is gone. The computer takes over`);
      if (!was.peer && s.peer && s.peer !== this.link.me) this.say.news(`${s.name} is back`, true);
    });
    this.seats = seats;
  }

  /**
   * Two of us are hosts, because a broken line split the battle in two. The half with more people in it goes on, and
   * the other joins it. Returns whether ours does.
   */
  private outranks(from: string, seats: Sitter[]): boolean {
    const count = (all: Sitter[]) => all.filter(s => s.peer).length, ours = count(this.seats), theirs = count(seats);
    return ours !== theirs ? ours > theirs : this.host < from;
  }

  /** Whoever leads the latest term is the host. */
  private follow(from: string, term: number): boolean {
    if (term < this.term || (term === this.term && this.host && this.host !== from)) return false;
    this.host = from; // also when the line to the same host is back
    if (term > this.term) {
      const wasHosting = this.hosting;
      this.term = term;
      this.hosting = false;
      this.gathering = 0;
      this.tails.clear();
      this.holdUntil = 0;
      this.reached.clear();
      this.captains.clear();
      this.mine = [];
      this.inbox = [];
      this.heard.set(from, this.now());
      this.askedAt = 0;
      if (wasHosting) this.ask(-1);
    }
    return true;
  }

  receive(msg: Msg, from: string) {
    if (this.closed) return;
    this.heard.set(from, this.now());
    const seat = this.seats.findIndex(s => s.peer === from);
    // Only people of this battle have a say in it. Others in the room may knock, no more.
    if (seat < 0 && !this.former.has(from) && msg.t !== 'need' && msg.t !== 'ping') return;
    if ((msg.t === 'turn' || msg.t === 'seats' || msg.t === 'whole' || msg.t === 'lead') && !Number.isSafeInteger(msg.term)) return;
    switch (msg.t) {
      case 'turn':
        if (this.follow(from, msg.term)) this.keep(msg.turn);
        break;
      case 'seats': {
        if (!soundSeats(msg.seats, this.plan.seats.length)) break;
        if (this.hosting) {
          if (this.outranks(from, msg.seats)) {
            this.term = Math.max(this.term, msg.term) + 1;
            this.announce();
            this.announce(from);
            break;
          }
          if (msg.term <= this.term) { this.announce(from); break; } // they will see that theirs goes on, and say so
        } else if (this.host && this.host !== from && this.now() - (this.heard.get(this.host) ?? 0) < 3000 && this.outranks(from, msg.seats)) break;
        if (!this.follow(from, msg.term)) break;
        this.reseat(msg.seats);
        break;
      }
      case 'whole':
        if (!soundState(msg.state, this.plan.seats.length) || !soundSeats(msg.seats, this.plan.seats.length) || !this.follow(from, msg.term)) break;
        this.whole = msg.state;
        this.reseat(msg.seats);
        this.at = Math.ceil(msg.state.tick / PER_TURN);
        this.newest = this.at - 1;
        // Turns we have from here on may be our own, from when we were the host. The right ones come after this.
        for (const n of [...this.turns.keys()]) if (n >= this.at) this.turns.delete(n);
        break;
      case 'do': {
        const cmd = cleanOrder(msg.cmd);
        if (this.hosting && seat >= 0 && cmd && this.inbox.filter(o => o[0] === seat).length < 20) this.inbox.push([seat, cmd]);
        break;
      }
      case 'ack':
        if (Number.isInteger(msg.n) && msg.n >= (this.reached.get(from) ?? Infinity) && msg.n <= this.newest + 1) this.reached.set(from, msg.n);
        break;
      case 'need':
        if (!this.hosting && this.host && this.host !== from) this.send({ t: 'lead', term: this.term, host: this.host }, from);
        if (!this.hosting || this.gathering) break;
        if (seat >= 0 && !this.reached.has(from)) this.reached.set(from, this.at);
        if (seat < 0) { this.announce(from); break; } // they fell out: the session finds them a chair
        if (msg.from < 0 || !this.turns.has(msg.from)) { if (msg.from <= this.newest) this.wants.add(from); }
        else for (let n = msg.from; this.turns.has(n); n++) this.send({ t: 'turn', term: this.term, turn: this.turns.get(n)! }, from);
        break;
      case 'lead':
        if (this.hosting || msg.host === this.host || msg.term < this.term || !this.link.peers().includes(msg.host)) break;
        if (msg.term === this.term && this.host) break;
        this.host = msg.host;
        this.heard.set(msg.host, this.now());
        this.askedAt = 0;
        this.ask(-1);
        break;
      case 'tail':
        if (!Array.isArray(msg.turns) || (this.hosting && !this.gathering)) break;
        for (const t of msg.turns) if (!this.turns.has(t?.n)) this.keep(t);
        this.tails.add(from); // it may come before we know that the host is gone
        this.ready();
        break;
      case 'ping':
        this.send({ t: 'pong', at: msg.at }, from);
        break;
      case 'pong': {
        const ms = this.now() - msg.at, old = this.trip.get(from);
        if (ms >= 0) this.trip.set(from, old === undefined ? ms : old * 0.7 + ms * 0.3);
        break;
      }
      case 'bye':
        this.gone(from, true);
        break;
    }
  }

  private send(msg: Msg, to?: string) { if (!this.closed && to !== '') this.link.send(msg, to); }
}
