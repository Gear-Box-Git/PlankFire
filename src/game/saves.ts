import type { Level, Memory } from '../ai/captain';
import type { Memory as StoryMemory } from '../campaign/stage';
import type { State } from '../sim/state';
import { World } from '../sim/world';
import type { BattlePlan } from './battle';

/** A battle put away: everything needed to go on exactly where it stopped. Plain data. */
export interface SavedBattle {
  /** The same for every save of one battle, so its autosaves replace each other. */
  id: string;
  plan: BattlePlan;
  state: State;
  minds: Memory[];
  /** What the mission's script remembers, if it is one. */
  story?: StoryMemory;
  look: [number, number];
  zoom: number;
  speed: number;
}

export interface Save { key: string; version: number; name: string; auto: boolean; at: number; battle: SavedBattle }

/** Raise this when an old saved battle would no longer play properly. New fields in `State` are noticed without it. */
const VERSION = 5;
const PRE = 'plankfire.save.';
export const LIMITS = { auto: 3, kept: 20 };

/** The little of `localStorage` used here, so that tests can bring their own. */
export type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
let shelf: Shelf | null = (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })();
export const useShelf = (s: Shelf | null) => (shelf = s);

/** Every saved battle, newest first. Anything damaged is left out. */
export function saves(): Save[] {
  const out: Save[] = [];
  if (!shelf) return out;
  for (let i = 0; i < shelf.length; i++) {
    const key = shelf.key(i);
    if (!key?.startsWith(PRE)) continue;
    try {
      const v = JSON.parse(shelf.getItem(key)!);
      if (v.battle.state && v.battle.plan && Number.isFinite(v.at)) out.push({ key, version: v.version, name: String(v.name), auto: !!v.auto, at: v.at, battle: v.battle });
    } catch { /* damaged */ }
  }
  return out.sort((a, b) => b.at - a.at);
}

export type Kept = 'saved' | 'full' | 'failed';

/** Put a battle away. An autosave replaces the last one of the same battle; only the newest few battles have one. */
export function keep(battle: SavedBattle, name: string, auto: boolean, at = Date.now()): Kept {
  if (!shelf) return 'failed';
  const same = saves().filter(s => s.auto === auto);
  if (!auto && same.length >= LIMITS.kept) return 'full';
  try {
    shelf.setItem(auto ? `${PRE}auto.${battle.id}` : `${PRE}${at}.${battle.id}`, JSON.stringify({ version: VERSION, name, auto, at, battle }));
  } catch { return 'failed'; }
  if (auto) for (const old of same.filter(s => s.battle.id !== battle.id).slice(LIMITS.auto - 1)) discard(old.key);
  return 'saved';
}

export function discard(key: string) { try { shelf?.removeItem(key); } catch { /* gone already */ } }
/** The battle is over: there is nothing to go back to. */
export const dropAuto = (id: string) => discard(`${PRE}auto.${id}`);

/** Can this build of the game still play it? A save from before `State` gained a field cannot be. */
export function playable({ battle, version }: Save): boolean {
  if (version !== VERSION) return false;
  try {
    const s = battle.state;
    if (battle.plan.seats?.length !== s.players.length) return false;
    const fresh = World.create({ seed: 1, players: s.players.map(p => ({ company: p.company, team: p.team })), map: s.map }).state;
    const has = (old: object, now: object) => Object.keys(now).every(k => k in old);
    return has(s, fresh) && s.players.every((p, i) => has(p, fresh.players[i])) && s.winner < 0 && !!new World(structuredClone(s));
  } catch { return false; }
}

// ---- how far the campaign has got ----

export interface MissionRecord { wins: number; /** Ticks the quickest win took. */ best: number; /** The hardest level it was won at. */ level: Level }
export interface Progress { missions: Record<string, MissionRecord>; flags: Record<string, string | number | boolean> }

const PROGRESS = 'plankfire.progress';
const LEVELS: Level[] = ['gentle', 'steady', 'fierce'];

function readProgress(): Progress {
  const out: Progress = { missions: {}, flags: {} };
  try {
    const was = JSON.parse(shelf?.getItem(PROGRESS) ?? '{}');
    for (const [id, m] of Object.entries<MissionRecord>(was.missions ?? {})) if (m?.wins > 0 && Number.isFinite(m.best) && LEVELS.includes(m.level)) out.missions[id] = { wins: m.wins, best: m.best, level: m.level };
    for (const [k, v] of Object.entries<string>(was.flags ?? {})) if (['string', 'number', 'boolean'].includes(typeof v)) out.flags[k] = v;
  } catch { /* unreadable: start afresh */ }
  return out;
}

export let progress: Progress = readProgress();

/** Call after changing `progress.flags`. Returns false if it could not be stored. */
export function saveProgress(): boolean {
  try { shelf!.setItem(PROGRESS, JSON.stringify(progress)); return true; } catch { return false; }
}

export function missionWon(id: string, ticks: number, level: Level) {
  const was = progress.missions[id];
  progress.missions[id] = {
    wins: (was?.wins ?? 0) + 1,
    best: Math.min(was?.best ?? Infinity, ticks),
    level: LEVELS[Math.max(LEVELS.indexOf(level), was ? LEVELS.indexOf(was.level) : 0)],
  };
  saveProgress();
}

export function forgetProgress() { progress = { missions: {}, flags: {} }; saveProgress(); }
export function reloadProgress() { progress = readProgress(); }
