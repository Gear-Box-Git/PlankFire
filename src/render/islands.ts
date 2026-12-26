import * as THREE from 'three';
import { edge } from '../sim/map';
import type { GameMap, Island } from '../sim/state';
import { at, Kit, scatter, shade } from './kit';

/** Ragged grass on top, a broad tan lip, then torn rock hanging in steps down to a point. */
export function islandModel(map: GameMap, i: Island): THREE.Group {
  const k = new Kit(), r = scatter(i.id * 131 + Math.round(i.x * 7 + i.z));
  const N = 64, angle = (a: number) => (a / N) * Math.PI * 2;
  // The drawn shore stands proud of the cells. It runs straight between uneven headlands, so the outline
  // is broken rather than round, but it holds every cell of the island and stops short of the rest:
  // grass has to mean ground that can be built on.
  const jut = new Array<number>(N + 1).fill(0);
  for (let a = 0, from = r(0, 0.2); a < N; ) {
    const step = Math.min(N - a, Math.floor(r(2, 6))), to = a + step === N ? jut[0] : r(0, 0.6);
    for (let q = 0; q <= step; q++) jut[a + q] = from + ((to - from) * q) / step;
    a += step; from = to;
  }
  const cells: { x: number; z: number; far: number; ours: boolean }[] = [];
  const span = Math.ceil(i.r * 1.3 + 2);
  for (let z = Math.floor(i.z - span); z <= i.z + span; z++) for (let x = Math.floor(i.x - span); x <= i.x + span; x++) {
    const inside = x >= 0 && z >= 0 && x < map.size && z < map.size;
    cells.push({ x: x - i.x, z: z - i.z, far: Math.hypot(x - i.x, z - i.z), ours: inside && map.ground[z * map.size + x] === i.id });
  }
  const reach = Array.from({ length: N }, (_, a) => {
    const t = angle(a), cx = Math.cos(t), cz = Math.sin(t);
    let least = 0, most = Infinity;
    for (const c of cells) {
      const along = c.x * cx + c.z * cz, aside = Math.abs(c.x * cz - c.z * cx);
      if (along <= 0 || aside > 0.75) continue;
      if (c.ours) least = Math.max(least, c.far + 0.24 - aside * 0.4);
      else most = Math.min(most, c.far + 0.02 + aside * 0.7);
    }
    return Math.max(least, Math.min(most, edge(i, t) + 0.3 + jut[a] + r(-0.025, 0.025)));
  });
  const point = (a: number, d: number, y: number) => new THREE.Vector3(Math.cos(angle(a)) * d, y, Math.sin(angle(a)) * d);
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, tone: number) => k.add(new THREE.BufferGeometry().setFromPoints([a, b, c]), at(0, 0, 0), tone);
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, tone: number) => { tri(a, b, c, tone); tri(b, d, c, tone); };

  const top = new THREE.Vector3(0, 0, 0);
  const rim = [
    reach.map((d, a) => point(a, d - 0.04 - r(0, 0.05), 0)),
    reach.map((d, a) => point(a, d + 0.13, r(-0.09, -0.05))),
    reach.map((d, a) => point(a, d + r(0.07, 0.14), r(-0.5, -0.4))),
  ];
  const tan = [0xae8447, 0x94693a];
  for (let a = 0; a < N; a++) {
    const b = (a + 1) % N;
    tri(top, rim[0][b], rim[0][a], 0x6f8034);
    for (let j = 0; j < 2; j++) quad(rim[j][a], rim[j][b], rim[j + 1][a], rim[j + 1][b], shade(tan[j], r(0.86, 1.14)));
  }

  /** A ring of rock slabs, each broken off at its own depth. Sizes are shares of the island's reach. */
  const slabs = (from: number, to: number, inner: number, y: number, least: number, most: number, wide: number) => {
    for (let a = 0; a < N; ) {
      const n = Math.min(N - a, Math.floor(r(wide * 0.6, wide * 1.5)) + 1), deep = r(least, most), out = r(0.93, 1);
      const line = Array.from({ length: n + 1 }, (_, q) => {
        const at = (a + q) % N, flute = r(-0.035, 0.035);
        const mid = reach[at] * (from * 0.6 + to * 0.4) * out * (1 + flute);
        return [point(at, reach[at] * from * out, y), point(at, mid, y - deep * r(0.42, 0.55)), point(at, reach[at] * to * out * (1 + flute), y - deep * r(0.92, 1.06)), point(at, reach[at] * inner, y - deep * 0.95)];
      });
      for (let q = 0; q < n; q++) {
        const [t, m, b, c] = line[q], [t2, m2, b2, c2] = line[q + 1];
        const stain = r() < 0.09 ? 0x9a7448 : 0x7a5d4d; // earth washed down from above
        quad(t, t2, m, m2, shade(stain, r(0.8, 1.2)));
        quad(m, m2, b, b2, shade(0x66504e, r(0.78, 1.18)));
        quad(b, b2, c, c2, 0x3a2d36);
      }
      for (const [e, turn] of [[line[0], 0], [line[n], 1]] as const) {
        const [t, m, b, c] = e, up = c.clone().setY(y);
        const side = [[t, m, up], [m, c, up], [m, b, c]];
        for (const [p, q, s] of side) turn ? tri(p, s, q, 0x584440) : tri(p, q, s, 0x584440);
      }
      a += n;
    }
  };
  const deep = i.r * 0.62 + 0.9;
  slabs(1.03, 0.93, 0.5, -0.34, deep * 0.35, deep * 0.72, 4);
  slabs(0.84, 0.64, 0.25, -0.5, deep * 0.72, deep * 1.15, 6);
  slabs(0.58, 0.3, 0.05, -0.8, deep * 1.05, deep * 1.6, 9);
  const tip = new THREE.Vector3(r(-0.3, 0.3), -deep * r(1.9, 2.25), r(-0.3, 0.3));
  for (let a = 0; a < N; a += 8) tri(point(a, i.r * 0.42, -deep), point(a + 8, i.r * 0.42, -deep), tip, shade(0x564449, r(0.8, 1.2)));

  // Stones and tufts, thickest near the shore.
  const near = (x: number, z: number) => map.solid.some(c => Math.hypot((c % map.size) - i.x - x, Math.floor(c / map.size) - i.z - z) < 1.1);
  for (let n = 0; n < i.r * i.r * 4; n++) {
    const t = r(0, 6.28), d = edge(i, t) * Math.sqrt(r(0.1, 1.05)), x = Math.cos(t) * d, z = Math.sin(t) * d;
    if (near(x, z)) continue;
    if (d > edge(i, t) * 0.72 && r() < 0.45) {
      const s = r(0.06, 0.15);
      k.ball(s, x, s * 0.45, z, shade(0x7b8088, r(0.7, 1.05)), 0.85, false, 6);
      if (r() < 0.4) k.ball(s * 0.6, x + s * 1.3, s * 0.3, z + r(-s, s), shade(0x7b8088, r(0.7, 1.05)), 0.85, false, 6);
    } else for (let q = 0; q < 3; q++) k.box(0.02, r(0.08, 0.17), 0.02, x + r(-0.06, 0.06), 0.06, z + r(-0.06, 0.06), 0x33401a, [r(-0.4, 0.4), 0, r(-0.4, 0.4)]);
  }
  if (i.home >= 0 || r() < 0.4) {
    const t = r(3.4, 4.2), d = edge(i, t) * 0.95;
    k.ball(0.3, Math.cos(t) * d, 0.2, Math.sin(t) * d, 0x43521f, 0.8, false, 7);
    k.ball(0.2, Math.cos(t) * d + 0.28, 0.16, Math.sin(t) * d + 0.1, 0x4d5d24, 0.8, false, 7);
  }
  const g = k.build();
  g.position.set(i.x, 0, i.z);
  return g;
}
