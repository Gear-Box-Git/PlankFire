import type { Mode } from './menus';
import { campaign } from './campaign';
import { skirmish } from './skirmish';

/** The ways to play, in the order the main menu shows them. */
export const MODES: Mode[] = [campaign, skirmish];
