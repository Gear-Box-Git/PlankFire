import { makeEffect, type Effect } from './effects';
import { makeNote, type Player } from './instruments';

/** One sound to be made. */
export type Ask = { effect: Effect; take: number } | { who: Player; midi: number };
export const make = (a: Ask) => ('effect' in a ? makeEffect(a.effect, a.take) : makeNote(a.who, a.midi));
