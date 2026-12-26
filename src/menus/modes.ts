import type { Mode } from './menus';
import { versus } from './online';
import { skirmish } from './skirmish';

/** The ways to play, in the order the main menu shows them. */
export const MODES: Mode[] = [skirmish, versus];
