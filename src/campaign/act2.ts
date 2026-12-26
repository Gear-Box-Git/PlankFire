import type { Level } from '../ai/captain';
import { BUILDS } from '../sim/rules';
import { BRISK, clock, HOME, NEVER, PINCH, RIVAL } from './common';
import { isles } from './isles';
import type { Mission } from './mission';
import type { Stage } from './stage';

/** Seconds the fire takes to follow across each island in "Burning Behind". */
const CHASE: Record<Level, number> = { gentle: 65, steady: 45, fierce: 32 };
/** The islands of the escape, in order; the last has the boat. */
const FLIGHT = [0, 2, 3, 4, 5, 6];

const chase = (s: Stage) => (s.memory.n.limit ?? CHASE.steady) - s.since('arrive') * (s.memory.n.on ? 1 : 0);

/** Guns she must lose before Ottoline gives up "Poor Man's War". */
const PRIZE = 25;
const lostGuns = (s: Stage) => s.happened('destroyed').filter(e => e.owner === RIVAL && BUILDS[e.type].gun).length;

/** Missions 7 to 11: the Ironwrights are winning now, so Pim works for the Tallow Company. */
export const ACT2: Mission[] = [
  {
    id: 'pitch-and-tallow', name: 'Pitch and Tallow', hirer: 'tallow',
    twist: 'No cannon at all. You fight with fire and nothing else.',
    brief: [
      { who: 'carrow', text: 'So you are the one who has been knocking my toll houses down! Sit, sit. Have a candle.' },
      { who: 'pim', text: 'You are losing, then.' },
      { who: 'carrow', text: 'Horribly! Ottoline has so much iron now she cannot carry it. And I have sold my cannon. But I have a great deal of pitch.' },
    ],
    won: [{ who: 'carrow', text: 'Look at it go! You can read by it!' }],
    lost: [{ who: 'carrow', text: 'Burnt by my own pitch. My mother always said so.' }],
    map: () => isles('Pitch and Tallow', 35, [
      { x: 5, z: 29, r: 3.9, home: HOME }, { x: 29, z: 5, r: 3.9, home: RIVAL }, { x: 13, z: 21, r: 2.4, timber: 60 }, { x: 21, z: 13, r: 2.4, timber: 60 },
      { x: 17, z: 30, r: 2.2, timber: 44 }, { x: 17, z: 4, r: 2.2, timber: 24 }, { x: 27, z: 20, r: 1.8 }, { x: 7, z: 14, r: 1.8 },
    ], 21),
    seats: level => [
      { company: 'tallow', timber: 18, limits: { builds: ['firepot', 'palisade', 'pump'] } },
      { company: 'ironwrights', level, hall: 45, limits: { builds: ['swivel', 'longtom', 'palisade', 'pump'], trickle: PINCH[level] } },
    ],
    rules: BRISK,
    goals: [
      {
        id: 'burn', text: 'Burn the rival hall', count: s => `${Math.ceil(s.player(RIVAL).hall)} left`, done: s => !s.player(RIVAL).alive,
        lesson: 'A Firepot throws from 3 to 9 tiles, over any wall, but cannot touch what is closer. Your pitch burns even on iron, though it will not spread from it. When Swivels creep up, set your own bridge alight with the Torch, {torch}, and let it burn under them.',
      },
    ],
    beats: [
      { id: 'near', when: s => s.w.state.builds.some(b => b?.owner === RIVAL && b.type === 'swivel' && s.builds(s.me, 'firepot').some(f => s.w.dist(f.cell, b.cell) <= 3)), say: [{ who: 'carrow', text: 'They are under your pots! Burn the bridge, burn it! We can always build another.' }] },
    ],
  },
  {
    id: 'burning-behind', name: 'Burning Behind', hirer: 'tallow',
    twist: 'Your island is lost. Get to the boat while your own planks burn behind you.',
    brief: [
      { who: 'carrow', text: 'A small thing. The pitch store has caught. All of it.' },
      { who: 'pim', text: 'How long have we got?' },
      { who: 'carrow', text: 'There is a boat, four islands off. Go! I left stores along the way, for just this sort of evening.' },
    ],
    won: [{ who: 'carrow', text: 'And that is why the boat is never kept near the pitch.' }],
    lost: [{ who: 'pim', text: 'Always lay the next one before the last one catches.' }],
    map: () => isles('Burning Behind', 45, [
      { x: 5, z: 39, r: 3.8, home: HOME }, { x: 39, z: 32, r: 3.4, home: RIVAL }, { x: 18, z: 38, r: 2 }, { x: 14, z: 25, r: 2 }, { x: 26, z: 20, r: 2.1 }, { x: 22, z: 7, r: 2 }, { x: 37, z: 7, r: 2.6 },
    ], 5),
    seats: () => [{ company: 'tallow', timber: 14, limits: { trickle: 5, pieces: { deck: 0.6, fork: 0.6 }, builds: ['swivel', 'palisade', 'firepot'] } }, { company: 'ironwrights', name: 'Iron watch' }],
    rules: { dewUntil: 0, dryAt: NEVER, emberAt: NEVER },
    setup(s, level) {
      s.memory.n.limit = CHASE[level] + 25; // the first island gives a little longer
      s.memory.n.limits = CHASE[level];
      s.memory.n.at = 0;
      s.memory.n.on = 1;
      s.memory.beats.arrive = 0;
      // The watch has one lookout beside the way.
      s.bridge(RIVAL, [[36, 31], [36, 12], [31, 12]]);
      s.plant(RIVAL, 'swivel', 31, 12, 0, 24);
    },
    goals: [
      { id: 'boat', text: 'Reach the boat', count: s => `island ${s.memory.n.at + 1} of ${FLIGHT.length}`, done: s => s.memory.n.at === FLIGHT.length - 1, point: s => ({ cell: spot(s, FLIGHT[Math.min(FLIGHT.length - 1, s.memory.n.at + 1)]) }) },
      { id: 'ahead', text: 'Stay ahead of the fire', count: s => clock(chase(s)), done: s => s.memory.n.at === FLIGHT.length - 1 },
    ],
    fails: [{ why: 'The fire caught up.', when: s => chase(s) <= 0 }],
    beats: [
      {
        id: 'arrive', every: 1, when: s => s.memory.n.at < FLIGHT.length - 1 && s.reached(FLIGHT[s.memory.n.at + 1]),
        run(s) {
          const n = s.memory.n;
          n.at++;
          n.limit = n.limits;
          s.camp(spot(s, FLIGHT[n.at]));
          s.give(6);
          // All that lies behind goes up.
          s.w.state.tiles.forEach((t, c) => { if (t?.owner === s.me && s.w.tile(c)) s.light(c); });
        },
      },
      { id: 'first', when: s => s.memory.n.at === 1, say: [{ who: 'carrow', text: 'Six timber in the shed! And do not look back. The bridge is already burning.' }] },
      { id: 'last', when: s => s.memory.n.at === 4, say: [{ who: 'carrow', text: 'I can see the boat! It is a small boat. We shall all breathe in.' }, { who: 'pim', text: 'And an iron lookout beside the way. Pass it on the far side, or give it something to think about.' }] },
    ],
  },
  {
    id: 'poor-mans-war', name: "Poor Man's War", hirer: 'tallow',
    twist: 'The wrecks are all on her side. Live off the guns you break: they leave their whole price behind.',
    brief: [
      { who: 'carrow', text: 'Ottoline has every wreck for miles. We have what is in the shed.' },
      { who: 'pim', text: 'And whatever she sends us.' },
      { who: 'carrow', text: 'She would never send us anything. Oh. Oh, I see! Yes, that is good.' },
    ],
    won: [{ who: 'carrow', text: 'We fought her with her own guns! I am going to have one stuffed.' }],
    lost: [{ who: 'pim', text: 'Break them near home, where our trundlers can fetch what is left.' }],
    map: () => isles("Poor Man's War", 33, [
      { x: 5, z: 27, r: 3.9, home: HOME }, { x: 27, z: 5, r: 3.9, home: RIVAL }, { x: 16, z: 16, r: 2.4 }, { x: 7, z: 14, r: 1.9 }, { x: 19, z: 27, r: 1.9 },
      { x: 17, z: 5, r: 2.1, timber: 16 }, { x: 28, z: 16, r: 2.1, timber: 16 },
    ], 14),
    seats: level => [
      { company: 'tallow', timber: { gentle: 36, steady: 30, fierce: 26 }[level], limits: { trickle: 5 } },
      { company: 'ironwrights', level, wake: 20, timber: 10, hall: 60, limits: { trickle: PINCH[level] } },
    ],
    rules: { ...BRISK, scrap: 1 },
    goals: [
      {
        id: 'guns', text: 'Break her guns, or burn her hall', count: s => `${Math.min(PRIZE, s.memory.n.broken ?? 0)} of ${PRIZE}`, done: s => (s.memory.n.broken ?? 0) >= PRIZE || !s.player(RIVAL).alive,
        lesson: 'A broken gun leaves its whole price on the plank it stood on, for whoever gets a trundler there first. Trundlers will not set out under a rival Swivel, so break those first. If the plank falls, the timber falls with it, so shoot guns and spare bridges.',
      },
    ],
    beats: [
      { id: 'count', every: 0.05, when: s => lostGuns(s) > 0, run(s) { s.memory.n.broken = (s.memory.n.broken ?? 0) + lostGuns(s); } },
      { id: 'broke', when: s => s.happened('destroyed').some(e => e.owner === RIVAL && s.w.state.scrap[e.cell] > 0) },
      { id: 'fetch', when: s => s.since('broke') > 2 && s.happened('deliver').some(e => e.owner === s.me), say: [{ who: 'carrow', text: 'Is that one of hers? It is one of hers! Bring it in, bring it in!' }] },
    ],
  },
  {
    id: 'cut-the-line', name: 'Cut the Line', hirer: 'tallow',
    twist: 'A fort too strong to storm, fed by a single bridge.',
    brief: [
      { who: 'carrow', text: 'The Iron Kettle. Nine guns, all round. I have thrown everything I own at it, and a chair.' },
      { who: 'pim', text: 'Where does it get its shot?' },
      { who: 'carrow', text: 'Along the bridge at the back, from her hall. Iron, most of it. Why?' },
      { who: 'pim', text: 'Most of it?' },
    ],
    won: [{ who: 'carrow', text: 'Ten shots each and then silence. It was beautiful. Like a dinner party ending.' }],
    lost: [{ who: 'carrow', text: 'My chair is still up there, you know.' }],
    fixed: true,
    map: () => isles('The Iron Kettle', 35, [
      { x: 5, z: 29, r: 3.9, home: HOME }, { x: 29, z: 5, r: 3.8, home: RIVAL }, { x: 16, z: 18, r: 3 }, { x: 14, z: 30, r: 2.2, timber: 60 },
      { x: 5, z: 17, r: 2.2, timber: 60 }, { x: 28, z: 24, r: 2.1, timber: 40 }, { x: 11, z: 6, r: 2.1, timber: 40 },
    ], 17),
    seats: () => [{ company: 'tallow', timber: 16 }, { company: 'ironwrights', hall: 40, name: 'Iron Kettle' }],
    rules: { dewUntil: 0, dryAt: NEVER, emberAt: NEVER },
    setup(s) {
      s.bridge(RIVAL, [[16, 16], [16, 8]], true);
      s.bridge(RIVAL, [[16, 7], [19, 7]]);
      s.bridge(RIVAL, [[20, 7], [26, 7]], true);
      for (const [x, z, d] of [[14, 19, 2], [14, 17, 2], [16, 20, 1], [17, 20, 1], [18, 18, 0]] as const) s.plant(RIVAL, 'longtom', x, z, d);
      for (const [x, z] of [[15, 20], [18, 19], [15, 16], [17, 16]] as const) s.plant(RIVAL, 'swivel', x, z);
    },
    goals: [
      {
        id: 'cut', text: 'Cut the fort off from its hall', done: s => fort(s).every(b => !b.supplied),
        lesson: 'Follow the bridge at the back of the fort. Iron never burns, but one stretch of it is plain wood. Reach it from the side: a Firepot throws 9 tiles.',
        point: s => ({ cell: s.cell(18, 7) }),
      },
      { id: 'quiet', text: 'Let the fort run dry', count: s => `${fort(s).reduce((n, b) => n + (b.supplied ? 10 : b.ammo), 0)} shots left`, done: s => fort(s).every(b => !b.supplied && b.ammo === 0), lesson: 'Each gun has 10 shots left. Give them something cheap to shoot at: a span, a palisade.' },
      { id: 'burn', text: 'Burn the rival hall', count: s => `${Math.ceil(s.player(RIVAL).hall)} left`, done: s => !s.player(RIVAL).alive },
    ],
    beats: [{ id: 'cut', when: s => s.memory.goals.cut !== undefined, say: [{ who: 'pim', text: 'That is the last shot they will get. Now we wait, and duck.' }] }],
  },
  {
    id: 'dry-wind', name: 'Dry Wind', hirer: 'tallow',
    twist: 'The dry wind blows from the start. Fire runs twice as fast, for everyone.',
    brief: [
      { who: 'carrow', text: 'Feel that? Dry as a biscuit. One spark and a whole bridge is gone before you can swear.' },
      { who: 'pim', text: 'Ours too.' },
      { who: 'carrow', text: 'Yes! Is it not exciting?' },
    ],
    won: [{ who: 'carrow', text: 'We have the upper hand! We are rich! Oh, do not look at me like that. You are going to leave, now that we are winning.' }, { who: 'pim', text: 'It is in the contract.' }],
    lost: [{ who: 'pim', text: 'Short bridges, gaps between them, and a Pump wherever it hurts.' }],
    map: () => isles('Dry Wind', 35, [
      { x: 5, z: 29, r: 3.9, home: HOME }, { x: 29, z: 5, r: 3.9, home: RIVAL }, { x: 17, z: 17, r: 2.4, timber: 60 }, { x: 14, z: 26, r: 2.2, timber: 40 }, { x: 20, z: 8, r: 2.2, timber: 40 },
      { x: 6, z: 17, r: 2.2, timber: 44 }, { x: 28, z: 17, r: 2.2, timber: 44 }, { x: 25, z: 27, r: 2 }, { x: 9, z: 7, r: 2 },
    ], 30),
    seats: level => [{ company: 'tallow', timber: level === 'gentle' ? 24 : 14, hall: level === 'gentle' ? 180 : 100 }, { company: 'ironwrights', level, wake: level === 'gentle' ? 60 : 10, limits: { trickle: PINCH[level] } }],
    rules: { dryAt: 0 },
    goals: [{ id: 'burn', text: 'Burn the rival hall', count: s => `${Math.ceil(s.player(RIVAL).hall)} left`, done: s => !s.player(RIVAL).alive }],
  },
];

const fort = (s: Stage) => s.builds(RIVAL, 'gun').filter(b => s.w.state.map.ground[b.cell] === 2);

/** The middle of an island. */
const spot = (s: Stage, island: number) => { const i = s.w.state.map.islands[island]; return s.cell(i.x, i.z); };
