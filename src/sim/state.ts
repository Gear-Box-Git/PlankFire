import type { BuildType, CompanyId, PieceType } from './rules';
import type { RngState } from './rng';

/** 0 = +x, 1 = +z, 2 = -x, 3 = -z */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [1, 0, -1, 0] as const;
export const DZ = [0, 1, 0, -1] as const;

export interface Island {
  id: number;
  x: number; z: number; r: number;
  /** Outline wobble, used for both the cells and the drawing so they agree. */
  wobble: [number, number, number];
  /** Lies on a middle line of the map, so its outline is its own mirror image. */
  even?: boolean;
  home: number; // player id, or -1
  wreck: { cell: number; timber: number; max: number } | null;
}

export interface GameMap {
  name: string;
  size: number;
  islands: Island[];
  /** Island id of each cell, or -1 for open sky. */
  ground: number[];
  /** Cells taken by halls and shipwrecks: you can walk past but not build there. */
  solid: number[];
  /** Cottages are only for show, but nothing can be built on them. */
  halls: { island: number; cells: number[]; cottages: number[]; door: number }[];
  /** The great flagship, whole, standing at a cell, with this many of her wings mended. */
  ship?: { cell: number; wings: number };
}

export interface Tile {
  iron: boolean;
  owner: number;
  piece: number;
  hp: number;
  liveAt: number; // tick at which this tile finishes being laid
  fire: number; // ticks it has been burning, or -1
  fuel: number; // pitch: ticks of fire left on iron
  wetUntil: number;
  lifts: boolean;
}

export interface Piece { id: number; type: PieceType; owner: number; cells: number[]; slots: number; raised: boolean }

export interface Build {
  id: number;
  type: BuildType;
  owner: number;
  cell: number;
  dir: Dir;
  hp: number;
  readyAt: number;
  reload: number;
  ammo: number;
  supplied: boolean;
  aim: number; // cell last shot at, or -1
}

export interface Trundler {
  id: number;
  owner: number;
  cell: number;
  next: number; // cell it is walking to, or -1
  step: number; // 0..1 of the way there
  path: number[];
  load: number;
  timer: number;
  lost: number; // ticks spent with no way home
  job: { kind: 'wreck'; island: number } | { kind: 'scrap'; cell: number } | null;
}

export interface Shot {
  id: number;
  type: BuildType;
  owner: number;
  from: number;
  to: number;
  born: number;
  lands: number;
  string?: number; // the kite whose string it is aimed at
}

export interface Kite {
  id: number;
  owner: number;
  post: number; // id of the build that flies it, or -1 if that went while a new kite was being sewn
  cell: number; // where that build stands
  x: number; z: number;
  phase: 'home' | 'out' | 'back' | 'sewing';
  to: number; // cell it is flying to, or was last; -1 at first
  bombs: number;
  string: number; // hits the string can still take
  timer: number;
}

export interface HandSlot { piece: PieceType | null; dealAt: number }

/** What is different for one player in this match. Missions use it; everyone else plays by the usual rules. */
export interface Limits {
  pieces?: Partial<Record<PieceType, number>>; // times the usual chance of being dealt each piece; 0 is never
  builds?: BuildType[]; // the only things they may build
  trickle?: number; // seconds for each timber the hall gives by itself; 0 is none at all
  chain?: boolean; // every span must start from the newest one, or from an island it touches
}

/** Rules that are different for everyone in this match, in place of the numbers in rules.ts. Times are in seconds. */
export interface Twist {
  dryAt?: number; emberAt?: number; dewUntil?: number; scrap?: number;
  /** Seconds for each timber a claimed island pays; 0 is none at all. */
  rent?: number;
  /** Dark skies and rain, for the eye only. Lightning comes from the mission's script. */
  storm?: boolean;
}

export interface Player {
  id: number;
  team: number;
  company: CompanyId;
  color?: number; // a coat of their own, in place of the company's
  timber: number;
  hall: number;
  full: number; // the hall's strength at the start
  alive: boolean;
  hand: HandSlot[];
  spawnAt: number;
  limits: Limits;
  camps: number[]; // cells on islands that serve as well as the hall for supply and for timber
  stats: { laid: number; built: number; hauled: number; lost: number; burnt: number };
}

/** Who holds an island (a player, or -1), who is taking it, and for how many ticks they have been at it. */
export interface Claim { owner: number; by: number; done: number }

/** The whole match. Plain data only: it is saved, hashed and compared as JSON. */
export interface State {
  tick: number;
  twist: Twist;
  rng: RngState;
  nextId: number;
  map: GameMap;
  players: Player[];
  tiles: (Tile | null)[];
  builds: (Build | null)[]; // by cell
  scrap: number[]; // timber lying on each cell
  pieces: Record<number, Piece>;
  trundlers: Trundler[];
  shots: Shot[];
  kites: Kite[];
  claims: Claim[]; // by island
  winner: number; // team, or -1
}

export type Command =
  | { do: 'lay'; slot: number; variant: number; cell: number }
  | { do: 'discard'; slot: number }
  | { do: 'build'; type: BuildType; cell: number; dir: Dir }
  | { do: 'axe'; cell: number } // pull down a build, or cut a tile
  | { do: 'torch'; cell: number } // set your own plank alight
  | { do: 'lift'; cell: number } // raise or lower a drawbridge
  | { do: 'give'; to: number; amount: number }; // hand timber to a partner

/** Things that happened this tick, for drawing and sound. Never read back by the simulation. */
export type SimEvent =
  | { e: 'lay'; cells: number[]; owner: number; iron: boolean }
  | { e: 'build'; cell: number; type: BuildType; owner: number }
  | { e: 'fire'; shot: Shot }
  | { e: 'hit'; cell: number; type: BuildType; what: 'build' | 'tile' | 'hall' | 'wall' | 'trundler' | 'miss' }
  | { e: 'destroyed'; cell: number; type: BuildType; owner: number }
  | { e: 'blast'; cell: number }
  | { e: 'ignite'; cell: number; owner: number }
  | { e: 'douse'; cell: number; from: number }
  | { e: 'fall'; cell: number; owner: number; iron: boolean }
  | { e: 'lift'; cell: number; raised: boolean }
  | { e: 'deliver'; owner: number; amount: number }
  | { e: 'splat'; cell: number; owner: number }
  | { e: 'cutoff'; cell: number; owner: number }
  | { e: 'hallhit'; player: number; hp: number }
  | { e: 'launch'; cell: number; owner: number }
  | { e: 'snag'; cell: number; owner: number } // a string is hit but holds
  | { e: 'cut'; kite: number; cell: number; owner: number; by: number } // a kite is lost; `by` is -1 if its post went
  /** `heir` is the partner who takes over the bridges and guns, or -1 if they fall. */
  | { e: 'hallfell'; player: number; heir: number }
  | { e: 'claim'; cell: number; owner: number; from: number } // an island is claimed, or set free (owner -1); `from` is who held it, or -1
  | { e: 'contest'; cell: number; by: number; owner: number } // a rival begins to take a held island
  | { e: 'gift'; from: number; to: number; amount: number }
  | { e: 'bolt'; cell: number } // lightning, in a mission
  | { e: 'dry' }
  | { e: 'over'; winner: number };
