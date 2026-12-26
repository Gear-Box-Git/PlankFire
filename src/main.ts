import '@fontsource/grenze/latin-700.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya-sans/latin-800.css';
import './ui/style.css';
import { Sound } from './audio/sound';
import { Captain } from './ai/captain';
import { MISSIONS, planFor } from './campaign/missions';
import { Battle, type BattlePlan } from './game/battle';
import { fits } from './game/aim';
import type { Feed } from './game/feed';
import { dropAuto, type SavedBattle } from './game/saves';
import { desktop } from './game/screen';
import { settings, whenSettingsChange } from './game/settings';
import { anyCompany } from './menus/companies';
import { ended } from './menus/ended';
import { Menus } from './menus/menus';
import { MODES } from './menus/modes';
import { paused } from './menus/pause';
import { autosave } from './menus/saving';
import { newSeed } from './menus/seed';
import { skirmish } from './menus/skirmish';
import { title } from './menus/title';
import { BattleView } from './render/view';
import { TICKS } from './sim/rules';
import { World } from './sim/world';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLDivElement>('#ui')!;
const sound = new Sound();

let battle: Battle;
let menus: Menus; // made after the first battle, the one behind it
let savedAt = 0; // tick of the last autosave
let view: BattleView;
try {
  view = new BattleView(canvas, World.create({ seed: 1, players: [{ company: 'ironwrights' }, { company: 'tallow' }] }));
} catch (e) {
  ui.innerHTML = '<div class="cover"><div class="sheet"><h2>Plankfire could not start</h2><p>It needs 3D graphics (WebGL 2), and this computer or browser has them turned off. Updating your graphics driver or browser usually fixes this.</p></div></div>';
  throw e;
}

const modeOf = (b: Battle) => MODES.find(m => m.id === b.plan.mode) ?? skirmish;

function start(plan: BattlePlan, saved?: SavedBattle, feed?: Feed) {
  battle?.dispose();
  battle = new Battle(canvas, view, sound, structuredClone(plan), over, pause, saved, feed);
  battle.covered = () => menus?.isOpen ?? false;
  battle.onOver = won => { dropAuto(battle.id); if (!battle.plan.watch) modeOf(battle).finished?.(battle, won); };
  savedAt = battle.world.state.tick;
  if (!plan.watch) ui.prepend(battle.hud.root);
}

/** Two computers fight behind the main menu. */
const demo = () => {
  const company = anyCompany();
  start({ seed: newSeed(), watch: true, seats: [{ company, level: 'fierce' }, { company: anyCompany(company), level: 'fierce' }] });
};

function over(won: boolean) {
  if (battle.plan.watch) { demo(); return; }
  menus.close();
  menus.open((modeOf(battle).ended ?? ended)(battle, won));
}

function pause() {
  if (battle.over || battle.plan.watch || menus.isOpen) return;
  battle.paused = !modeOf(battle).live;
  autosave(menus);
  menus.open(paused);
}

demo();
menus = new Menus(ui, { sound, battle: () => battle, mode: modeOf, start, demo }, title);
menus.open(title);

function fit() { view.resize(window.innerWidth, window.innerHeight); }
addEventListener('resize', fit);
document.addEventListener('visibilitychange', () => { if (document.hidden && !modeOf(battle).live) pause(); });
addEventListener('pagehide', () => autosave(menus));

whenSettingsChange(() => {
  for (const k of ['volume', 'music', 'effects', 'ambience'] as const) sound[k] = settings[k];
  sound.mute = settings.mute;
  sound.levels();
  view.steady = !settings.shake;
  ui.classList.toggle('steady', !settings.shake);
  ui.style.setProperty('zoom', String(settings.size));
  if (view.pixel !== settings.pixel) { view.pixel = settings.pixel; fit(); }
});
fit();
if (desktop && settings.full) desktop.fullScreen(true);

// ---- the loop ----

const AUTOSAVE = 60 * TICKS;
let last = performance.now();
let held = false; // tests hold the loop and step it by hand
function loop(now: number) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (held) return;
  battle.frame(dt);
  if (battle.world.state.tick - savedAt >= AUTOSAVE) { savedAt = battle.world.state.tick; autosave(menus); }
  sound.tick(dt);
}
requestAnimationFrame(loop);

/** For automated play: tools/playtest.mjs drives the real game through this. */
Object.assign(window, {
  plankfire: {
    get battle() { return battle; },
    view, start, menus, missions: MISSIONS, planFor, Captain, fits, hold: (on: boolean) => (held = on),
  },
});
