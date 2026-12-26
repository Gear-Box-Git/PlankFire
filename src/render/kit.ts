import * as THREE from 'three';

/** Shared materials. Everything solid uses one lit material with a painted grain; anything glowing uses `glow`. */
export const lit = new THREE.MeshLambertMaterial({ vertexColors: true });
lit.onBeforeCompile = sh => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vGrain;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = position;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vGrain;
      float gh(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
      float gn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(gh(i),gh(i+vec3(1,0,0)),f.x),mix(gh(i+vec3(0,1,0)),gh(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(gh(i+vec3(0,0,1)),gh(i+vec3(1,0,1)),f.x),mix(gh(i+vec3(0,1,1)),gh(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float broad = gn(vGrain*2.7), fine = gn(vGrain*11.);
      diffuseColor.rgb *= 0.6 + 0.42*broad + 0.36*fine;
      diffuseColor.rgb *= mix(vec3(.93,.98,1.12), vec3(1.07,1.01,.88), broad); // cool in the hollows, warm where worn
      diffuseColor.rgb *= 1. - .2*smoothstep(.6,.68,gn(vGrain*5.3+40.));       // weathered patches`);
};
export const glow = new THREE.MeshBasicMaterial({ vertexColors: true });

export type Paint = number | ((x: number, y: number, z: number) => number);

/** Collects simple shapes into one mesh, each with its own colour. */
export class Kit {
  private pos: number[] = [];
  private col: number[] = [];
  private gpos: number[] = [];
  private gcol: number[] = [];
  private c = new THREE.Color();
  private v = new THREE.Vector3();

  add(g: THREE.BufferGeometry, m: THREE.Matrix4, paint: Paint, glowing = false): this {
    const src = g.index ? g.toNonIndexed() : g;
    const p = src.getAttribute('position');
    const pos = glowing ? this.gpos : this.pos, col = glowing ? this.gcol : this.col;
    for (let i = 0; i < p.count; i++) {
      this.v.fromBufferAttribute(p, i);
      const hex = typeof paint === 'number' ? paint : paint(this.v.x, this.v.y, this.v.z);
      this.c.set(hex);
      this.v.applyMatrix4(m);
      pos.push(this.v.x, this.v.y, this.v.z);
      col.push(this.c.r, this.c.g, this.c.b);
    }
    return this;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, paint: Paint, rot: [number, number, number] = [0, 0, 0], glowing = false) {
    return this.add(new THREE.BoxGeometry(w, h, d), at(x, y, z, rot), paint, glowing);
  }
  tube(r1: number, r2: number, h: number, x: number, y: number, z: number, paint: Paint, rot: [number, number, number] = [0, 0, 0], sides = 10, glowing = false, open = false) {
    return this.add(new THREE.CylinderGeometry(r1, r2, h, sides, 1, open), at(x, y, z, rot), paint, glowing);
  }
  ball(r: number, x: number, y: number, z: number, paint: Paint, squash = 1, glowing = false, detail = 8) {
    return this.add(new THREE.SphereGeometry(r, detail, Math.max(4, detail - 2)), at(x, y, z).scale(new THREE.Vector3(1, squash, 1)), paint, glowing);
  }

  /** A mesh group: lit parts, plus glowing parts if any. */
  build(): THREE.Group {
    const out = new THREE.Group();
    const make = (pos: number[], col: number[], mat: THREE.Material, solid: boolean) => {
      if (!pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = mesh.receiveShadow = solid;
      out.add(mesh);
    };
    make(this.pos, this.col, lit, true);
    make(this.gpos, this.gcol, glow, false);
    return out;
  }
}

export function at(x: number, y: number, z: number, rot: [number, number, number] = [0, 0, 0]): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(1, 1, 1),
  );
}

/** Repeatable scatter for drawing only; the simulation has its own. */
export function scatter(seed: number) {
  let s = seed | 0;
  return (a = 0, b = 1) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return a + ((s >> 8) & 0xffff) / 65536 * (b - a);
  };
}

export function shade(hex: number, by: number): number {
  const f = (n: number) => Math.max(0, Math.min(255, Math.round(n * by)));
  return (f(hex >> 16) << 16) | (f((hex >> 8) & 255) << 8) | f(hex & 255);
}
