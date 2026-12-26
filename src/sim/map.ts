import { next, range, type RngState } from './rng';
import { MAPS, type MapStyle } from './rules';
import type { GameMap, Island } from './state';

/** Distance from an island's middle to its edge at an angle. */
export function edge(i: Island, angle: number): number {
  const [a, b, c] = i.wobble;
  if (i.even) return i.r * (1 + 0.1 * Math.sin(2 * angle + a));
  return i.r * (1 + 0.1 * Math.sin(2 * angle + a) + 0.07 * Math.sin(3 * angle + b) + 0.04 * Math.sin(5 * angle + c));
}

/**
 * How a map repeats. `turn`: two sides, each the other after half a turn. `cross`: four corners, each
 * its neighbours' mirror image. `none`: every island is where the plan puts it, for missions.
 */
export type Mirror = 'turn' | 'cross' | 'none';

interface Flip { x: boolean; z: boolean }
/**
 * Corners in player order. Halls and wrecks lie along x, and flips keep them so. Players 0 and 1 are
 * neighbours, as are 2 and 3, so that partners can join their bridges.
 */
const FLIPS: Record<Mirror, Flip[]> = {
  turn: [{ x: false, z: false }, { x: true, z: true }],
  cross: [{ x: false, z: false }, { x: true, z: false }, { x: true, z: true }, { x: false, z: true }],
  none: [{ x: false, z: false }],
};

const flipped = (f: Flip, x: number, z: number, size: number): [number, number] => [f.x ? size - 1 - x : x, f.z ? size - 1 - z : z];

/** The outline of an island seen in the mirror, so that edge() matches the mirrored cells. */
function flipWobble([a, b, c]: Island['wobble'], f: Flip): Island['wobble'] {
  if (f.x) { a = Math.PI - a; b = -b; c = -c; }
  if (f.z) { a = Math.PI - a; b = Math.PI - b; c = Math.PI - c; }
  return [a, b, c];
}

export interface MapPlan {
  name: string;
  size: number;
  /** `turn` if left out. */
  mirror?: Mirror;
  /**
   * One of each set of mirrored islands. One on a middle line is its own mirror image and appears fewer times.
   * `home` marks a hall: with a mirror each image belongs to the next player; without one, give the player's number.
   */
  half: { x: number; z: number; r: number; home?: boolean | number; timber?: number }[];
}

/**
 * Where a town stands on an island whose middle is `mid`: a hall three tiles along x and two along z, with a
 * cottage at each end. The door is at the right-hand end of the far row, or as `turn` says.
 */
export function townAt(mid: number, size: number, turn: Flip = { x: false, z: false }) {
  const back = mid - size;
  return { cells: [back - 1, back, back + 1, mid - 1, mid, mid + 1], cottages: [back - 2, back + 2], door: (turn.z ? mid : back) + (turn.x ? -1 : 1) };
}

/** Turn a plan into a map. Campaign missions and scattered maps both go through here. */
export function buildMap(plan: MapPlan, rng: RngState): GameMap {
  const { size } = plan, flips = FLIPS[plan.mirror ?? 'turn'];
  const islands: Island[] = [], ground = new Array<number>(size * size).fill(-1);
  const solid: number[] = [], halls: GameMap['halls'] = [];
  const seen = (cells: number[], f: Flip) => cells.map(c => { const [x, z] = flipped(f, c % size, Math.floor(c / size), size); return z * size + x; });

  for (const h of plan.half) {
    // Images that land on one another are the same island; then its outline must be its own mirror image.
    const images = flips.map((f, n) => ({ f, n, at: flipped(f, h.x, h.z, size).join() })).filter((m, i, all) => all.findIndex(o => o.at === m.at) === i);
    const even = images.length < flips.length;
    const one: Island = {
      id: 0, x: h.x, z: h.z, r: h.r, home: -1, wreck: null,
      wobble: [range(rng, 0, 6.28), range(rng, 0, 6.28), range(rng, 0, 6.28)],
    };
    if (even) { one.even = true; if (flips.length > 2) one.wobble[0] = one.wobble[0] < 3.14 ? Math.PI / 2 : -Math.PI / 2; }

    // Cells are worked out once and mirrored, so that all sides are exactly alike.
    const cells: number[] = [];
    for (let z = 0; z < size; z++)
      for (let x = 0; x < size; x++) {
        const dx = x - h.x, dz = z - h.z;
        if (Math.sqrt(dx * dx + dz * dz) <= edge(one, Math.atan2(dz, dx)) + 1e-6) cells.push(z * size + x);
      }
    const cx = Math.round(h.x), cz = Math.round(h.z), mid = cz * size + cx;
    const timber = h.timber ?? 0, great = timber >= MAPS.great;

    for (const { f, n } of images) {
      const [x, z] = flipped(f, h.x, h.z, size);
      const isle: Island = { ...one, id: islands.length, x, z, wobble: flipWobble(one.wobble, f) };
      islands.push(isle);
      for (const c of seen(cells, f)) ground[c] = isle.id;
      if (h.home !== undefined && h.home !== false) {
        const p = isle.home = typeof h.home === 'number' ? h.home : n;
        // Unmirrored homes can be anywhere, so their doors are turned to the middle one by one.
        const inward = (v: number) => v * 2 < size - 1 ? 1 : -1;
        const own: Flip = flips.length > 1 ? { x: false, z: false } : { x: inward(h.x) < 0, z: inward(h.z) > 0 };
        const town = townAt(mid, size, own), byNumber = (a: number, b: number) => a - b;
        halls[p] = {
          island: isle.id, cells: seen(town.cells, f).sort(byNumber),
          cottages: seen(town.cottages, f).sort(byNumber), door: seen([town.door], f)[0],
        };
        solid.push(...halls[p].cells, ...halls[p].cottages);
      } else if (timber > 0) {
        const cell = seen([mid], f)[0];
        isle.wreck = { cell, timber, max: timber };
        // The hulk lies along x. A great one takes up more room.
        for (let dz = great ? -1 : 0; dz <= (great ? 1 : 0); dz++)
          for (let dx = great ? -2 : -1; dx <= (great ? 2 : 1); dx++) solid.push(cell + dz * size + dx);
      }
    }
  }
  return { name: plan.name, size, islands, ground, solid, halls };
}

/**
 * A fresh mirrored map with islands scattered between the homes: two homes in opposite corners,
 * or four in all of them. Three players get the four-cornered map with the last home left as a wreck.
 */
export function scatterMap(rng: RngState, seats = 2, style?: MapStyle): GameMap {
  const styles = Object.keys(MAPS.styles) as MapStyle[];
  const rule = MAPS.styles[style ?? styles[Math.floor(next(rng) * styles.length)]];
  const four = seats > 2, mirror: Mirror = four ? 'cross' : 'turn';
  const size = four ? MAPS.sizeFour : MAPS.sizeTwo; // odd, so that there is a middle cell
  const mid = (size - 1) / 2;
  const home = { x: 5, z: size - 6, r: MAPS.home, home: true };
  const fresh = (): MapPlan['half'] => [home, { x: mid, z: mid, r: rule.middle.r, timber: rule.middle.timber }];
  let half = fresh();

  /** Open sky between a new island and everything already there, its own images included. */
  const gap = (x: number, z: number, r: number) => {
    let best = Infinity;
    for (const f of FLIPS[mirror]) {
      const [fx, fz] = flipped(f, x, z, size);
      for (const h of half) best = Math.min(best, Math.hypot(h.x - fx, h.z - fz) - h.r - r);
      const own = Math.hypot(fx - x, fz - z);
      if (own > 0) best = Math.min(best, own - 2 * r);
    }
    return best;
  };
  const place = (timber: number, r: number, near: number, far: number, line?: 'x' | 'z') => {
    // If it is too crowded, settle for less room rather than leave an island out.
    for (const room of [2.2, 1.6, 1.1])
      for (let tries = 0; tries < 300; tries++) {
        const x = line === 'x' ? mid : Math.floor(range(rng, 3, size - 3)), z = line === 'z' ? mid : Math.floor(range(rng, 3, size - 3));
        const d = Math.hypot(x - home.x, z - home.z);
        if (d < near || d > far || gap(x, z, r) < room) continue;
        if (four && !line && (x === mid || z === mid)) continue; // it would have only one twin, not three
        half.push({ x, z, r, timber });
        return true;
      }
    return false;
  };
  // Early islands can leave no room for later ones. Then it is quicker to begin again than to squeeze.
  for (let go = 0; go < 30; go++) {
    half = fresh();
    // With four homes, a wreck that both can reach lies between each pair of neighbours.
    const shared = !four || (['x', 'z'] as const).every(line => place(MAPS.shared.timber, MAPS.shared.r, 14, 21, line));
    if (shared && rule.wrecks.every(w => place(w.timber, w.r, w.near, w.far))) break;
  }
  for (let n = 0; n < rule.rocks; n++) if (next(rng) < 0.7) place(0, 1.6, 9, 20); // bare: a footing for guns

  const map = buildMap({ name: rule.name, size, mirror, half }, rng);
  // A home with nobody in it.
  for (const h of map.halls.splice(seats)) {
    const isle = map.islands[h.island], gone = new Set([...h.cells, ...h.cottages]), cell = Math.round(isle.z) * size + Math.round(isle.x);
    map.solid = map.solid.filter(c => !gone.has(c)).concat(cell - 1, cell, cell + 1);
    isle.home = -1;
    isle.wreck = { cell, timber: MAPS.shared.timber, max: MAPS.shared.timber };
  }
  return map;
}
