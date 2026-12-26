import { afterEach } from 'vitest';
import { Captain } from '../src/ai/captain';
import type { BattlePlan } from '../src/game/battle';
import type { Match } from '../src/net/match';
import { Session } from '../src/net/session';
import { fingerprint, World } from '../src/sim/world';
import { Hub } from './hub';

/** A person at a machine: runs a Session and plays its battle the way the real screen does. */
export class Person {
  world: World | null = null;
  match: Match | null = null;
  plan: BattlePlan | null = null;
  news: string[] = [];
  forfeit = -1;
  lost = false;
  asleep = false;
  /** Somebody who really plays: a captain whose orders go through the net like a person's. */
  brain: Captain | null = null;
  prints = new Map<number, string>();
  private lag = 0;
  readonly s: Session;

  constructor(readonly hub: Hub, readonly id: string, creating: boolean, name = id) {
    this.s = new Session(hub.join(id), 'CODE', { name, company: 'tallow' }, creating, {
      changed() {},
      start: (plan, match) => {
        this.plan = plan; this.match = match;
        const given = match.adopt();
        this.world = given ? new World(given) : World.create({ seed: plan.seed, players: plan.seats, map: structuredClone(plan.map) });
        this.brain = new Captain(plan.me!, 'steady', 5 + plan.me!);
        if (given) this.brain.memory.wake = given.tick;
      },
      news: t => this.news.push(t),
      forfeit: i => (this.forfeit = i),
      vacated() {},
      lost: () => (this.lost = true),
    }, () => hub.now);
    everyone.push(this);
  }

  frame(ms: number) {
    const m = this.match, w = this.world;
    if (!m || !w || this.asleep) return;
    this.lag = Math.min(60, this.lag + m.pace(ms / 1000));
    const fresh = m.adopt();
    if (fresh) { w.state = fresh; w.refresh(); }
    while (this.lag >= 1 && w.state.winner < 0) {
      const orders = m.next(w);
      if (!orders) { this.lag = Math.min(1, this.lag); return; }
      if (w.state.tick % 10 === 0) this.prints.set(w.state.tick, fingerprint(w.state));
      this.lag--;
      for (const [p, c] of orders) w.issue(p, c);
      w.step();
      for (const c of this.brain!.think(w)) m.order(c);
    }
  }
}

/** Whoever is at a machine right now. */
export let everyone: Person[] = [];
export const only = (keep: (p: Person) => boolean) => { everyone = everyone.filter(keep); };
afterEach(() => { for (const p of everyone) p.s.close(); everyone = []; });

export const play = (hub: Hub, seconds: number, each?: () => void) => {
  for (let ms = 0; ms < seconds * 1000; ms += 16) {
    hub.run(16);
    for (const p of everyone) p.frame(16);
    each?.();
  }
};

/** Whatever two people both played looked the same to both. */
export const agree = (a: Person, b: Person) => {
  let both = 0;
  for (const [t, print] of a.prints) if (b.prints.has(t)) { both++; if (b.prints.get(t) !== print) throw new Error(`${a.id} and ${b.id} differ at tick ${t}`); }
  return both;
};

export function room(names: string[], kind: 'duel' | 'pairs' | 'four' = 'duel') {
  const hub = new Hub();
  const people = [new Person(hub, names[0], true)];
  people[0].s.setKind(kind);
  for (const n of names.slice(1)) { people.push(new Person(hub, n, false)); hub.run(200); hub.run(200); }
  return { hub, people };
}
