import type { Level } from '../ai/captain';
import type { Line, Mission } from '../campaign/mission';
import { ACTS, missionById, MISSIONS, planFor } from '../campaign/missions';
import { missionWon, progress, saveProgress } from '../game/saves';
import { COMPANIES } from '../sim/rules';
import { FACES } from '../ui/faces';
import { el } from '../ui/hud';
import { clock, tally } from './ended';
import { heading, type Menus, type Mode, type Screen } from './menus';

const LEVELS: [Level, string][] = [['gentle', 'Gentle'], ['steady', 'Steady'], ['fierce', 'Fierce']];
const level = (): Level => (LEVELS.some(([l]) => l === progress.flags.level) ? (progress.flags.level as Level) : 'gentle');

const isWon = (m: Mission) => !!progress.missions[m.id];
const isDone = (m: Mission) => isWon(m) || !!progress.flags[`skipped ${m.id}`];
/** Missions open one after another. */
const isOpen = (i: number) => MISSIONS.slice(0, i).every(isDone) || isDone(MISSIONS[i]);
const nextUp = () => MISSIONS.find(m => !isDone(m)) ?? null;

function said(lines: Line[]): HTMLElement[] {
  return lines.map(l => {
    const d = el('div', 'said', `${FACES[l.who].svg}<div><strong>${FACES[l.who].name}</strong><span></span></div>`);
    d.querySelector('span')!.textContent = l.text;
    return d;
  });
}

const list: Screen = (s, m) => {
  s.classList.add('broad');
  const next = nextUp();
  s.append(heading('Campaign'), el('p', '', next
    ? 'You are Pim Underhay, a bridge builder hired by whoever is losing.'
    : `${MISSIONS.every(isWon) ? 'You have won every mission.' : 'Every mission is open, and some are still to be won.'} Any of them can be played again.`));
  let i = 0;
  const grid = el('div', 'missions');
  for (const act of ACTS) {
    const h = el('h3');
    h.textContent = act.name;
    grid.append(h);
    for (const mission of act.missions) {
      const n = i++, open = isOpen(n), record = progress.missions[mission.id];
      const b = m.button('', () => m.open(briefing(mission)), record ? 'won' : mission === next ? 'next' : '');
      const small = el('small');
      small.textContent = record ? `Won in ${clock(record.best)}` : open ? mission.twist : 'Win the mission before it first';
      b.append(`${n + 1}. ${mission.name}`, small);
      b.disabled = !open;
      if (mission === next) b.dataset.first = '';
      grid.append(b);
    }
  }
  s.append(grid, m.row(m.backButton()));
};

const briefing = (mission: Mission): Screen => (s, m) => {
  s.append(heading(`${MISSIONS.indexOf(mission) + 1}. ${mission.name}`));
  const pay = el('p');
  pay.textContent = `In ${mission.hirer ? `the pay of ${COMPANIES[mission.hirer].name.replace('The ', 'the ')}` : "nobody's pay"}. ${mission.twist}`;
  s.append(pay, ...said(mission.brief));
  if (!mission.fixed) s.append(m.pick<Level>('How hard', LEVELS, level, v => { progress.flags.level = v; saveProgress(); }));
  const go = m.button('Begin', () => { progress.flags[`tried ${mission.id}`] = true; saveProgress(); m.start(planFor(mission, level())); }, 'big');
  go.dataset.first = '';
  s.append(m.row(m.backButton(), ...(canSkip(mission) ? [skip(m, mission)] : []), go));
};

/** A way past a mission that has been tried. Some puzzles can be stuck in without ever being lost, so a loss is not needed. */
const skip = (m: Menus, mission: Mission) => m.button('Skip this mission', () => { progress.flags[`skipped ${mission.id}`] = true; saveProgress(); home(m); });
const canSkip = (mission: Mission) => !isDone(mission) && !!progress.flags[`tried ${mission.id}`] && mission !== MISSIONS[MISSIONS.length - 1];

function home(m: Menus) { m.home(); m.open(list); }

/** The campaign: a list of missions, a briefing before each and a word after it. */
export const campaign: Mode = {
  id: 'campaign',
  name: 'Campaign',
  blurb: `${MISSIONS.length} battles, each with a twist. The first three teach the game.`,
  open: list,
  saveName: battle => missionById(battle.plan.mission!.id).name,
  finished(battle, won) {
    const { id, level } = battle.plan.mission!;
    if (won) missionWon(id, battle.world.state.tick, level);
  },
  ended(battle, won) {
    const { id } = battle.plan.mission!, mission = missionById(id), n = MISSIONS.indexOf(mission);
    return (s, m) => {
      s.append(heading(won ? `${mission.name}: won` : `${mission.name}: lost`));
      if (!won) {
        const why = el('p');
        why.textContent = battle.story?.memory.lost || 'Your hall burnt down.';
        s.append(why);
      }
      s.append(...said(won ? mission.won : mission.lost), tally(battle));
      const again = m.button(won ? 'Play it again' : 'Try again', () => m.start(battle.plan));
      const row = m.row(), after = MISSIONS[n + 1];
      if (won && after) {
        const go = m.button(`Next: ${after.name}`, () => { home(m); m.open(briefing(after)); }, 'big');
        go.dataset.first = '';
        s.append(go);
      } else if (!won) {
        again.dataset.first = '';
        if (after && !isDone(mission)) row.append(skip(m, mission));
      }
      row.prepend(again);
      row.append(m.button('Missions', () => home(m)));
      s.append(row);
    };
  },
};
