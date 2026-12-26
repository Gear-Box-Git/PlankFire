import type { Level } from '../ai/captain';
import { LINEUPS, seatsFor, type Lineup } from '../game/lineup';
import { settings } from '../game/settings';
import { COMPANIES, MAPS, type CompanyId, type MapStyle } from '../sim/rules';
import { heading, type Mode } from './menus';
import { newSeed } from './seed';

const choice: { lineup: Lineup; company: CompanyId; level: Level; map: MapStyle | 'any' } = { lineup: 'duel', company: 'ironwrights', level: settings.taught ? 'steady' : 'gentle', map: 'any' };

/** One battle against computers on a fresh map: one rival, two with a partner beside you, or three. */
export const skirmish: Mode = {
  id: 'skirmish',
  name: 'Single battle',
  blurb: 'One battle against the computer, on a map nobody has seen before.',
  open(s, m) {
    s.append(
      heading('Single battle'),
      m.pick<Lineup>('Sides', (Object.keys(LINEUPS) as Lineup[]).map(k => [k, LINEUPS[k].name] as const), () => choice.lineup, v => (choice.lineup = v), v => LINEUPS[v].blurb),
      m.pick<CompanyId>('Your company', (Object.keys(COMPANIES) as CompanyId[]).map(k => [k, COMPANIES[k].name.replace(/^The | Company$/g, '')] as const), () => choice.company, v => (choice.company = v), v => COMPANIES[v].blurb),
      m.pick<MapStyle | 'any'>('Islands', [['any', 'Any'], ...(Object.keys(MAPS.styles) as MapStyle[]).map(k => [k, MAPS.styles[k].name] as const)], () => choice.map, v => (choice.map = v), v => v === 'any' ? 'Let the wind decide.' : MAPS.styles[v].blurb),
      m.pick<Level>('The computer', [['gentle', 'Gentle'], ['steady', 'Steady'], ['fierce', 'Fierce']], () => choice.level, v => (choice.level = v)),
    );
    const go = m.button('Start the battle', () => {
      const seed = newSeed();
      m.start({ mode: 'skirmish', seed, style: choice.map === 'any' ? undefined : choice.map, seats: seatsFor(choice.lineup, choice.company, choice.level, seed), coach: !settings.taught });
    }, 'big');
    go.dataset.first = '';
    s.append(go, m.row(m.backButton()));
  },
};
