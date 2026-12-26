import type { Level } from '../ai/captain';

/** The player's seat, and the first rival's, in every mission. */
export const HOME = 0;
export const RIVAL = 1;

/** Seconds for each timber a rival's hall gives, where the odds are against the player. The usual is 4. */
export const PINCH: Record<Level, number> = { gentle: 10, steady: 7, fierce: 4 };

/** Far enough off that it never comes. */
export const NEVER = 1e5;

/** Minutes and seconds left. */
export function clock(seconds: number): string {
  const t = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}
