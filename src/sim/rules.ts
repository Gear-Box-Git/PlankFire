/**
 * Every tunable number in the game. Nothing else in src/sim holds a balance value.
 * Times are in seconds and distances in tiles. docs/DESIGN.md records why a number moved
 * away from the design page.
 */
export const TICKS = 20; // simulation steps per second
export const secs = (s: number) => Math.round(s * TICKS);

export type PieceType = 'straight' | 'elbow' | 'fork' | 'deck' | 'draw' | 'iron';
export type BuildType = 'swivel' | 'longtom' | 'firepot' | 'palisade' | 'pump' | 'magazine' | 'kite';
export type CompanyId = 'ironwrights' | 'tallow' | 'kitehands';

export const PIECES: Record<PieceType, { name: string; blurb: string; weight: number; slots: number }> = {
  straight: { name: 'Straight', blurb: 'Four tiles. Fits one gun.', weight: 34, slots: 1 },
  elbow: { name: 'Elbow', blurb: 'Turns a corner. Fits one gun.', weight: 22, slots: 1 },
  fork: { name: 'Fork', blurb: 'Splits your line in two. Fits one gun.', weight: 13, slots: 1 },
  deck: { name: 'Deck', blurb: 'A square platform. Fits two guns.', weight: 17, slots: 2 },
  draw: { name: 'Drawbridge', blurb: 'Click it later to lift it. Stops fire and enemy spans.', weight: 7, slots: 0 },
  iron: { name: 'Iron', blurb: 'Rare. It never burns.', weight: 7, slots: 1 },
};

export interface BuildRule {
  name: string; blurb: string; beatenBy: string;
  cost: number; hp: number; time: number;
  only?: CompanyId; // no other company can build it
  gun?: { min: number; range: number; damage: number; reload: number; hall: number; flight: number; lob?: boolean; line?: boolean; kite?: boolean };
}

export const BUILDS: Record<BuildType, BuildRule> = {
  swivel: {
    name: 'Swivel', cost: 2, hp: 40, time: 2,
    blurb: 'Light gun. Turns to face anything within 4 tiles.', beatenBy: 'being outranged',
    gun: { min: 0, range: 4, damage: 6, reload: 1.2, hall: 0.2, flight: 14 },
  },
  longtom: {
    name: 'Long Tom', cost: 5, hp: 70, time: 4,
    blurb: 'Heavy gun. Fires down one straight line, up to 12 tiles.', beatenBy: 'anything off to the side',
    gun: { min: 0, range: 12, damage: 28, reload: 4.5, hall: 2.4, flight: 18, line: true },
  },
  firepot: {
    name: 'Firepot', cost: 4, hp: 40, time: 4,
    blurb: 'Lobs burning pitch over walls and sets planks alight.', beatenBy: 'pumps, iron, or getting closer than 3 tiles',
    gun: { min: 3, range: 9, damage: 10, reload: 9, hall: 3, flight: 5, lob: true },
  },
  palisade: {
    name: 'Palisade', cost: 1, hp: 75, time: 1,
    blurb: 'Stops flat shots from the front.', beatenBy: 'fire and lobbed shots',
  },
  pump: {
    name: 'Pump', cost: 2, hp: 35, time: 2,
    blurb: 'Puts out fires within 3 tiles.', beatenBy: 'two fires at once',
  },
  magazine: {
    name: 'Magazine', cost: 3, hp: 25, time: 3,
    blurb: 'Keeps guns within 4 tiles firing even when cut off.', beatenBy: 'one good hit; it blows up everything beside it',
  },
  kite: {
    name: 'Kite post', cost: 4, hp: 30, time: 6, only: 'kitehands',
    blurb: 'Flies a kite up to 9 tiles, over walls and guns, to drop small bombs behind the line.', beatenBy: 'Swivels under the string: a few hits cut it',
    // reload is the time between bombs over a target; see KITE for the rest of a flight.
    gun: { min: 3, range: 9, damage: 10, reload: 1.6, hall: 0.3, flight: 0, kite: true },
  },
};

export interface CompanyRule {
  name: string; leader: string; blurb: string; color: number;
  ironWeight: number; ironSlots: number; pitchBurn: number;
  layTime: number; // share of the usual time to lay a span
  plank: number; // and of the usual strength of a wooden plank
}

export const COMPANIES: Record<CompanyId, CompanyRule> = {
  ironwrights: {
    name: 'The Ironwrights', leader: 'Dame Ottoline Grist', color: 0x1f63a8,
    blurb: 'Slow and hard to shift. Dealt iron twice as often, and theirs holds two guns.',
    ironWeight: 2, ironSlots: 2, pitchBurn: 0, layTime: 1, plank: 1,
  },
  tallow: {
    name: 'The Tallow Company', leader: 'Big Tam Carrow', color: 0xb5281c,
    blurb: 'They would burn their own bridge to win. Their pitch keeps burning, even on iron.',
    ironWeight: 1, ironSlots: 1, pitchBurn: 8, layTime: 1, plank: 1,
  },
  kitehands: {
    name: 'The Kitehands', leader: 'Hob Featherstone', color: 0xd09a22,
    blurb: 'Light and quick. Their spans go down faster but are thinner, and their kites drop bombs behind the line until a string is cut.',
    ironWeight: 1, ironSlots: 1, pitchBurn: 0, layTime: 0.9, plank: 0.7,
  },
};

export const LAY = {
  cost: 1,
  perTile: 1, // seconds for each tile of a span to go down
  handSize: 3,
  discardCost: 1,
};

/** `flat` is the share of a flat shot's damage that planks take: guns are for guns, fire is for bridges. */
export const TILE = { plank: 40, iron: 140, flat: 0.6 };

export const FIRE = {
  spread: 3, // a burning plank lights its neighbours this often
  drySpread: 1.5, // the same, once the dry wind blows
  burn: 10, // a plank falls after burning this long
  damage: 5, // per second, to whatever stands on it
  wet: 6, // a doused plank will not catch again for this long
  pumpRange: 3,
  pumpEvery: 1.6, // one tile doused this often
};

export const KITE = {
  speed: 2.6,
  bombs: 3, // dropped in one flight
  fall: 0.6, // seconds for a bomb to reach the ground
  splash: 1.1, // trundlers this close to a bomb are knocked down
  stun: 4, // seconds before they get up
  rearm: 8, // seconds at the post between flights
  string: 3, // Swivel hits that cut it
  sew: 20, // seconds to make a new kite after that
  look: 0.5, // it thinks again about its target this often
  loyalty: 6, // how much it prefers the target it already has
  shy: 9, // how much each Swivel over the way puts it off
};

export const BLAST = { damage: 70, radius: 1.5, ignite: 2.3, hall: 8 };

export const SUPPLY = { reserve: 10, magazineRange: 4 };

export const LAND = { guns: 4 }; // guns one side can stand on an island that is not its home

/** Islands can be held. A holder alone builds there and works its wreck. */
export const CLAIM = {
  every: 0.5, // how often it is looked at
  free: 6, // seconds to claim an island that nobody holds
  take: 12, // and to take one that a rival holds, with no gun of theirs left on it
  rent: 20, // seconds for each timber that an island pays its holder
};

export const ECONOMY = {
  start: 12,
  trickle: 4, // seconds for each timber the hall gives by itself, so nobody is ever stuck
  idle: 0.6, // the same, as a share, while no trundler has work to go to: they pull down sheds instead
  plight: 0.4, // and when the hall is nearly gone: a town in danger gives all it has
  wary: 1, // trundlers keep off ways that rival Swivels cover
  load: 2,
  loadTime: 3,
  speed: 1.5,
  loadedSpeed: 1.1,
  perWreck: 2,
  maxTrundlers: 9,
  stranded: 10, // seconds with no way home before a trundler gives up
  spawnEvery: 5,
  scrap: 0.5, // share of a build's cost left as wreckage
};

export const HALL = {
  hp: 100,
  dewUntil: 7 * 60, // the roofs are damp until then,
  dew: 0.35, // and take this share of any harm
  dry: 2.5, // and this much once the dry wind blows
};

export const WIND = {
  dryAt: 12 * 60,
  emberAt: 17 * 60, // after this the halls themselves begin to smoulder, so every match ends
  emberEvery: 3,
};

export type MapStyle = 'isles' | 'great' | 'shoals' | 'deep';
interface Wreck { timber: number; r: number; near: number; far: number } // near and far: from a home

/** Scattered maps. Every wreck and rock here is one per side; the middle is shared. */
export const MAPS = {
  sizeTwo: 35,
  sizeFour: 43, // puts neighbours about as far apart as the two sides of a duel
  home: 3.9,
  great: 100, // a wreck with this much timber is a great one: a bigger hulk, worked by twice the crew
  /** With four homes, one of these lies between each pair of neighbours. */
  shared: { timber: 44, r: 2.3 },
  styles: {
    isles: {
      name: 'Scattered isles', blurb: 'A little of everything.', middle: { timber: 60, r: 2.4 }, rocks: 1,
      wrecks: [{ timber: 36, r: 2.2, near: 8, far: 11.5 }, { timber: 44, r: 2.3, near: 11, far: 16 }, { timber: 40, r: 2.1, near: 14, far: 20 }],
    },
    great: {
      name: 'The great wreck', blurb: 'Lean pickings at home, and one huge hulk in the middle that everybody wants.', middle: { timber: 150, r: 3.7 }, rocks: 1,
      wrecks: [{ timber: 30, r: 2.1, near: 8, far: 11.5 }, { timber: 24, r: 2, near: 11, far: 17 }],
    },
    shoals: {
      name: 'Shoals', blurb: 'Many small islands close together. Short bridges, and guns everywhere.', middle: { timber: 30, r: 2 }, rocks: 3,
      wrecks: [{ timber: 26, r: 1.9, near: 7.5, far: 10.5 }, { timber: 24, r: 1.9, near: 9, far: 13 }, { timber: 24, r: 1.9, near: 12, far: 17 }, { timber: 24, r: 1.9, near: 14, far: 21 }],
    },
    deep: {
      name: 'Deep sky', blurb: 'Few islands, far apart and rich. Long bridges burn well.', middle: { timber: 70, r: 2.5 }, rocks: 0,
      wrecks: [{ timber: 60, r: 2.6, near: 9.5, far: 12.5 }, { timber: 60, r: 2.6, near: 15, far: 21 }],
    },
  } satisfies Record<MapStyle, { name: string; blurb: string; middle: { timber: number; r: number }; rocks: number; wrecks: Wreck[] }>,
};
