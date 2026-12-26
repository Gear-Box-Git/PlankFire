import * as THREE from 'three';
import type { Livery } from '../game/livery';
import { KITE, TICKS } from '../sim/rules';
import type { Kite, SimEvent } from '../sim/state';
import type { World } from '../sim/world';
import type { Effects } from './fx';
import { kiteModel } from './models';

const HIGH = 3.1, MOORED = 2.2, REEL = 0.75;
const LINKS = 14;
const twine = new THREE.LineBasicMaterial({ color: 0xf3ead2 });

interface Flown { dress: Livery; obj: THREE.Object3D; line: THREE.Line; x: number; y: number; z: number; yaw: number }
interface Loose { obj: THREE.Object3D; line: THREE.Line; age: number; spin: number }

/** Kites, their strings, and the ones that got away. */
export class KiteView {
  readonly group = new THREE.Group();
  private flown = new Map<number, Flown>();
  private loose: Loose[] = [];
  private clock = 0;

  clear() {
    for (const f of [...this.flown.values(), ...this.loose]) this.drop(f);
    this.flown.clear();
    this.loose = [];
  }

  private drop(f: { obj: THREE.Object3D; line: THREE.Line }) {
    this.group.remove(f.obj, f.line);
    f.line.geometry.dispose();
  }

  /** How high the string passes over a cell, for shots aimed at it. */
  static readonly stringHeight = 1.9;

  handle(e: SimEvent, fx: Effects, x: number, z: number) {
    if (e.e === 'snag') fx.splinters(x, KiteView.stringHeight, z, 2);
    else if (e.e === 'cut') {
      const f = this.flown.get(e.kite);
      if (!f) return;
      this.flown.delete(e.kite);
      this.loose.push({ ...f, age: 0, spin: e.kite % 2 ? 1 : -1 });
      fx.splinters(x, KiteView.stringHeight, z, 5);
    }
  }

  draw(w: World, dress: Livery[], dt: number) {
    this.clock += dt;
    const seen = new Set<number>();
    for (const k of w.state.kites) {
      if (k.phase === 'sewing') continue;
      seen.add(k.id);
      this.fly(w, k, dress[k.owner], dt);
    }
    for (const [id, f] of this.flown) if (!seen.has(id)) { this.drop(f); this.flown.delete(id); }
    this.loose = this.loose.filter(f => {
      f.age += dt;
      // Away on the wind, turning over and over, trailing what is left of its string.
      const o = f.obj;
      o.position.x += dt * (1.4 + f.age); o.position.z -= dt * (1.4 + f.age);
      o.position.y += dt * (1.1 - f.age * 1.3);
      o.rotation.set(f.age * 2.1 * f.spin, o.rotation.y + dt * 2.5, f.age * 1.4);
      o.scale.setScalar(Math.max(0.01, 1 - Math.max(0, f.age - 2.6) / 1.4));
      const p = o.position, limp = Math.min(1, f.age * 1.5);
      this.string(f.line, p.x - (1 - limp) * 1.5 - 0.2, p.y - 1.4, p.z + (1 - limp) * 1.5 + 0.2, p.x, p.y, p.z, 0.2);
      if (f.age < 4) return true;
      this.drop(f);
      return false;
    });
  }

  private fly(w: World, k: Kite, dress: Livery, dt: number) {
    const hx = w.x(k.cell), hz = w.z(k.cell);
    const away = Math.min(1, Math.hypot(k.x - hx, k.z - hz) / 3);
    // At its post a kite rides downwind, up and to the right on screen; over a target it is right overhead.
    const sway = Math.sin(this.clock * 1.3 + k.id) * 0.16, bob = Math.sin(this.clock * 2.1 + k.id * 2) * 0.1;
    const x = k.x + (1 - away) * 0.75 + sway, z = k.z - (1 - away) * 0.75 + sway;
    const resting = k.phase === 'home' && k.timer > 0 ? k.timer / TICKS / KITE.rearm : 0;
    const y = MOORED + (HIGH - MOORED) * away + bob - Math.sin(resting * Math.PI) * 0.8; // hauled down to be loaded
    let f = this.flown.get(k.id);
    if (f && f.dress !== dress) { this.drop(f); f = undefined; } // a partner has inherited it
    if (!f) {
      const obj = kiteModel(dress);
      const line = new THREE.Line(new THREE.BufferGeometry(), twine);
      line.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINKS * 3), 3));
      line.frustumCulled = false;
      f = { dress, obj, line, x: hx, y: 1, z: hz, yaw: Math.PI / 4 };
      this.flown.set(k.id, f);
      this.group.add(obj, line);
    }
    const ease = Math.min(1, dt * 9);
    const vx = x - f.x, vz = z - f.z;
    f.x += vx * ease; f.y += (y - f.y) * Math.min(1, dt * 3); f.z += vz * ease;
    const want = k.phase !== 'home' && Math.hypot(vx, vz) > 0.12 ? Math.atan2(-vz, vx) : k.phase === 'home' ? Math.PI / 4 : f.yaw;
    f.yaw += Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)) * Math.min(1, dt * 4);
    f.obj.position.set(f.x, f.y, f.z);
    f.obj.rotation.set(Math.sin(this.clock * 1.7 + k.id) * 0.16, f.yaw, 0.22 + bob, 'YXZ');
    const floor = w.state.tiles[k.cell] ? 0.12 : 0;
    this.string(f.line, hx, REEL + floor, hz, f.x, f.y - 0.1, f.z, k.phase === 'home' ? 0.12 : 0.1 + away * 0.3);
  }

  private string(line: THREE.Line, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, sag: number) {
    const p = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < LINKS; i++) {
      const t = i / (LINKS - 1);
      p.setXYZ(i, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * sag, z0 + (z1 - z0) * t);
    }
    p.needsUpdate = true;
  }
}
