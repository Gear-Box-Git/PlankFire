import { dropAuto } from '../game/saves';
import { el } from '../ui/hud';
import { howTo } from './howto';
import { heading, type Screen } from './menus';
import { options } from './options';
import { autosave, saveBattle } from './saving';

export const paused: Screen = (s, m) => {
  const battle = m.host.battle(), mode = m.host.mode(battle);
  s.classList.add('narrow');
  const add = (text: string, act: () => void) => s.append(m.button(text, act, 'wide'));
  const leave = () => { if (!battle.over) mode.left?.(battle); m.home(); };
  s.append(heading(mode.live ? 'The battle goes on' : 'Paused'));
  add('Back to the battle', () => m.back());
  if (!mode.live && !battle.over) add('Save this battle', () => m.open(saveBattle));
  add('How to play', () => m.open(howTo));
  add('Settings', () => m.open(options));
  if (!mode.live) add('Start this battle again', () => { dropAuto(battle.id); m.start(battle.plan); });
  if (mode.live) add('Give up this battle', leave);
  else add('Leave for the main menu', () => (autosave(m) ? leave() : m.open(lost(leave))));
};

const lost = (leave: () => void): Screen => (s, m) => {
  s.classList.add('narrow');
  s.append(heading('This battle will be lost'), el('p', '', 'This computer or browser would not store it. It may be out of space, or in a private window.'),
    m.button('Stay', () => m.back(), 'wide'), m.button('Leave anyway', leave, 'wide'));
};
