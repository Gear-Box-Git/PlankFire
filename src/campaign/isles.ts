import { buildMap } from '../sim/map';
import type { GameMap } from '../sim/state';

/** One island of a mission. `home` is the player whose hall stands on it. */
export interface Isle { x: number; z: number; r: number; home?: number; timber?: number }

/** A map laid out by hand. Unlike the scattered ones it need not be the same from both sides. */
export const isles = (name: string, size: number, half: Isle[], seed = 1): GameMap =>
  buildMap({ name, size, mirror: 'none', half }, { s: seed });
