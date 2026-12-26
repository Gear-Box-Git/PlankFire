import type { Level } from '../ai/captain';
import { next } from '../sim/rng';
import { BRISK, clock, HOME, PINCH, RIVAL } from './common';
import { isles } from './isles';
import type { Mission } from './mission';
import type { Stage } from './stage';

/** Pim's own coat, now that nobody else's will do. */
const GREEN = 0x3f8c3c;
const THIRD = 2, FOURTH = 3;
const LEVELS = (gentle: number, steady: number, fierce: number): Record<Level, number> => ({ gentle, steady, fierce });

/** "The Middle Wrecks": the island to hold, for how long, and how often lightning strikes. */
const MIDDLE = 2, HOLD = 150, BOLT = 8;
/** "The Flagship": timber needed to make her fly again. */
const REFIT = LEVELS(160, 160, 150);
const need = (s: Stage) => s.memory.n.refit;
const alone = (s: Stage) => [RIVAL, THIRD, FOURTH].every(id => !s.player(id).alive);

const hall = (s: Stage, id: number) => `${Math.ceil(s.player(id).hall)} left`;

/** Whose island is it? The side that can walk to it, has a gun on it, and shares it with no rival gun. */
function holder(s: Stage): number {
  const { w } = s, here = (id: number) => s.builds(id, 'gun').some(b => w.state.map.ground[b.cell] === MIDDLE);
  const mine = here(s.me), theirs = here(RIVAL);
  if (mine === theirs) return -1;
  const who = mine ? s.me : RIVAL;
  return s.reached(MIDDLE, who) ? who : -1;
}

/** Why the clock runs, or does not. */
function standing(s: Stage): string {
  if (holder(s) === s.me) return ', yours';
  const guns = (id: number) => s.builds(id, 'gun').some(b => s.w.state.map.ground[b.cell] === MIDDLE);
  if (guns(s.me)) return guns(RIVAL) ? ', stopped by a rival gun' : ', stopped: your bridge is cut';
  return guns(RIVAL) ? ', theirs' : ', nobody there';
}

/** Missions 16 to 18: all three companies have had their turn, and Pim works for nobody. */
export const ACT4: Mission[] = [
  {
    id: 'shared-planks', name: 'Shared Planks', hirer: null,
    twist: 'Two against two. You and your ally walk on each other\'s bridges and feed each other\'s guns.',
    brief: [
      { who: 'grist', text: 'I find myself losing again, Underhay. Carrow and Featherstone have joined up. I have come to hire you.' },
      { who: 'pim', text: 'Not for hire. But they stand between me and the middle wrecks, and I hear something is lying there. Halves?' },
      { who: 'grist', text: 'Halves. And before you ask, I shall not change sides. It was bad for my reputation.' },
    ],
    won: [{ who: 'grist', text: 'Well fought. I counted two moments when I might have betrayed you.' }, { who: 'pim', text: 'Three.' }],
    lost: [{ who: 'pim', text: 'Our guns were a bridge apart all along. Next time we join up sooner.' }],
    map: () => isles('Shared Planks', 43, [
      { x: 5, z: 37, r: 3.9, home: HOME }, { x: 5, z: 5, r: 3.9, home: RIVAL }, { x: 37, z: 37, r: 3.9, home: THIRD }, { x: 37, z: 5, r: 3.9, home: FOURTH },
      { x: 21, z: 21, r: 3.7, timber: 120 }, { x: 21, z: 37, r: 2.3, timber: 50 }, { x: 21, z: 5, r: 2.3, timber: 50 }, { x: 5, z: 21, r: 2.3, timber: 44 }, { x: 37, z: 21, r: 2.3, timber: 44 },
      { x: 13, z: 30, r: 2.1, timber: 36 }, { x: 29, z: 30, r: 2.1, timber: 36 }, { x: 13, z: 12, r: 2.1, timber: 36 }, { x: 29, z: 12, r: 2.1, timber: 36 },
    ], 23),
    seats: level => [
      { company: 'kitehands', team: 0, timber: 16, color: GREEN },
      { company: 'tallow', team: 1, level, name: 'Tam', wake: 15, limits: { trickle: PINCH[level] } },
      { company: 'ironwrights', team: 0, level: level === 'fierce' ? 'fierce' : 'steady', name: 'Ottoline' },
      { company: 'kitehands', team: 1, level, name: 'Hob', wake: 25, limits: { trickle: PINCH[level] } },
    ],
    rules: BRISK,
    goals: [
      {
        id: 'tallow', text: 'Burn the Tallow hall', count: s => hall(s, RIVAL), done: s => !s.player(RIVAL).alive,
        lesson: 'Join your bridges to hers and her hall supplies your guns too. The button beside her hall gives her timber. If one of you falls, the other takes over all that is left.',
      },
      { id: 'kites', text: 'Burn the Kitehands\' hall', count: s => hall(s, FOURTH), done: s => !s.player(FOURTH).alive },
    ],
    beats: [
      { id: 'joined', when: s => s.player(THIRD).alive && s.linked(THIRD), say: [{ who: 'grist', text: 'Our bridges meet. Your guns are my guns. Kindly do not scratch them.' }] },
      { id: 'alone', when: s => !s.player(THIRD).alive, say: [{ who: 'grist', text: 'My hall is gone. The guns are yours, Underhay. Use them loudly.' }] },
    ],
  },
  {
    id: 'the-middle-wrecks', name: 'The Middle Wrecks', hirer: null,
    twist: 'A thunderstorm. Hold the middle wreck while lightning sets planks alight.',
    brief: [
      { who: 'featherstone', text: 'Pim! I say! We are also going to the middle wrecks! Isn\'t the weather dreadful?' },
      { who: 'pim', text: 'Hob, you are flying kites in a thunderstorm.' },
      { who: 'featherstone', text: 'Yes! They go up ever so well!' },
    ],
    won: [
      { who: 'pim', text: 'The rain is stopping. There is something under this wreck. Something big, and not broken at all.' },
      { who: 'featherstone', text: 'Pim. That is a ship. A whole one.' },
    ],
    lost: [{ who: 'pim', text: 'Lightning does not care for iron. Next time, more of that, and a Pump on the island.' }],
    map: () => isles('The Middle Wrecks', 37, [
      { x: 5, z: 31, r: 3.9, home: HOME }, { x: 31, z: 5, r: 3.9, home: RIVAL }, { x: 18, z: 18, r: 4.1, timber: 120 },
      { x: 16, z: 31, r: 2.2, timber: 40 }, { x: 20, z: 5, r: 2.2, timber: 40 }, { x: 6, z: 19, r: 2.2, timber: 44 }, { x: 30, z: 17, r: 2.2, timber: 44 },
      { x: 28, z: 29, r: 1.8 }, { x: 8, z: 7, r: 1.8 },
    ], 27),
    seats: level => [
      { company: 'ironwrights', timber: 14, color: GREEN },
      { company: 'kitehands', level, wake: 10, limits: { trickle: PINCH[level] } },
    ],
    rules: { storm: true },
    goals: [
      {
        id: 'hold', text: 'Hold the middle wreck', count: s => `${clock(HOLD - (s.memory.n.mine ?? 0))}${standing(s)}`, done: s => (s.memory.n.mine ?? 0) >= HOLD,
        lesson: 'You hold it while you have a gun on the island, a bridge to it, and no rival gun is there. A cut bridge or a rival gun stops the clock, but never turns it back. Lightning only burns wood: swap a piece until you draw iron.',
        point: s => (holder(s) === s.me ? null : { cell: s.cell(18, 20) }),
      },
      { id: 'deny', text: 'Do not let the Kitehands hold it as long', count: s => clock(HOLD - (s.memory.n.theirs ?? 0)), done: s => (s.memory.n.mine ?? 0) >= HOLD },
    ],
    fails: [{ why: 'The Kitehands held the middle wreck.', when: s => (s.memory.n.theirs ?? 0) >= HOLD }],
    beats: [
      {
        id: 'second', every: 1, when: () => true,
        run(s) {
          const who = holder(s), n = s.memory.n;
          if (who === s.me) n.mine = (n.mine ?? 0) + 1;
          else if (who >= 0) n.theirs = (n.theirs ?? 0) + 1;
        },
      },
      {
        // Each side is struck in turn, so the storm has no favourites.
        id: 'bolt', every: BOLT, when: s => s.time > 20,
        run(s) {
          const n = s.memory.n, side = (n.bolts = (n.bolts ?? 0) + 1) % 2 ? s.me : RIVAL;
          const planks = s.w.state.tiles.flatMap((t, c) => (t?.owner === side && s.w.tile(c) && !t.iron && t.fire < 0 ? [c] : []));
          if (planks.length) s.strike(planks[Math.floor(next(s.w.state.rng) * planks.length)]);
        },
      },
      { id: 'hold', when: s => holder(s) === s.me, say: [{ who: 'pim', text: 'It is ours. Now keep it. Guns on the right-hand shore, and a Pump by the bridge.' }] },
      { id: 'lose', when: s => holder(s) === RIVAL, say: [{ who: 'featherstone', text: 'We are on it! Pim, look, we are on the middle wreck!' }] },
      { id: 'most', when: s => (s.memory.n.mine ?? 0) >= HOLD * 0.66, say: [{ who: 'pim', text: 'A little longer. Something is moving under the planks.' }] },
    ],
  },
  {
    id: 'the-flagship', name: 'The Flagship', hirer: null,
    twist: 'You have found the great flagship whole. All three companies come for her at once.',
    brief: [
      { who: 'pim', text: 'Not a scratch on her. A mountain of timber for new wings, and she would fly.' },
      { who: 'grist', text: 'Underhay. That is my flagship.' },
      { who: 'carrow', text: 'Yours! She is mine! I shall burn her before you have her!' },
      { who: 'featherstone', text: 'I think, actually, that if you look at the paperwork...' },
      { who: 'pim', text: 'Well. For once I know who is losing.' },
    ],
    won: [
      { who: 'pim', text: 'Wings out. Cut the lines.' },
      { who: 'grist', text: 'She flies. After all this time, one of them flies.' },
      { who: 'carrow', text: 'What do we fight over now?' },
      { who: 'featherstone', text: 'Could she carry a few more people? We have bedsheets.' },
      { who: 'pim', text: 'Bring your hammers, all of you. There is a whole fleet down there to mend.' },
    ],
    lost: [{ who: 'pim', text: 'They never came together, not once. They only came at the same time. That is how we do it.' }],
    map: () => isles('The Flagship', 43, [
      { x: 21, z: 21, r: 5.4, home: HOME }, { x: 5, z: 7, r: 3.6, home: RIVAL }, { x: 37, z: 9, r: 3.6, home: THIRD }, { x: 22, z: 38, r: 3.6, home: FOURTH },
      { x: 11, z: 24, r: 2.4, timber: 60 }, { x: 31, z: 24, r: 2.4, timber: 60 }, { x: 21, z: 11, r: 2.4, timber: 60 },
      { x: 7, z: 35, r: 2.2, timber: 50 }, { x: 36, z: 35, r: 2.2, timber: 50 }, { x: 21, z: 3, r: 2, timber: 40 }, { x: 4, z: 17, r: 1.8, timber: 30 }, { x: 38, z: 19, r: 1.8, timber: 30 },
    ], 31),
    seats: level => [
      { company: 'kitehands', team: 0, timber: LEVELS(44, 34, 40)[level], hall: LEVELS(240, 190, 220)[level], color: GREEN },
      { company: 'ironwrights', team: 1, level, name: 'Ottoline', wake: LEVELS(40, 20, 20)[level], hall: 80, limits: { trickle: LEVELS(12, 7, 6)[level] } },
      { company: 'tallow', team: 1, level, name: 'Tam', wake: LEVELS(110, 70, 70)[level], hall: 80, limits: { trickle: LEVELS(12, 7, 6)[level] } },
      { company: 'kitehands', team: 1, level, name: 'Hob', wake: LEVELS(180, 120, 120)[level], hall: 80, limits: { trickle: LEVELS(12, 7, 6)[level] } },
    ],
    setup(s, level) { s.berth(21, 25); s.memory.n.refit = REFIT[level]; },
    ending(s) { s.wings(2); },
    goals: [
      {
        id: 'refit', text: 'Bring timber for her wings', count: s => `${Math.min(need(s), s.my.stats.hauled)} of ${need(s)}`, done: s => s.my.stats.hauled >= need(s) || alone(s),
        lesson: 'Three wrecks lie close by. You need not beat all three companies, only last until she flies. If you burn a hall, the others take over its guns, but there is one builder fewer.',
      },
    ],
    beats: [
      { id: 'iron', when: s => s.time > 30, say: [{ who: 'grist', text: 'Forward, slowly, and do not chip the paint.' }] },
      { id: 'half', when: s => s.my.stats.hauled >= need(s) / 2, run: s => s.wings(1), say: [{ who: 'pim', text: 'One wing done. She is humming.' }, { who: 'carrow', text: 'She is humming! Faster, you lot, she is humming!' }] },
      { id: 'most', when: s => s.my.stats.hauled >= need(s) * 0.85, say: [{ who: 'pim', text: 'Nearly there. Never mind the bridges now, only the timber!' }] },
    ],
  },
];
