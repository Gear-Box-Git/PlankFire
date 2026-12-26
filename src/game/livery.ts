import { COMPANIES, type CompanyId } from '../sim/rules';
import type { Player } from '../sim/state';

/** A company in a colour, such as `tallow:b5281c`. A string, so that models can be kept by it. */
export type Livery = `${CompanyId}:${string}`;

export const companyOf = (l: Livery) => l.slice(0, l.indexOf(':')) as CompanyId;
export const colorOf = (l: Livery) => parseInt(l.slice(l.indexOf(':') + 1), 16);
const livery = (c: CompanyId, color: number): Livery => `${c}:${color.toString(16).padStart(6, '0')}`;

const BLUE = COMPANIES.ironwrights.color, RED = COMPANIES.tallow.color, GOLD = COMPANIES.kitehands.color;
const SPARE = [0x3f8c3c, 0x7a43a8, 0xd8d0bd]; // green, violet, sailcloth
/** Two against two: cold colours against warm ones, so that friend and foe are told apart at a glance. */
const COLD = [BLUE, 0x2f9c86], WARM = [RED, GOLD];

/**
 * What everyone wears. A company flies its own colour; if two players share a company, the later one
 * gets a spare. With partners, each side has a pair of colours that go together.
 */
export function liveries(players: Pick<Player, 'company' | 'team' | 'color'>[]): Livery[] {
  // A coat of one's own comes first, and the rest are dressed as if they were alone.
  if (players.some(p => p.color !== undefined)) {
    const rest = liveries(players.filter(p => p.color === undefined));
    return players.map(p => (p.color === undefined ? rest.shift()! : livery(p.company, p.color)));
  }
  const teams = [...new Set(players.map(p => p.team))];
  const paired = teams.length === 2 && players.length > 2 && teams.every(t => players.filter(p => p.team === t).length <= 2);
  if (paired) {
    const out: Livery[] = [];
    // Whichever side is better suited to the cold pair gets it.
    const suits = (t: number) => players.filter(p => p.team === t).reduce((n, p) => n + (p.company === 'ironwrights' ? 1 : -1), 0);
    const cold = suits(teams[1]) > suits(teams[0]) ? teams[1] : teams[0];
    for (const t of teams) {
      const pair = t === cold ? COLD : WARM, ids = players.flatMap((p, i) => (p.team === t ? [i] : []));
      if (ids.length === 2 && COMPANIES[players[ids[1]].company].color === pair[0] && COMPANIES[players[ids[0]].company].color !== pair[0]) ids.reverse();
      if (ids.length === 2 && COMPANIES[players[ids[0]].company].color === pair[1] && COMPANIES[players[ids[1]].company].color !== pair[1]) ids.reverse();
      ids.forEach((i, n) => (out[i] = livery(players[i].company, pair[n])));
    }
    return out;
  }
  const used = new Set<number>(), out: Livery[] = [];
  players.forEach((p, i) => { const own = COMPANIES[p.company].color; if (!used.has(own)) { used.add(own); out[i] = livery(p.company, own); } });
  players.forEach((p, i) => {
    if (out[i]) return;
    const color = SPARE.find(c => !used.has(c)) ?? COMPANIES[p.company].color;
    used.add(color);
    out[i] = livery(p.company, color);
  });
  return out;
}

const NAMES: Record<number, string> = { [BLUE]: 'Blue', [RED]: 'Red', [GOLD]: 'Yellow', [COLD[1]]: 'Teal', [SPARE[0]]: 'Green', [SPARE[1]]: 'Violet', [SPARE[2]]: 'White' };
export const colorName = (l: Livery) => NAMES[colorOf(l)] ?? 'Rival';

/** The colour of a panel that belongs to somebody: darker, so that white writing shows on it. */
export function panelColor(l: Livery): string {
  const c = colorOf(l), dim = (v: number) => Math.round(v * 0.62);
  return `rgb(${dim(c >> 16)}, ${dim((c >> 8) & 255)}, ${dim(c & 255)})`;
}
