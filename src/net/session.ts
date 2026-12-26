import type { BattlePlan } from '../game/battle';
import { LINEUPS, type Lineup } from '../game/lineup';
import { COMPANIES, type CompanyId } from '../sim/rules';
import { World } from '../sim/world';
import type { Link } from './link';
import { Match, type MatchEvents } from './match';
import { cleanCompany, cleanName, plain, RULES, soundSeats, soundState, type Msg, type Room, type RoomSeat } from './messages';

export interface SessionEvents extends MatchEvents {
  /** The lobby looks different now. */
  changed(): void;
  /** The battle begins, or we have come into one that is under way. */
  start(plan: BattlePlan, match: Match): void;
}

export type Trouble = 'version' | 'full' | 'blocked' | 'closed' | null;

/** Everything between people who share a room code: the lobby, one match after another, and coming back after a break. */
export class Session {
  room: Room | null = null;
  match: Match | null = null;
  trouble: Trouble = null;
  private names = new Map<string, { name: string; company: CompanyId }>();
  private host: string;
  private beat: ReturnType<typeof setInterval>;
  private closed = false;
  private back = new Set<string>(); // who has come back from the last battle
  private later: { msg: Msg; from: string } | null = null; // a lobby that opened while we were at the end screen

  constructor(readonly link: Link, readonly code: string, private self: { name: string; company: CompanyId }, creating: boolean, private on: SessionEvents, private now: () => number = () => performance.now()) {
    this.host = creating ? link.me : '';
    if (creating) {
      this.room = { kind: 'duel', level: 'steady', seats: [], style: 'any' };
      this.setKind('duel');
    }
    link.on.join = p => this.joined(p);
    link.on.leave = p => this.left(p);
    link.on.message = (m, p) => { try { this.receive(m, p); } catch (e) { console.warn('A message made no sense', e); } };
    link.on.blocked = () => { if (!this.room) { this.trouble = 'blocked'; this.on.changed(); } };
    for (const p of link.peers()) this.joined(p);
    this.beat = setInterval(() => this.match?.tend(), 1000);
  }

  get hosting() { return this.host === this.link.me; }
  get leader() { return this.host; }
  get seat() { return this.room?.seats.findIndex(s => s.peer === this.link.me) ?? -1; }
  /** People in the room, ourselves included. */
  get people() { return this.room?.seats.filter(s => s.peer).length ?? 0; }

  close() {
    if (this.closed) return;
    this.match?.leave();
    this.closed = true;
    clearInterval(this.beat);
    this.send({ t: 'bye' });
    this.link.close();
  }

  // ---- the lobby, as its host ----

  setKind(kind: Lineup) {
    if (!this.hosting || !this.room || this.match) return;
    const people = this.room.seats.filter(s => s.peer);
    if (!people.length) people.push({ peer: this.link.me, name: this.self.name, company: this.self.company, team: 0 });
    const { teams } = LINEUPS[kind];
    if (people.length > teams.length) return;
    this.room = { ...this.room, kind, seats: teams.map(team => ({ peer: '', name: '', company: 'ironwrights', team })) };
    // Two people who switch to 2 against 2 most likely want to face the computer, or each other: start them opposite.
    const order = kind === 'pairs' ? [0, 2, 1, 3] : [0, 1, 2, 3];
    people.forEach((p, i) => { const s = this.room!.seats[order[i]]; Object.assign(s, { peer: p.peer, name: p.name, company: p.company }); });
    this.strays();
    this.share();
  }

  /** How strong the computer is, or what the islands are like. */
  set(change: Partial<Pick<Room, 'level' | 'style'>>) {
    if (!this.hosting || !this.room) return;
    Object.assign(this.room, change);
    this.share();
  }

  setCompany(company: CompanyId) {
    this.self.company = company;
    if (this.hosting) this.dress(this.link.me, company);
    else this.send({ t: 'company', company }, this.host);
  }

  sit(seat: number) {
    if (this.hosting) this.move(this.link.me, seat);
    else this.send({ t: 'sit', seat }, this.host);
  }

  /** Take the seat of somebody who does not come back from the end screen. They get another when they do. */
  unseat(seat: number) {
    const s = this.room?.seats[seat];
    if (!this.hosting || this.match || !s?.away) return;
    Object.assign(s, { peer: '', name: '' });
    this.share();
  }

  /** Is everybody in the room looking at it? */
  get gathered() { return !this.room?.seats.some(s => s.away); }

  private dress(peer: string, company: CompanyId) {
    const s = this.room?.seats.find(s => s.peer === peer);
    if (!s || this.match) return;
    s.company = company;
    this.share();
  }

  private move(peer: string, to: number) {
    const seats = this.room?.seats, from = seats?.find(s => s.peer === peer), empty = seats?.[to];
    if (!from || !empty || empty.peer || this.match) return;
    Object.assign(empty, { peer, name: from.name, company: from.company });
    Object.assign(from, { peer: '', name: '' });
    this.share();
  }

  /** Give the computer's seats the companies that are rarest in the room, and tell everyone. */
  private share() {
    const room = this.room!, all = Object.keys(COMPANIES) as CompanyId[], done = room.seats.filter(s => s.peer).map(s => s.company);
    const count = (c: CompanyId) => done.filter(d => d === c).length;
    for (const s of room.seats) if (!s.peer) done.push(s.company = all.reduce((a, b) => (count(b) < count(a) ? b : a)));
    for (const s of room.seats) s.away = !!s.peer && s.peer !== this.link.me && !this.back.has(s.peer);
    for (const s of room.seats) if (s.peer && s.peer !== this.link.me) this.send({ t: 'room', room }, s.peer);
    this.on.changed();
  }

  /** Begin. Seats without a person are played by the computer. */
  begin(seed: number) {
    const room = this.room;
    if (!this.hosting || !room || this.match || !this.gathered) return;
    const seats = room.seats.map((s): BattlePlan['seats'][number] =>
      ({ company: s.company, team: s.team, ...(s.peer ? { name: s.name } : { level: room.level }) }));
    // Making a map uses sines, which can differ between machines, so everyone gets the finished one.
    const plan: BattlePlan = { mode: 'online', seed, seats, map: World.create({ seed, players: seats, style: room.style === 'any' ? undefined : room.style }).state.map };
    const sitters = room.seats.map(s => ({ peer: s.peer, name: s.name }));
    const msg: Msg = { t: 'go', plan, seats: sitters, term: 0 };
    for (const s of sitters) if (s.peer && s.peer !== this.link.me) this.send(msg, s.peer);
    this.enter(msg, this.link.me);
  }

  private enter(msg: Msg & { t: 'go' }, host: string) {
    const me = msg.seats.findIndex(s => s.peer === this.link.me);
    if (me < 0) return;
    const plan: BattlePlan = { ...msg.plan, mode: 'online', me };
    const say: MatchEvents = {
      news: (t, g) => this.on.news(t, g),
      forfeit: s => this.on.forfeit(s),
      vacated: () => this.names.forEach((_, p) => { if (!this.match?.seats.some(s => s.peer === p) && !this.match?.knew(p)) this.admit(p); }),
      lost: () => this.on.lost(),
    };
    this.host = host;
    this.back.clear();
    this.later = null;
    this.match = new Match(this.link, plan, msg.seats, msg.term, host, say, this.now, msg.state ?? null);
    this.on.start(plan, this.match);
  }

  /** The battle is behind us: back to the lobby with whoever is still here. */
  finish() {
    const m = this.match;
    if (!m) return;
    const { over } = m;
    m.leave();
    this.match = null;
    const here = new Set([this.link.me, ...this.link.peers()]);
    this.names.forEach((_, p) => { if (!here.has(p)) this.names.delete(p); });
    // Whoever ran the battle runs the lobby. If they are gone, the first in the list does. If others are still
    // fighting, one of them will open the lobby when they are done.
    for (const p of this.link.peers()) this.send({ t: 'back' }, p);
    const heads = m.seats.map(s => s.peer).filter(p => p && here.has(p));
    if (!over && here.size > 1) { this.host = ''; this.trouble = null; }
    else if (m.hosting) this.lead();
    else if (heads.includes(m.leader)) this.host = m.leader;
    else if (heads[0] === this.link.me || !heads.length) this.lead();
    else this.host = heads[0];
    const { later } = this;
    this.later = null;
    if (later && here.has(later.from)) this.receive(later.msg, later.from);
    this.on.changed();
  }

  /** Run the lobby from here, with everyone we can reach. */
  private lead() {
    const here = new Set([this.link.me, ...this.link.peers()]), was = this.room!;
    this.host = this.link.me;
    const seats = was.seats.map(s => (s.peer && !here.has(s.peer) ? { ...s, peer: '', name: '' } : { ...s }));
    if (!seats.some(s => s.peer === this.link.me)) {
      const free = seats.find(s => !s.peer);
      if (free) Object.assign(free, { peer: this.link.me, name: this.self.name, company: this.self.company });
    }
    this.room = { ...was, seats };
    this.strays();
    this.share();
  }

  /** Seat whoever is here without a seat, if there is room now. */
  private strays() {
    for (const p of this.link.peers()) if (this.names.has(p) && !this.room!.seats.some(s => s.peer === p)) this.admit(p);
  }

  /** Others are still fighting, or have not come back to the lobby yet. */
  get idle() { return !!this.room && !this.match && !this.host; }

  // ---- people coming and going ----

  private joined(peer: string) {
    this.send({ t: 'hi', name: this.self.name, company: this.self.company, rules: RULES, at: this.match && !this.match.over && !this.match.left ? 'battle' : this.match || this.idle ? 'rest' : 'door' }, peer);
  }

  private left(peer: string, forGood = false) {
    this.match?.gone(peer, forGood);
    this.back.delete(peer);
    if (forGood) this.names.delete(peer);
    if (this.match) return;
    if (this.hosting) {
      const s = this.room!.seats.find(s => s.peer === peer);
      if (!s) return;
      Object.assign(s, { peer: '', name: '' });
      this.strays();
      this.share();
    } else if (this.idle) {
      if (![...this.link.peers()].some(p => p < this.link.me && p !== peer)) this.lead();
    } else if (peer === this.host) {
      this.trouble = 'closed';
      this.room = null;
      this.on.changed();
    }
  }

  /** Find a place for somebody who said hello. */
  private admit(peer: string) {
    const who = this.names.get(peer);
    if (!who || !this.hosting) return;
    if (this.match) {
      if (this.match.welcome(peer, who.name)) this.send(this.match.invitation(), peer);
      else this.send({ t: 'no', why: 'full' }, peer);
      return;
    }
    const seats = this.room!.seats;
    if (!seats.some(s => s.peer === peer)) {
      const order = this.room!.kind === 'pairs' ? [0, 2, 1, 3] : [0, 1, 2, 3];
      const free = order.map(i => seats[i]).find((s): s is RoomSeat => !!s && !s.peer);
      if (!free) { this.send({ t: 'no', why: 'full' }, peer); return; }
      Object.assign(free, { peer, company: who.company, name: this.unlike(who.name) });
      who.name = free.name;
    }
    this.share();
  }

  /** Names tell people apart when they come back, so no two are the same. */
  private unlike(name: string) {
    const taken = new Set(this.room!.seats.filter(s => s.peer).map(s => s.name));
    let out = name;
    for (let i = 2; taken.has(out); i++) out = `${name.slice(0, 14)} ${i}`;
    return out;
  }

  private receive(raw: unknown, from: string) {
    if (this.closed || typeof raw !== 'object' || !raw || !('t' in raw)) return;
    const msg = raw as Msg;
    switch (msg.t) {
      case 'hi':
        if (msg.rules !== RULES) {
          if (this.hosting) this.send({ t: 'no', why: 'version' }, from);
          return;
        }
        this.names.set(from, { name: cleanName(msg.name), company: cleanCompany(msg.company) });
        if (msg.at !== 'rest') this.back.add(from);
        if (this.match?.hosting && msg.at === 'rest') return; // they have had their battle
        if (this.match?.hosting && msg.at === 'door') { this.admit(from); return; } // even if they were in it before
        // Somebody already in this match came back on a new line: their game is still running and asks for what it missed.
        if (!this.match?.seats.some(s => s.peer === from)) {
          if (this.match?.hosting && this.match.knew(from)) this.match.announce(from);
          else this.admit(from);
        }
        return;
      case 'no':
        if (this.match?.leader === from) this.match.giveUp();
        if (this.match || this.hosting || this.room) return;
        this.trouble = msg.why;
        this.on.changed();
        return;
      case 'room':
        if (!fits(msg.room)) return;
        if (this.match) { if (this.match.over || this.match.left) this.later = { msg, from }; return; }
        // Two people opened the lobby after a battle: the lower address keeps it.
        if (this.hosting) {
          if (from > this.link.me) { this.back.add(from); this.send({ t: 'room', room: this.room! }, from); this.strays(); return; }
          this.host = '';
        }
        if (this.host && this.host !== from && this.link.peers().includes(this.host)) return;
        if (!msg.room.seats.some(s => s.peer === this.link.me)) { this.host = from; this.joined(from); return; }
        this.host = from;
        this.trouble = null;
        this.room = msg.room;
        this.on.changed();
        return;
      case 'company':
        if (this.hosting) this.dress(from, cleanCompany(msg.company));
        return;
      case 'sit':
        if (this.hosting && Number.isInteger(msg.seat)) this.move(from, msg.seat);
        return;
      case 'go':
        if (this.match || this.hosting || (this.host && this.host !== from) || !soundPlan(msg.plan) || !soundSeats(msg.seats, msg.plan.seats.length) || (msg.state && !soundState(msg.state, msg.plan.seats.length))) return;
        this.room ??= { kind: msg.plan.seats.length === 2 ? 'duel' : new Set(msg.plan.seats.map(s => s.team)).size === 2 ? 'pairs' : 'four', level: 'steady', style: 'any', seats: msg.plan.seats.map((s, i) => ({ ...msg.seats[i], company: s.company, team: s.team ?? i })) };
        this.trouble = null;
        this.enter(msg, from);
        return;
      case 'back':
        this.back.add(from);
        if (this.hosting && !this.match) { this.strays(); this.share(); }
        return;
      case 'bye':
        this.left(from, true);
        return;
      case 'need':
        if (this.match?.hosting && !this.match.seats.some(s => s.peer === from)) {
          if (this.match.welcome(from, '', true)) msg.from = -1;
          else { this.send({ t: 'no', why: 'full' }, from); return; }
        }
        break;
    }
    this.match?.receive(msg, from);
  }

  private send(msg: Msg, to?: string) { if (to !== '' && !(this.closed && msg.t !== 'bye')) this.link.send(msg, to); }
}

/** The same for a battle. Names in it are cleaned, and escaped where they are shown. */
function soundPlan(p: BattlePlan): boolean {
  if (!p || !Number.isSafeInteger(p.seed) || !Array.isArray(p.seats) || ![2, 4].includes(p.seats.length)) return false;
  for (const s of p.seats) {
    if (!s || !Object.hasOwn(COMPANIES, s.company) || !Number.isInteger(s.team)) return false;
    if (s.name !== undefined) s.name = cleanName(s.name);
  }
  const m = p.map;
  return !m || (Number.isInteger(m.size) && m.size > 0 && m.size <= 100 && m.ground?.length === m.size ** 2 && m.halls?.length === p.seats.length && plain(m));
}

/** Is this a lobby we can show? It comes from another machine. */
function fits(r: Room): boolean {
  if (!r || typeof r.kind !== 'string' || !Object.hasOwn(LINEUPS, r.kind) || !soundSeats(r.seats, LINEUPS[r.kind].teams.length)) return false;
  return r.seats.every((s, i) => Object.hasOwn(COMPANIES, s.company) && s.team === LINEUPS[r.kind].teams[i]);
}

/** Letters and digits that cannot be mistaken for one another when read aloud or copied by hand. */
const LETTERS = 'ABCDEFGHJKMNPQRTUVWXY34789';
export const CODE = 6;

export function newCode(): string {
  const b = crypto.getRandomValues(new Uint32Array(CODE));
  return [...b].map(n => LETTERS[n % LETTERS.length]).join('');
}

/** What somebody typed, as a code; or null if it cannot be one. */
export function readCode(text: string): string | null {
  const t = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return t.length === CODE && [...t].every(c => LETTERS.includes(c)) ? t : null;
}
