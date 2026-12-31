import type { BattlePlan } from '../game/battle';
import type { Lineup } from '../game/lineup';
import type { CompanyId, MapStyle } from '../sim/rules';
import { COMPANIES } from '../sim/rules';
import * as rules from '../sim/rules';
import type { Command, State } from '../sim/state';
import { VARIANTS } from '../sim/pieces';

/** Who sits in a seat: a person at `peer`, or the computer when that is empty. */
export interface Sitter { peer: string; name: string }

/** An order, and the seat it came from. */
export type Order = [seat: number, cmd: Command];

/** The orders for ticks 2n and 2n+1. `sum` is the match's fingerprint just before them. */
export interface Turn { n: number; orders: Order[]; sum?: string }

export interface RoomSeat extends Sitter { company: CompanyId; team: number; /** Still at the end of the last battle. */ away?: boolean }
export interface Room { kind: Lineup; level: 'gentle' | 'steady' | 'fierce'; seats: RoomSeat[]; style: MapStyle | 'any' }

export type Msg =
  // ---- in the lobby ----
  // `at`: new at the door, in the battle, or done with it and resting
  | { t: 'hi'; name: string; company: CompanyId; rules: string; at: 'door' | 'battle' | 'rest' }
  | { t: 'back' } // from the end screen, ready for another
  | { t: 'no'; why: 'full' | 'version' }
  | { t: 'room'; room: Room }
  | { t: 'company'; company: CompanyId }
  | { t: 'sit'; seat: number }
  // ---- the match ----
  | { t: 'go'; plan: BattlePlan; seats: Sitter[]; term: number; state?: State }
  | { t: 'turn'; term: number; turn: Turn }
  | { t: 'do'; cmd: Command }
  | { t: 'ack'; n: number }
  | { t: 'need'; from: number } // turns from here on, or the whole match if that is -1
  | { t: 'lead'; term: number; host: string } // you asked me, but this is the host
  | { t: 'whole'; term: number; state: State; seats: Sitter[] }
  | { t: 'seats'; term: number; seats: Sitter[] }
  | { t: 'tail'; turns: Turn[] } // to a new host, from everyone who is left
  | { t: 'ping'; at: number }
  | { t: 'pong'; at: number }
  | { t: 'bye' };

/** Two copies can only stay in step if they play by the same rules. Bump the number when the messages change. */
export const RULES = 'net1-' + hash(JSON.stringify([rules, VARIANTS]));

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}

/** An order somebody sent us, reduced to small plain values. The World decides whether it is allowed. */
export function cleanOrder(raw: unknown): Command | null {
  if (typeof raw !== 'object' || !raw || Array.isArray(raw)) return null;
  const out: Record<string, unknown> = {};
  const all = Object.entries(raw);
  if (all.length > 8) return null;
  for (const [k, v] of all) {
    const fine = typeof v === 'string' ? v.length < 24 : typeof v === 'number' ? Number.isSafeInteger(v) : typeof v === 'boolean';
    if (!fine) return null;
    out[k] = v;
  }
  return typeof out.do === 'string' ? (out as Command) : null;
}

export const cleanName = (raw: unknown) =>
  (typeof raw === 'string' ? raw.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) : '') || 'Somebody';

export const cleanCompany = (raw: unknown): CompanyId =>
  typeof raw === 'string' && Object.hasOwn(COMPANIES, raw) ? (raw as CompanyId) : 'ironwrights';

export function soundSeats(raw: unknown, count: number): raw is Sitter[] {
  return Array.isArray(raw) && raw.length === count && raw.every(s => typeof s?.peer === 'string' && typeof s.name === 'string' && s.name.length <= 16);
}

/** Could this be a match we can show? It comes from another machine, and parts of it end up in the page. */
export function soundState(raw: unknown, players: number): raw is State {
  const s = raw as State, n = s?.map?.size;
  return Number.isInteger(n) && n > 0 && n <= 100 && Number.isInteger(s.tick) && s.tick >= 0 && [s.tiles, s.builds, s.scrap, s.map.ground].every(a => Array.isArray(a) && a.length === n * n)
    && Array.isArray(s.players) && s.players.length === players && s.map.halls?.length === players
    && s.players.every(p => [p?.timber, p?.hall, ...Object.values(p?.stats ?? {})].every(Number.isFinite)) && Array.isArray(s.trundlers) && Array.isArray(s.shots) && Array.isArray(s.claims) && s.claims.length === s.map.islands?.length && s.claims.every(c => [c?.owner, c?.by].every(p => Number.isInteger(p) && p >= -1 && p < players) && Number.isFinite(c.done)) && plain(raw);
}

/** No markup in any text. */
export function plain(raw: unknown): boolean {
  if (typeof raw === 'string') return !/[<>&"]/.test(raw);
  return typeof raw !== 'object' || !raw || Object.entries(raw).every(([k, v]) => !k.includes('<') && plain(v));
}
