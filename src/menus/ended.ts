import type { Battle } from '../game/battle';
import { escapeHtml } from '../game/sides';
import { TICKS } from '../sim/rules';
import { el } from '../ui/hud';
import { heading, type Screen } from './menus';
import { newSeed } from './seed';

export const clock = (ticks: number) => { const t = Math.floor(ticks / TICKS); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/** What each side did, for any end screen. */
export function tally(battle: Battle): HTMLElement {
  const w = battle.world, order = { me: 0, ally: 1, foe: 2 };
  const all = [...w.state.players].sort((a, b) => order[battle.sides[a.id].side] - order[battle.sides[b.id].side]);
  const line = (name: string, cell: (p: (typeof all)[number]) => string | number, tag = 'td') => `<tr><${tag}>${name}</${tag}>${all.map(p => `<${tag}>${cell(p)}</${tag}>`).join('')}</tr>`;
  return el('table', '', line(clock(w.state.tick), p => escapeHtml(battle.sides[p.id].label), 'th') + ([['Spans laid', 'laid'], ['Guns and works built', 'built'], ['Timber hauled', 'hauled'], ['Planks lost', 'lost'], ['of those, to fire', 'burnt']] as const)
    .map(([n, k]) => line(n, p => p.stats[k])).join(''));
}

/** The usual end of a battle. */
export const ended = (battle: Battle, won: boolean): Screen => (s, m) => {
  s.append(heading(won ? 'You win' : 'Your hall has burnt'));
  s.append(el('p', '', won ? 'Their roofs are boats again, and they are sailing away.' : 'The town flips its roofs over and sails away. There will be other islands.'));
  s.append(tally(battle), m.row(
    m.button('Fight again', () => m.start({ ...battle.plan, seed: newSeed(), coach: false })),
    m.button('Main menu', () => m.home()),
  ));
};
