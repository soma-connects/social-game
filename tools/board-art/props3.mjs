// What stands beside the special spaces, so that everybody sees from far away what is waiting there.
import { TAU, THREE, bend, blend, cells, chip, dim, noise, rng, rope, spun, ss, tube } from './kit.mjs';
import { at, ball, crystals, rock, tree, tuft } from './props.mjs';
import { CREAM, GOLD, crate, gate, micStand, plate, starShape, stick } from './props2.mjs';

const { PI, sin, cos, max, abs, hypot } = Math;
/** Things the game itself draws, because they move or let light through. */
const live = (heap, kind, p, more = {}) => (heap.extras ??= []).push({ kind, at: p.map((v) => +v.toFixed(3)), ...more });
export { live };

export const portal = (heap, p, turn, s = 1, metal = '#5a5fc8', light = '#b57bff') => { gate(heap, p, turn, s, 1.2, metal, light); live(heap, 'portal', [p[0], p[1] + 1.44 * s, p[2]], { turn, r: 1.05 * s }); };
/** A generator that keeps a bubble of light up. */
export const shield = (heap, p, s = 1) => {
  const put = at(heap, p, 0.4, s); put(plate(0.98, 0.2, 8, 0.05), { facet: true, color: '#e9edff', gloss: 0.6 }); put(plate(0.74, 0.16, 8, 0.04), { at: [0, 0.2, 0], facet: true, color: '#3a4fc0', gloss: 0.6 });
  for (let i = 0; i < 4; i += 1) { const a = (i / 4) * TAU; put(rope([[cos(a) * 0.72, 0.2, sin(a) * 0.72], [cos(a) * 0.86, 0.75, sin(a) * 0.86], [cos(a) * 0.55, 1.25, sin(a) * 0.55]], (t) => 0.1 - 0.05 * t, 8, 7), { color: '#e9edff', gloss: 0.7 }); put(ball(1), { at: [cos(a) * 0.53, 1.29, sin(a) * 0.53], size: 0.1, color: '#2fdcff', glow: 3 }); }
  put(ball(3), { at: [0, 0.98, 0], size: 0.34, color: '#52e6ff', glow: 2.6, gloss: 0.8 }); put(new THREE.TorusGeometry(0.46, 0.035, 6, 30).rotateX(1.1), { at: [0, 0.98, 0], color: GOLD, gloss: 0.95 }); live(heap, 'bubble', [p[0], p[1] + 0.95 * s, p[2]], { r: 1.35 * s });
};
/** A mine: a dark ball full of spikes with a red eye. */
export const mine = (heap, p, s = 1, seed = 1) => {
  const put = at(heap, [p[0], p[1] + 0.95 * s, p[2]], seed * 1.3, s, [0.3 * sin(seed), 0.25]); put(ball(5), { size: 0.5, paint: (v) => (abs(v.y) < 0.13 ? '#ff3f58' : '#2b2546'), glow: (v) => (abs(v.y) < 0.1 ? 1.6 : 0), gloss: 0.8 });
  const g = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set(), up = new THREE.Vector3(0, 1, 0); for (let i = 0; i < g.count; i += 1) { const v = new THREE.Vector3().fromBufferAttribute(g, i), k = v.toArray().map((q) => q.toFixed(2)).join(); if (seen.has(k)) continue; seen.add(k); const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, v), 'YXZ'); put(spun([[0.15, 0], [0.13, 0.1], [0.07, 0.14], [0, 0.42]], 8), { at: v.multiplyScalar(0.46).toArray(), turn: [e.x, e.y, e.z], paint: (q) => (q.y > 0.16 ? '#ffd9c9' : '#5a4d8f'), gloss: 0.8 }); }
  live(heap, 'hover', [p[0], p[1] + 0.95 * s, p[2]], { r: 0.5 * s, c: '#ff3f58' });
};
/** A burning rock that has just come down, in the hole it made. */
export const meteor = (heap, p, s = 1, seed = 1, colors = ['#7a5a63', '#33222f'], fire = '#ff7a1f') => {
  const put = at(heap, p, seed, s, [0.2, -0.3]); put(bend(new THREE.TorusGeometry(1.02, 0.27, 7, 26).rotateX(PI / 2), (v) => { v.multiplyScalar(1 + 0.16 * noise(v.x * 2.2 + seed, v.y * 3, v.z * 2.2)); v.y *= 0.8; }), { turn: [-0.2, 0, 0.3], paint: (v) => dim(colors[1], 1.1 + 0.8 * noise(v.x * 3, v.y * 3, v.z * 3)) });
  put(bend(new THREE.IcosahedronGeometry(1, 7), (v) => { const c = cells(v.x * 1.5 + seed * 3, v.y * 1.5, v.z * 1.5); v.multiplyScalar(0.78 + 0.24 * ss(0, 0.35, c.d2 - c.d1) + 0.1 * noise(v.x * 2, v.y * 2, v.z * 2)); }), { at: [0, 0.62, 0], size: 0.86, paint: (v) => { const c = cells(v.x * 1.7 + seed * 3, v.y * 1.7, v.z * 1.7), k = ss(0.14, 0.02, c.d2 - c.d1); return blend(dim(colors[0], 0.7 + 0.5 * c.id), fire, k); }, glow: (v) => { const c = cells(v.x * 1.7 + seed * 3, v.y * 1.7, v.z * 1.7); return 2.6 * ss(0.14, 0.02, c.d2 - c.d1); }, gloss: 0.3 });
  live(heap, 'embers', [p[0], p[1] + 0.9 * s, p[2]], { r: 1.0 * s, c: fire });
};
/** A supply crate still hanging on its parachute. */
export const drop = (heap, p, s = 1, colors = ['#3fe08a', CREAM], open) => {
  const put = at(heap, p, 0.35, s), high = 2.35; crate(heap, [p[0], p[1], p[2]], 0.35, 1.05 * s, '#25a86b');
  const n = 12, r = 1.05; put(bend(new THREE.SphereGeometry(r, n * 2, 7, 0, TAU, 0, PI * 0.46), (v) => { const a = Math.atan2(v.z, v.x), k = 1 - 0.05 * abs(cos(a * n * 0.5)); v.x *= k; v.z *= k; v.y *= 0.72; }), { at: [0, high, 0], paint: (v) => colors[Math.floor(((Math.atan2(v.z, v.x) + PI) / TAU) * n + 0.01) % 2], gloss: 0.25 });
  put(bend(new THREE.SphereGeometry(r * 0.97, n * 2, 5, 0, TAU, 0, PI * 0.46), (v) => { v.y *= 0.72; }).scale(1, 1, 1).rotateX(0), { at: [0, high - 0.01, 0], size: [-1, 1, 1], color: dim(colors[0], 0.5) }); for (let i = 0; i < 6; i += 1) { const a = (i / 6) * TAU; stick(put, [cos(a) * 0.36, 0.98, sin(a) * 0.36], [cos(a) * r * 0.98, high + 0.1, sin(a) * r * 0.98], 0.013, { color: CREAM, n: 4 }); }
};
/** Two desks that face each other, like on a quiz show: red against blue. */
export const lectern = (heap, p, turn, s = 1, color = '#ff4560') => {
  const put = at(heap, p, turn, s), front = (w, d, h, b = 0.03) => { const q = new THREE.Shape(); q.moveTo(-w, d * 0.55); q.lineTo(-w, 0); q.quadraticCurveTo(-w * 0.92, -d, 0, -d); q.quadraticCurveTo(w * 0.92, -d, w, 0); q.lineTo(w, d * 0.55); q.closePath(); return new THREE.ExtrudeGeometry(q, { depth: h, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1, curveSegments: 6 }).rotateX(-PI / 2).translate(0, b, 0); };
  put(plate(0.86, 0.14, 26, 0.04), { color: '#2b2f74', gloss: 0.6 }); put(new THREE.TorusGeometry(0.84, 0.035, 4, 30).rotateX(PI / 2), { at: [0, 0.13, 0], color, glow: 2.6 });
  put(front(0.5, 0.44, 0.94), { at: [0, 0.14, 0], color, gloss: 0.7 }); for (const y of [0.16, 0.98]) put(front(0.53, 0.47, 0.03, 0.025), { at: [0, y, 0], color: GOLD, gloss: 0.95 }); put(front(0.62, 0.56, 0.05, 0.03), { at: [0, 1.08, 0.02], turn: [0.16, 0, 0], color: CREAM, gloss: 0.6 }); put(front(0.5, 0.42, 0.01, 0.01), { at: [0, 1.19, 0.03], turn: [0.16, 0, 0], color: '#2b2f74', gloss: 0.7 });
  put(starShape(0.25, 0.07, 0.025), { at: [0, 0.62, 0.46], color: '#fff6d8', gloss: 0.8, glow: 0.7 }); for (const x of [-1, 1]) for (const y of [0.34, 0.62, 0.9]) put(ball(0), { at: [x * 0.38, y, 0.34], size: 0.055, color: '#fff1c4', glow: 2.8 });
  put(rope([[0.0, 1.2, 0.0], [0.02, 1.46, 0.0], [0.0, 1.6, -0.14]], 0.022, 6, 5), { color: '#dfe3ff', gloss: 0.8 }); put(ball(2), { at: [0, 1.63, -0.18], size: [0.085, 0.085, 0.12], color: '#2b2546', gloss: 0.7 }); put(new THREE.TorusGeometry(0.085, 0.018, 5, 16), { at: [0, 1.62, -0.13], color: GOLD, gloss: 0.9 });
  for (const x of [-0.78, 0.78]) { stick(put, [x, 0.1, -0.24], [x, 2.05, -0.24], 0.035, { color: GOLD, gloss: 0.9 }); put(ball(1), { at: [x, 2.08, -0.24], size: 0.075, color: '#fff1c4', glow: 2 }); const f = new THREE.PlaneGeometry(0.42, 0.95, 2, 5).translate(0, 1.5, 0), wave = (v) => { v.z += 0.045 * sin(v.y * 6 + v.x * 3); if (v.y < 1.1) v.y += 0.42 * (0.21 - abs(v.x)) - 0.06; }; for (const [k, t] of [[f, 0], [f.clone(), PI]]) put(bend(k, wave), { at: [x - Math.sign(x) * 0.24, 0, -0.24], turn: [0, t, 0], color, gloss: 0.25 }); }
};
/** A dare: a big microphone in front of a ring of coloured light. */
export const dareSpot = (heap, p, turn, s = 1, inks = ['#ff4fb0', '#37e6ff']) => { const put = at(heap, p, turn, s); put(plate(1.15, 0.2, 32, 0.05), { color: '#3a1d6e', gloss: 0.6 }); put(new THREE.TorusGeometry(1.13, 0.04, 6, 40).rotateX(PI / 2), { at: [0, 0.18, 0], color: inks[0], glow: 3 }); for (let i = 0; i < 7; i += 1) { const a = PI * (0.12 + (0.76 * i) / 6), h = 0.5 + 0.75 * sin(a); put(chip(0.2, h, 0.12, 0.04), { at: [cos(a) * 0.98, 0.18, -sin(a) * 0.98], turn: [0, a - PI / 2, 0], color: blend(inks[0], inks[1], i / 6), glow: 1.5, gloss: 0.5 }); } micStand(heap, [p[0], p[1] + 0.18 * s, p[2]], 0.98 * s, inks[0]); };
export const discoBall = (heap, p, s = 1) => { const put = at(heap, p, 0, s); stick(put, [0, -0.1, 0], [0, 2.1, 0], 0.05, { color: CREAM, gloss: 0.6 }); put(plate(0.4, 0.12, 20, 0.03), { color: GOLD, gloss: 0.9 }); put(ball(4).toNonIndexed(), { at: [0, 2.6, 0], size: 0.62, facet: true, paint: (v, w, n) => { const k = noise(v.x * 9, v.y * 9, v.z * 9); return k > 0.16 ? '#ff8ad8' : k < -0.16 ? '#7fe8ff' : '#eef0ff'; }, gloss: 1, glow: 0.35 }); live(heap, 'glint', [p[0], p[1] + 2.6 * s, p[2]], { r: 1.6 * s, c: '#ffd9f5' }); };

/** Small loose pieces of land that float around the big ones. */
export const islet = (heap, p, s = 1, seed = 1, kind = 'green') => {
  const looks = { green: ['#5fbf45', '#a5683a', '#4b2f58'], ice: ['#f2faff', '#8fc4f2', '#4a5fb8'], ember: ['#4a3444', '#3a2433', '#241628'], sand: ['#ffd07a', '#c98544', '#6b3f4e'], moon: ['#cfcbe6', '#8a86ad', '#4a466e'], fungus: ['#1fa08c', '#3a3a7a', '#241a52'], marble: ['#fbf4ff', '#cdbcf0', '#6a55b0'] }[kind], r = rng(seed * 91);
  const g = bend(new THREE.IcosahedronGeometry(1, 4), (v) => { const k = 1 + 0.26 * noise(v.x * 1.7 + seed * 3, v.y * 1.4, v.z * 1.7), c = cells(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6); v.x *= k; v.z *= k; if (v.y > 0) v.y *= 0.16; else { const q = max(0, 1 - hypot(v.x, v.z) * 0.72); v.y = v.y * (0.45 + 1.15 * q) * k; v.x *= 1 - 0.1 * (1 - c.d1); v.z *= 1 - 0.1 * (1 - c.d1); } });
  at(heap, p, seed * 1.7, s)(g, { paint: (v, w, n) => (n.y > 0.45 ? dim(looks[0], 0.9 + 0.3 * noise(v.x * 4, 0, v.z * 4)) : dim(blend(looks[1], looks[2], -v.y * 0.9), 0.8 + 0.5 * cells(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6).id)), gloss: 0.12 });
  const top = [p[0], p[1] + 0.12 * s, p[2]]; if (kind === 'green') { tree(heap, top, s * 0.62, seed); tuft(heap, [top[0] + 0.5 * s, top[1], top[2] + 0.3 * s], s, seed); } else if (kind === 'marble' || kind === 'ice' || kind === 'fungus') crystals(heap, top, s * 0.75, seed, kind === 'ice' ? ['#3f8fe0', '#d9f6ff'] : kind === 'marble' ? ['#a066ff', '#ffe2ff'] : ['#0f7f8f', '#7dffe0'], 0.5, 3); else rock(heap, [top[0] + 0.2 * s * r(), top[1], top[2]], s * 0.42, seed, [looks[0], looks[1]]);
};
