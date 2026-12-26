import pkg from '../../package.json';
import { playable, saves } from '../game/saves';
import { el } from '../ui/hud';
import { clock } from './ended';
import { howTo } from './howto';
import type { Screen } from './menus';
import { MODES } from './modes';
import { options } from './options';
import { savedBattles } from './saving';

const desktop = navigator.userAgent.includes('Electron');

/** The main menu. */
export const title: Screen = (s, m) => {
  s.classList.add('main');
  s.append(el('h1', '', 'Plankfire'), el('p', '', "Push your planks across the sky, plant guns on them, and burn down your rival's Great Hall before they burn yours."));
  const kept = saves(), last = kept.find(playable);
  if (last) {
    const b = m.button('Continue', () => m.resume(last), 'big');
    b.append(el('small', '', ''));
    b.lastElementChild!.textContent = `${last.name}, ${clock(last.battle.state.tick)}`;
    s.append(b);
  }
  MODES.forEach((mode, i) => {
    const b = m.button(mode.name, () => m.open(mode.open), i || last ? 'wide' : 'big');
    b.title = mode.blurb;
    s.append(b);
  });
  if (kept.length) s.append(m.button('Saved battles', () => m.open(savedBattles), 'wide'));
  s.append(m.button('How to play', () => m.open(howTo), 'wide'), m.button('Settings', () => m.open(options), 'wide'));
  if (desktop) s.append(m.button('Quit', () => window.close(), 'wide'));
  s.append(el('div', 'version', `Early version ${pkg.version}`));
};
