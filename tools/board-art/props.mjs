// Things that stand on the worlds. Every one takes the heap, a place and a size.
import { TAU, THREE, bend, blend, cells, chip, clamp, dim, noise, rng, rope, smooth, spun, tube } from './kit.mjs';

const { PI, sin, cos, min, max, abs, hypot } = Math;
const ball = (n) => { const g = new THREE.IcosahedronGeometry(1, n); return smooth(g); };
/** Puts a small group of things down as one: `f(add)` gets an `add` that already knows where. */
export const at = (heap, [x, y, z], turn = 0, size = 1, tip = [0, 0]) => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tip[0], turn, tip[1], 'YXZ')), new THREE.Vector3(size, size, size));
  return (g, o = {}) => { const own = new THREE.Matrix4().compose(new THREE.Vector3(...(o.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.turn ?? [0, 0, 0]), 'YXZ')), Array.isArray(o.size) ? new THREE.Vector3(...o.size) : new THREE.Vector3().setScalar(o.size ?? 1)); heap.add(g, { ...o, matrix: m.clone().multiply(own) }); };
};

export const rock = (heap, p, s = 1, seed = 1, colors = ['#8d8aa3', '#5d5877'], squash = 0.75, detail = 2) => {
  const g = bend(new THREE.IcosahedronGeometry(1, detail), (v) => { const c = cells(v.x * 1.1 + seed * 3.7, v.y * 1.1, v.z * 1.1); v.multiplyScalar(0.82 + 0.3 * clamp((c.d2 - c.d1) * 1.6) + 0.16 * noise(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6)); v.y *= squash; });
  at(heap, p, seed * 2.4, s)(g, { paint: (v, w, n) => dim(blend(colors[1], colors[0], 0.25 + 0.55 * n.y + 0.35 * v.y), 0.9 + 0.25 * noise(v.x * 3, v.y * 3, v.z * 3)), gloss: 0.12 });
};

const LEAF = new Map();
/** A head of leaves: many overlapping bunches, darker in the gaps between them. */
const leaves = (seed, n = 6) => { const k = `${seed % 4},${n}`; if (!LEAF.has(k)) LEAF.set(k, bend(new THREE.IcosahedronGeometry(1, n), (v) => { const c = cells(v.x * 2.4 + (seed % 4) * 5, v.y * 2.4, v.z * 2.4); v.multiplyScalar(0.8 + 0.34 * (1 - c.d1) + 0.05 * noise(v.x * 9, v.y * 9, v.z * 9)); v.y *= 0.9; })); return LEAF.get(k); };
const leafy = (leaf, seed) => (v, w, n) => { const c = cells(v.x * 2.4 + (seed % 4) * 5, (v.y / 0.9) * 2.4, v.z * 2.4); return dim(blend(leaf[0], leaf[1], 0.3 + 0.38 * v.y + 0.34 * n.y + 0.25 * noise(v.x * 5, v.y * 5, v.z * 5)), 1.25 - c.d1 * 0.95); };
export const tree = (heap, p, s = 1, seed = 1, leaf = ['#146b46', '#a6e34a'], wood = '#8a5230', fruit) => {
  const r = rng(seed * 71), put = at(heap, p, r() * TAU, s), lean = (r() - 0.5) * 0.4;
  put(rope([[0, -0.15, 0], [lean * 0.3, 0.5, 0.05], [lean, 1.2, 0]], (t) => 0.19 - t * 0.09 + 0.05 * max(0, 1 - t * 6), 6, 8), { paint: (v) => dim(wood, 0.75 + v.y * 0.35), gloss: 0.05 });
  put(rope([[lean * 0.5, 0.75, 0], [lean + 0.4, 1.1, 0.2], [lean + 0.55, 1.3, 0.28]], 0.06, 4, 6), { color: wood });
  for (const [i, [x, y, z, k, d]] of [[lean, 1.82, 0, 0.82, 5], [lean + 0.62, 1.42, 0.3, 0.52, 3], [lean - 0.58, 1.5, -0.2, 0.55, 3], [lean + 0.1, 1.4, -0.55, 0.5, 3], [lean - 0.15, 1.45, 0.58, 0.5, 3]].entries()) put(leaves(seed + i, d), { at: [x, y, z], size: k, turn: [0, i * 1.3, 0], paint: leafy(leaf, seed + i), gloss: 0.1 });
  if (fruit) for (let i = 0; i < 12; i += 1) { const a = r() * TAU, e = r() * 1.2 - 0.35; put(ball(1), { at: [lean + cos(a) * cos(e) * 0.8, 1.78 + sin(e) * 0.72, sin(a) * cos(e) * 0.8], size: 0.09, color: fruit, gloss: 0.6 }); }
};

export const palm = (heap, p, s = 1, seed = 1) => {
  const r = rng(seed * 97), a = r() * TAU, put = at(heap, p, a, s), top = [0.62, 2.5, 0];
  put(rope([[0, -0.2, 0], [0.1, 0.8, 0], [0.34, 1.7, 0], top], (t) => 0.17 - t * 0.075 + 0.014 * sin(t * 62), 20, 7), { paint: (v) => dim(blend('#8a5a34', '#c99a62', v.y / 2.6), 0.85 + 0.25 * sin(v.y * 24)), gloss: 0.08 });
  const n = 8, leaf = (() => { // One frond: a bent leaf with a rib down the middle.
    const pos = [], idx = [], N = 9; for (let i = 0; i <= N; i += 1) { const t = i / N, w = 0.30 * sin(PI * min(1, t * 1.02 + 0.06)) ** 0.7 * (1 - t * 0.35) * (i % 2 ? 1 : 0.8), x = t * 1.5, y = 0.34 * sin(t * 2.2) - t * t * 1.05; pos.push(x, y - w * 0.42, -w, x, y, 0, x, y - w * 0.42, w); if (i < N) { const q = i * 3; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3, q + 1, q + 2, q + 4, q + 2, q + 5, q + 4); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const h = g.clone(); h.setIndex(idx.map((_, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]])); g.computeVertexNormals(); h.computeVertexNormals(); return [g, h]; })();
  for (let i = 0; i < n; i += 1) for (const [side, g] of leaf.entries()) put(g, { at: top, turn: [0, (i / n) * TAU + (r() - 0.5) * 0.3, (i % 2 ? 0.08 : -0.18)], size: 0.95 + r() * 0.2, paint: (v) => dim(blend('#2f9a48', '#a8e04c', v.x / 1.6), side ? 0.75 : 1), gloss: 0.18 });
  for (let i = 0; i < 3; i += 1) put(ball(1), { at: [top[0] + cos(i * 2.1) * 0.17, top[1] - 0.12, sin(i * 2.1) * 0.17], size: 0.13, color: '#6b3d1f', gloss: 0.2 });
};

export const bush = (heap, p, s = 1, seed = 1, leaf = ['#17704a', '#9be04a'], berry) => {
  const put = at(heap, p, seed, s); put(leaves(seed, 3), { size: [0.52, 0.46, 0.52], at: [0, 0.2, 0], paint: leafy(leaf, seed), gloss: 0.1 }); put(leaves(seed + 1, 2), { size: 0.32, at: [0.42, 0.12, 0.14], paint: leafy(leaf, seed + 1), gloss: 0.1 });
  if (berry) { const r = rng(seed * 13); for (let i = 0; i < 10; i += 1) { const a = r() * TAU, e = 0.15 + r() * 1.1; put(ball(0), { at: [cos(a) * cos(e) * 0.52, 0.2 + sin(e) * 0.46, sin(a) * cos(e) * 0.52], size: 0.07, color: berry, gloss: 0.5 }); } }
};

/** Blades of grass, or anything else that grows in tufts. */
export const tuft = (heap, p, s = 1, seed = 1, colors = ['#2f9440', '#b6ec5a'], blades = 5, glow = 0) => {
  const r = rng(seed * 31), pos = [], idx = [];
  for (let i = 0; i < blades; i += 1) { const a = (i / blades) * TAU + r(), w = 0.05, h = 0.26 + r() * 0.2, l = 0.1 + r() * 0.14, x = cos(a), z = sin(a), q = pos.length / 3; pos.push(x * 0.03 - z * w, 0, z * 0.03 + x * w, x * 0.03 + z * w, 0, z * 0.03 - x * w, x * (0.03 + l), h, z * (0.03 + l)); idx.push(q, q + 1, q + 2, q, q + 2, q + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  at(heap, p, r() * TAU, s)(g, { paint: (v) => blend(colors[0], colors[1], v.y * 2.6), glow: glow ? (v) => v.y * 2.4 * glow : 0, gloss: 0 });
};
export const flower = (heap, p, s = 1, seed = 1, color = '#ff6fae') => {
  const put = at(heap, p, seed * 1.7, s); put(tube(0.02, 0.015, 0.3, 4, true), { color: '#3f9a45', gloss: 0 });
  for (let i = 0; i < 5; i += 1) put(ball(0), { at: [cos((i / 5) * TAU) * 0.085, 0.32, sin((i / 5) * TAU) * 0.085], size: [0.075, 0.035, 0.075], color, gloss: 0.15 });
  put(ball(0), { at: [0, 0.335, 0], size: 0.05, color: '#ffd84a', gloss: 0.2 });
};

/** A crystal: six flat sides and a point. */
export const crystal = (heap, p, s = 1, seed = 1, colors = ['#3a1f8f', '#a98bff'], glow = 0.5, tip = [0, 0], tall = 1.5) => {
  const r = rng(seed * 53), w = 0.26, dots = [[0, -0.3], [w * 0.75, -0.3], [w, 0.25], [w * 0.9, tall * 0.68], [0, tall]];
  at(heap, p, r() * TAU, s, tip)(spun(dots, 6), { facet: true, paint: (v, _, n) => dim(blend(colors[0], colors[1], clamp(v.y / tall) * 0.9 + 0.12 * n.x), 0.9 + 0.35 * abs(n.z)), glow: (v) => glow * (0.25 + 0.75 * clamp(v.y / tall)), gloss: 0.9 });
};
export const crystals = (heap, p, s = 1, seed = 1, colors, glow, n = 5) => { const r = rng(seed * 17); for (let i = 0; i < n; i += 1) { const a = (i / n) * TAU + r(), far = i ? 0.28 + r() * 0.22 : 0; crystal(heap, [p[0] + cos(a) * far * s, p[1], p[2] + sin(a) * far * s], s * (i ? 0.45 + r() * 0.4 : 1), seed + i, colors, glow, [sin(a) * far * 1.3, -cos(a) * far * 1.3]); } };

export const rocket = (heap, p, s = 1, turn = 0) => {
  const put = at(heap, p, turn, s), red = '#ff4d5e', cream = '#fff4e0';
  put(spun([[0, 0.5], [0.36, 0.5], [0.52, 0.62], [0.68, 1.1], [0.74, 1.8], [0.68, 2.6], [0.54, 3.2]], 28), { paint: (v) => (v.y < 0.75 ? '#e8d9c4' : cream), gloss: 0.7 });
  put(spun([[0.54, 3.2], [0.4, 3.62], [0.2, 4.02], [0, 4.25]], 28), { color: red, gloss: 0.75 });
  put(spun([[0.70, 1.28], [0.775, 1.32], [0.785, 1.5], [0.745, 1.54]], 28), { color: '#ffb52e', gloss: 0.8 });
  put(spun([[0.22, 0.18], [0.42, 0.1], [0.36, 0.5]], 20), { color: '#4a4f74', gloss: 0.8 });
  put(new THREE.TorusGeometry(0.27, 0.07, 10, 26), { at: [0, 2.42, 0.62], turn: [-0.12, 0, 0], color: '#ffb52e', gloss: 0.85 });
  put(ball(3), { at: [0, 2.42, 0.6], size: [0.25, 0.25, 0.12], color: '#56d4ff', glow: 0.55, gloss: 1 });
  put(ball(1), { at: [0, 4.27, 0], size: 0.09, color: '#ffe27a', glow: 1.6, gloss: 0.6 });
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(0, 1.15); fin.bezierCurveTo(0.35, 0.95, 0.62, 0.45, 0.62, -0.42); fin.bezierCurveTo(0.42, -0.2, 0.2, -0.05, 0, 0);
  const g = new THREE.ExtrudeGeometry(fin, { depth: 0.09, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 7 }).translate(0, 0, -0.045);
  for (let i = 0; i < 4; i += 1) { const a = (i / 4) * TAU + PI / 4; put(g, { at: [cos(a) * 0.58, 0.72, -sin(a) * 0.58], turn: [0, a, 0], color: red, gloss: 0.7 }); }
};
/** The tower that holds a rocket up, with a walkway to its door. */
export const gantry = (heap, p, s = 1, turn = 0) => {
  const put = at(heap, p, turn, s), steel = '#ff8a3c', w = 0.34, bar = (a, b, r = 0.035) => { const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = v.length(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()), 'YXZ'); put(tube(r, r, l, 5, true), { at: a, turn: [e.x, e.y, e.z], color: steel, gloss: 0.4 }); };
  for (const [x, z] of [[-w, -w], [w, -w], [-w, w], [w, w]]) bar([x, 0, z], [x, 3.9, z], 0.05);
  for (let i = 0; i < 5; i += 1) { const y = 0.1 + i * 0.76, u = y + 0.76; bar([-w, y, w], [w, u, w]); bar([w, y, -w], [-w, u, -w]); bar([w, y, w], [w, u, -w]); bar([-w, y, -w], [-w, u, w]); put(chip(0.8, 0.07, 0.8, 0.02), { at: [0, u, 0], color: '#ffe2b8', gloss: 0.3 }); }
  put(chip(0.95, 0.08, 0.34, 0.02), { at: [0.78, 2.36, 0], color: '#fff1d6', gloss: 0.3 }); put(ball(1), { at: [0, 4.12, 0], size: 0.14, color: '#ff4d5e', glow: 3, gloss: 0.5 });
};
export const flag = (heap, p, s = 1, turn = 0, colors = ['#ffc93c', '#ff5d7a']) => {
  const put = at(heap, p, turn, s); put(tube(0.035, 0.03, 1.9, 7), { color: '#fff1d6', gloss: 0.5 }); put(ball(1), { at: [0, 1.95, 0], size: 0.075, color: '#ffc93c', gloss: 0.9 });
  // A waving cloth with a star sewn on, on both sides.
  const wave = (v) => { v.z = sin(v.x * 5.2) * 0.075 * v.x; }, both = (g, k) => { g = g.toNonIndexed(); const w = bend(g.setIndex([...Array(g.attributes.position.count).keys()]), wave), b = w.clone(); b.setIndex([...w.index.array].map((_, i, a) => a[i - (i % 3) + [0, 2, 1][i % 3]])); b.computeVertexNormals(); return [w.translate(0, 0, k), b.translate(0, 0, -k)]; };
  for (const g of both(new THREE.PlaneGeometry(1.05, 0.62, 9, 1).translate(0.555, 1.55, 0), 0)) put(g, { color: colors[0], gloss: 0.15 });
  for (const y of [1.265, 1.835]) for (const g of both(new THREE.PlaneGeometry(1.05, 0.075, 9, 1).translate(0.555, y, 0), 0.008)) put(g, { color: colors[1], gloss: 0.15 });
  const star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(sin((i / 10) * PI * 2) * (i % 2 ? 0.085 : 0.19), cos((i / 10) * PI * 2) * (i % 2 ? 0.085 : 0.19))));
  for (const g of both(new THREE.ShapeGeometry(star).translate(0.56, 1.545, 0), 0.014)) put(g, { color: '#fff7e0', gloss: 0.15 });
};
export const lamp = (heap, p, s = 1, color = '#ffd27a', post = '#fff0d2') => { const put = at(heap, p, 0, s); put(spun([[0.1, 0], [0.12, 0.05], [0.045, 0.12], [0.035, 0.62], [0.09, 0.68], [0, 0.7]], 10), { color: post, gloss: 0.5 }); put(ball(1), { at: [0, 0.8, 0], size: 0.13, color, glow: 3.4, gloss: 0.4 }); };
export { ball, blend, dim, spun, tube, chip, rope, bend, THREE };
