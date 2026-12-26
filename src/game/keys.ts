import { settings } from './settings';

/** Everything a key can do in a battle, with its usual key and its name on the settings page. */
export const ACTIONS = {
  span1: ['1', 'First span'], span2: ['2', 'Second span'], span3: ['3', 'Third span'],
  build1: ['4', 'Swivel'], build2: ['5', 'Long Tom'], build3: ['6', 'Firepot'], build4: ['7', 'Palisade'], build5: ['8', 'Pump'], build6: ['9', 'Magazine'], build7: ['0', 'Kite'],
  axe: ['x', 'Axe'], torch: ['t', 'Torch'], turn: ['r', 'Turn it'],
  up: ['w', 'Look up'], left: ['a', 'Look left'], down: ['s', 'Look down'], right: ['d', 'Look right'], home: ['h', 'Go home'],
  speed: ['f', 'Game speed'], pause: ['p', 'Pause'],
} as const satisfies Record<string, readonly [string, string]>;
export type Action = keyof typeof ACTIONS;
const ALL = Object.keys(ACTIONS) as Action[];

/** These always work, whatever has been chosen, so nobody can lock themselves out. */
const FIXED: Record<string, Action> = { arrowup: 'up', arrowleft: 'left', arrowdown: 'down', arrowright: 'right', home: 'home', space: 'pause' };
const TAKEN = ['escape', 'enter', 'tab', 'shift', 'control', 'alt', 'altgraph', 'meta', 'capslock', 'numlock', 'contextmenu', 'dead', 'process', 'unidentified', 'os'];

/** One name for a key. Number keys count as numbers on every keyboard, also where they need Shift. */
export function keyOf(e: { key: string; code: string }): string {
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
  return digit ? digit[1] : e.key === ' ' ? 'space' : e.key.toLowerCase();
}

export const keyFor = (a: Action): string => settings.keys[a] ?? ACTIONS[a][0];

export function actionFor(e: { key: string; code: string }): Action | null {
  const k = keyOf(e);
  return FIXED[k] ?? ALL.find(a => keyFor(a) === k) ?? null;
}

/** Can the person choose this key? */
export const allowed = (k: string) => !(k in FIXED) && !TAKEN.includes(k) && !/^f\d+$/.test(k);

/** Give an action a key. Whatever had that key takes the old one, so that everything keeps a key. */
export function bind(a: Action, k: string): boolean {
  if (!allowed(k)) return false;
  const other = ALL.find(b => b !== a && keyFor(b) === k), old = keyFor(a), keys = { ...settings.keys };
  keys[a] = k;
  if (other) keys[other] = old;
  for (const b of ALL) if (keys[b] === ACTIONS[b][0]) delete keys[b];
  settings.keys = keys;
  return true;
}

/** A key as it is printed on the keyboard. */
export const label = (a: Action) => { const k = keyFor(a); return k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1); };
const safe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** The same, as HTML. */
export const kbd = (a: Action) => `<kbd>${safe(label(a))}</kbd>`;
export const keyText = (a: Action) => safe(label(a));
/** Text in which `{axe}` stands for the key for that action. */
export const keyed = (text: string) => text.replace(/\{(\w+)\}/g, (all, a) => (a in ACTIONS ? kbd(a as Action) : all));
