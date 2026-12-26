import '@fontsource/grenze/latin-700.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya-sans/latin-800.css';
import './ui/style.css';
import pkg from '../package.json';
import type { Level } from './ai/captain';
import { Sound } from './audio/sound';
import { Battle, type BattlePlan } from './game/battle';
import { saveSettings, settings } from './game/settings';
import { BattleView } from './render/view';
import { BUILDS, COMPANIES, PIECES, TICKS, type CompanyId, type PieceType } from './sim/rules';
import { World } from './sim/world';
import { BUILD_ORDER, buildKey, el } from './ui/hud';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLDivElement>('#ui')!;
const sound = new Sound();
const params = new URLSearchParams(location.search);
const seed = () => Number(params.get('seed')) || Math.floor(Math.random() * 1e9);

let battle: Battle;
let cover: HTMLElement | null = null;
let choice: { company: CompanyId; level: Level } = { company: 'ironwrights', level: settings.taught ? 'steady' : 'gentle' };

let view: BattleView;
try {
  view = new BattleView(canvas, World.create({ seed: 1, players: [{ company: 'ironwrights' }, { company: 'tallow' }] }));
} catch (e) {
  ui.innerHTML = '<div class="cover"><div class="sheet"><h2>Plankfire could not start</h2><p>It needs 3D graphics (WebGL 2), and this computer or browser has them turned off. Updating your graphics driver or browser usually fixes this.</p></div></div>';
  throw e;
}

function show(node: HTMLElement | null) {
  cover?.remove();
  cover = node;
  if (node) ui.append(node);
}

function sheet(cls = ''): [HTMLElement, HTMLElement] {
  const c = el('div', `cover ${cls}`), s = el('div', 'sheet');
  c.append(s);
  return [c, s];
}

function button(text: string, act: () => void, cls = '') {
  const b = el('button', cls);
  b.textContent = text;
  b.onclick = () => { sound.wake(); sound.click(); act(); };
  return b;
}

function start(plan: BattlePlan) {
  battle?.dispose();
  battle = new Battle(canvas, view, sound, plan, ended, pause);
  sound.playing = true;
  if (plan.watch) return;
  ui.prepend(battle.hud.root);
  show(null);
}

/** One of the other companies. */
function anyone(not: CompanyId): CompanyId {
  const others = (Object.keys(COMPANIES) as CompanyId[]).filter(c => c !== not);
  return others[Math.floor(Math.random() * others.length)];
}
function matched() {
  const company = anyone('ironwrights');
  return { company, rival: anyone(company) };
}

/** Two computers fight behind the title. */
const demo = () => start({ seed: seed(), ...matched(), level: 'fierce', coach: false, watch: true });

function play() {
  const rival = anyone(choice.company);
  start({ seed: seed(), company: choice.company, rival, level: choice.level, coach: !settings.taught });
}

// ---- screens ----

function title() {
  demo();
  const [c, s] = sheet('title');
  s.append(el('h1', '', 'Plankfire'), el('p', '', "Push your planks across the sky, plant guns on them, and burn down your rival's Great Hall before they burn yours."));
  const pick = <T extends string>(label: string, options: [T, string][], now: () => T, set: (v: T) => void, note?: (v: T) => string) => {
    const row = el('div', 'row'), blurb = el('p');
    const paint = () => { row.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', options[i][0] === now())); if (note) blurb.textContent = note(now()); };
    for (const [v, text] of options) row.append(button(text, () => { set(v); paint(); }));
    paint();
    s.append(el('h3', '', label), row);
    if (note) s.append(blurb);
  };
  pick<CompanyId>('Your company', [['ironwrights', 'The Ironwrights'], ['tallow', 'The Tallow Company'], ['kitehands', 'The Kitehands']], () => choice.company, v => (choice.company = v), v => COMPANIES[v].blurb);
  pick<Level>('Your rival', [['gentle', 'Gentle'], ['steady', 'Steady'], ['fierce', 'Fierce']], () => choice.level, v => (choice.level = v));
  s.append(button('Start the battle', play, 'big'));
  const row = el('div', 'row');
  row.style.marginTop = '10px';
  row.append(button('How to play', () => howTo(title2)), button('Settings', () => options(title2)));
  s.append(row, el('div', 'version', `Early version ${pkg.version}: one battle against the computer.`));
  const title2 = () => show(c);
  show(c);
}

function howTo(back: () => void) {
  const [c, s] = sheet();
  s.style.width = 'min(760px, 94vw)';
  s.append(el('h2', '', 'How to play'), el('p', '', 'Lay bridges to reach shipwrecks for timber. Plant guns on your bridges and islands. They fire by themselves. Take the rival hall from 100 to 0 to win.'));
  s.append(el('table', '', BUILD_ORDER.map((b, i) => `<tr><th>${BUILDS[b].name}</th><td>${BUILDS[b].cost}</td><td>${BUILDS[b].blurb} Beaten by ${BUILDS[b].beatenBy}.${BUILDS[b].only ? ' Only the Kitehands have it.' : ''}</td><td><kbd>${buildKey(i)}</kbd></td></tr>`).join('')));
  s.append(el('p', '', `Every span costs 1 timber. ${(Object.keys(PIECES) as PieceType[]).map(p => `<b>${PIECES[p].name}</b>: ${PIECES[p].blurb}`).join(' ')}`));
  s.append(el('p', '', 'Fire takes the next plank every 3 seconds. Cut ahead of it with the Axe <kbd>X</kbd>, lift a drawbridge, or keep a Pump close. After 12 minutes a dry wind doubles its speed. Hall roofs are damp for the first 4 minutes and take half harm.'));
  s.append(el('p', '', '<kbd>1</kbd> to <kbd>3</kbd> pick a span, <kbd>R</kbd> turns it, <kbd>T</kbd> takes the torch, right-click puts a tool away. Drag or <kbd>W A S D</kbd> to look around, wheel to zoom, <kbd>Space</kbd> to pause, <kbd>F</kbd> for speed, <kbd>H</kbd> to go home.'));
  s.append(button('Back', back));
  show(c);
}

function options(back: () => void) {
  const [c, s] = sheet();
  s.append(el('h2', '', 'Settings'));
  const slide = (text: string, key: 'volume' | 'music') => {
    const l = el('label', '', text), i = el('input');
    i.type = 'range'; i.min = '0'; i.max = '1'; i.step = '0.05'; i.value = String(settings[key]);
    i.oninput = () => { settings[key] = sound[key] = Number(i.value); sound.levels(); saveSettings(); };
    l.append(i);
    s.append(l);
  };
  slide('Sound', 'volume');
  slide('Music', 'music');
  const row = el('div', 'row');
  for (const [p, name] of [[1, 'Fine'], [2, 'Classic'], [3, 'Chunky']] as const) {
    const b = button(name, () => { settings.pixel = view.pixel = p; saveSettings(); fit(); row.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
    b.classList.toggle('on', settings.pixel === p);
    row.append(b);
  }
  s.append(el('h3', '', 'Pixels'), row);
  const tips = button(settings.taught ? 'Show the first-battle tips again' : 'First-battle tips are on', () => { settings.taught = false; saveSettings(); tips.textContent = 'First-battle tips are on'; });
  const last = el('div', 'row');
  last.append(tips, button('Back', back));
  s.append(last);
  show(c);
}

function pause() {
  if (battle.over || battle.plan.watch) return;
  if (battle.paused) { battle.paused = false; show(null); return; }
  battle.paused = true;
  const [c, s] = sheet();
  const again = () => show(c);
  s.style.width = '340px';
  s.append(el('h2', '', 'Paused'));
  for (const [text, act] of [
    ['Back to the battle', pause], ['How to play', () => howTo(again)], ['Settings', () => options(again)], ['Give up this battle', title],
  ] as [string, () => void][]) { const b = button(text, act); b.style.cssText = 'display:block;width:100%;margin-bottom:8px'; s.append(b); }
  show(c);
}

function ended(won: boolean) {
  if (battle.plan.watch) { demo(); return; }
  const w = battle.world, [c, s] = sheet(), [me, foe] = w.state.players;
  const t = Math.floor(w.state.tick / TICKS);
  s.append(el('h2', '', won ? 'You win' : 'Your hall has burnt'));
  s.append(el('p', '', won ? 'Their roofs are boats again, and they are sailing away.' : 'The town flips its roofs over and sails away. There will be other islands.'));
  s.append(el('table', '', `<tr><th>${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</th><th>You</th><th>Rival</th></tr>` + ([['Spans laid', 'laid'], ['Guns and works built', 'built'], ['Timber hauled', 'hauled'], ['Planks lost', 'lost'], ['of those, to fire', 'burnt']] as const)
    .map(([n, k]) => `<tr><td>${n}</td><td>${me.stats[k]}</td><td>${foe.stats[k]}</td></tr>`).join('')));
  const row = el('div', 'row');
  row.append(button('Fight again', play), button('Main menu', title));
  s.append(row);
  show(c);
}

// ---- the loop ----

function fit() { view.resize(window.innerWidth, window.innerHeight); }
addEventListener('resize', fit);
addEventListener('pointerdown', () => sound.wake());
document.addEventListener('visibilitychange', () => { if (document.hidden && !battle.paused) pause(); });

view.pixel = settings.pixel;
sound.volume = settings.volume;
sound.music = settings.music;
fit();
title();

let last = performance.now();
let held = false; // tests hold the loop and step it by hand
function loop(now: number) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (held) return;
  battle.frame(dt);
  sound.tick(dt);
}
requestAnimationFrame(loop);

/** For automated play: tools/playtest.mjs drives the real game through this. */
Object.assign(window, {
  plankfire: {
    get battle() { return battle; },
    view, start, hold: (on: boolean) => (held = on),
  },
});
