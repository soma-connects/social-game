// More things for the worlds: a stage, a space station, treasure, ice, the moon, a glowing forest and a palace.
import { TAU, THREE, bend, blend, cells, chip, clamp, dim, fbm, ink, mix, noise, rng, rope, smooth, spun, ss, tube } from './kit.mjs';
import { at, ball, crystal, lamp } from './props.mjs';

const { PI, sin, cos, min, max, abs, hypot, sqrt, floor } = Math;
export const GOLD = '#ffb52e', CREAM = '#fff0d2', NAVY = '#2b2f74';
const plate = (r, h, n = 28, b = 0.05) => spun([[r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h]], n);
/** A stick from one place to another. */
const stick = (put, a, b, r, o) => { const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = v.length(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()), 'YXZ'); put(tube(r, o.r2 ?? r, l, o.n ?? 6, true), { ...o, at: a, turn: [e.x, e.y, e.z] }); };
const extrude = (draw, deep, b = 0.03, n = 6) => { const s = new THREE.Shape(); draw(s); return new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: n }).translate(0, 0, -deep / 2); };
export const starShape = (r, deep = 0.12, b = 0.04) => extrude((s) => { for (let i = 0; i < 10; i += 1) { const a = PI / 2 + (i / 10) * TAU, k = i % 2 ? r * 0.5 : r; i ? s.lineTo(cos(a) * k, sin(a) * k) : s.moveTo(cos(a) * k, sin(a) * k); } s.closePath(); }, deep, b);

// ---- The stage ----
export const stage = (heap, p, turn, s = 1, inks = ['#ff4fb0', '#7a3cff', '#37e6ff']) => {
  const put = at(heap, p, turn, s);
  put(plate(1.95, 0.34, 36), { paint: (v) => (v.y > 0.3 ? '#3a1d6e' : inks[0]), gloss: 0.6 }); put(new THREE.TorusGeometry(1.93, 0.045, 6, 44).rotateX(PI / 2), { at: [0, 0.31, 0], color: inks[2], glow: 3, gloss: 0.4 });
  put(chip(1.1, 0.17, 0.42, 0.03), { at: [0, 0, 2.02], color: CREAM, gloss: 0.4 });
  // The screen at the back: bars that jump like a voice.
  put(chip(2.5, 1.55, 0.14, 0.04), { at: [0, 0.75, -1.3], color: '#1b1546', gloss: 0.6 });
  for (let i = 0; i < 11; i += 1) { const h = 0.25 + 0.95 * abs(sin(i * 1.7 + 0.6)) * (1 - abs(i - 5) / 9); put(chip(0.14, h, 0.05, 0.02), { at: [(i - 5) * 0.205, 1.53 - h / 2, -1.21], color: blend(inks[2], inks[0], i / 10), glow: 2.4, gloss: 0.3 }); }
  for (const x of [-1, 1]) {
    for (const y of [0.34, 1.12]) { put(chip(0.6, 0.76, 0.5, 0.05), { at: [x * 1.68, y, -0.72], color: '#231a55', gloss: 0.5 }); put(spun([[0.21, 0], [0.24, 0.05], [0.12, -0.02], [0, 0.02]], 16).rotateX(PI / 2), { at: [x * 1.68, y + 0.32, -0.46], color: '#5a4fb8', gloss: 0.6 }); put(new THREE.TorusGeometry(0.235, 0.028, 6, 20), { at: [x * 1.68, y + 0.32, -0.45], color: GOLD, gloss: 0.9 }); }
    stick(put, [x * 1.35, 0.3, -1.42], [x * 1.35, 3.0, -1.42], 0.055, { color: CREAM, gloss: 0.5 });
  }
  stick(put, [-1.6, 3.0, -1.42], [1.6, 3.0, -1.42], 0.06, { color: CREAM, gloss: 0.5 });
  for (const x of [-1.15, -0.38, 0.38, 1.15]) { put(spun([[0, -0.2], [0.12, -0.18], [0.17, 0.12], [0.13, 0.16], [0, 0.14]], 14), { at: [x, 2.82, -1.32], turn: [0.6, 0, 0], color: '#3a2f86', gloss: 0.6 }); put(ball(1), { at: [x, 2.92, -1.2], size: [0.12, 0.06, 0.12], turn: [0.6, 0, 0], color: x < 0 ? inks[0] : inks[2], glow: 4, gloss: 0.4 }); }
  put(starShape(0.42), { at: [0, 3.3, -1.42], color: GOLD, glow: 0.5, gloss: 0.95 });
};
export const micStand = (heap, p, s = 1, color = '#ff3d9a') => {
  const put = at(heap, p, 0.3, s); put(plate(0.42, 0.1, 24, 0.03), { color: '#3a2f86', gloss: 0.6 }); put(tube(0.045, 0.045, 1.35, 8), { color: '#dfe3ff', gloss: 0.85 });
  put(spun([[0.09, 1.3], [0.15, 1.72], [0.17, 1.78]], 16), { color, gloss: 0.7 }); put(new THREE.TorusGeometry(0.185, 0.03, 6, 22).rotateX(PI / 2), { at: [0, 1.8, 0], color: GOLD, gloss: 0.95 });
  put(ball(4), { at: [0, 1.98, 0], size: 0.23, paint: (v) => dim('#cfd4ee', 0.62 + 0.5 * abs(sin(v.y * 17) * sin(Math.atan2(v.z, v.x) * 9))), gloss: 0.8 });
};
/** Poles with a string of coloured bulbs between them. */
export const garland = (heap, dots, inks = ['#ff5468', '#ffc42e', '#37e6ff', '#ff7fce'], high = 1.9) => {
  const put = at(heap, [0, 0, 0]);
  dots.forEach(([x, y, z], i) => { stick(put, [x, y - 0.1, z], [x, y + high, z], 0.045, { color: CREAM, gloss: 0.5 }); put(ball(1), { at: [x, y + high + 0.05, z], size: 0.085, color: GOLD, gloss: 0.9 }); if (!i) return; const [a, b, c] = dots[i - 1], n = Math.max(4, Math.round(hypot(x - a, z - c) * 2.2)), sag = (t) => [mix(a, x, t), mix(b, y, t) + high - 0.42 * sin(t * PI), mix(c, z, t)]; put(rope([0, 0.25, 0.5, 0.75, 1].map(sag), 0.016, 8, 4), { color: '#4a3a7a' }); for (let k = 1; k < n; k += 1) { const q = sag(k / n); put(ball(0), { at: [q[0], q[1] - 0.09, q[2]], size: 0.075, color: inks[(k + i) % inks.length], glow: 2.6, gloss: 0.3 }); } });
};

// ---- The space station ----
export const solar = (heap, p, turn, s = 1, panels = 3, tip = 0.35) => {
  const put = at(heap, p, turn, s); stick(put, [0, 0, 0], [0.5 + panels * 1.12, 0, 0], 0.06, { color: '#d6dcf4', gloss: 0.8 });
  for (let i = 0; i < panels; i += 1) for (const z of [-1, 1]) {
    const w = 0.98, l = 1.7, g = new THREE.PlaneGeometry(w, l, 4, 6).rotateX(-PI / 2), o = { at: [0.98 + i * 1.12, 0.02 + sin(tip) * z * (l / 2 + 0.1), z * cos(tip) * (l / 2 + 0.1)], turn: [-tip, 0, 0] };
    put(chip(w + 0.07, 0.05, l + 0.07, 0.015), { ...o, at: [o.at[0], o.at[1] - 0.045, o.at[2]], color: '#e9edff', gloss: 0.7 });
    put(g.toNonIndexed(), { ...o, at: [o.at[0], o.at[1] + 0.012, o.at[2]], paint: (v) => { const a = floor((v.x + w / 2) / (w / 4) - 0.001), b = floor((v.z + l / 2) / (l / 6) - 0.001); return (a + b) % 2 ? '#1f4fd8' : '#3b7bff'; }, gloss: 0.95, glow: 0.08 });
  }
};
export const dish = (heap, p, turn, s = 1, tip = 0.7, inks = ['#f2f4ff', '#ff5468']) => {
  const put = at(heap, p, turn, s); put(plate(0.42, 0.16, 18), { color: '#aab3dd', gloss: 0.6 }); put(tube(0.13, 0.1, 0.72, 10), { color: '#d6dcf4', gloss: 0.7 });
  const tilt = at(heap, [p[0], p[1] + 0.86 * s, p[2]], turn, s, [tip, 0]); const bowl = [[0, 0], [0.35, 0.06], [0.68, 0.22], [0.92, 0.46]]; tilt(spun(bowl, 26), { color: '#b9c1e8', gloss: 0.6 }); tilt(spun([[0.92, 0.46], [0.8, 0.325], [0.79, 0.315], [0.68, 0.22], [0.35, 0.06], [0, 0]].map(([x, y]) => [x, y + 0.045]), 26), { paint: (v) => (hypot(v.x, v.z) > 0.795 ? inks[1] : inks[0]), gloss: 0.55 }); tilt(new THREE.TorusGeometry(0.92, 0.034, 6, 30).rotateX(PI / 2), { at: [0, 0.485, 0], color: '#ffffff', gloss: 0.7 });
  tilt(tube(0.025, 0.02, 0.75, 5), { color: '#d6dcf4', gloss: 0.7 }); tilt(ball(1), { at: [0, 0.78, 0], size: 0.085, color: inks[1], glow: 1.6, gloss: 0.6 });
};
export const tank = (heap, p, s = 1, color = '#f2f4ff', band = GOLD) => { const put = at(heap, p, 0, s); put(spun([[0, 0], [0.3, 0.02], [0.4, 0.14], [0.4, 1.05], [0.3, 1.2], [0, 1.24]], 18), { paint: (v) => (abs(v.y - 0.62) < 0.02 ? band : color), gloss: 0.75 }); put(new THREE.TorusGeometry(0.405, 0.035, 6, 24).rotateX(PI / 2), { at: [0, 0.62, 0], color: band, gloss: 0.8 }); };
export const cabin = (heap, p, turn, s = 1, roof = '#ff7a3c') => {
  const put = at(heap, p, turn, s); put(spun([[0, 0], [0.82, 0], [0.86, 0.1], [0.86, 0.72], [0.78, 0.84]], 26), { color: '#f2f4ff', gloss: 0.6 }); put(spun([[0.78, 0.84], [0.6, 1.08], [0.24, 1.22], [0, 1.24]], 26), { color: roof, gloss: 0.6 });
  for (let i = 0; i < 9; i += 1) { const a = (i / 9) * TAU; put(chip(0.2, 0.26, 0.05, 0.02), { at: [sin(a) * 0.85, 0.3, cos(a) * 0.85], turn: [0, a, 0], color: '#bff3ff', glow: 2.1, gloss: 0.8 }); }
  put(tube(0.03, 0.015, 0.7, 5), { at: [0.2, 1.2, 0], color: '#d6dcf4' }); put(ball(0), { at: [0.2, 1.92, 0], size: 0.06, color: '#ff4d5e', glow: 4 });
};
export const shuttle = (heap, p, turn, s = 1) => {
  const put = at(heap, p, turn, s), hull = bend(new THREE.SphereGeometry(1, 20, 14), (v) => { v.x *= 0.42; v.y *= 0.34; v.z *= 1.15; if (v.y < 0) v.y *= 0.55; });
  put(hull, { at: [0, 0.45, 0], paint: (v) => (v.y < -0.05 ? '#3b4aa8' : '#f7f8ff'), gloss: 0.75 }); put(ball(2), { at: [0, 0.62, 0.48], size: [0.24, 0.17, 0.36], color: '#4fd8ff', glow: 0.5, gloss: 1 });
  const wing = extrude((q) => { q.moveTo(0, 0); q.lineTo(1.0, -0.62); q.lineTo(1.0, -0.86); q.lineTo(0, -0.72); q.closePath(); }, 0.05, 0.02).rotateX(-PI / 2); put(wing, { at: [0.28, 0.4, 0.05], color: '#ff5468', gloss: 0.6 }); put(wing, { at: [-0.28, 0.4, 0.05], size: [-1, 1, 1], color: '#ff5468', gloss: 0.6 });
  put(extrude((q) => { q.moveTo(0, 0); q.lineTo(0.5, 0); q.lineTo(0.72, 0.52); q.lineTo(0.45, 0.52); q.closePath(); }, 0.05, 0.02).rotateY(PI / 2), { at: [0, 0.68, -0.42], color: '#ff5468', gloss: 0.6 });
  for (const x of [-0.2, 0.2]) { put(tube(0.13, 0.1, 0.3, 12).rotateX(PI / 2), { at: [x, 0.42, -1.28], color: '#6d76a8', gloss: 0.8 }); put(ball(1), { at: [x, 0.42, -1.28], size: [0.095, 0.095, 0.05], color: '#6fe9ff', glow: 4 }); }
  for (const [x, z] of [[0, 0.7], [-0.4, -0.5], [0.4, -0.5]]) put(tube(0.035, 0.05, 0.36, 6), { at: [x, 0, z], color: '#aab3dd' });
};

// ---- Treasure and old stones ----
export const column = (heap, p, s = 1, tall = 1.7, broken = false, color = '#f4e2bd') => {
  const put = at(heap, p, 0, s); put(chip(0.62, 0.14, 0.62, 0.03), { color, gloss: 0.15 }); const g = bend(tube(0.215, 0.185, tall, 16, true), (v) => { const a = Math.atan2(v.z, v.x), k = 1 - 0.05 * abs(sin(a * 6)); v.x *= k; v.z *= k; if (broken && v.y > tall * 0.8) v.y -= 0.25 * abs(noise(v.x * 6 + p[0], v.z * 6)) + (v.x + 0.2) * 0.4; });
  put(g, { at: [0, 0.13, 0], paint: (v) => dim(color, 0.82 + 0.2 * v.y / tall), gloss: 0.12 }); if (!broken) { put(spun([[0.19, 0], [0.3, 0.1], [0.3, 0.16]], 14), { at: [0, tall + 0.12, 0], color, gloss: 0.15 }); put(chip(0.68, 0.14, 0.68, 0.03), { at: [0, tall + 0.26, 0], color, gloss: 0.15 }); }
};
export const coin = (put, a, turn, r = 0.17) => put(spun([[0, -0.028], [r * 0.9, -0.028], [r, -0.012], [r, 0.012], [r * 0.9, 0.028], [0, 0.028]], 11), { at: a, turn, color: '#ffc21f', gloss: 0.95, glow: 0.12 });
export const coins = (heap, p, s = 1, n = 20, seed = 1) => { const r = rng(seed * 37), put = at(heap, p, 0, s); for (let i = 0; i < n; i += 1) { const a = r() * TAU, q = sqrt(r()) * 0.62; coin(put, [cos(a) * q, 0.03 + max(0, 0.34 - q * 0.5) * r() ** 0.5, sin(a) * q], [(r() - 0.5) * 0.9, r() * 6, (r() - 0.5) * 0.9]); } };
export const chest = (heap, p, turn, s = 1) => {
  const put = at(heap, p, turn, s), wood = (v) => dim('#a3572c', 0.86 + 0.2 * abs(sin(v.y * 16))); put(chip(1.3, 0.62, 0.86, 0.04), { paint: wood, gloss: 0.35 }); for (const x of [-0.52, 0, 0.52]) put(chip(x ? 0.15 : 0.1, 0.65, 0.92, 0.02), { at: [x, -0.01, 0], color: GOLD, gloss: 0.9 }); put(chip(1.38, 0.1, 0.94, 0.02), { at: [0, 0.55, 0], color: GOLD, gloss: 0.9 }); put(chip(0.28, 0.32, 0.08, 0.03), { at: [0, 0.36, 0.45], color: '#ffe27a', gloss: 0.95 }); put(ball(1), { at: [0, 0.52, 0.5], size: 0.05, color: '#2b2546' });
  // The lid hangs open on the edge at the back.
  const hinge = { at: [0, 0.66, -0.46], turn: [-1.7, 0, 0] }, half = (r, w) => new THREE.CylinderGeometry(r, r, w, 16, 1, false, 0, PI).rotateZ(PI / 2).translate(0, 0, 0.45); put(half(0.45, 1.3), { ...hinge, paint: wood, gloss: 0.35 }); for (const x of [-0.52, 0, 0.52]) put(half(0.475, x ? 0.15 : 0.1).translate(x, 0, 0), { ...hinge, color: GOLD, gloss: 0.9 }); put(chip(1.36, 0.08, 0.96, 0.02).translate(0, -0.05, 0.45), { ...hinge, color: GOLD, gloss: 0.9 }); put(chip(1.18, 0.02, 0.78, 0.005).translate(0, -0.065, 0.45), { ...hinge, color: '#6b2f8f', gloss: 0.2 });
  const r = rng(5); for (let i = 0; i < 22; i += 1) { const x = (r() - 0.5) * 1.05, z = (r() - 0.5) * 0.62; coin(put, [x, 0.64 + (0.3 - abs(x) * 0.35) * r(), z], [(r() - 0.5), r() * 6, (r() - 0.5)], 0.15); }
  gem(heap, [p[0], p[1] + 0.95 * s, p[2]], 0.75 * s, '#37e6ff'); gem(heap, [p[0] + 0.3 * s, p[1] + 0.85 * s, p[2] + 0.1], 0.55 * s, '#ff5fd2');
};
export const gem = (heap, p, s = 1, color = '#ff5fd2') => at(heap, p, s * 5, s, [0.2, 0.15])(spun([[0, -0.3], [0.24, 0.05], [0.16, 0.18], [0, 0.18]], 7), { facet: true, color, gloss: 1, glow: 0.7 });
export const crate = (heap, p, turn, s = 1, color = '#3fae7a') => { const put = at(heap, p, turn, s); put(chip(0.9, 0.9, 0.9, 0.06), { color, gloss: 0.4 }); for (const k of [-0.24, 0.24]) put(chip(0.13, 0.95, 0.95, 0.02), { at: [k, -0.02, 0], color: GOLD, gloss: 0.8 }); put(chip(0.95, 0.14, 0.95, 0.02), { at: [0, 0.38, 0], color: GOLD, gloss: 0.8 }); put(starShape(0.2, 0.05, 0.02), { at: [0, 0.45, 0.48], color: '#fff6d8', gloss: 0.6, glow: 0.4 }); };
export const cactus = (heap, p, s = 1, seed = 1) => { const put = at(heap, p, seed * 1.9, s), skin = (v) => dim(blend('#2f9a5a', '#8ede6a', v.y / 1.5), 0.82 + 0.25 * abs(sin(Math.atan2(v.z, v.x) * 5))); put(spun([[0, -0.05], [0.21, 0], [0.235, 0.7], [0.2, 1.2], [0.11, 1.4], [0, 1.45]], 12), { paint: skin, gloss: 0.2 }); for (const [x, y, h] of [[1, 0.55, 0.62], [-1, 0.8, 0.45]]) put(rope([[0, y, 0], [x * 0.32, y, 0], [x * 0.46, y + 0.14, 0], [x * 0.48, y + h, 0]], (t) => 0.125 - 0.02 * t, 9, 8), { paint: skin, gloss: 0.2 }); put(ball(1), { at: [0, 1.48, 0], size: 0.1, color: '#ff7fce', gloss: 0.3 }); };
export const pyramid = (heap, p, turn, s = 1) => { const put = at(heap, p, turn, s); for (let i = 0; i < 6; i += 1) put(chip(2.4 - i * 0.4, 0.34, 2.4 - i * 0.4, 0.035), { at: [0, i * 0.33, 0], paint: (v) => dim(i % 2 ? '#f0b95a' : '#ffd07a', 0.94 + 0.12 * noise(v.x * 2, i, v.z * 2)), gloss: 0.1 }); put(new THREE.OctahedronGeometry(0.26, 0), { at: [0, 2.34, 0], facet: true, color: '#37e6ff', glow: 1.7, gloss: 1 }); };

// ---- Ice ----
export const pine = (heap, p, s = 1, seed = 1, leaf = ['#1f6d6a', '#3fa593']) => {
  const put = at(heap, p, seed * 2.1, s), r = rng(seed * 11); put(tube(0.13, 0.1, 0.5, 7), { color: '#6b4630' });
  for (let i = 0; i < 4; i += 1) { const w = 0.86 - i * 0.18, h = 0.78 - i * 0.05; const g = bend(spun([[w * 0.35, 0.06], [w, 0], [w * 0.62, h * 0.4], [w * 0.24, h * 0.8], [0, h]], 12), (v) => { const a = Math.atan2(v.z, v.x), q = hypot(v.x, v.z); if (q > w * 0.5) { const k = 1 + 0.12 * sin(a * 6 + i); v.x *= k; v.z *= k; v.y += 0.05 * sin(a * 6 + i); } }); put(g, { at: [(r() - 0.5) * 0.05, 0.36 + i * 0.45, 0], paint: (v, w2, n) => blend(blend(leaf[0], leaf[1], 0.4 + v.y), '#f4fbff', ss(0.25, 0.6, n.y + 0.35 * noise(w2.x * 4, w2.y * 4, w2.z * 4))), gloss: 0.15 }); }
};
export const igloo = (heap, p, turn, s = 1) => {
  // Rows of ice blocks on a round heart, each row set off against the one below.
  const put = at(heap, p, turn, s); put(new THREE.SphereGeometry(0.93, 24, 8, 0, TAU, 0, PI / 2), { color: '#7fbdea', gloss: 0.3 });
  [[0.13, 15], [0.42, 14], [0.71, 11], [0.99, 8]].forEach(([e, n], row) => { for (let i = 0; i < n; i += 1) { const a = ((i + (row % 2) * 0.5) / n) * TAU, x = cos(e) * sin(a), z = cos(e) * cos(a); if (z > 0.8 && row < 2) continue; put(chip((TAU * cos(e)) / n - 0.045, 0.25, 0.15, 0.035).translate(0, -0.125, 0), { at: [x * 0.94, sin(e) * 0.94, z * 0.94], turn: [-e, a, 0], color: i % 3 ? '#f3fbff' : '#dcf2ff', gloss: 0.4 }); } });
  put(spun([[0, 0.96], [0.27, 0.93], [0.36, 0.86]].reverse(), 14), { color: '#f3fbff', gloss: 0.4 });
  // The way in, as an arch of blocks.
  for (const z of [1.0, 1.24]) for (let i = 0; i < 7; i += 1) { const a = (i / 6 - 0.5) * PI * 0.98; put(chip(0.2, 0.17, 0.21, 0.03).translate(0, -0.085, 0), { at: [sin(a) * 0.47, max(0.05, cos(a) * 0.5), z], turn: [0, 0, -a], color: (i + (z > 1.1)) % 2 ? '#ffffff' : '#d3ecff', gloss: 0.4 }); }
  put(new THREE.CircleGeometry(0.42, 18, 0, PI), { at: [0, 0, 1.02], color: '#123a6e' });
};
export const snowman = (heap, p, turn, s = 1) => { const put = at(heap, p, turn, s), snow = '#f6fbff'; put(ball(3), { at: [0, 0.38, 0], size: [0.46, 0.42, 0.46], color: snow }); put(ball(3), { at: [0, 0.92, 0], size: 0.33, color: snow }); put(ball(3), { at: [0, 1.37, 0], size: 0.25, color: snow }); put(new THREE.TorusGeometry(0.23, 0.065, 6, 18).rotateX(PI / 2), { at: [0, 1.17, 0], color: '#ff5468' }); put(chip(0.12, 0.36, 0.06, 0.02), { at: [0.14, 0.84, 0.25], turn: [0.1, 0, 0.12], color: '#ff5468' }); put(tube(0.05, 0.005, 0.26, 7).rotateX(PI / 2), { at: [0, 1.37, 0.22], color: '#ff8a3c' }); for (const x of [-0.09, 0.09]) put(ball(0), { at: [x, 1.45, 0.215], size: 0.032, color: '#141428' }); put(tube(0.24, 0.24, 0.05, 16), { at: [0, 1.57, 0], color: '#2b2f74', gloss: 0.4 }); put(tube(0.17, 0.16, 0.28, 16), { at: [0, 1.6, 0], color: '#2b2f74', gloss: 0.4 }); };

// ---- The moon ----
export const lander = (heap, p, turn, s = 1) => {
  const put = at(heap, p, turn, s); put(spun([[0, 0.62], [0.78, 0.62], [0.86, 0.72], [0.86, 1.12], [0.76, 1.22], [0, 1.22]], 8), { facet: true, paint: (v) => dim('#ffb93a', 0.9 + 0.2 * noise(v.x * 7, v.y * 7, v.z * 7)), gloss: 0.85 });
  put(spun([[0, 1.22], [0.6, 1.24], [0.66, 1.5], [0.5, 1.95], [0.2, 2.1], [0, 2.1]], 8), { facet: true, color: '#eef1ff', gloss: 0.5 }); put(chip(0.36, 0.26, 0.05, 0.02), { at: [0, 1.58, 0.55], turn: [-0.25, 0, 0], color: '#6fe9ff', glow: 0.9, gloss: 1 }); put(spun([[0.12, 0.62], [0.34, 0.3]], 14), { color: '#6d76a8', gloss: 0.8 }); put(spun([[0.33, 0.3], [0.11, 0.62]], 14), { color: '#4a4f74' });
  for (let i = 0; i < 4; i += 1) { const a = PI / 4 + (i / 4) * TAU, x = cos(a), z = sin(a); stick(put, [x * 0.72, 1.05, z * 0.72], [x * 1.3, 0.06, z * 1.3], 0.05, { color: '#dfe3f7', gloss: 0.6 }); stick(put, [x * 0.6, 0.66, z * 0.6], [x * 1.12, 0.36, z * 1.12], 0.035, { color: '#dfe3f7', gloss: 0.6 }); put(spun([[0, 0.02], [0.2, 0.03], [0.22, 0.09], [0, 0.12]], 12), { at: [x * 1.3, 0, z * 1.3], color: '#ffb93a', gloss: 0.7 }); }
  for (let i = 0; i < 5; i += 1) put(chip(0.36, 0.035, 0.05, 0.01), { at: [0, 0.12 + i * 0.2, 1.14 - i * 0.075], color: '#dfe3f7' }); dish(heap, [p[0], p[1] + 2.0 * s, p[2]], turn + 0.8, 0.34 * s, 0.8);
};
export const rover = (heap, p, turn, s = 1) => { const put = at(heap, p, turn, s); put(chip(0.72, 0.26, 1.15, 0.05), { at: [0, 0.34, 0], color: '#f4f5ff', gloss: 0.5 }); put(chip(0.8, 0.05, 1.0, 0.015), { at: [0, 0.66, -0.12], color: '#2f62f0', gloss: 0.95 }); for (const x of [-1, 1]) for (const z of [-0.45, 0, 0.45]) { put(tube(0.2, 0.2, 0.16, 14).rotateZ(PI / 2), { at: [x * 0.52 + 0.08, 0.2, z], color: '#3a3f63', gloss: 0.3 }); put(tube(0.1, 0.1, 0.18, 10).rotateZ(PI / 2), { at: [x * 0.52 + 0.09, 0.2, z], color: GOLD, gloss: 0.8 }); } put(tube(0.035, 0.03, 0.62, 6), { at: [0.16, 0.6, 0.42], color: '#dfe3f7' }); put(chip(0.32, 0.17, 0.17, 0.03), { at: [0.16, 1.18, 0.44], color: '#ff5468', gloss: 0.5 }); for (const x of [0.08, 0.24]) put(ball(1), { at: [x, 1.27, 0.54], size: 0.05, color: '#bff3ff', glow: 1.2 }); };
export const astronaut = (heap, p, turn, s = 1, suit = '#f7f8ff', trim = '#ff7a3c') => {
  const put = at(heap, p, turn, s); put(new THREE.CapsuleGeometry(0.27, 0.26, 5, 14), { at: [0, 0.78, 0], size: [1, 1, 0.85], color: suit, gloss: 0.3 }); put(ball(4), { at: [0, 1.4, 0], size: 0.36, color: suit, gloss: 0.55 }); put(ball(4), { at: [0, 1.41, 0.105], size: [0.29, 0.25, 0.29], color: '#ffb52e', gloss: 1, glow: 0.25 }); put(chip(0.46, 0.58, 0.24, 0.05), { at: [0, 0.6, -0.33], color: trim, gloss: 0.4 });
  for (const x of [-1, 1]) { put(rope([[x * 0.13, 0.62, 0], [x * 0.15, 0.34, 0.03], [x * 0.16, 0.12, 0.02]], 0.12, 6, 8), { color: suit, gloss: 0.3 }); put(ball(2), { at: [x * 0.16, 0.09, 0.06], size: [0.14, 0.1, 0.19], color: trim, gloss: 0.4 }); }
  put(rope([[-0.24, 0.98, 0], [-0.44, 0.84, 0.06], [-0.5, 0.62, 0.12]], 0.085, 6, 7), { color: suit, gloss: 0.3 }); put(rope([[0.24, 0.98, 0], [0.5, 1.12, 0.04], [0.56, 1.42, 0.05]], 0.085, 6, 7), { color: suit, gloss: 0.3 }); for (const q of [[-0.5, 0.56, 0.13], [0.57, 1.52, 0.05]]) put(ball(2), { at: q, size: 0.105, color: trim, gloss: 0.4 }); put(chip(0.22, 0.13, 0.05, 0.02), { at: [0, 0.82, 0.22], color: '#37e6ff', glow: 1.2 });
};

// ---- The glowing forest ----
export const mushroom = (heap, p, s = 1, seed = 1, { cap = ['#6a26c9', '#ff62cf'], under = '#ffd9f5', spot = '#fff3b0', stem = '#e9d8ff', glow = 0.35, flat = 1 } = {}) => {
  const r = rng(seed * 19), a = r() * TAU, lean = 0.12 + r() * 0.16, tall = 1.15 + r() * 0.35, put = at(heap, p, a, s); put(rope([[0, -0.12, 0], [lean * 0.2, tall * 0.4, 0], [lean, tall, 0]], (t) => 0.2 - 0.075 * t, s > 1.2 ? 8 : 4, s > 1.2 ? 9 : 6), { paint: (v) => blend(dim(stem, 0.6), stem, v.y / tall), gloss: 0.25 });
  const top = [lean, tall - 0.06, 0], k = flat, round = s > 1.2 ? 26 : s > 0.6 ? 18 : 13; put(spun([[0.8, 0], [0.81, 0.07], [0.7, 0.3 * k], [0.45, 0.52 * k], [0.18, 0.62 * k], [0, 0.64 * k]], round), { at: top, turn: [0, 0, -lean * 0.6], paint: (v) => blend(cap[1], cap[0], ss(0.02, 0.55, v.y / k)), glow: (v) => glow * ss(0.35, 0, v.y), gloss: 0.6 });
  put(spun([[0.12, 0.1], [0.5, 0.03], [0.8, 0]], round), { at: top, turn: [0, 0, -lean * 0.6], paint: (v) => dim(under, 0.75 + 0.3 * abs(sin(Math.atan2(v.z, v.x) * 13))), glow: glow * 2.6, gloss: 0.1 });
  for (let i = 0; i < (s > 1.2 ? 10 : 6); i += 1) { const b = r() * TAU, q = 0.12 + r() * 0.52, h = k * 0.64 * sqrt(max(0, 1 - (q / 0.84) ** 2)) * 0.98; put(ball(s > 1.2 ? 1 : 0), { at: [top[0] + cos(b) * q, top[1] + h - 0.01, sin(b) * q], size: [0.05 + r() * 0.055, 0.03, 0.05 + r() * 0.055], color: spot, glow: 1.6, gloss: 0.3 }); }
};
export const fern = (heap, p, s = 1, seed = 1, colors = ['#0e6f7a', '#4ff0c0'], glow = 0.35) => { const r = rng(seed * 23), put = at(heap, p, r() * TAU, s); for (let i = 0; i < 5; i += 1) { const a = (i / 5) * TAU, h = 0.6 + r() * 0.35, curl = [[0, 0, 0], [0.18, h * 0.62, 0], [0.42, h, 0], [0.66, h * 0.86, 0], [0.66, h * 0.62, 0], [0.54, h * 0.62, 0]].map(([x, y]) => [cos(a) * x, y, sin(a) * x]); put(rope(curl, (t) => 0.05 * (1 - t * 0.55), 9, 4), { paint: (v) => blend(colors[0], colors[1], v.y * 1.2), glow: (v) => glow * v.y * 1.4, gloss: 0.4 }); } };
export const lantern = (heap, p, s = 1, seed = 1, color = '#8fffd9') => { const r = rng(seed * 41), put = at(heap, p, r() * TAU, s), h = 1.5 + r() * 0.7; put(rope([[0, 0, 0], [0.1, h * 0.7, 0], [0.42, h, 0], [0.66, h * 0.82, 0]], (t) => 0.055 * (1 - t * 0.6), 8, 5), { paint: (v) => blend('#1c4a6e', '#3fc5b0', v.y / h) }); put(ball(2), { at: [0.66, h * 0.82 - 0.17, 0], size: [0.15, 0.2, 0.15], color, glow: 3.2, gloss: 0.4 }); put(spun([[0.11, 0], [0.05, 0.1], [0, 0.12]], 8), { at: [0.66, h * 0.82 - 0.04, 0], color: '#1c4a6e' }); };

// ---- The palace at the core ----
export const gate = (heap, p, turn, s = 1, r = 1.2, metal = '#5a5fc8', light = '#a066ff', trim = GOLD) => {
  const put = at(heap, p, turn, s), y = r + 0.24; put(chip(1.9, 0.14, 1.0, 0.04), { color: trim, gloss: 0.8 }); put(chip(1.6, 0.2, 0.84, 0.05), { at: [0, 0.12, 0], color: metal, gloss: 0.6 });
  const ring = (R, k, deep) => { const dots = [[-k, -deep], [k * 0.6, -deep], [k, -deep * 0.4], [k, deep * 0.4], [k * 0.6, deep], [-k, deep]]; return new THREE.LatheGeometry([...dots, dots[0]].map(([a, b]) => new THREE.Vector2(R + a, b)), s > 1.5 ? 44 : 30).rotateX(PI / 2); }, hoop = (R, k) => new THREE.TorusGeometry(R, k, 4, s > 1.5 ? 44 : 32);
  put(ring(r, 0.15, 0.17), { at: [0, y, 0], color: metal, gloss: 0.85 }); put(hoop(r + 0.17, 0.05), { at: [0, y, 0], color: trim, gloss: 0.95 }); for (const z of [-0.19, 0.19]) { put(hoop(r - 0.02, 0.03), { at: [0, y, z], color: light, glow: 3, gloss: 0.4 }); put(hoop(r - 0.17, 0.038), { at: [0, y, z * 0.9], color: trim, gloss: 0.95 }); }
  for (let i = 0; i < 9; i += 1) { const a = PI / 2 + (i / 9) * TAU; if (sin(a) < -0.93) continue; const o = { at: [cos(a) * (r + 0.1), y + sin(a) * (r + 0.1), 0], turn: [0, 0, a - PI / 2] }; put(bend(chip(0.3, 0.26, 0.46, 0.04), (v) => { v.x *= 0.62 + v.y * 1.5; }), { ...o, color: trim, gloss: 0.9 }); for (const z of [-0.24, 0.24]) put(new THREE.OctahedronGeometry(0.1, 0).translate(0, 0.13, z), { ...o, facet: true, color: light, glow: 2.1, gloss: 0.9 }); }
};
export const marble = '#f6efff';
export const pillar = (heap, p, s = 1, tall = 3.2, top = true) => { const put = at(heap, p, 0, s); put(spun([[0.46, 0], [0.5, 0.06], [0.5, 0.2], [0.36, 0.3], [0.3, 0.42]], 14), { color: GOLD, gloss: 0.9 }); put(bend(tube(0.27, 0.23, tall, 12, true), (v) => { const a = Math.atan2(v.z, v.x), k = 1 - 0.07 * abs(sin(a * 6)); v.x *= k; v.z *= k; }), { at: [0, 0.4, 0], paint: (v) => dim(marble, 0.86 + 0.14 * (v.y / tall)), gloss: 0.5 }); put(spun([[0.23, 0], [0.42, 0.18], [0.44, 0.28], [0.3, 0.3], [0, 0.32]], 14), { at: [0, tall + 0.36, 0], color: GOLD, gloss: 0.9 }); if (top) { put(ball(2), { at: [0, tall + 1.0, 0], size: 0.27, color: '#ffe9a8', glow: 3, gloss: 0.5 }); put(new THREE.TorusGeometry(0.4, 0.035, 4, 22).rotateX(1.2), { at: [0, tall + 1.0, 0], color: GOLD, gloss: 0.95 }); } };
export const cup = (heap, p, s = 1) => { const put = at(heap, p, 0, s); put(spun([[0, 0], [0.42, 0], [0.44, 0.1], [0.3, 0.17], [0.12, 0.28], [0.1, 0.5], [0.16, 0.58], [0.46, 0.78], [0.62, 1.12], [0.66, 1.5], [0.7, 1.56], [0.64, 1.58], [0.58, 1.5], [0.5, 1.16], [0, 0.86]], 32), { color: '#ffc21f', gloss: 1, glow: 0.18 }); for (const x of [-1, 1]) put(rope([[x * 0.56, 0.95, 0], [x * 0.88, 1.0, 0], [x * 0.96, 1.26, 0], [x * 0.66, 1.42, 0]], 0.055, 12, 7), { color: '#ffc21f', gloss: 1, glow: 0.18 }); put(starShape(0.24, 0.08, 0.03), { at: [0, 1.2, 0.62], turn: [-0.18, 0, 0], color: '#ffffff', glow: 1, gloss: 0.8 }); };
export { plate, stick, extrude, lamp, crystal };
