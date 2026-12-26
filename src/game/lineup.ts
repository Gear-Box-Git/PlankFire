import type { Level } from '../ai/captain';
import { COMPANIES, type CompanyId } from '../sim/rules';
import type { Seat } from './battle';

export type Lineup = 'duel' | 'pairs' | 'four';

/** The shapes a battle can take. `teams` gives the team of each seat; seats 0 and 1 are neighbours on a four-cornered map. */
export const LINEUPS: Record<Lineup, { name: string; blurb: string; teams: number[] }> = {
  duel: { name: '1 against 1', blurb: 'You and one rival.', teams: [0, 1] },
  pairs: { name: '2 against 2', blurb: 'You and a partner share your bridges, supply and timber. The last side with a hall wins.', teams: [0, 0, 1, 1] },
  four: { name: 'Four-way war', blurb: 'Everyone for themselves, one in each corner. The last hall standing wins.', teams: [0, 1, 2, 3] },
};

/**
 * Seats for a battle against computers, with the person in seat 0. Companies are shared out by `n`, any
 * whole number, so that everyone differs as far as possible and rivals change from battle to battle.
 */
export function seatsFor(lineup: Lineup, company: CompanyId, level: Level, n: number): Seat[] {
  const rest = (Object.keys(COMPANIES) as CompanyId[]).filter(c => c !== company);
  if (n % 2) rest.reverse();
  const order = [company, ...rest];
  return LINEUPS[lineup].teams.map((team, i) => ({ company: i ? order[i % order.length] : company, team, ...(i ? { level } : {}) }));
}
