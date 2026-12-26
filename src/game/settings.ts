export interface Settings {
  volume: number;
  music: number;
  effects: number;
  /** Wind, gulls and burning. */
  ambience: number;
  mute: boolean;
  /** Screen pixels to one drawn pixel. */
  pixel: number;
  /** The first-battle tips have been seen. */
  taught: boolean;
  /** Scale of the text and buttons. */
  size: number;
  /** How fast the view moves. */
  scroll: number;
  /** Move the view when the pointer touches the edge of the screen. */
  edge: boolean;
  shake: boolean;
  /** Open the desktop game in full screen. */
  full: boolean;
  /** Keys that differ from the usual ones, by action: see keys.ts. */
  keys: Record<string, string>;
  /** What other people see you as. */
  name: string;
}

const KEY = 'plankfire.settings';
export const FRESH: Readonly<Settings> = { volume: 0.7, music: 0.5, effects: 0.8, ambience: 0.7, mute: false, pixel: 2, taught: false, size: 1, scroll: 1, edge: false, shake: true, full: false, keys: {}, name: '' };

/** What was stored, with anything missing or of the wrong kind put back to its usual value. */
export function readSettings(text: string | null): Settings {
  const out = structuredClone(FRESH) as Settings;
  try {
    const was = JSON.parse(text ?? '{}');
    for (const k of Object.keys(FRESH) as (keyof Settings)[]) if (typeof was?.[k] === typeof FRESH[k]) out[k] = was[k] as never;
    out.keys = Object.fromEntries(Object.entries(out.keys ?? {}).filter(([, k]) => typeof k === 'string' && k));
  } catch { /* unreadable: start afresh */ }
  return out;
}

const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const settings: Settings = readSettings(stored());

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window: keep them for this visit */ }
}

const listeners: (() => void)[] = [];
/** Run `f` now and after every change, to put the settings into effect. */
export function whenSettingsChange(f: () => void) { listeners.push(f); f(); }
export function applySettings() { for (const f of listeners) f(); }
