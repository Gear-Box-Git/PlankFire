import { howTo } from './howto';
import { heading, type Screen } from './menus';
import { options } from './options';

export const paused: Screen = (s, m) => {
  const battle = m.host.battle(), mode = m.host.mode(battle);
  s.classList.add('narrow');
  const add = (text: string, act: () => void) => s.append(m.button(text, act, 'wide'));
  s.append(heading(mode.live ? 'The battle goes on' : 'Paused'));
  add('Back to the battle', () => m.back());
  add('How to play', () => m.open(howTo));
  add('Settings', () => m.open(options));
  if (!mode.live) add('Start this battle again', () => m.start(battle.plan));
  add('Give up this battle', () => { mode.left?.(battle); m.home(); });
};
