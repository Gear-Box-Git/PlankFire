import { kbd, type Action } from '../game/keys';
import { BUILDS, CLAIM, HALL, LAND, PIECES, type PieceType } from '../sim/rules';
import { BUILD_ORDER, el } from '../ui/hud';
import type { Screen } from './menus';

export const howTo: Screen = (s, m) => {
  s.classList.add('broad');
  s.append(el('h2', '', 'How to play'), el('p', '', 'Lay bridges to reach shipwrecks for timber. Plant guns on your bridges and islands. They fire by themselves. Take the rival hall from 100 to 0 to win.'));
  s.append(el('table', '', BUILD_ORDER.map((b, i) => `<tr><th>${BUILDS[b].name}</th><td>${BUILDS[b].cost}</td><td>${BUILDS[b].blurb} Beaten by ${BUILDS[b].beatenBy}.${BUILDS[b].only ? ' Only the Kitehands have it.' : ''}</td><td>${kbd(`build${i + 1}` as Action)}</td></tr>`).join('')));
  s.append(el('p', '', `Every span costs 1 timber. ${(Object.keys(PIECES) as PieceType[]).map(p => `<b>${PIECES[p].name}</b>: ${PIECES[p].blurb}`).join(' ')}`));
  s.append(el('p', '', `Fire takes the next plank every 3 seconds. Cut ahead of it with the Axe ${kbd('axe')}, lift a drawbridge, or keep a Pump close. After 12 minutes a dry wind doubles its speed, and halls take far more harm. Until ${HALL.dewUntil / 60} minutes their roofs are damp and take little.`));
  s.append(el('p', '', `<b>Claim islands.</b> Keep a bridge to an island for ${CLAIM.free} seconds and your flag goes up. Only its holder can build there and take its timber, and in single battles and online it also pays 1 timber every ${CLAIM.rent} seconds. To take one from a rival, join it with a bridge and break every gun they have on it, then hold on for ${CLAIM.take} seconds. If their own bridge still reaches it, it is then up for grabs, and goes to whoever has the only guns there. A gun on an island keeps it yours.`));
  s.append(el('p', '', `Each side can stand ${LAND.guns} guns on an island away from home, so the rest of the fight is on the bridges. Trundlers will not set out along a way that a rival Swivel covers: knock it out, or go round. A town gives timber faster when it has no wreck to work, and when its hall is burning.`));
  s.append(el('p', '', `${kbd('span1')} ${kbd('span2')} ${kbd('span3')} pick a span, ${kbd('turn')} turns it, ${kbd('torch')} takes the torch, right-click puts a tool away. Drag or ${kbd('up')} ${kbd('left')} ${kbd('down')} ${kbd('right')} to look around, wheel to zoom, <kbd>Space</kbd> to pause, ${kbd('speed')} for speed, ${kbd('home')} to go home. All of these can be changed in the settings.`));
  s.append(m.row(m.backButton()));
};
