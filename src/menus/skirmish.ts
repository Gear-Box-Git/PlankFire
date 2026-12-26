import type { Level } from '../ai/captain';
import { settings } from '../game/settings';
import { COMPANIES, type CompanyId } from '../sim/rules';
import { heading, type Mode } from './menus';
import { newSeed } from './seed';

const choice: { company: CompanyId; level: Level } = { company: 'ironwrights', level: settings.taught ? 'steady' : 'gentle' };

/** One battle against the computer on a fresh map. */
export const skirmish: Mode = {
  id: 'skirmish',
  name: 'Single battle',
  blurb: 'One battle against the computer, on a map nobody has seen before.',
  open(s, m) {
    s.append(
      heading('Single battle'),
      m.pick<CompanyId>('Your company', [['ironwrights', 'The Ironwrights'], ['tallow', 'The Tallow Company']], () => choice.company, v => (choice.company = v), v => COMPANIES[v].blurb),
      m.pick<Level>('Your rival', [['gentle', 'Gentle'], ['steady', 'Steady'], ['fierce', 'Fierce']], () => choice.level, v => (choice.level = v)),
    );
    const go = m.button('Start the battle', () => m.start({
      mode: 'skirmish', seed: newSeed(), coach: !settings.taught,
      seats: [{ company: choice.company }, { company: choice.company === 'tallow' ? 'ironwrights' : 'tallow', level: choice.level }],
    }), 'big');
    go.dataset.first = '';
    s.append(go, m.row(m.backButton()));
  },
};
