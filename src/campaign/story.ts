import type { Level } from '../ai/captain';
import { TICKS } from '../sim/rules';
import type { SimEvent } from '../sim/state';
import type { World } from '../sim/world';
import type { Goal, Line, Mission } from './mission';
import { freshMemory, Stage, type Memory } from './stage';

/** Runs a mission's script beside a battle. It draws nothing, so missions can be tested without a screen. */
export class Story {
  readonly stage: Stage;

  /** Give the saved memory to carry on a mission; without it, the stage is set afresh. */
  constructor(readonly mission: Mission, readonly w: World, me: number, level: Level, memory?: Memory) {
    this.stage = new Stage(w, me, memory ?? freshMemory());
    if (!memory) { mission.setup?.(this.stage, level); w.refresh(); w.drain(); }
  }

  get memory(): Memory { return this.stage.memory; }

  /** What is being said now, if anything. */
  get line(): Line | null { return this.memory.lines[0] ?? null; }
  /** Stop the present line and go on to the next. */
  hush() { this.memory.lines.shift(); this.memory.until = 0; }

  met = (g: Goal) => this.memory.goals[g.id] !== undefined;
  /** The first goal not yet met. */
  get current(): Goal | null { return this.mission.goals.find(g => !this.met(g)) ?? null; }
  /** The goals to show: in a lesson, only the last one met and the next. */
  get goals(): Goal[] {
    const { goals, inOrder } = this.mission, at = goals.findIndex(g => !this.met(g));
    return inOrder && at >= 0 ? goals.slice(Math.max(0, at - 1), at + 1) : goals;
  }

  /** After each tick of the World, with what happened in it. */
  step(events: SimEvent[]) {
    const { mission: m, stage: s, memory, w } = this, now = w.state.tick;
    s.events = events;
    if (w.state.winner >= 0) {
      // The last hall fell in this very tick, so what that finished still has to be ticked off.
      if (w.state.winner === w.team(s.me)) {
        for (const g of m.goals) if (!this.met(g) && g.done(s)) memory.goals[g.id] = now;
        m.ending?.(s);
      }
      return;
    }
    for (const b of m.beats ?? []) {
      const last = memory.beats[b.id];
      if (last !== undefined && (!b.every || now - last < b.every * TICKS)) continue;
      if (!b.when(s)) continue;
      memory.beats[b.id] = now;
      b.run?.(s);
      if (b.say && last === undefined) memory.lines.push(...b.say);
    }
    for (const g of m.goals) {
      if (this.met(g)) continue;
      if (g.done(s)) memory.goals[g.id] = now;
      else if (m.inOrder) break;
    }
    const fail = m.fails?.find(f => f.when(s));
    // With no hall left on our side there is nobody to wait for, even if the others have nobody to fight.
    const gone = !w.state.players.some(p => p.alive && !w.hostile(p.id, s.me));
    if (m.goals.every(this.met)) { m.ending?.(s); w.end(w.team(s.me)); }
    else if (fail || gone) {
      if (fail) memory.lost = fail.why;
      w.end(w.state.players.find(p => w.hostile(p.id, s.me))!.team);
    }
    if (this.line) {
      // Time enough to read it, then on to the next.
      if (!memory.until) memory.until = now + TICKS * (2.5 + this.line.text.length / 15);
      else if (now >= memory.until) this.hush();
    }
  }
}
