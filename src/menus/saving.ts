import { discard, keep, playable, saves, LIMITS } from '../game/saves';
import { COMPANIES } from '../sim/rules';
import { el } from '../ui/hud';
import { clock } from './ended';
import { heading, type Menus, type Screen } from './menus';

function nameOf(m: Menus) {
  const b = m.host.battle(), mode = m.host.mode(b);
  return mode.saveName?.(b) ?? `${mode.name}, ${COMPANIES[b.world.state.players[b.me].company].name}`;
}

/** Quietly keep the battle going on now, so that closing the game never loses it. Returns false if it could not be stored. */
export function autosave(m: Menus): boolean {
  const b = m.host.battle();
  if (b.plan.watch || b.over || b.world.state.winner >= 0 || m.host.mode(b).live) return true;
  return keep(b.save(), nameOf(m), true) === 'saved';
}

/** Saves the battle, and says how that went. */
export const saveBattle: Screen = (s, m) => {
  const result = keep(m.host.battle().save(), nameOf(m), false);
  s.classList.add('narrow');
  s.append(heading(result === 'saved' ? 'Saved' : 'Not saved'), el('p', '', {
    saved: 'Find it under Saved battles on the main menu.',
    full: `There is room for ${LIMITS.kept} saved battles. Delete one to make room.`,
    failed: 'This computer or browser would not store it. It may be out of space, or in a private window.',
  }[result]));
  if (result === 'full') s.append(m.button('Saved battles', () => m.replace(savedBattles), 'wide'));
  s.append(m.button('Back', () => m.back(), 'wide'));
};

const when = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const savedBattles: Screen = (s, m) => {
  const list = el('div', 'saves'), all = saves();
  s.classList.add('broad');
  s.append(heading('Saved battles'));
  for (const save of all) {
    const line = el('div', 'save'), text = el('div', '', '<b></b><small></small>');
    const ok = playable(save);
    text.querySelector('b')!.textContent = save.name;
    text.querySelector('small')!.textContent = `${save.auto ? 'Kept automatically' : 'Saved'} ${when(save.at)}, ${ok ? `${clock(save.battle.state.tick)} into the battle` : 'from another version of the game, which this one cannot open'}`;
    const load = m.button('Play', () => m.resume(save));
    load.disabled = !ok;
    const gone = m.button('Delete', () => {
      if (!gone.classList.contains('warn')) { gone.classList.add('warn'); gone.textContent = 'Really delete?'; return; }
      discard(save.key);
      m.refresh();
    });
    gone.onblur = () => { gone.classList.remove('warn'); gone.textContent = 'Delete'; };
    line.append(text, load, gone);
    list.append(line);
  }
  s.append(all.length ? list : el('p', '', 'Nothing is saved yet.'), m.row(m.backButton()));
};
