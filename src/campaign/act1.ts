import { clock, HOME, NEVER, PINCH, RIVAL } from './common';
import { isles } from './isles';
import type { Mission } from './mission';
import type { Stage } from './stage';

/** Open sky just off an island, nearest to a place: somewhere to point at for the first span. */
function shore(s: Stage, from: number, x: number, z: number): number {
  const { w } = s, to = s.cell(x, z);
  let best = -1, near = Infinity;
  for (let c = 0; c < w.state.tiles.length; c++) {
    if (w.state.map.ground[c] >= 0 || w.state.tiles[c]) continue;
    if (![0, 1, 2, 3].some(d => { const n = w.near(c, d); return n >= 0 && w.supply[w.team(s.me)][n] && (from < 0 || w.state.map.ground[n] === from || w.state.map.ground[n] < 0); })) continue;
    const d = w.dist(c, to);
    if (d < near) { near = d; best = c; }
  }
  return best;
}

/** Missions 1 to 6: Pim works for the Ironwrights, who are losing. The first three teach the game. */
export const ACT1: Mission[] = [
  {
    id: 'first-planks', name: 'First Planks', hirer: 'ironwrights',
    twist: 'Learn to build. A small Tallow toll house stands in your way.',
    brief: [
      { who: 'grist', text: 'You are the bridge builder? You are shorter than your letter. No matter. The Tallow Company has put a toll house across our road to the wrecks.' },
      { who: 'pim', text: 'And you would like it gone.' },
      { who: 'grist', text: 'I would like it burnt. Start with the wreck next door. Timber first, then guns.' },
    ],
    won: [{ who: 'grist', text: 'Quick work. I shall stop calling you the short one.' }, { who: 'pim', text: 'Their roofs were boats all along. They just turned them over and sailed off.' }],
    lost: [{ who: 'grist', text: 'Beaten by a toll house. We shall not speak of it. Again.' }],
    fixed: true,
    map: () => isles('The Toll House', 27, [
      { x: 5, z: 20, r: 3.9, home: HOME }, { x: 21, z: 7, r: 3.4, home: RIVAL }, { x: 15, z: 20, r: 2.4, timber: 40 },
    ], 4),
    seats: () => [{ company: 'ironwrights', limits: { pieces: { iron: 0, draw: 0, fork: 0.4 }, builds: ['swivel', 'longtom'] } }, { company: 'tallow', name: 'Toll house', hall: 15 }],
    rules: { dewUntil: 0, dryAt: NEVER, emberAt: NEVER },
    setup(s) { s.plant(RIVAL, 'swivel', 20, 10, 0, 26); },
    inOrder: true,
    goals: [
      {
        id: 'span', text: 'Lay a span', done: s => s.my.stats.laid > 0,
        lesson: 'You always hold three pieces of bridge. Click the first one below, or press {span1}. Then click the sky beside your island, on the side where the shipwreck lies. {turn} turns a piece round.',
        point: s => ({ card: 'Span 1', cell: shore(s, 0, 15, 20) }),
      },
      {
        id: 'reach', text: 'Reach the shipwreck', done: s => s.reached(2),
        lesson: 'Keep building until your bridge touches the island with the wreck. A span costs 1 timber. If no piece suits you, the small arrows beside it swap it for 1 timber. Drag the picture or use {up} {left} {down} {right} to look about.',
        point: s => ({ card: 'Span 1', cell: shore(s, -1, 15, 20) }),
      },
      {
        id: 'haul', text: 'Bring timber home', count: s => `${Math.min(6, s.my.stats.hauled)} of 6`, done: s => s.my.stats.hauled >= 6,
        lesson: 'Your trundlers, the striped beetles, do this by themselves. Timber is your only money, and every wreck runs out in the end. {speed} makes time run faster.',
      },
      {
        id: 'toward', text: 'Build toward the toll house', done: s => s.w.state.tiles.some((t, c) => t?.owner === s.me && t.liveAt <= s.w.state.tick && s.w.z(c) < 17),
        lesson: 'It is up and to the right of the wreck. One Swivel guards it, and it can hit anything within 4 tiles, so do not go all the way yet.',
        point: s => ({ card: 'Span 1', cell: shore(s, 2, 20, 12) }),
      },
      {
        id: 'gun', text: 'Plant two Swivels', count: s => `${Math.min(2, s.builds(s.me, 'swivel').length)} of 2`, done: s => s.builds(s.me, 'swivel').length >= 2 || s.builds(RIVAL, 'gun').length === 0,
        lesson: 'Choose the Swivel below, or press {build1}, and click your bridge or an island you have reached. The shading shows how far it can shoot. Guns aim and fire by themselves. Most pieces hold one gun; a Deck holds two.',
        point: () => ({ card: 'Swivel' }),
      },
      {
        id: 'guard', text: 'Break the guard gun', done: s => s.builds(RIVAL, 'gun').length === 0,
        lesson: 'Creep closer: another span, another Swivel. Two guns on one is a fair fight, as we see it. If you lose a gun, half its timber lies there for your trundlers to fetch.',
        point: () => ({ cell: 10 * 27 + 20 }),
      },
      {
        id: 'burn', text: 'Burn the toll house', count: s => `${Math.ceil(s.player(RIVAL).hall)} left`, done: s => !s.player(RIVAL).alive,
        lesson: 'Bring a gun within reach of the big red roof. A Swivel must be 4 tiles away or less. A Long Tom hits six times as hard from up to 12, but only straight ahead: {turn} turns it.',
        point: s => ({ cell: s.w.state.map.halls[RIVAL].cells[1] }),
      },
    ],
  },
  {
    id: 'sparks', name: 'Sparks on the Wind', hirer: 'ironwrights',
    twist: 'Learn to fight fire. Bring home the timber while it rains pitch.',
    brief: [
      { who: 'grist', text: 'We need forty timber from the two wrecks out there, and we need it today.' },
      { who: 'pim', text: 'What is that smell?' },
      { who: 'grist', text: 'Pitch. Tam Carrow keeps a Firepot on the rock to the north-east. A burning plank lights the next one every three seconds. Mind your bridges.' },
    ],
    won: [{ who: 'grist', text: 'Forty, and only slightly singed. You will do.' }],
    lost: [{ who: 'pim', text: 'I have never seen a bridge go so quickly.' }],
    fixed: true,
    map: () => isles('Sparks on the Wind', 27, [
      { x: 5, z: 21, r: 3.9, home: HOME }, { x: 17, z: 10, r: 3.3, home: RIVAL }, { x: 15, z: 21, r: 2.3, timber: 40 }, { x: 8, z: 9, r: 2.3, timber: 40 },
    ], 9),
    seats: () => [{ company: 'ironwrights', timber: 14, limits: { pieces: { iron: 0, draw: 2.5 }, builds: ['pump'] } }, { company: 'tallow', name: 'Firepot rock' }],
    rules: { dryAt: NEVER, emberAt: NEVER },
    setup(s) { s.plant(RIVAL, 'palisade', 16, 13, 1); },
    goals: [
      {
        id: 'fire', text: 'Stop the first fire', done: s => s.since('spark') > 2 && s.burning().length === 0,
        lesson: 'First, bridge your way to either wreck. When a fire starts, take the Axe with {axe} and cut a plank <em>ahead</em> of the flames. Fire cannot cross a gap, and you can close it again with one span. A lifted drawbridge stops it too.',
        point: s => (s.since('spark') < 0 ? null : { card: 'Axe', cell: s.burning()[0] }),
      },
      {
        id: 'pump', text: 'Build a Pump', done: s => s.builds(s.me, 'pump').length > 0,
        lesson: 'A Pump puts out fires within 3 tiles, one plank at a time, and wet planks will not catch again for a while. Put it on the bridge you can least afford to lose. It does not take up a gun\'s place.',
        point: s => (s.my.timber >= 2 ? { card: 'Pump' } : null),
      },
      { id: 'haul', text: 'Bring timber home', count: s => `${Math.min(40, s.my.stats.hauled)} of 40`, done: s => s.my.stats.hauled >= 40, lesson: 'Both wrecks together are quicker than one. If a bridge burns, build it again. Nothing here is for ever.' },
    ],
    beats: [
      {
        id: 'spark', when: s => s.my.stats.hauled >= 4 && s.w.state.tiles.some((t, c) => t?.owner === s.me && s.w.tile(c) && !t.iron),
        run(s) {
          // The middle of the bridge, so that there is something to save on both sides.
          const planks = s.w.state.tiles.flatMap((t, c) => (t?.owner === s.me && s.w.tile(c) && !t.iron ? [c] : []));
          s.light(planks[planks.length >> 1]);
        },
        say: [{ who: 'pim', text: 'Spark on the bridge! Cut a plank ahead of it with the Axe, quick!' }],
      },
      {
        id: 'pot', when: s => s.memory.goals.fire !== undefined && s.since('spark') > 25,
        run(s) { s.plant(RIVAL, 'firepot', 15, 12); },
        say: [{ who: 'grist', text: 'That was only the wind. Now the Firepot is awake. It throws up to 9 tiles, so the nearer you build to it, the more it will bother you.' }],
      },
      { id: 'half', when: s => s.my.stats.hauled >= 20, say: [{ who: 'pim', text: 'Halfway. Pumps in the middle of a bridge guard both ends of it.' }] },
    ],
  },
  {
    id: 'round-the-corner', name: 'Round the Corner', hirer: 'ironwrights',
    twist: 'Learn to go round. Two Long Toms watch the only straight road.',
    brief: [
      { who: 'grist', text: 'Two Long Toms, side by side, pointing straight down the road at us. We have lost four bridges to them.' },
      { who: 'pim', text: 'Four bridges down the same road?' },
      { who: 'grist', text: 'It is a very good road.' },
      { who: 'pim', text: 'Then let us use a worse one.' },
    ],
    won: [{ who: 'grist', text: 'From the side. Hm. I shall write that down.' }],
    lost: [{ who: 'pim', text: 'A Long Tom only fires in a line. We only need to not be in it.' }],
    fixed: true,
    map: () => isles('Round the Corner', 31, [
      { x: 5, z: 21, r: 3.9, home: HOME }, { x: 26, z: 16, r: 3.6, home: RIVAL }, { x: 14, z: 24, r: 2.2, timber: 50 }, { x: 15, z: 8, r: 2.2, timber: 40 }, { x: 22, z: 25, r: 1.7 },
    ], 6),
    seats: () => [{ company: 'ironwrights', timber: 14, limits: { builds: ['swivel', 'longtom', 'palisade', 'pump'] } }, { company: 'tallow', hall: 30 }],
    rules: { dewUntil: 0, dryAt: NEVER, emberAt: NEVER },
    setup(s) {
      s.bridge(RIVAL, [[23, 15], [17, 15]]);
      s.bridge(RIVAL, [[23, 16], [17, 16]]);
      s.plant(RIVAL, 'longtom', 18, 15, 2);
      s.plant(RIVAL, 'longtom', 18, 16, 2);
      s.plant(RIVAL, 'palisade', 17, 15, 2);
      s.plant(RIVAL, 'palisade', 17, 16, 2);
    },
    goals: [
      {
        id: 'toms', text: 'Silence both Long Toms', count: s => `${2 - s.builds(RIVAL, 'longtom').length} of 2`, done: s => s.builds(RIVAL, 'longtom').every(b => !b.supplied && b.ammo === 0),
        lesson: 'Point at a Long Tom to see the line it covers. Stay out of that line and come at it from above or below, then plant Swivels beside it. Or break the bridge behind it: a gun cut off from its hall has only 10 shots left.',
        point: s => ({ cell: s.builds(RIVAL, 'longtom')[0]?.cell }),
      },
      { id: 'hall', text: 'Burn the rival hall', count: s => `${Math.ceil(s.player(RIVAL).hall)} left`, done: s => !s.player(RIVAL).alive, lesson: 'The way is open. A Long Tom of your own, in line with the hall, makes short work of it.' },
    ],
    beats: [
      { id: 'seen', when: s => s.happened('fire').some(e => e.shot.type === 'longtom' && e.shot.owner === RIVAL), say: [{ who: 'pim', text: 'They have our range. That bridge is in their line; let us build where they cannot turn.' }] },
      { id: 'cut', when: s => s.happened('cutoff').some(e => e.owner === RIVAL && s.w.state.builds[e.cell]?.type === 'longtom'), say: [{ who: 'pim', text: 'Cut off! They have what is in their pockets and no more.' }] },
      {
        id: 'wake', when: s => s.memory.goals.toms !== undefined && s.player(RIVAL).alive,
        run(s) { s.plant(RIVAL, 'swivel', 24, 18); },
        say: [{ who: 'grist', text: 'Carrow has rolled out a Swivel to guard the hall. One Swivel. I am almost insulted.' }],
      },
    ],
  },
  {
    id: 'no-iron', name: 'The Long Ford', hirer: 'ironwrights',
    twist: 'Hold the middle island for eight minutes. There is no iron to be had.',
    brief: [
      { who: 'grist', text: 'The iron barge is late. Eight minutes, they say. Until then the middle island must stay joined to ours.' },
      { who: 'pim', text: 'Ironwrights with no iron?' },
      { who: 'grist', text: 'Do not enjoy this.' },
    ],
    won: [{ who: 'grist', text: 'The barge is in. You held a ford with wet planks and bad manners.' }],
    lost: [{ who: 'grist', text: 'The barge turned back. It had nowhere left to land.' }],
    map: () => isles('The Long Ford', 35, [
      { x: 5, z: 29, r: 3.9, home: HOME }, { x: 29, z: 5, r: 3.9, home: RIVAL }, { x: 17, z: 17, r: 2.7, timber: 60 },
      { x: 5, z: 16, r: 2.2, timber: 44 }, { x: 29, z: 18, r: 2.2, timber: 44 }, { x: 18, z: 29, r: 2, timber: 30 }, { x: 16, z: 5, r: 2, timber: 30 },
    ], 12),
    seats: level => [{ company: 'ironwrights', timber: level === 'gentle' ? 18 : 14, limits: { pieces: { iron: 0 } } }, { company: 'tallow', level, wake: 45, timber: 8, limits: { trickle: PINCH[level] } }],
    rules: { dryAt: NEVER },
    goals: [
      { id: 'ford', text: 'Join the middle island to yours', done: s => s.reached(2) },
      { id: 'hold', text: 'Hold it until the barge comes', count: s => clock(480 - s.time), done: s => s.time >= 480 && s.reached(2) },
    ],
    fails: [
      { why: 'The middle island was cut off for a minute and a half.', when: s => s.memory.n.apart >= 90 },
      { why: 'Nobody reached the middle island in time.', when: s => s.time > 180 && s.memory.goals.ford === undefined },
    ],
    beats: [
      { id: 'watch', every: 1, when: () => true, run(s) { s.memory.n.apart = s.memory.goals.ford === undefined || s.reached(2) ? 0 : (s.memory.n.apart ?? 0) + 1; } },
      { id: 'apart', when: s => s.memory.n.apart >= 5, say: [{ who: 'grist', text: 'The ford is cut! Join it again within a minute and a half, or the barge will turn back.' }] },
      { id: 'mid', when: s => s.time > 240, say: [{ who: 'pim', text: 'Four minutes more. Two bridges to the ford are harder to cut than one.' }] },
      { id: 'late', when: s => s.time > 420, say: [{ who: 'grist', text: 'I can see her lamps. One more minute!' }] },
    ],
  },
  {
    id: 'powder-row', name: 'Powder Row', hirer: 'ironwrights',
    twist: 'You have 16 timber and no more is coming. They have packed their guns very close together.',
    brief: [
      { who: 'pim', text: 'Six guns on one bridge, and a powder store between each pair.' },
      { who: 'grist', text: 'It is the strongest line in the sky. I can spare you sixteen timber.' },
      { who: 'pim', text: 'One good shot would be enough. It is only a matter of where to stand.' },
    ],
    won: [{ who: 'grist', text: 'I felt that in my teeth.' }, { who: 'pim', text: 'Never keep your powder next to your powder.' }],
    lost: [{ who: 'grist', text: 'Sixteen timber. I shall have it taken out of your boots.' }],
    fixed: true,
    map: () => isles('Powder Row', 31, [
      { x: 8, z: 25, r: 3.8, home: HOME }, { x: 26, z: 9, r: 3.6, home: RIVAL }, { x: 20, z: 24, r: 2 }, { x: 5, z: 10, r: 2 },
    ], 3),
    seats: () => [{ company: 'ironwrights', timber: 16, limits: { trickle: 0, pieces: { deck: 0.5 } } }, { company: 'tallow' }],
    rules: { dewUntil: 0, dryAt: NEVER, emberAt: NEVER },
    setup(s) {
      s.bridge(RIVAL, [[24, 11], [10, 11]]);
      // Every store has a wall below it, all but one.
      for (const x of [11, 14, 17, 20]) s.plant(RIVAL, 'magazine', x, 11);
      for (const x of [10, 12, 13, 18, 19, 21]) s.plant(RIVAL, x % 3 === 1 ? 'longtom' : 'swivel', x, 11, 1);
      s.planks(RIVAL, [11, 14, 20].map(x => s.cell(x, 12)));
      for (const x of [11, 14, 20]) s.plant(RIVAL, 'palisade', x, 12, 1);
    },
    goals: [
      {
        id: 'row', text: 'Break every gun on the row', count: s => `${s.builds(RIVAL, 'gun').length} left`, done: s => s.builds(RIVAL, 'gun').length === 0,
        lesson: 'A magazine goes up with one good hit and takes its neighbours with it. Point at their guns to see what each one covers. Palisades stop flat shots from the front, and one of the stores has none.',
      },
    ],
    fails: [{ why: 'The timber is spent and no gun is left to fire.', when: s => s.wealth() < 2 && Math.min(s.time, s.since('busy') < 0 ? s.time : s.since('busy')) > 20 }],
    beats: [
      // Anything that shows the attempt is not over yet.
      { id: 'busy', every: 0.05, when: s => s.events.some(e => (e.e === 'fire' && e.shot.owner === s.me) || ((e.e === 'lay' || e.e === 'build') && e.owner === s.me) || e.e === 'blast' || e.e === 'ignite') },
      { id: 'bang', when: s => s.happened('blast').length > 0, say: [{ who: 'pim', text: 'There she goes!' }] },
    ],
  },
  {
    id: 'one-long-bridge', name: 'One Long Bridge', hirer: 'ironwrights',
    twist: 'You may only have one bridge. Every span starts from the end of the last.',
    brief: [
      { who: 'grist', text: 'I have made a wager with Tam Carrow. I said my builder could take a hall with a single bridge.' },
      { who: 'pim', text: 'You might have asked your builder.' },
      { who: 'grist', text: 'One bridge, no forks. If you touch an island on the way you may set out again from any side of it. I put rather a lot of money on this.' },
    ],
    won: [{ who: 'grist', text: 'He paid in candles. Nine hundred candles.' }, { who: 'pim', text: 'Tallow, I suppose, is what he has.' }],
    lost: [{ who: 'grist', text: 'I now owe that man a boat.' }],
    map: () => isles('One Long Bridge', 35, [
      { x: 5, z: 29, r: 3.9, home: HOME }, { x: 29, z: 5, r: 3.9, home: RIVAL }, { x: 14, z: 25, r: 2.2, timber: 60 },
      { x: 20, z: 17, r: 2.3, timber: 60 }, { x: 31, z: 15, r: 2.1, timber: 44 }, { x: 18, z: 5, r: 2.1, timber: 30 },
    ], 8),
    seats: level => [
      { company: 'ironwrights', timber: 16, limits: { chain: true, pieces: { fork: 0, deck: 0, iron: 2 } } },
      { company: 'tallow', level, wake: 30, timber: 8, limits: { trickle: PINCH[level] } },
    ],
    goals: [
      {
        id: 'burn', text: 'Burn the rival hall with one bridge', count: s => `${Math.ceil(s.player(RIVAL).hall)} left`, done: s => !s.player(RIVAL).alive,
        lesson: 'Each span starts from your newest one, or from any side of an island it touches. If the end is cut off, you go on from what still stands. Guns on islands are not part of the bridge, so plant as many as you like.',
      },
    ],
    beats: [{ id: 'ford', when: s => s.reached(3), say: [{ who: 'pim', text: 'Halfway house. This is the place for a few guns and a Pump, before we go on.' }] }],
  },
];
