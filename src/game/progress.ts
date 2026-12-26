import type { Level } from '../ai/captain';

export interface MissionRecord { wins: number; best: number; level: Level }
/** What a person has done in the campaign. `best` is in ticks, and `level` is the hardest they have won it at. */
export interface Progress { missions: Record<string, MissionRecord>; flags: Record<string, string | number | boolean> }

const KEY = 'plankfire.progress';
const HARDER: Level[] = ['gentle', 'steady', 'fierce'];

export function readProgress(text: string | null): Progress {
  const out: Progress = { missions: {}, flags: {} };
  try {
    const was = JSON.parse(text ?? '{}');
    for (const [id, r] of Object.entries(was?.missions ?? {}) as [string, MissionRecord][])
      if (r && typeof r.wins === 'number' && typeof r.best === 'number' && HARDER.includes(r.level)) out.missions[id] = { wins: r.wins, best: r.best, level: r.level };
    for (const [k, v] of Object.entries(was?.flags ?? {})) if (['string', 'number', 'boolean'].includes(typeof v)) out.flags[k] = v as string;
  } catch { /* unreadable: start afresh */ }
  return out;
}

const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const progress: Progress = readProgress(stored());

export function saveProgress() {
  try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch { /* private window: keep it for this visit */ }
}

export function missionWon(id: string, ticks: number, level: Level) {
  const was = progress.missions[id];
  progress.missions[id] = {
    wins: (was?.wins ?? 0) + 1,
    best: Math.min(was?.best ?? Infinity, ticks),
    level: was && HARDER.indexOf(was.level) > HARDER.indexOf(level) ? was.level : level,
  };
  saveProgress();
}
