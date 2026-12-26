import { BUILDS, PIECES, type PieceType } from '../sim/rules';
import { BUILD_ORDER, buildKey, el } from '../ui/hud';
import type { Screen } from './menus';

export const howTo: Screen = (s, m) => {
  s.classList.add('broad');
  s.append(el('h2', '', 'How to play'), el('p', '', 'Lay bridges to reach shipwrecks for timber. Plant guns on your bridges and islands. They fire by themselves. Take the rival hall from 100 to 0 to win.'));
  s.append(el('table', '', BUILD_ORDER.map((b, i) => `<tr><th>${BUILDS[b].name}</th><td>${BUILDS[b].cost}</td><td>${BUILDS[b].blurb} Beaten by ${BUILDS[b].beatenBy}.${BUILDS[b].only ? ' Only the Kitehands have it.' : ''}</td><td><kbd>${buildKey(i)}</kbd></td></tr>`).join('')));
  s.append(el('p', '', `Every span costs 1 timber. ${(Object.keys(PIECES) as PieceType[]).map(p => `<b>${PIECES[p].name}</b>: ${PIECES[p].blurb}`).join(' ')}`));
  s.append(el('p', '', 'Fire takes the next plank every 3 seconds. Cut ahead of it with the Axe <kbd>X</kbd>, lift a drawbridge, or keep a Pump close. After 12 minutes a dry wind doubles its speed. Hall roofs are damp for the first 4 minutes and take half harm.'));
  s.append(el('p', '', '<kbd>1</kbd> to <kbd>3</kbd> pick a span, <kbd>R</kbd> turns it, <kbd>T</kbd> takes the torch, right-click puts a tool away. Drag or <kbd>W A S D</kbd> to look around, wheel to zoom, <kbd>Space</kbd> to pause, <kbd>F</kbd> for speed, <kbd>H</kbd> to go home.'));
  s.append(m.row(m.backButton()));
};
