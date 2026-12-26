import pkg from '../../package.json';
import { el } from '../ui/hud';
import { howTo } from './howto';
import type { Screen } from './menus';
import { MODES } from './modes';
import { options } from './options';

const desktop = navigator.userAgent.includes('Electron');

/** The main menu. */
export const title: Screen = (s, m) => {
  s.classList.add('main');
  s.append(el('h1', '', 'Plankfire'), el('p', '', "Push your planks across the sky, plant guns on them, and burn down your rival's Great Hall before they burn yours."));
  MODES.forEach((mode, i) => {
    const b = m.button(mode.name, () => m.open(mode.open), i ? 'wide' : 'big');
    b.title = mode.blurb;
    s.append(b);
  });
  s.append(m.button('How to play', () => m.open(howTo), 'wide'), m.button('Settings', () => m.open(options), 'wide'));
  if (desktop) s.append(m.button('Quit', () => window.close(), 'wide'));
  s.append(el('div', 'version', `Early version ${pkg.version}`));
};
