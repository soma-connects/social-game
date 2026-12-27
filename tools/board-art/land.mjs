// Floating land and the road that runs over it.
import { blend, carve, cells, clamp, dim, fbm, noise, spun, ss, smax, smin } from './kit.mjs';
import { CURVES, GRAPH, SPOT } from './layout.mjs';

const { min, max, hypot } = Math;
export const special = (id) => GRAPH[id].type !== 'empty';

/** Points every quarter step along every road, to ask how far away it is. */
export const TRACK = CURVES.flatMap(({ curve, long }, road) => { const n = Math.ceil(long * 4); return Array.from({ length: n + 1 }, (_, i) => { const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n), l = hypot(t.x, t.z) || 1; return { x: p.x, y: p.y, z: p.z, tx: t.x / l, tz: t.z / l, road, s: (i / n) * long, long }; }); });
const PLAZA = Object.keys(SPOT).map(Number).filter(special).map((id) => [SPOT[id][0], SPOT[id][2]]);

/** How far the nearest road is from here, and how high the ground should be to meet it. */
export const nearRoad = (x, z, track) => {
  let d = 99, sum = 0, w = 0;
  for (const p of track) { const q = hypot(p.x - x, p.z - z); if (q < d) d = q; const k = 1 / (q * q + 0.35) ** 2; sum += p.y * k; w += k; }
  for (const [a, b] of PLAZA) d = min(d, hypot(a - x, b - z) - 0.62);
  return { d: max(0, d), y: sum / w };
};

/**
 * One floating world. `discs` say where there is ground; `shape` raises hills; `ground` and `cliff` say what colour things are.
 * Adds it to the heap and returns what the shadow picture needs.
 */
export const world = async (heap, spec) => {
  const { discs, seed = 1, deep = 1, soft = 1.7, wobble = 1, cell = 0.23, lip = 0.3, blocky = 1 } = spec;
  const x0 = min(...discs.map(([x, , r]) => x - r)) - 1, x1 = max(...discs.map(([x, , r]) => x + r)) + 1, z0 = min(...discs.map(([, z, r]) => z - r)) - 1, z1 = max(...discs.map(([, z, r]) => z + r)) + 1;
  const track = TRACK.filter((p) => p.x > x0 - 3 && p.x < x1 + 3 && p.z > z0 - 3 && p.z < z1 + 3 && discs.some(([x, z, r]) => hypot(p.x - x, p.z - z) < r + 2.5));
  const foot = (x, z) => { let d = 9; for (const [a, b, r] of discs) d = smin(d, hypot(x - a, z - b) - r, soft); return d + wobble * (0.42 * noise(x * 0.42, z * 0.42, seed * 7.7) + 0.2 * noise(x * 1.15, z * 1.15, seed * 3.1)); };
  /** Everything about a place that does not depend on height. */
  const place = (x, z) => { const inside = -foot(x, z), road = nearRoad(x, z, track), clear = ss(1.35, 2.9, road.d); return { inside, dr: road.d, clear, y: road.y - 0.3 + (spec.shape ? spec.shape(x, z, { dr: road.d, inside, clear }) * clear : 0) }; };
  const rocky = (x, y, z) => { const c = cells(x * 0.78 + seed, y * 0.95, z * 0.78); return { groove: 1 - clamp((c.d2 - c.d1) * 2.3), id: c.id }; };
  const solid = (x, z) => {
    const q = place(x, z); if (q.inside < -1.1) return null;
    const fat = 1.25 * (1 + 0.42 * noise(x * 0.33, z * 0.33, seed * 5.3)) * deep;
    return (y) => {
      const dep = q.y - y; if (dep < -1.2) return -dep; if (dep > 11) return 9;
      let inside = q.inside; if (dep > 0.1) { const under = ss(lip * 0.75, lip * 1.55, dep); inside -= under * 0.32; if (under > 0 && inside < 5) inside -= under * blocky * (rocky(x, y, z).groove * 0.3 + 0.28 * fbm(x * 0.9, y * 0.9, z * 0.9 + seed, 3)); }
      const d = inside < 0 ? inside * 2.2 : 0.42 + fat * inside ** 1.06;
      return smax(-dep, dep - d, 0.24) * 0.8;
    };
  };
  /** Where a shining crack runs through the rock below. */
  const vein = (v, r, dep) => ss(0.45, 0.95, r.groove) * ss(-0.12, 0.3, noise(v.x * 0.55 + seed, v.y * 0.55, v.z * 0.55)) * ss(0.2, 0.9, dep);
  const top = max(...track.map((p) => p.y)) + (spec.tall ?? 2.6), low = min(...track.map((p) => p.y)) - (spec.under ?? 8) * deep;
  const g = await carve(solid, [x0, low, z0, x1, top, z1], cell, spec.keep ?? 0.34, spec.fault ?? 0.035), P = g.attributes.position, from = heap.size;
  heap.add(g, {
    paint: (v, _, n) => {
      const q = place(v.x, v.z), dep = q.y - v.y;
      if (dep < lip * 1.5 && (n.y > 0.15 || dep < lip)) return blend(spec.ground(v.x, v.z, { ...q, slope: 1 - n.y }), spec.edge ?? '#335533', ss(0.2, 0.75, 1 - n.y) * 0.75);
      const r = rocky(v.x, v.y, v.z), t = dep + 0.9 * noise(v.x * 0.5, v.z * 0.5, seed) + 0.25 * noise(v.x * 2, v.y * 2, v.z * 2), bands = spec.cliff, i = clamp(t / (6.5 * deep)) * (bands.length - 1), k = min(bands.length - 2, Math.floor(i));
      const rock = dim(blend(bands[k], bands[k + 1], ss(0.3, 0.7, i - k)), (0.72 + 0.5 * r.id) * (1 - r.groove * 0.55));
      return spec.vein ? blend(rock, spec.vein[0], vein(v, r, dep)) : rock;
    },
    gloss: spec.shine ?? 0.12,
    // Cracks that shine, and ground that shines, light up what is near them.
    glow: (v, _, n) => { const q = place(v.x, v.z), dep = q.y - v.y; return dep < lip * 1.5 && (n.y > 0.15 || dep < lip) ? (spec.glow ? spec.glow(v.x, v.z, q) : 0) : spec.vein ? spec.vein[1] * vein(v, rocky(v.x, v.y, v.z), dep) : 0; },
  });
  for (let i = from; i < heap.size; i += 1) { const x = heap.p[i * 3], y = heap.p[i * 3 + 1], z = heap.p[i * 3 + 2], q = place(x, z); if (heap.n[i * 3 + 1] > 0.42 && q.y - y < 0.16) heap.ground[i] = 1; }
  return { id: spec.id, rect: [x0, z0, x1, z1], place, ground: spec.ground, glow: spec.glow };
};

/** A world somebody built: flat decks with eight sides, `[x, z, radius, height, turn]` each. */
export const deck = (heap, spec) => {
  const { decks } = spec, x0 = min(...decks.map((d) => d[0] - d[2])) - 0.4, x1 = max(...decks.map((d) => d[0] + d[2])) + 0.4, z0 = min(...decks.map((d) => d[1] - d[2])) - 0.4, z1 = max(...decks.map((d) => d[1] + d[2])) + 0.4;
  const track = TRACK.filter((p) => decks.some(([x, z, r]) => hypot(p.x - x, p.z - z) < r + 2.5)), S = Math.PI / 8;
  const inside = ([x, z, r, , turn = 0], a, b) => { const q = hypot(a - x, b - z), w = Math.atan2(a - x, b - z) - turn + S, k = ((w % (2 * S)) + 2 * S) % (2 * S) - S; return r * Math.cos(S) - q * Math.cos(k); };
  const place = (x, z) => { let best = -99, on = decks[0]; for (const d of decks) { const v = inside(d, x, z); if (v > best) { best = v; on = d; } } const road = nearRoad(x, z, track); return { inside: best, dr: road.d, clear: 1, y: on[3], deck: on }; };
  for (const [x, z, r, y, turn = 0] of decks) {
    const o = { at: [x, y, z], turn: [0, turn + S, 0], facet: true }, from = heap.size;
    heap.add(spun([[r, 0], [r * 0.72, 0], [r * 0.38, 0], [0, 0]], 8), { ...o, paint: (v, w) => spec.ground(w.x, w.z, place(w.x, w.z)), gloss: 0.5 }); for (let i = from; i < heap.size; i += 1) heap.ground[i] = 1;
    spec.hull(heap, o, r);
  }
  return { id: spec.id, rect: [x0, z0, x1, z1], place, ground: spec.ground, glow: spec.glow };
};
