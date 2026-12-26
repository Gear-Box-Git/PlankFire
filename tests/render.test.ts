import * as THREE from 'three';
import { expect, test } from 'vitest';
import { Effects } from '../src/render/fx';
import { islandModel } from '../src/render/islands';
import { boatModel, buildModel, cottageModel, hallModel, kiteModel, logsModel, personModel, scrapModel, tileModel, trundlerModel, wreckModel } from '../src/render/models';
import { liveries } from '../src/game/livery';
import { BUILDS, type BuildType } from '../src/sim/rules';
import { World } from '../src/sim/world';

const companies = liveries([{ company: 'ironwrights', team: 0 }, { company: 'tallow', team: 1 }, { company: 'kitehands', team: 2 }]);

/** Fails if any corner of a model is not a real number; gives its bounds. */
function sound(o: THREE.Object3D): THREE.Box3 {
  let corners = 0;
  o.traverse(m => {
    if (!(m instanceof THREE.Mesh)) return;
    for (const name of ['position', 'normal', 'color']) {
      const a = m.geometry.getAttribute(name).array;
      corners += a.length;
      expect(a.every(Number.isFinite), name).toBe(true);
    }
  });
  expect(corners).toBeGreaterThan(0);
  return new THREE.Box3().setFromObject(o);
}

test('every model is whole, for every company', () => {
  for (const c of companies) {
    for (const type of Object.keys(BUILDS) as BuildType[]) {
      const b = buildModel(type, c);
      expect(b.getObjectByName('turret'), type).toBeTruthy();
      sound(b);
    }
    for (const m of [hallModel(c), hallModel(c, true), cottageModel(c), boatModel(c), personModel(c), trundlerModel(c), kiteModel(c)]) sound(m);
    for (const iron of [false, true]) for (const char of [0, 1, 2, 3])
      sound(tileModel({ company: c, iron, alongZ: true, open: 15, variant: 1, deck: false, lifts: false, char }));
  }
  for (const m of [logsModel(), scrapModel(), wreckModel(0), wreckModel(1), wreckModel(2)]) sound(m);
});

test('the drawn shore holds every cell of its island', () => {
  for (const [seed, players] of [[1, 2], [1003, 2], [4, 4]]) {
    const { map } = World.create({ seed, players: Array.from({ length: players }, () => ({ company: 'ironwrights' as const })) }).state;
    for (const i of map.islands) {
      const land = islandModel(map, i);
      sound(land);
      land.updateMatrixWorld();
      const down = new THREE.Raycaster();
      map.ground.forEach((g, c) => {
        if (g !== i.id) return;
        down.set(new THREE.Vector3(c % map.size, 5, Math.floor(c / map.size)), new THREE.Vector3(0, -1, 0));
        const hit = down.intersectObject(land)[0];
        expect(hit?.point.y, `seed ${seed} island ${i.id} cell ${c}`).toBeGreaterThan(-0.01);
      });
    }
  }
}, 30_000);

test('grass is not drawn over cells that cannot be built on', () => {
  let fake = 0;
  const seeds = [1, 2];
  for (const seed of seeds) {
    const { map } = World.create({ seed, players: [{ company: 'ironwrights' }, { company: 'tallow' }] }).state;
    const down = new THREE.Raycaster();
    for (const i of map.islands) {
      const land = islandModel(map, i);
      land.updateMatrixWorld();
      map.ground.forEach((g, c) => {
        const x = c % map.size, z = Math.floor(c / map.size);
        if (g >= 0 || Math.hypot(x - i.x, z - i.z) > i.r * 1.3 + 1) return;
        const grassy = [-0.4, 0, 0.4].flatMap(dx => [-0.4, 0, 0.4].map(dz => [dx, dz])).filter(([dx, dz]) => {
          down.set(new THREE.Vector3(x + dx, 5, z + dz), new THREE.Vector3(0, -1, 0));
          return (down.intersectObject(land)[0]?.point.y ?? -1) > -0.01;
        });
        if (grassy.length >= 8) fake++;
      });
    }
  }
  expect(fake).toBe(0);
}, 30_000);

test('effects burn out and leave nothing behind', () => {
  const fx = new Effects();
  const step = () => { fx.begin(); fx.end(0.1); };
  const drawn = () => fx.group.children.reduce((n, o) => n + (o instanceof THREE.InstancedMesh ? o.count : 0), 0);
  const lamps = () => fx.group.children.filter(o => o instanceof THREE.PointLight).map(o => (o as THREE.PointLight).intensity);
  fx.blast(0, 0, 0); fx.burst(3, 0, 0); fx.muzzle(0, 0, 0, 1, 0); fx.muzzle(0, 0, 0, 0, 0); fx.water(0, 1, 0, 3, 3); fx.smoke(0, 0, 0);
  step();
  expect(drawn()).toBeGreaterThan(50);
  expect(Math.max(...lamps())).toBeGreaterThan(0);
  for (let i = 0; i < 80; i++) step();
  expect(drawn()).toBe(0);
  expect(Math.max(...lamps())).toBe(0);
});
