import { next, range, type RngState } from './rng';
import type { GameMap, Island } from './state';

/** Distance from an island's middle to its edge at an angle. */
export function edge(i: Island, angle: number): number {
  const [a, b, c] = i.wobble;
  return i.r * (1 + 0.1 * Math.sin(2 * angle + a) + 0.07 * Math.sin(3 * angle + b) + 0.04 * Math.sin(5 * angle + c));
}

/** The same island seen from the other side of the map (half a turn about the middle). */
function mirror(i: Island, size: number): Island {
  const [a, b, c] = i.wobble;
  return {
    ...i,
    x: size - 1 - i.x,
    z: size - 1 - i.z,
    // Half a turn adds n*PI to each harmonic, which only matters for the odd ones.
    wobble: [a, b + Math.PI, c + Math.PI],
  };
}

export interface MapPlan {
  name: string;
  size: number;
  /** Only half of the islands: each is mirrored. An island on the exact middle is kept once. */
  half: { x: number; z: number; r: number; home?: boolean; timber?: number }[];
}

/** Turn a plan into a map. Campaign missions and scattered maps both go through here. */
export function buildMap(plan: MapPlan, rng: RngState): GameMap {
  const { size } = plan;
  const mid = (size - 1) / 2;
  const islands: Island[] = [];
  const timber: number[] = [];
  const add = (i: Island, t: number) => {
    islands.push({ ...i, id: islands.length });
    timber.push(t);
  };
  for (const h of plan.half) {
    const one: Island = {
      id: 0, x: h.x, z: h.z, r: h.r, home: h.home ? 0 : -1, wreck: null,
      wobble: [range(rng, 0, 6.28), range(rng, 0, 6.28), range(rng, 0, 6.28)],
    };
    const centre = h.x === mid && h.z === mid;
    if (centre) one.wobble = [one.wobble[0], 0, 0]; // only the even harmonic is fair to both sides
    add(one, h.timber ?? 0);
    if (!centre) add({ ...mirror(one, size), home: h.home ? 1 : -1 }, h.timber ?? 0);
  }

  // Cells are worked out for one island of each pair and mirrored, so both sides are exactly alike.
  const ground = new Array<number>(size * size).fill(-1);
  for (let k = 0; k < islands.length; k++) {
    const i = islands[k];
    const centre = i.x === mid && i.z === mid;
    for (let z = 0; z < size; z++)
      for (let x = 0; x < size; x++) {
        const dx = x - i.x, dz = z - i.z;
        const reach = centre ? i.r : edge(i, Math.atan2(dz, dx));
        if (Math.sqrt(dx * dx + dz * dz) > reach) continue;
        ground[z * size + x] = i.id;
        if (!centre) ground[(size - 1 - z) * size + (size - 1 - x)] = i.id + 1;
      }
    if (!centre) k++;
  }

  const solid: number[] = [];
  const halls: GameMap['halls'] = [];
  for (const i of islands) {
    const cx = Math.round(i.x), cz = Math.round(i.z);
    if (i.home >= 0) {
      const cells: number[] = [];
      // The hall is three tiles along x and two along z, with a cottage at each end.
      const bx = cx - 1, bz = i.home === 0 ? cz - 1 : cz;
      for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 3; dx++) cells.push((bz + dz) * size + bx + dx);
      const row = (i.home === 0 ? bz : bz + 1) * size;
      const cottages = [row + bx - 1, row + bx + 3];
      halls[i.home] = { island: i.id, cells, cottages, door: cells[i.home === 0 ? 2 : 3] };
      solid.push(...cells, ...cottages);
    } else if (timber[i.id] > 0) {
      const cell = cz * size + cx;
      i.wreck = { cell, timber: timber[i.id], max: timber[i.id] };
      solid.push(cell - 1, cell, cell + 1); // the hulk lies along x
    }
  }
  return { name: plan.name, size, islands, ground, solid, halls };
}

/** A fresh mirrored duel map: homes in opposite corners, wrecks scattered between them. */
export function scatterMap(rng: RngState): GameMap {
  const size = 35; // odd, so that there is a middle cell
  const mid = (size - 1) / 2;
  const half: MapPlan['half'] = [{ x: 5, z: size - 6, r: 3.9, home: true }];
  half.push({ x: mid, z: mid, r: 2.4, timber: 60 });
  const gap = (x: number, z: number, r: number) => {
    let best = Infinity;
    for (const h of half)
      for (const [hx, hz] of [[h.x, h.z], [size - 1 - h.x, size - 1 - h.z]])
        best = Math.min(best, Math.hypot(hx - x, hz - z) - h.r - r);
    return Math.min(best, Math.hypot(size - 1 - 2 * x, size - 1 - 2 * z) - 2 * r);
  };
  const home = half[0];
  const place = (timber: number, r: number, near: number, far: number) => {
    for (let tries = 0; tries < 400; tries++) {
      const x = Math.floor(range(rng, 3, size - 3)), z = Math.floor(range(rng, 3, size - 3));
      const d = Math.hypot(x - home.x, z - home.z);
      if (d < near || d > far || gap(x, z, r) < 2.2) continue;
      half.push({ x, z, r, timber });
      return;
    }
  };
  place(36, 2.2, 8, 11.5); // the safe first wreck
  place(44, 2.3, 11, 16); // a second, more exposed
  place(40, 2.1, 14, 20); // out on the flank
  if (next(rng) < 0.6) place(0, 1.6, 9, 19); // a bare rock: a footing for guns
  return buildMap({ name: 'Scattered isles', size, half }, rng);
}
