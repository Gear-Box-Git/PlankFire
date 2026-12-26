export interface Settings { volume: number; music: number; pixel: number; taught: boolean }

const KEY = 'plankfire.settings';
const FRESH: Settings = { volume: 0.7, music: 0.5, pixel: 2, taught: false };

export const settings: Settings = (() => {
  try { return { ...FRESH, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...FRESH }; }
})();

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window: keep them for this visit */ }
}
