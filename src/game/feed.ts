import type { Command, State } from '../sim/state';
import type { World } from '../sim/world';

/** Where a battle gets its orders and its time from when it is not alone on this machine. */
export interface Feed {
  /** How many ticks to run for this many seconds. */
  pace(dt: number): number;
  /** Every order to carry out before the next tick, or null if the battle has to wait. */
  next(w: World): [player: number, cmd: Command][] | null;
  /** The person at this screen wants something. It comes back through `next`, for everybody at once. */
  order(cmd: Command): void;
  /** A copy of the match to go on from, if ours was wrong or out of date. */
  adopt(): State | null;
  /** Why the battle stands still, for the person to read. */
  readonly waiting: string | null;
}
