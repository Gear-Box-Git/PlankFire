import * as THREE from 'three';
import { edge } from '../sim/map';
import type { GameMap, Island } from '../sim/state';
import { at, Kit, scatter, shade } from './kit';

/** Grass on top, a tan lip, then dark rock tapering to a point. */
export function islandModel(map: GameMap, i: Island): THREE.Group {
  const k = new Kit(), r = scatter(i.id * 131 + Math.round(i.x * 7 + i.z));
  const N = 40;
  // The drawn shore stands a little proud of the cells, and holds every one of them.
  const reach: number[] = [];
  for (let a = 0; a < N; a++) {
    const t = (a / N) * Math.PI * 2;
    reach.push(edge(i, t) + 0.42 + r(-0.09, 0.09));
  }
  const ring = (y: number, scale: number, rough: number, step: number) =>
    reach.map((q, a) => {
      const t = (Math.floor(a / step) * step / N) * Math.PI * 2 * (step > 1 ? 1 : 1);
      const base = reach[Math.floor(a / step) * step];
      const d = (step > 1 ? base : q) * scale + r(-rough, rough);
      const u = step > 1 ? t + ((a % step) / N) * Math.PI * 2 : (a / N) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(u) * d, y + (rough ? r(-rough, rough) : 0), Math.sin(u) * d);
    });
  const deep = i.r * 0.75 + 1;
  const rings = [
    ring(0, 1, 0, 1), ring(-0.1, 1.035, 0.02, 1), ring(-0.4, 1.0, 0.07, 1),
    ring(-0.55, 0.93, 0.1, 2), ring(-deep * 0.62, 0.8, 0.2, 4), ring(-deep, 0.5, 0.26, 5), ring(-deep * 1.4, 0.2, 0.2, 8),
  ];
  const tones = [0xb0843f, 0xc0904a, 0x7a5638, 0x64484a, 0x574046, 0x483640];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, tone: number) => {
    const g = new THREE.BufferGeometry().setFromPoints([a, b, c]);
    k.add(g, at(0, 0, 0), tone);
  };
  const top = new THREE.Vector3(0, 0, 0);
  for (let a = 0; a < N; a++) {
    const b = (a + 1) % N;
    tri(top, rings[0][b], rings[0][a], 0x7d9433);
    for (let j = 0; j < rings.length - 1; j++) {
      const tone = shade(tones[j], r(0.78, 1.22));
      tri(rings[j][a], rings[j][b], rings[j + 1][a], tone);
      tri(rings[j][b], rings[j + 1][b], rings[j + 1][a], tone);
    }
    tri(rings.at(-1)![a], rings.at(-1)![b], new THREE.Vector3(0, -deep * 1.75, 0), 0x3a2c36);
  }
  // Stones and tufts, thickest near the shore.
  const near = (x: number, z: number) => map.solid.some(c => Math.hypot((c % map.size) - i.x - x, Math.floor(c / map.size) - i.z - z) < 1.1);
  for (let n = 0; n < i.r * i.r * 4; n++) {
    const t = r(0, 6.28), d = edge(i, t) * Math.sqrt(r(0.1, 1.05)), x = Math.cos(t) * d, z = Math.sin(t) * d;
    if (near(x, z)) continue;
    if (d > edge(i, t) * 0.72 && r() < 0.45) {
      const s = r(0.05, 0.13);
      k.ball(s, x, s * 0.5, z, shade(0x7f858c, r(0.75, 1.1)), 0.8, false, 6);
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
