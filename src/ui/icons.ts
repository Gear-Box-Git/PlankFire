import type { BuildType, PieceType } from '../sim/rules';

const line = (d: string, c = '#c99a5e') => `<path d="${d}" stroke="${c}" stroke-width="9" fill="none"/>`;
const svg = (body: string) => `<svg viewBox="0 0 80 54" aria-hidden="true">${body}</svg>`;

export const PIECE_ICONS: Record<PieceType, string> = {
  straight: svg(line('M10 27H70')),
  elbow: svg(line('M12 16H54V50')),
  fork: svg(line('M10 24H70M40 24V52')),
  deck: svg(line('M8 27H28') + '<path d="M28 9H64V45H28Z" fill="#c99a5e"/>'),
  draw: svg(line('M8 34H28M54 34H74') + line('M28 34L46 10')),
  iron: svg(line('M10 27H70', '#9aa6b3') + '<g fill="#b87436"><circle cx="20" cy="27" r="2"/><circle cx="40" cy="27" r="2"/><circle cx="60" cy="27" r="2"/></g>'),
};

export const BUILD_ICONS: Record<BuildType, string> = {
  swivel: svg('<ellipse cx="36" cy="42" rx="22" ry="8" fill="#5a89c4"/><path d="M36 40V24" stroke="#8a5a2c" stroke-width="6"/><path d="M22 26L66 14" stroke="#c98f4c" stroke-width="9"/>'),
  longtom: svg('<path d="M12 32L72 17" stroke="#8798b4" stroke-width="12"/><path d="M10 38H48" stroke="#5a89c4" stroke-width="7"/><g fill="#a9713a"><circle cx="18" cy="44" r="7"/><circle cx="42" cy="44" r="7"/></g>'),
  firepot: svg('<ellipse cx="38" cy="45" rx="24" ry="7" fill="#5a89c4"/><path d="M22 42L28 14H56L54 42Z" fill="#8798b4"/><ellipse cx="42" cy="14" rx="13" ry="6" fill="#ffe14a"/>'),
  palisade: svg('<g fill="#b98045" stroke="#33231a"><path d="M14 48V12l5-5 5 5v36zM25 48V10l5-5 5 5v38zM36 48V12l5-5 5 5v36zM47 48V10l5-5 5 5v38z"/></g><path d="M12 24H60M12 38H60" stroke="#6b7484" stroke-width="3"/>'),
  pump: svg('<path d="M16 26H54V42H16Z" fill="#5a89c4"/><g fill="#a9713a"><circle cx="24" cy="45" r="6"/><circle cx="46" cy="45" r="6"/></g><path d="M14 16L58 8M36 12V26" stroke="#c98f4c" stroke-width="5"/><path d="M58 24Q70 14 74 34" stroke="#e8f8ff" stroke-width="4" fill="none"/>'),
  magazine: svg('<path d="M22 28H56V48H22Z" fill="#8a94a2"/><path d="M14 30Q38 -8 64 30Z" fill="#c8402f"/><path d="M36 34H44V48H36Z" fill="#33231a"/>'),
  kite: svg('<path d="M50 3L74 17L46 32L30 13Z" fill="#d09a22"/><path d="M50 3L49 17L74 17ZM30 13L49 17L46 32Z" fill="#e9dfc6"/><path d="M46 32Q38 38 28 34" stroke="#d09a22" stroke-width="3" stroke-dasharray="4 3" fill="none"/><path d="M49 18Q36 30 18 42" stroke="#e9dfc6" stroke-width="1.5" fill="none"/><ellipse cx="16" cy="48" rx="13" ry="4" fill="#d09a22"/><circle cx="16" cy="40" r="6" fill="#d09a22"/>'),
};

export const AXE = svg('<path d="M26 48L50 10" stroke="#c98f4c" stroke-width="6"/><path d="M40 6Q64 8 62 32Q52 22 38 24Z" fill="#aab4c2"/>');
export const TORCH = svg('<path d="M40 50V28" stroke="#c98f4c" stroke-width="7"/><path d="M40 2Q56 16 48 28H32Q24 16 40 2Z" fill="#ffb11e"/><path d="M40 12Q46 20 43 27H37Q34 20 40 12Z" fill="#fff3a0"/>');
export const SWAP = `<svg viewBox="0 0 20 40" style="width:18px;height:34px" aria-hidden="true"><path d="M4 14A7 7 0 0 1 17 16M16 26A7 7 0 0 1 3 24" stroke="#ffd98c" stroke-width="2.5" fill="none"/><path d="M17 9V17H10M3 31V23H10" stroke="#ffd98c" stroke-width="2.5" fill="none"/></svg>`;
