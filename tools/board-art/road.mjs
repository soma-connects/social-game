// The road: one solid shape. Its edge is found as a line on a map, so the kerb flows round every special space and every fork without a seam.
import { TAU, THREE, blend, chip, clamp, ink, mix, smin, spun, ss } from './kit.mjs';
import { CURVES, GRAPH, SPOT, FINISH, plazaOf } from './layout.mjs';
import { TRACK, nearRoad, special } from './land.mjs';

const { PI, sin, cos, min, max, abs, hypot, floor, round, atan2 } = Math;
export const WIDE = 1.2;
export const HUE = { normal: '#ffe2a8', buff: '#a066ff', mystery: '#2fdcff', debuff: '#ff7a3c', trap: '#ff3f58', bonus: '#3fe08a', dare: '#ff4fb0', duel: '#ffb52e', start: '#ffc93c', finish: '#ffd84a' };
export const hueOf = (id) => HUE[id === 0 ? 'start' : id === FINISH ? 'finish' : GRAPH[id].type] ?? HUE.normal;
export const LOOKS = { candy: { bed: '#1d2160', bed2: '#2c3184', curb: '#ffeccb', side: '#ffa92a', deep: '#e0702a', under: '#3a2a8c', under2: '#1f1a5c', neon: ['#19d8ff', '#ff48c4'], glow: 2.4 } };

// ---- How far the edge of the road is, everywhere ----
const LINES = CURVES.map(({ curve, long }) => { const n = Math.ceil(long * 3); return Array.from({ length: n + 1 }, (_, i) => { const p = curve.getPointAt(i / n); return [p.x, p.z]; }); });
const BOX = 2.5, grid = new Map();
LINES.forEach((line, r) => line.slice(1).forEach(([bx, bz], i) => { const [ax, az] = line[i]; for (let u = floor((min(ax, bx) - 4) / BOX); u <= floor((max(ax, bx) + 4) / BOX); u += 1) for (let v = floor((min(az, bz) - 4) / BOX); v <= floor((max(az, bz) + 4) / BOX); v += 1) { const k = `${u},${v}`; let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push([r, ax, az, bx, bz]); } }));
const ROUND = Object.keys(SPOT).map(Number).filter(special).map((id) => [SPOT[id][0], SPOT[id][2], plazaOf(id)]);
/** Below zero on the road. */
export const field = (x, z) => {
  const own = []; for (const [r, ax, az, bx, bz] of grid.get(`${floor(x / BOX)},${floor(z / BOX)}`) ?? []) { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = hypot(ax + dx * t - x, az + dz * t - z) - WIDE; if (d < (own[r] ?? 9)) own[r] = d; }
  let d = 9; for (const v of own) if (v !== undefined) d = d > 8 ? v : smin(d, v, 0.55); for (const [a, b, r] of ROUND) { const q = hypot(a - x, b - z) - r; if (q < 4) d = d > 8 ? q : smin(d, q, 0.8); } return d;
};
const lean = (x, z) => { const e = 0.02, a = field(x + e, z) - field(x - e, z), b = field(x, z + e) - field(x, z - e), l = hypot(a, b) || 1; return [a / l, b / l]; };

/** The edge as closed lines, each a row of places at sensible distances: close together in tight bends, further apart on the straight. */
const outline = () => {
  const x0 = -18, z0 = -30, cell = 0.2, nx = 180, nz = 280, F = new Float32Array((nx + 1) * (nz + 1)); for (let j = 0; j <= nz; j += 1) for (let i = 0; i <= nx; i += 1) F[j * (nx + 1) + i] = field(x0 + i * cell, z0 + j * cell);
  const next = new Map(), spot = new Map(), cut = (i, j, across) => { const k = `${i},${j},${across}`; if (!spot.has(k)) { const a = F[j * (nx + 1) + i], b = across ? F[j * (nx + 1) + i + 1] : F[(j + 1) * (nx + 1) + i], t = a / (a - b); let x = x0 + (i + (across ? t : 0)) * cell, z = z0 + (j + (across ? 0 : t)) * cell; for (let n = 0; n < 3; n += 1) { const d = field(x, z), g = lean(x, z); x -= g[0] * d; z -= g[1] * d; } spot.set(k, [x, z]); } return k; };
  for (let j = 0; j < nz; j += 1) for (let i = 0; i < nx; i += 1) {
    const a = F[j * (nx + 1) + i] < 0, b = F[j * (nx + 1) + i + 1] < 0, c = F[(j + 1) * (nx + 1) + i + 1] < 0, d = F[(j + 1) * (nx + 1) + i] < 0, S = () => cut(i, j, true), E = () => cut(i + 1, j, false), N = () => cut(i, j + 1, true), W = () => cut(i, j, false), go = (p, q) => next.set(p, q);
    const m = a | (b << 1) | (c << 2) | (d << 3); if (!m || m === 15) continue;
    ({ 1: () => go(W(), S()), 2: () => go(S(), E()), 3: () => go(W(), E()), 4: () => go(E(), N()), 5: () => { go(W(), S()); go(E(), N()); }, 6: () => go(S(), N()), 7: () => go(W(), N()), 8: () => go(N(), W()), 9: () => go(N(), S()), 10: () => { go(S(), E()); go(N(), W()); }, 11: () => go(N(), E()), 12: () => go(E(), W()), 13: () => go(E(), S()), 14: () => go(S(), W()) })[m]();
  }
  const loops = []; while (next.size) { let k = next.keys().next().value; const line = []; while (next.has(k)) { line.push(spot.get(k)); const q = next.get(k); next.delete(k); k = q; } if (line.length > 20) loops.push(line); }
  return loops.map((line) => {
    // Walk along it and set a mark whenever it has turned or gone far enough.
    const n = line.length, out = []; let far = 0, turn = 0, was = null;
    for (let i = 0; i < n; i += 1) { const a = line[i], b = line[(i + 1) % n], c = line[(i + 3) % n], way = atan2(c[1] - a[1], c[0] - a[0]); if (was !== null) { let t = way - was; if (t > PI) t -= TAU; if (t < -PI) t += TAU; turn += abs(t); } was = way; if (!out.length || far > 1.15 || turn > 0.17) { out.push(a); far = 0; turn = 0; } far += hypot(b[0] - a[0], b[1] - a[1]); }
    return out;
  });
};

/** The kerb from outside to inside: how far in, how high, which way it faces there. */
const BANDS = [
  ['under2', [0.9, -0.74, 0, -1], [0.34, -0.72, 0.1, -1]], ['under', [0.34, -0.72, 0.3, -1], [0.03, -0.46, 1, -0.6]], ['deep', [0.03, -0.46, 1, -0.5], [-0.02, -0.34, 1, 0]],
  ['side', [-0.02, -0.34, 1, 0], [-0.02, -0.12, 1, 0.1]], ['curb', [-0.02, -0.12, 1, 0.15], [0.05, -0.045, 0.35, 1]], ['curb', [0.05, -0.045, 0.2, 1], [0.19, -0.045, -0.1, 1]],
  ['neon', [0.19, -0.045, -0.4, 1], [0.27, -0.185, -1, 0.3]], ['bed', [0.27, -0.185, 0, 1], [0.8, -0.195, 0, 1]],
];

/** Builds it all. `over(x, z)` is above zero where there is a world below. Returns the places for the lights along the edge. */
export const roads = (heap, look = LOOKS.candy, over = () => -1) => {
  const push = (p, n, c, gloss, glow) => { heap.p.push(...p); const l = hypot(...n) || 1; heap.n.push(n[0] / l, n[1] / l, n[2] / l); heap.c.push(...ink(c)); heap.gloss.push(gloss); heap.glow.push(glow); heap.ground.push(0); heap.part.push(heap.now); heap.ghost.push(0); };
  const high = (x, z) => nearRoad(x, z, TRACK).y, loops = outline(), lights = [], far0 = CURVES.map((_, i) => { let s = 0; for (let k = CURVES[i].nodes[0]; k !== 0; ) { const c = CURVES.filter((q) => q.nodes.at(-1) === k).sort((a, b) => a.long - b.long)[0]; s += c.long; k = c.nodes[0]; } return s; }), along = (x, z) => { let d = 9, s = 0; for (const p of TRACK) { const q = hypot(p.x - x, p.z - z); if (q < d) { d = q; s = p.s + far0[p.road]; } } return s; };
  const neon = (x, z) => blend(look.neon[0], look.neon[1], ss(-0.5, 0.5, sin(x * 0.31 + z * 0.23)));
  for (const line of loops) {
    const n = line.length, rows = line.map(([x, z]) => { const g = lean(x, z); return { x, z, gx: g[0], gz: g[1], y: high(x, z) }; });
    for (const [what, a, b] of BANDS) {
      const base = heap.size;
      for (const r of rows) for (const [inset, up, nx, ny] of [a, b]) push([r.x - r.gx * inset, r.y + up, r.z - r.gz * inset], [r.gx * nx, ny, r.gz * nx], what === 'neon' ? neon(r.x, r.z) : what === 'bed' ? look.bed : look[what], what === 'bed' ? 0.6 : 0.62, what === 'neon' ? look.glow : 0);
      for (let i = 0; i < n; i += 1) { const p = base + i * 2, q = base + ((i + 1) % n) * 2; heap.i.push(p, q, p + 1, p + 1, q, q + 1); }
    }
    // Bulbs along the side, like a fairground.
    let far = 0.4; for (let i = 0; i < n; i += 1) { const a = rows[i], b = rows[(i + 1) % n], l = hypot(b.x - a.x, b.z - a.z); while (far < l) { const t = far / l; lights.push([mix(a.x, b.x, t) + mix(a.gx, b.gx, t) * 0.03, mix(a.y, b.y, t) - 0.225, mix(a.z, b.z, t) + mix(a.gz, b.gz, t) * 0.03, along(mix(a.x, b.x, t), mix(a.z, b.z, t))]); far += 0.84; } far -= l; }
  }
  // The floor between the kerbs, and what is under it.
  CURVES.forEach(({ curve, long }) => {
    const n = round(long * 1.25), base = heap.size, mark = [[-1, -0.2, 1], [0, -0.2, 1], [1, -0.2, 1], [-1, -0.735, -1], [1, -0.735, -1]];
    for (let i = 0; i <= n; i += 1) { const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n), l = hypot(t.x, t.z) || 1, x = -t.z / l, z = t.x / l; for (const [side, up, ny] of mark) push([p.x + x * side * (WIDE - 0.55), p.y + up, p.z + z * side * (WIDE - 0.55)], [0, ny, 0], ny > 0 ? blend(look.bed, look.bed2, side ? 0 : 1) : look.under2, 0.6, 0); }
    for (let i = 0; i < n; i += 1) { const a = base + i * 5, b = a + 5; heap.i.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1, a + 3, b + 3, a + 4, a + 4, b + 3, b + 4); }
    // Ribs and small engines hold up every bridge.
    const step = 1.05, m = floor(long / step);
    for (let i = 1; i < m; i += 1) {
      const p = curve.getPointAt((i * step) / long), t = curve.getTangentAt((i * step) / long), turn = atan2(t.x, t.z); if (over(p.x, p.z) > -0.7 || ROUND.some(([a, b, r]) => hypot(a - p.x, b - p.z) < r + 0.1)) continue;
      heap.add(new THREE.BoxGeometry(2.06, 0.12, 0.2), { at: [p.x, p.y - 0.76, p.z], turn: [-Math.asin(t.y), turn, 0], color: look.side, gloss: 0.6 });
      if (i % 3) continue; const o = { at: [p.x, p.y - 0.86, p.z], gloss: 0.7 };
      heap.add(spun([[0.2, -0.5], [0.33, -0.46], [0.42, -0.2], [0.34, 0.02]], 10), { ...o, paint: (v) => (v.y < -0.4 ? look.side : v.y < -0.1 ? '#e9e4ff' : '#8f86d8') }); heap.add(spun([[0, -0.42], [0.2, -0.5]], 10), { ...o, color: '#4fe6ff', glow: 3.4 });
    }
  });
  // A round floor under every special space, with a ring of light in its own colour.
  for (const id of Object.keys(SPOT).map(Number).filter(special)) {
    const r = plazaOf(id), [x, y, z] = SPOT[id], at = [x, y, z], hue = hueOf(id), big = r > 2, dots = big ? [[r - 0.5, -0.193], [r - 0.78, -0.19], [1.42, -0.19], [1.3, -0.19], [0.7, -0.19], [0, -0.19]] : [[r - 0.4, -0.193], [1.22, -0.19], [0.7, -0.19], [0, -0.19]];
    heap.add(spun(dots, big ? 36 : 24), { at, paint: (v) => { const q = hypot(v.x, v.z); return big && q > 1.35 ? blend(look.bed2, hue, 0.12) : look.bed; }, gloss: 0.6 });
    heap.add(spun([[1.3, -0.19], [1.29, -0.14], [1.2, -0.14], [1.18, -0.19]], 30), { at, color: hue, glow: 1.9, gloss: 0.4 });
    if (big) { heap.add(spun([[r - 0.62, -0.19], [r - 0.63, -0.15], [r - 0.72, -0.15], [r - 0.74, -0.19]], 36), { at, color: '#ffeccb', gloss: 0.6 }); for (let i = 0; i < 24; i += 1) { const a = (i / 24) * TAU; heap.add(chip(0.12, 0.05, 0.3, 0.015), { at: [x + sin(a) * 1.63, y - 0.19, z + cos(a) * 1.63], turn: [0, a, 0], color: i % 2 ? look.side : '#ffeccb', gloss: 0.6 }); } }
    heap.add(spun([[0, -0.76], [r - 0.5, -0.735]], 18), { at, color: look.under2, gloss: 0.4 });
    if (over(x, z) < -0.4) { heap.add(spun([[0.34, -1.5], [0.6, -1.42], [0.74, -1.05], [0.66, -0.78]], 14), { at, paint: (v) => (v.y < -1.3 ? look.side : v.y < -1 ? '#e9e4ff' : '#8f86d8'), gloss: 0.7 }); heap.add(spun([[0, -1.38], [0.34, -1.5]], 14), { at, color: '#4fe6ff', glow: 3.4 }); }
  }
  console.log('road:', loops.length, 'edges,', loops.reduce((s, l) => s + l.length, 0), 'places along them,', lights.length, 'bulbs');
  return lights;
};
