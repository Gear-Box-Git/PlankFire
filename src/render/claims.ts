import * as THREE from 'three';
import { colorOf, type Livery } from '../game/livery';
import { claimTime } from '../sim/claims';
import { edge } from '../sim/map';
import type { Island } from '../sim/state';
import type { World } from '../sim/world';
import { Kit, shade } from './kit';

const STEPS = 72, WHITE = new THREE.Color(0xffffff);
const HIGH = 2.5; // of the flagpole

interface Marker { band: THREE.Mesh; rising: THREE.Mesh; flag: THREE.Group; cloth: THREE.Mesh; owner: number; by: number }

/** A flag on every island that is held, and a painted line round its shore. The line of whoever is taking it creeps round. */
export class ClaimView {
  readonly group = new THREE.Group();
  private marks = new Map<number, Marker>();

  clear() {
    this.group.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); if (o.userData.own) (o.material as THREE.Material).dispose(); } });
    this.group.clear();
    this.marks.clear();
  }

  draw(w: World, dress: Livery[], clock: number) {
    for (const i of w.state.map.islands) {
      const c = w.state.claims[i.id];
      let m = this.marks.get(i.id);
      if (c.owner < 0 && c.by < 0 && !m) continue;
      if (!m) this.marks.set(i.id, m = this.make(i));
      // The flag is a little paler than the coat, or blue would be lost against the sky.
      const paint = (mesh: THREE.Mesh, player: number, pale = 0.02) => (mesh.material as THREE.MeshBasicMaterial).color.set(colorOf(dress[player])).lerp(WHITE, pale);
      if (c.owner !== m.owner && c.owner >= 0) { paint(m.band, c.owner); paint(m.cloth, c.owner, 0.05); }
      if (c.by !== m.by && c.by >= 0) paint(m.rising, c.by);
      m.owner = c.owner; m.by = c.by;
      const part = c.by < 0 ? 0 : Math.min(1, c.done / claimTime(c.owner));
      m.band.visible = m.flag.visible = c.owner >= 0;
      m.rising.visible = part > 0;
      m.rising.geometry.setDrawRange(0, Math.ceil(part * STEPS) * 6);
      // The flag comes down as the island is lost.
      m.cloth.position.y = HIGH - 0.46 - part * (HIGH - 0.95);
      const at = m.cloth.geometry.getAttribute('position');
      for (let n = 0; n < at.count; n++) at.setZ(n, Math.sin(clock * 5 - at.getX(n) * 5 + i.id) * 0.11 * at.getX(n));
      at.needsUpdate = true;
    }
  }

  private make(i: Island): Marker {
    const paint = () => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const own = <T extends THREE.Mesh>(m: T) => { m.userData.own = true; return m; };
    const band = own(new THREE.Mesh(ring(i, 0.02, 0.16), paint())), rising = own(new THREE.Mesh(ring(i, -0.1, 0.2, 0.05), paint()));
    // At the back of the island as the camera sees it, so that it hides nothing that is built there.
    const a = -Math.PI * 0.75, d = edge(i, a) * 0.92;
    const flag = new Kit().tube(0.045, 0.06, HIGH, 0, HIGH / 2, 0, 0x6d4a2a, [0, 0, 0], 6).ball(0.09, 0, HIGH + 0.04, 0, 0xc99a3c)
      .ball(0.16, 0.1, 0.05, 0.06, shade(0x7b8088, 0.9), 0.7, false, 6).ball(0.13, -0.12, 0.04, 0.03, shade(0x7b8088, 0.8), 0.7, false, 6).build();
    const shape = new THREE.PlaneGeometry(1.5, 0.85, 8, 1).translate(0.75, 0, 0);
    const cloth = own(new THREE.Mesh(shape, paint()));
    cloth.castShadow = true;
    cloth.frustumCulled = false;
    cloth.rotation.y = Math.PI / 4; // streams to the right of the screen
    flag.add(cloth);
    flag.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    const all = new THREE.Group();
    all.position.set(i.x, 0, i.z);
    all.add(band, rising, flag);
    this.group.add(all);
    return { band, rising, flag, cloth, owner: -1, by: -1 };
  }
}

/** A flat ribbon that follows an island's shore, from `from` to `to` beyond the line of its cells. */
function ring(i: Island, from: number, to: number, y = 0.03): THREE.BufferGeometry {
  const points: number[] = [];
  const at = (n: number, out: number) => { const a = (n / STEPS) * Math.PI * 2, d = edge(i, a) + out; points.push(Math.cos(a) * d, y, Math.sin(a) * d); };
  for (let n = 0; n < STEPS; n++) { at(n, from); at(n + 1, from); at(n, to); at(n + 1, from); at(n + 1, to); at(n, to); }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
}
