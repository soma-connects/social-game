// His crown. He wears it at his desk, and so does his statue in the lobby.
import * as THREE from 'three';
import { ball, fuse, ring, sheet, type Part } from './form';

const { PI, sin, cos, abs } = Math, TAU = PI * 2;
const metal = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };

export const makeCrown = (gold: THREE.Material, red: THREE.Material, blue: THREE.Material) => {
  const points = 6, high = (u: number) => {
    const k = abs(((u * points) % 1) - 0.5) * 2;
    return 0.2 + 0.27 * k ** 1.25;
  };
  const wall = (r: number, flip = false) => sheet((u, v) => {
    const a = (flip ? 1 - u : u) * TAU, y = v * high(u), R = r + 0.1 * (y / 0.47) ** 1.5;
    return [sin(a) * R, y, cos(a) * R];
  }, 96, 8);
  const rim = sheet((u, v) => { const a = u * TAU, y = high(u), R = 0.4 + 0.1 * (y / 0.47) ** 1.5 - v * 0.04; return [sin(a) * R, y, cos(a) * R]; }, 96, 1);
  const tips = Array.from({ length: points }, (_, i): Part => { const a = (i / points) * TAU; return { g: ball(0.062, 14), at: [sin(a) * 0.495, 0.505, cos(a) * 0.495] }; });
  const jewel = (i: number, n: number): Part => { const a = (i / n) * TAU; return { g: new THREE.OctahedronGeometry(0.078), at: [sin(a) * 0.425, 0.12, cos(a) * 0.425], turn: [0, a, 0], size: [0.85, 1.15, 0.6] }; };
  return new THREE.Group().add(
    metal(fuse([{ g: wall(0.4) }, { g: wall(0.36, true) }, { g: rim }, ...tips, { g: ring(0.405, 0.036, 56), turn: [PI / 2, 0, 0], at: [0, 0.02, 0] }, { g: ring(0.425, 0.018, 56), turn: [PI / 2, 0, 0], at: [0, 0.215, 0] }]), gold),
    metal(fuse([0, 2, 4, 6, 8, 10].map((i) => jewel(i, 12))), blue),
    metal(fuse([1, 3, 5, 7, 9, 11].map((i) => jewel(i, 12))), red)
  );
};
