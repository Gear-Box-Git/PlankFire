import { VARIANTS } from '../sim/pieces';
import { BUILDS, type BuildType, type PieceType } from '../sim/rules';
import { DX, DZ, type Dir } from '../sim/state';
import type { World } from '../sim/world';

export interface Fit { variant: number; cell: number; cells: number[] }

/**
 * Every way a piece can go down with the pointer on `hover`, best first. Ways that start under the
 * pointer come first; if there are none, ways that merely pass under it.
 */
export function fits(w: World, player: number, type: PieceType, hover: number): Fit[] {
  const starts: Fit[] = [], passes: Fit[] = [];
  const hx = w.x(hover), hz = w.z(hover);
  VARIANTS[type].forEach((v, variant) => {
    v.cells.forEach(([ox, oz], i) => {
      const ax = hx - ox, az = hz - oz;
      if (ax < 0 || az < 0 || ax >= w.size || az >= w.size) return;
      const cell = az * w.size + ax;
      const cells = w.canLay(player, type, variant, cell);
      if (!cells || !cells.includes(hover)) return;
      (i === 0 ? starts : passes).push({ variant, cell, cells });
    });
  });
  const best = starts.length ? starts : passes;
  // Spans that run straight out from your bridge come before those that hug it.
  const team = w.team(player);
  const hug = (f: Fit) => f.cells.reduce((n, c) => n + [0, 1, 2, 3].filter(d => { const k = w.near(c, d); return k >= 0 && w.supply[team][k]; }).length, 0);
  return best.map(f => ({ f, h: hug(f) })).sort((a, b) => a.h - b.h).map(a => a.f);
}

/** A sensible way for a new Long Tom or palisade to face. */
export function guessDir(w: World, player: number, type: BuildType, cell: number): Dir {
  const s = w.state;
  let best: Dir = 0, bestScore = -Infinity;
  for (const d of [0, 1, 2, 3] as Dir[]) {
    let score = 0, c = cell;
    for (let i = 1; i <= 12; i++) {
      c = w.near(c, d);
      if (c < 0) break;
      const b = s.builds[c], t = s.tiles[c], h = w.hallAt(c);
      if (b && w.hostile(b.owner, player)) score += (BUILDS[b.type].gun ? 30 : 12) / (1 + i * 0.1);
      else if (h >= 0 && w.hostile(h, player)) score += 25;
      else if (t && w.hostile(t.owner, player)) score += 3;
    }
    for (const p of s.players) {
      if (!p.alive || !w.hostile(p.id, player)) continue;
      const hall = s.map.halls[p.id].cells[2];
      score += (Math.sign(w.x(hall) - w.x(cell)) * DX[d] + Math.sign(w.z(hall) - w.z(cell)) * DZ[d]) * 2;
      if (type === 'longtom') score += (Math.abs(w.x(hall) - w.x(cell)) * Math.abs(DX[d]) + Math.abs(w.z(hall) - w.z(cell)) * Math.abs(DZ[d])) * 0.02;
    }
    if (score > bestScore) { best = d; bestScore = score; }
  }
  return best;
}

/** Cells a gun or pump would cover from here, for the shaded preview. */
export function reach(w: World, type: BuildType, cell: number, dir: Dir): number[] {
  const out: number[] = [];
  const gun = BUILDS[type].gun;
  if (gun?.line) {
    for (let c = w.near(cell, dir), i = 0; c >= 0 && i < gun.range; c = w.near(c, dir), i++) out.push(c);
    return out;
  }
  const far = gun ? gun.range + 0.5 : type === 'pump' ? 3 : type === 'magazine' ? 4 : 0;
  const near = gun?.lob ? gun.min : 0;
  for (let c = 0; c < w.size * w.size; c++) {
    const d = w.dist(c, cell);
    if (d <= far && d > near) out.push(c);
  }
  return out;
}
