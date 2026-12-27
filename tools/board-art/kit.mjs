// Tools for shaping the board's worlds: noise, a heap of coloured triangles, and a way to turn a formula into a solid.
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js';

const { PI, sin, cos, min, max, abs, floor, sqrt, hypot } = Math;
export const TAU = PI * 2;
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** Chance that comes out the same every time. */
export const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ---- Noise ----
const PERM = (() => { const r = rng(7), p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i -= 1) { const j = floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return Uint8Array.from([...p, ...p]); })();
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h, x, y, z) => { const k = h & 15, u = k < 8 ? x : y, v = k < 4 ? y : k === 12 || k === 14 ? x : z; return (k & 1 ? -u : u) + (k & 2 ? -v : v); };
/** Smooth noise between -1 and 1. */
export const noise = (x, y, z = 0) => {
  const X = floor(x), Y = floor(y), Z = floor(z), a = X & 255, b = Y & 255, c = Z & 255; x -= X; y -= Y; z -= Z;
  const u = fade(x), v = fade(y), w = fade(z), A = PERM[a] + b, AA = PERM[A] + c, AB = PERM[A + 1] + c, B = PERM[a + 1] + b, BA = PERM[B] + c, BB = PERM[B + 1] + c;
  return mix(mix(mix(grad(PERM[AA], x, y, z), grad(PERM[BA], x - 1, y, z), u), mix(grad(PERM[AB], x, y - 1, z), grad(PERM[BB], x - 1, y - 1, z), u), v), mix(mix(grad(PERM[AA + 1], x, y, z - 1), grad(PERM[BA + 1], x - 1, y, z - 1), u), mix(grad(PERM[AB + 1], x, y - 1, z - 1), grad(PERM[BB + 1], x - 1, y - 1, z - 1), u), v), w);
};
export const fbm = (x, y, z = 0, n = 4) => { let s = 0, a = 0.5; for (let i = 0; i < n; i += 1) { s += noise(x, y, z) * a; x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; z = z * 2.03 + 3.1; a *= 0.5; } return s; };
/** Sharp crests, for rock. 0 to 1. */
export const ridge = (x, y, z = 0, n = 3) => { let s = 0, a = 0.55; for (let i = 0; i < n; i += 1) { s += (1 - abs(noise(x, y, z)) * 1.7) * a; x = x * 2.1 + 4.1; y = y * 2.1 + 9.2; z = z * 2.1 + 1.7; a *= 0.5; } return clamp(s); };
/** Cells: how far the nearest and the second nearest seeds are, and which cell this is. */
export const cells = (x, y, z = 0) => {
  const X = floor(x), Y = floor(y), Z = floor(z); let d1 = 9, d2 = 9, id = 0;
  for (let k = -1; k < 2; k += 1) for (let j = -1; j < 2; j += 1) for (let i = -1; i < 2; i += 1) {
    const h = PERM[(PERM[(PERM[(X + i) & 255] + Y + j) & 255] + Z + k) & 255], q = PERM[h] / 255, r = PERM[h + 1] / 255, s = PERM[(h + 2) & 255] / 255;
    const d = hypot(X + i + q - x, Y + j + r - y, Z + k + s - z); if (d < d1) { d2 = d1; d1 = d; id = h; } else if (d < d2) d2 = d;
  }
  return { d1, d2, id: id / 255 };
};

// ---- Colour ----
const memo = new Map();
/** A colour written the way designers do, as amounts of light. */
export const ink = (hex) => { if (Array.isArray(hex)) return hex; let c = memo.get(hex); if (!c) { const k = new THREE.Color(hex); memo.set(hex, (c = [k.r, k.g, k.b])); } return c; };
export const blend = (a, b, t) => { const p = ink(a), q = ink(b), k = clamp(t); return [mix(p[0], q[0], k), mix(p[1], q[1], k), mix(p[2], q[2], k)]; };
export const dim = (a, k) => ink(a).map((v) => v * k);

// ---- The heap ----
/**
 * Everything solid ends up in here as one list of triangles.
 * For every corner: place, direction, colour, how shiny, how much light it gives off, and whether it is open ground (which gets a finer shadow picture).
 */
export class Heap {
  constructor() { this.p = []; this.n = []; this.c = []; this.gloss = []; this.glow = []; this.ground = []; this.part = []; this.i = []; this.now = 0; this.ghost = []; this.hidden = false; }
  get size() { return this.p.length / 3; }
  /** `paint(l, w, n)` gives the colour of a corner from its place in the thing (l) and in the world (w). `glow` works the same or is a number. */
  add(geometry, { at = [0, 0, 0], turn = [0, 0, 0], size = 1, color = '#fff', gloss = 0.2, glow = 0, paint, facet = false, matrix } = {}) {
    let g = geometry; if (facet) { g = g.index ? g.toNonIndexed() : g.clone(); g.computeVertexNormals(); }
    const m = matrix ?? new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn, 'YXZ')), Array.isArray(size) ? new THREE.Vector3(...size) : new THREE.Vector3(size, size, size));
    const nm = new THREE.Matrix3().getNormalMatrix(m), P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3(), n = new THREE.Vector3(), base = this.size, flat = ink(color);
    for (let i = 0; i < P.count; i += 1) {
      v.fromBufferAttribute(P, i); w.copy(v).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      this.p.push(w.x, w.y, w.z); this.n.push(n.x, n.y, n.z);
      const c = paint ? ink(paint(v, w, n)) : flat; this.c.push(c[0], c[1], c[2]);
      this.gloss.push(typeof gloss === 'function' ? gloss(v, w, n) : gloss); this.glow.push(typeof glow === 'function' ? glow(v, w, n) : glow);
      this.ground.push(0); this.part.push(this.now); this.ghost.push(this.hidden ? 1 : 0);
    }
    if (this.extras && !this.hidden && typeof glow === 'number' && glow >= 2.2) { g.computeBoundingSphere(); const s = g.boundingSphere, r = s.radius * m.getMaxScaleOnAxis(); if (r < 0.4) { const q = s.center.clone().applyMatrix4(m); this.extras.push({ kind: 'halo', at: [q.x, q.y, q.z].map((k) => +k.toFixed(2)), r: +r.toFixed(2), c: flat.map((k) => +k.toFixed(2)) }); } }
    const flip = m.determinant() < 0;
    if (g.index) for (let i = 0; i < g.index.count; i += 3) { const a = g.index.getX(i) + base, b = g.index.getX(i + 1) + base, c = g.index.getX(i + 2) + base; flip ? this.i.push(a, c, b) : this.i.push(a, b, c); }
    else for (let i = 0; i < P.count; i += 3) flip ? this.i.push(base + i, base + i + 2, base + i + 1) : this.i.push(base + i, base + i + 1, base + i + 2);
    return this;
  }
}

/** Joins corners that are the same in every way, and drops triangles with no size. */
export const weld = (heap, from = 0) => {
  const seen = new Map(), to = new Int32Array(heap.size), keep = [];
  for (let i = 0; i < heap.size; i += 1) {
    const q = i * 3, key = [heap.p[q], heap.p[q + 1], heap.p[q + 2]].map((v) => Math.round(v * 2000)).join() + ',' + [heap.n[q], heap.n[q + 1], heap.n[q + 2]].map((v) => Math.round(v * 14)).join() + ',' + [heap.c[q], heap.c[q + 1], heap.c[q + 2], heap.gloss[i], heap.glow[i]].map((v) => Math.round(v * 40)).join() + ',' + heap.ground[i] + heap.part[i] + heap.ghost[i];
    let k = seen.get(key); if (k === undefined) { k = keep.length; seen.set(key, k); keep.push(i); } to[i] = k;
  }
  for (const [name, wide] of [['p', 3], ['n', 3], ['c', 3], ['gloss', 1], ['glow', 1], ['ground', 1], ['part', 1], ['ghost', 1]]) { const old = heap[name], out = new Array(keep.length * wide); keep.forEach((i, k) => { for (let j = 0; j < wide; j += 1) out[k * wide + j] = old[i * wide + j]; }); heap[name] = out; }
  return to;
};

/** Moves every corner of a shape with `f(v)` and works out its directions again. */
export const bend = (geometry, f) => { const g = geometry.clone(), P = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < P.count; i += 1) { v.fromBufferAttribute(P, i); f(v); P.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return smooth(g); };
/** Corners that sit in the same place face the same way, so there is no seam. */
export const smooth = (g) => {
  const P = g.attributes.position, N = g.attributes.normal, sum = new Map(), key = (i) => `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`;
  for (let i = 0; i < P.count; i += 1) { const k = key(i), s = sum.get(k) ?? [0, 0, 0]; s[0] += N.getX(i); s[1] += N.getY(i); s[2] += N.getZ(i); sum.set(k, s); }
  for (let i = 0; i < P.count; i += 1) { const s = sum.get(key(i)), l = hypot(...s) || 1; N.setXYZ(i, s[0] / l, s[1] / l, s[2] / l); }
  return g;
};
/** A shape spun round its upright axis. `dots` are [distance, height]. */
export const spun = (dots, n = 20) => new THREE.LatheGeometry(dots.map(([x, y]) => new THREE.Vector2(x, y)), n);
/** A pipe standing up. Long ones get rings in between, because both ends are often hidden inside something. */
export const tube = (r0, r1, h, n = 12, open = false) => new THREE.CylinderGeometry(r1, r0, h, n, h > r0 * 5 ? 3 : 1, open).translate(0, h / 2, 0);
/** A box with soft edges that is cheap: `r` is how much is taken off. */
export const chip = (w, h, d, r = 0.05) => {
  const s = new THREE.Shape(), x = w / 2 - r, y = d / 2 - r; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: max(0.001, h - 2 * r), bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 1, curveSegments: 1 }).rotateX(-PI / 2).translate(0, r, 0);
};
/** A rope of thickness `r` through these places. `r` can change along it. */
export const rope = (dots, r, n = 12, round = 8) => {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(dots.map((d) => new THREE.Vector3(...d))), n, 1, round), P = g.attributes.position, path = g.parameters.path, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= n; i += 1) { path.getPointAt(i / n, c); const k = typeof r === 'function' ? r(i / n) : r; for (let j = 0; j <= round; j += 1) { const q = i * (round + 1) + j; v.fromBufferAttribute(P, q).sub(c).multiplyScalar(k).add(c); P.setXYZ(q, v.x, v.y, v.z); } }
  g.computeVertexNormals(); return smooth(g);
};

// ---- Solids from a formula ----
/**
 * Finds the skin of a solid inside a box, `cell` at a time, and thins it out where that moves nothing by more than `fault`.
 * `f(x, z)` gives a function of the height that is below zero inside the solid, or null where there is nothing at all.
 * Returns places, directions and triangles.
 */
export const carve = async (f, [x0, y0, z0, x1, y1, z1], cell, keep = 0.3, fault = 0.03) => {
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1, F = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * nx + i) * ny + j;
  for (let k = 0; k < nz; k += 1) for (let i = 0; i < nx; i += 1) { const x = x0 + i * cell, z = z0 + k * cell, col = f(x, z), base = (k * nx + i) * ny; for (let j = 0; j < ny; j += 1) F[base + j] = col ? col(y0 + j * cell) : 9; }
  const id = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [];
  for (let k = 0; k < nz - 1; k += 1) for (let i = 0; i < nx - 1; i += 1) for (let j = 0; j < ny - 1; j += 1) {
    let mask = 0; const v = [];
    for (let c = 0; c < 8; c += 1) { const d = F[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; v.push(d); if (d < 0) mask |= 1 << c; }
    if (!mask || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let a = 0; a < 8; a += 1) for (const b of [1, 2, 4]) { if (a & b) continue; const q = a | b; if (v[a] < 0 === v[q] < 0) continue; const t = v[a] / (v[a] - v[q]); sx += (a & 1) + (b === 1 ? t : 0); sy += ((a >> 1) & 1) + (b === 2 ? t : 0); sz += ((a >> 2) & 1) + (b === 4 ? t : 0); n += 1; }
    id[at(i, j, k)] = P.length / 3; P.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (min(a, b, c, d) < 0) return; flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k += 1) for (let i = 1; i < nx - 1; i += 1) for (let j = 1; j < ny - 1; j += 1) {
    const here = F[at(i, j, k)] < 0;
    if (here !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !here);
    if (here !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !here);
    if (here !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !here);
  }
  // Directions: which way the formula grows.
  const point = (x, y, z) => { const c = f(x, z); return c ? c(y) : 9; }, n = P.length / 3, N = new Float32Array(P.length), e = cell * 0.6;
  for (let q = 0; q < n; q += 1) { const x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2], a = point(x + e, y, z) - point(x - e, y, z), b = point(x, y + e, z) - point(x, y - e, z), c = point(x, y, z + e) - point(x, y, z - e), l = hypot(a, b, c) || 1; N.set([a / l, b / l, c / l], q * 3); }
  await MeshoptSimplifier.ready;
  const wide = max(x1 - x0, y1 - y0, z1 - z0), [thin] = MeshoptSimplifier.simplify(Uint32Array.from(I), Float32Array.from(P), 3, floor((I.length * keep) / 3) * 3, fault / wide);
  // Drop the corners nobody uses any more.
  const seen = new Map(), g = new THREE.BufferGeometry(), p2 = [], n2 = [], i2 = [];
  for (const q of thin) { let k = seen.get(q); if (k === undefined) { seen.set(q, (k = p2.length / 3)); p2.push(P[q * 3], P[q * 3 + 1], P[q * 3 + 2]); n2.push(N[q * 3], N[q * 3 + 1], N[q * 3 + 2]); } i2.push(k); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n2, 3)); g.setIndex(i2);
  return g;
};
export { THREE };
