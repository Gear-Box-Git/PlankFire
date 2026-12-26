import { BUILDS, COMPANIES, type BuildType } from '../sim/rules';
import { BRISK, HOME, NEVER, PINCH, RIVAL, shore } from './common';
import { isles } from './isles';
import type { Mission } from './mission';
import type { Stage } from './stage';

/** Timber to bring home first in "The Long Haul". */
const HAUL = 120;
/** Ottoline's seat in "Turncoat", and Tam's in "Two Fronts". */
const THIRD = 2;

/** Where sides are mixed, everyone keeps to their company's own colour. */
const GOLD = COMPANIES.kitehands.color;

/** The bare island in "Strings", and whether a kite from a cell can get at the Magazine. */
const PERCH = 3;
const inReach = (s: Stage, cell: number) => s.builds(RIVAL, 'magazine').some(m => { const d = s.w.dist(cell, m.cell); return d > BUILDS.kite.gun!.min && d <= BUILDS.kite.gun!.range + 0.5; });

const hall = (s: Stage, id: number) => `${Math.ceil(s.player(id).hall)} left`;

/** All that the two rivals bring to "Two Fronts" on Gentle: no Long Toms. */
const LIGHT: BuildType[] = ['swivel', 'firepot', 'palisade', 'pump'];

/** Missions 12 to 15: the Tallow Company is winning now, so Pim works for the Kitehands. */
export const ACT3: Mission[] = [
  {
    id: 'strings', name: 'Strings', hirer: 'kitehands',
    twist: 'Learn to fly kites. The fort is too strong from the front, so go over it.',
    brief: [
      { who: 'featherstone', text: 'You came! Everybody said you would not. We are losing terribly.' },
      { who: 'pim', text: 'That is usually when I come.' },
      { who: 'featherstone', text: 'Tam has a fort in the way. Four Long Toms, and no bridge to feed them, so there is nothing to cut. We have kites. They are mostly bedsheets.' },
    ],
    won: [{ who: 'featherstone', text: 'Did you see it? Right over the top! That one was my own bedsheet.' }],
    lost: [{ who: 'featherstone', text: 'We shall need more string. And another hall.' }],
    fixed: true,
    map: () => isles('The Pantry', 33, [
      { x: 5, z: 27, r: 3.9, home: HOME }, { x: 27, z: 6, r: 3.6, home: RIVAL }, { x: 17, z: 17, r: 3.3 }, { x: 9, z: 20, r: 1.9 },
      { x: 15, z: 28, r: 2.3, timber: 60 }, { x: 5, z: 13, r: 2.3, timber: 60 },
    ], 12),
    // No Firepots: they would do the kite's work for it.
    seats: () => [{ company: 'kitehands', timber: 14, limits: { builds: ['swivel', 'longtom', 'palisade', 'pump', 'magazine', 'kite'] } }, { company: 'tallow', hall: 30 }],
    rules: { dewUntil: 0, dryAt: NEVER, emberAt: NEVER },
    setup(s) {
      s.plant(RIVAL, 'magazine', 17, 17);
      for (const [x, z, d] of [[15, 16, 2], [15, 17, 2], [16, 19, 1], [18, 19, 1]] as const) s.plant(RIVAL, 'longtom', x, z, d);
      // Swivels on the far side only, on a jetty from the hall. They cannot reach a string that comes from ours.
      s.bridge(RIVAL, [[25, 8], [22, 8], [22, 13]]);
      s.plant(RIVAL, 'swivel', 22, 13);
      s.plant(RIVAL, 'swivel', 22, 9);
    },
    inOrder: true,
    goals: [
      {
        id: 'perch', text: 'Bridge to the small bare island', done: s => s.reached(PERCH) || s.builds(RIVAL, 'magazine').length === 0,
        lesson: 'It lies just to the right of your hall, close enough to the fort for a kite, and no Long Tom looks at it.',
        point: s => ({ card: 'Span 1', cell: shore(s, -1, 9, 20) }),
      },
      {
        id: 'post', text: 'Build a Kite post there', done: s => s.builds(s.me, 'kite').some(b => inReach(s, b.cell)) || s.builds(RIVAL, 'magazine').length === 0,
        lesson: 'Choose the Kite post with {build7} and stand it on the side of the island nearest to the fort. A kite flies up to 9 tiles, over walls and guns, and drops three small bombs on whatever is softest.',
        point: s => ({ card: 'Kite post', cell: s.cell(10, 20) }),
      },
      {
        id: 'store', text: 'Blow up the Magazine', done: s => s.builds(RIVAL, 'magazine').length === 0,
        lesson: 'The Magazine in the middle keeps the whole fort in shot. The kite goes for it by itself. Three hits from a Swivel cut a string that passes within 4 tiles of it. Theirs stand on the far side of the fort, so a kite from this side is safe.',
        point: s => ({ cell: s.cell(17, 17) }),
      },
      {
        id: 'burn', text: 'Burn the rival hall', count: s => hall(s, RIVAL), done: s => !s.player(RIVAL).alive,
        lesson: 'Any gun still standing has ten shots left. A kite only tickles a hall, so bring a Long Tom or two. The hall lies far to the right. Kites can clear the guns in front of it first.',
        point: s => ({ cell: s.w.state.map.halls[RIVAL].cells[1] }),
      },
    ],
    beats: [
      { id: 'cut', when: s => s.happened('cut').some(e => e.owner === s.me && e.by >= 0), say: [{ who: 'featherstone', text: 'They cut the string! It takes twenty seconds to sew another. We have a lady who does it.' }] },
      { id: 'bang', when: s => s.memory.goals.store !== undefined, say: [{ who: 'featherstone', text: 'Ha! That was their pantry!' }] },
    ],
  },
  {
    id: 'the-long-haul', name: 'The Long Haul', hirer: 'kitehands',
    twist: `A race. The first to bring home ${HAUL} timber wins, whatever else is on fire.`,
    brief: [
      { who: 'featherstone', text: 'Tam and I have a wager. First to a hundred and twenty timber keeps the whole field. We shook hands on it.' },
      { who: 'pim', text: 'And he will play fair?' },
      { who: 'featherstone', text: 'We did not shake hands on that part.' },
    ],
    won: [{ who: 'featherstone', text: 'A hundred and twenty! I have never won a bet before. What does one do?' }],
    lost: [{ who: 'pim', text: 'A trundler that is walking is not hauling. Short roads, and more than one.' }],
    map: () => isles('The Long Haul', 35, [
      { x: 5, z: 29, r: 3.9, home: HOME }, { x: 29, z: 5, r: 3.9, home: RIVAL }, { x: 17, z: 17, r: 3.7, timber: 120 },
      { x: 15, z: 29, r: 2.2, timber: 36 }, { x: 19, z: 5, r: 2.2, timber: 36 }, { x: 6, z: 17, r: 2.3, timber: 44 }, { x: 28, z: 17, r: 2.3, timber: 44 },
      { x: 27, z: 28, r: 1.7 }, { x: 7, z: 6, r: 1.7 },
    ], 13),
    seats: level => [{ company: 'kitehands', timber: 14 }, { company: 'tallow', level, wake: level === 'gentle' ? 30 : 0, timber: 10, limits: { trickle: PINCH[level] } }],
    goals: [
      {
        id: 'haul', text: 'Bring timber home', count: s => `${Math.min(HAUL, s.my.stats.hauled)} of ${HAUL}`, done: s => s.my.stats.hauled >= HAUL,
        lesson: 'Your spans go down faster than theirs. Every wreck you reach early puts more trundlers on the road. Their trundlers can be stopped: a kite bomb makes one drop its load, and a burnt bridge stops them all.',
      },
      { id: 'race', text: 'Do not let the Tallow Company get there first', count: s => `they have ${s.player(RIVAL).stats.hauled}`, done: s => s.my.stats.hauled >= HAUL },
    ],
    fails: [{ why: 'The Tallow Company got there first.', when: s => s.player(RIVAL).stats.hauled >= HAUL }],
    beats: [
      { id: 'near', when: s => s.player(RIVAL).stats.hauled >= HAUL * 0.7, say: [{ who: 'pim', text: 'They are close now. Burn a bridge, drop a bomb, anything. Slow them down!' }] },
      { id: 'half', when: s => s.my.stats.hauled >= HAUL / 2, say: [{ who: 'featherstone', text: 'Halfway! I can hardly look. I am not looking. What is happening?' }] },
    ],
  },
  {
    id: 'turncoat', name: 'Turncoat', hirer: 'kitehands',
    twist: 'You have an ally: Dame Ottoline, whose hall stands beside yours.',
    brief: [
      { who: 'featherstone', text: 'Wonderful news. Dame Ottoline is joining us! She is only doing it because she hates Tam more.' },
      { who: 'grist', text: 'I can hear you. My guns are at your side, Featherstone. For the present.' },
      { who: 'pim', text: 'For the present?' },
    ],
    won: [{ who: 'featherstone', text: 'Tam is beaten! And where is Dame Ottoline?' }, { who: 'pim', text: 'Wherever she thinks the winning side is.' }],
    lost: [{ who: 'pim', text: 'Count her guns as well as his. I should have, from the start.' }],
    map: () => isles('Turncoat', 39, [
      { x: 5, z: 33, r: 3.9, home: HOME }, { x: 32, z: 6, r: 3.9, home: RIVAL }, { x: 33, z: 33, r: 3.9, home: THIRD },
      { x: 19, z: 33, r: 2.2, timber: 50 }, { x: 6, z: 21, r: 2.3, timber: 60 }, { x: 19, z: 20, r: 2.6, timber: 80 }, { x: 33, z: 20, r: 2.2, timber: 40 },
      { x: 18, z: 7, r: 2.3, timber: 44 }, { x: 7, z: 8, r: 1.8 },
    ], 18),
    seats: level => [
      { company: 'kitehands', team: 0, timber: level === 'gentle' ? 24 : 16, hall: level === 'gentle' ? 180 : 100, color: GOLD },
      { company: 'tallow', team: 1, level, name: 'Tam', wake: level === 'gentle' ? 60 : 10, limits: { trickle: PINCH[level] } },
      { company: 'ironwrights', team: 0, level, name: 'Ottoline', wake: 25, limits: { trickle: 10 } },
    ],
    rules: BRISK,
    setup(s, level) { s.memory.n.doubt = { gentle: 330, steady: 240, fierce: 210 }[level]; s.memory.n.gift = { gentle: 24, steady: 12, fierce: 12 }[level]; },
    goals: [
      { id: 'burn', text: 'Burn the Tallow hall', count: s => hall(s, RIVAL), done: s => !s.player(RIVAL).alive },
      { id: 'friend', text: 'Dame Ottoline is', count: s => (!s.player(THIRD).alive ? 'beaten' : s.since('turn') >= 0 ? 'against you now' : 'on your side'), done: s => !s.player(RIVAL).alive },
    ],
    fails: [{ why: 'Your hall burnt down.', when: s => !s.my.alive }],
    beats: [
      {
        id: 'doubt', when: s => s.player(THIRD).alive && (s.time > s.memory.n.doubt || s.player(RIVAL).hall < 70),
        say: [{ who: 'grist', text: 'Tam has made me an offer. It is a very good offer. I am thinking about it.' }, { who: 'pim', text: 'She is going to turn. Look to the side that faces her!' }],
      },
      {
        id: 'turn', when: s => s.since('doubt') > 25 && s.player(THIRD).alive && s.player(RIVAL).alive,
        run(s) { s.sides(THIRD, s.player(RIVAL).team); s.give(s.memory.n.gift); },
        say: [{ who: 'grist', text: 'I have thought about it.' }, { who: 'featherstone', text: 'Pim! She has changed sides! Take what is in my own shed, take it all! If Tam falls she has nobody left to sell us to.' }],
      },
    ],
  },
  {
    id: 'two-fronts', name: 'Two Fronts', hirer: 'kitehands',
    twist: 'Your hall is in the middle, with a rival on each side.',
    brief: [
      { who: 'featherstone', text: 'They have both come. One on each side. It is rather flattering.' },
      { who: 'pim', text: 'Have they made it up, then?' },
      { who: 'featherstone', text: 'Only until we are gone. They have it in writing.' },
      { who: 'pim', text: 'Then we take one of them quickly, and hold the other off until we have.' },
    ],
    won: [
      { who: 'featherstone', text: 'Both of them! We hold the whole field! I shall have a flag. I shall have a bigger flag!' },
      { who: 'pim', text: 'You are winning, Hob.' },
      { who: 'featherstone', text: 'Oh. Oh no. You are leaving.' },
    ],
    lost: [{ who: 'pim', text: 'A few guns on one side, and everything else on the other. Not half and half.' }],
    map: () => isles('Two Fronts', 41, [
      { x: 20, z: 20, r: 4.1, home: HOME }, { x: 5, z: 10, r: 3.7, home: RIVAL }, { x: 35, z: 30, r: 3.7, home: THIRD },
      { x: 20, z: 31, r: 2.4, timber: 60 }, { x: 20, z: 9, r: 2.4, timber: 60 }, { x: 10, z: 22, r: 2.2, timber: 40 }, { x: 30, z: 18, r: 2.2, timber: 40 },
      { x: 5, z: 32, r: 2.2, timber: 40 }, { x: 35, z: 8, r: 2.2, timber: 40 },
    ], 19),
    seats: level => [
      { company: 'kitehands', team: 0, timber: { gentle: 38, steady: 28, fierce: 24 }[level], hall: { gentle: 180, steady: 130, fierce: 130 }[level], color: GOLD },
      { company: 'ironwrights', team: 1, level, name: 'Ottoline', wake: level === 'gentle' ? 60 : 15, hall: 60, limits: { trickle: PINCH[level], ...(level === 'gentle' && { builds: LIGHT }) } },
      { company: 'tallow', team: 1, level, name: 'Tam', wake: { gentle: 210, steady: 60, fierce: 75 }[level], hall: 60, limits: { trickle: PINCH[level], ...(level === 'gentle' && { builds: LIGHT }) } },
    ],
    rules: BRISK,
    goals: [
      { id: 'iron', text: 'Burn the Ironwrights\' hall', count: s => hall(s, RIVAL), done: s => !s.player(RIVAL).alive },
      { id: 'tallow', text: 'Burn the Tallow hall', count: s => hall(s, THIRD), done: s => !s.player(THIRD).alive },
    ],
    beats: [
      { id: 'one', when: s => !s.player(RIVAL).alive || !s.player(THIRD).alive, say: [{ who: 'pim', text: 'One down. The other gets its guns now, so turn everything about.' }] },
    ],
  },
];

