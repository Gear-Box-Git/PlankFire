export interface Settings { volume: number; music: number; pixel: number; taught: boolean }

const KEY = 'plankfire.settings';
export const FRESH: Readonly<Settings> = { volume: 0.7, music: 0.5, pixel: 2, taught: false };

/** What was stored, with anything missing or of the wrong kind put back to its usual value. */
export function readSettings(text: string | null): Settings {
  const out = { ...FRESH } as Settings;
  try {
    const was = JSON.parse(text ?? '{}');
    for (const k of Object.keys(FRESH) as (keyof Settings)[]) if (typeof was?.[k] === typeof FRESH[k]) out[k] = was[k] as never;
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
