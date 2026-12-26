import type { Battle } from '../game/battle';
import { TICKS } from '../sim/rules';
import { el } from '../ui/hud';
import { heading, type Screen } from './menus';
import { newSeed } from './seed';

export const clock = (ticks: number) => { const t = Math.floor(ticks / TICKS); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/** What each side did, for any end screen. */
export function tally(battle: Battle): HTMLElement {
  const w = battle.world, me = w.state.players[battle.me], foe = w.state.players.find(p => w.hostile(p.id, battle.me))!;
  return el('table', '', `<tr><th>${clock(w.state.tick)}</th><th>You</th><th>Rival</th></tr>` + ([['Spans laid', 'laid'], ['Guns and works built', 'built'], ['Timber hauled', 'hauled'], ['Planks lost', 'lost'], ['of those, to fire', 'burnt']] as const)
    .map(([n, k]) => `<tr><td>${n}</td><td>${me.stats[k]}</td><td>${foe.stats[k]}</td></tr>`).join(''));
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
