import * as THREE from 'three';

/** Tools for making things out of code instead of downloading them. */

type Point = [number, number];

/** Blends the light across neighbouring faces, except where an edge is meant to be sharp. */
export function soften(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeVertexNormals();
  const p = g.attributes.position;
  const n = g.attributes.normal as THREE.BufferAttribute;
  const old = Float32Array.from(n.array);
  const at = new Map<string, number[]>();
  for (let i = 0; i < p.count; i += 1) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 2e3)).join();
    if (at.has(key)) at.get(key)!.push(i);
    else at.set(key, [i]);
  }
  at.forEach((same) => {
    for (const i of same) {
      let [x, y, z] = [0, 0, 0];
      for (const j of same) {
        const [a, b] = [i * 3, j * 3];
        if (old[a] * old[b] + old[a + 1] * old[b + 1] + old[a + 2] * old[b + 2] <= 0.6) continue;
        x += old[b];
        y += old[b + 1];
        z += old[b + 2];
      }
      const d = Math.hypot(x, y, z) || 1;
      n.setXYZ(i, x / d, y / d, z / d);
    }
  });
  return g;
}

/**
 * Turns half an outline round the middle, like wood on a lathe. Two points make a straight part and
 * more make a curve; each part is smooth inside and the joins stay crisp.
 */
export const lathe = (parts: Point[][], n = 44) =>
  new THREE.LatheGeometry(
    parts.flatMap((part) => {
      const points = part.map((q) => new THREE.Vector2(q[0], q[1]));
      return part.length < 3 ? points : new THREE.SplineCurve(points).getPoints(part.length * 5);
    }),
    n
  );

/** Glues shapes into one, so the graphics chip has far fewer things to draw. */
export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const loose = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const join = (name: 'position' | 'normal') => {
    const all = new Float32Array(loose.reduce((sum, g) => sum + g.attributes[name].array.length, 0));
    let at = 0;
    for (const g of loose) {
      all.set(g.attributes[name].array as Float32Array, at);
      at += g.attributes[name].array.length;
    }
    return new THREE.BufferAttribute(all, 3);
  };
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', join('position'));
  out.setAttribute('normal', join('normal'));
  [...list, ...loose].forEach((g) => g.dispose());
  return out;
}

export const ring = (r: number, y: number, t = 0.022) => new THREE.TorusGeometry(r, t, 8, 44).rotateX(Math.PI / 2).translate(0, y, 0);
export const orb = (r: number, x: number, y: number, z = 0) => new THREE.SphereGeometry(r, 16, 12).translate(x, y, z);
export const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
export const pill = (r: number, l: number, x: number, y: number, z: number, rx = 0, rz = 0) => new THREE.CapsuleGeometry(r, l, 4, 12).rotateX(rx).rotateZ(rz).translate(x, y, z);

/** A picture painted by code. */
export function painted(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void, colour = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8;
  if (colour) map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** Starts and ends gently. */
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
