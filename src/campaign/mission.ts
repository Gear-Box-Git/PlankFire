import type { Level } from '../ai/captain';
import type { Seat } from '../game/battle';
import type { CompanyId } from '../sim/rules';
import type { GameMap, Twist } from '../sim/state';
import type { Stage } from './stage';

/** Who is speaking. The leaders are those of the three companies. */
export type Speaker = 'pim' | 'grist' | 'carrow' | 'featherstone';

export interface Line { who: Speaker; text: string }

/** Something for the player to look at: a card in the tray, by its label, and then a place on the map. */
export interface Point { card?: string; cell?: number }

/** Something to be done. All of them together win the mission; so does burning every rival hall. */
export interface Goal {
  id: string;
  text: string;
  done(s: Stage): boolean;
  /** How far along it is, shown after the text. */
  count?(s: Stage): string;
  /** Help that stays on screen while this is the next goal. `{axe}` becomes the key for that action: see keys.ts. */
  lesson?: string;
  point?(s: Stage): Point | null;
}

/** Something that happens in a mission. */
export interface Beat {
  id: string;
  when(s: Stage): boolean;
  /** Happens again this many seconds after the last time, if `when` still holds. Otherwise only once. */
  every?: number;
  run?(s: Stage): void;
  say?: Line[];
}

export interface Mission {
  id: string;
  name: string;
  /** Whose pay Pim is in, or nobody's. */
  hirer: CompanyId | null;
  /** What is unusual here, in one line, for the list and the briefing. */
  twist: string;
  brief: Line[];
  won: Line[];
  lost: Line[];
  map(): GameMap;
  /** Seat 0 is the player. A seat with no level does nothing by itself. */
  seats(level: Level): Seat[];
  /** Claimed islands pay nothing in a mission unless `rent` is given here: the timber in each is measured out. */
  rules?: Twist;
  /** The same at every level, so nobody is asked how hard it should be. */
  fixed?: boolean;
  /** What already stands when the battle begins. */
  setup?(s: Stage, level: Level): void;
  goals: Goal[];
  /** Goals are met one at a time, in order, and later ones are not shown yet. */
  inOrder?: boolean;
  /** The last thing to happen when it is won, however it was won. */
  ending?(s: Stage): void;
  /** Ways to lose besides losing the hall. */
  fails?: { why: string; when(s: Stage): boolean }[];
  beats?: Beat[];
}
