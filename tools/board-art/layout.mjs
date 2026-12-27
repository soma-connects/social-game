// Where every space of the board is. Only the 24 named spaces are placed by hand; the steps between them are spread evenly along a smooth road.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

const rules = readFileSync(new URL('../../src/lib/gameRules.ts', import.meta.url), 'utf8');
/** The board as the game knows it: id, kind and what comes next. */
export const GRAPH = Object.fromEntries([...rules.matchAll(/^\s*(\d+): \{ id: \d+, type: '(\w+)', next: \[([\d, ]*)\]/gm)].map(([, id, type, next]) => [+id, { id: +id, type, next: next.split(',').map((x) => x.trim()).filter(Boolean).map(Number) }]));
export const FINISH = +Object.values(GRAPH).find((n) => !n.next.length).id;
export const PREV = {};
for (const n of Object.values(GRAPH)) for (const to of n.next) (PREV[to] ??= []).push(n.id);

/** x to the right, y up, z towards whoever is looking. The start is at the bottom of the map and the finish at the top. */
export const NAMED = {
  0: [-10.2, 0, 21.6], 1: [-2.7, 0.15, 20.2], 2: [4.9, 0.4, 21.6], 3: [11.6, 0.8, 17.4],
  // The short way round: the space station.
  4: [4.9, 1.3, 13.9], 5: [-2.6, 1.7, 12.7], 6: [-9.6, 2.1, 9.8],
  // The long way round: lava, then gold.
  7: [13.6, 1.4, 9.9], 8: [10.8, 2.0, 2.7], 9: [3.5, 2.5, 0.2], 10: [-2.7, 2.7, 4.7], 11: [-6.3, 3.0, -1.7],
  12: [-12.7, 3.1, 2.4], 13: [-13.4, 3.6, -5.2], 14: [-10.6, 4.1, -12.2],
  // Over the moon.
  15: [-3.3, 4.4, -9.8], 16: [4.2, 4.8, -7.8], 17: [11.6, 5.3, -9.4],
  // Through the glowing forest.
  18: [-13.1, 4.7, -19.3], 19: [-7.0, 5.1, -24.0], 20: [-0.9, 5.5, -19.0], 21: [5.2, 5.9, -14.7],
  22: [12.4, 6.4, -17.0], 23: [7.2, 7.0, -23.6],
};

const joint = (id) => id === 0 || GRAPH[id].next.length !== 1 || (PREV[id]?.length ?? 0) > 1;
/** Stretches of road without a choice in them, both ends included. */
export const ROADS = Object.keys(GRAPH).map(Number).filter(joint).flatMap((id) => GRAPH[id].next.map((first) => {
  const nodes = [id, first];
  while (!joint(nodes[nodes.length - 1])) nodes.push(GRAPH[nodes[nodes.length - 1]].next[0]);
  return nodes;
}));

/** How much room a special space takes. The road is level that far, so its round floor lies flat. */
export const plazaOf = (id) => (id === 0 ? 2.45 : id === FINISH ? 2.7 : 1.74);
/** The line on the map from `flat`, with a height that climbs only between two special spaces. */
class Lane extends THREE.Curve {
  constructor(flat, marks, ids) { super(); Object.assign(this, { flat, marks, ids, long: flat.getLength() }); }
  getPoint(t, p = new THREE.Vector3()) {
    const u = Math.min(1, Math.max(0, t)), { marks, ids, long } = this; this.flat.getPointAt(u, p); let k = 0; while (k < marks.length - 2 && u > marks[k + 1]) k += 1;
    const len = (marks[k + 1] - marks[k]) * long, at = (u - marks[k]) * long, a = plazaOf(ids[k]) + 0.05, b = len - plazaOf(ids[k + 1]) - 0.05, s = Math.min(1, Math.max(0, (at - a) / (b - a)));
    p.y = NAMED[ids[k]][1] + (NAMED[ids[k + 1]][1] - NAMED[ids[k]][1]) * s * s * (3 - 2 * s); return p;
  }
  getPointAt(u, p) { return this.getPoint(u, p); }
  getTangentAt(u, p = new THREE.Vector3()) { const e = 0.0015, a = this.getPoint(u - e), b = this.getPoint(u + e); return p.copy(b).sub(a).normalize(); }
}
/** The middle line of each stretch, as a smooth curve, and where along it (0 to 1) each space sits. */
export const CURVES = ROADS.map((nodes) => {
  const named = nodes.filter((id) => id < 24), curve = new THREE.CatmullRomCurve3(named.map((id) => new THREE.Vector3(NAMED[id][0], 0, NAMED[id][2])), false, 'centripetal');
  curve.arcLengthDivisions = 800;
  const long = curve.getLength(), lens = curve.getLengths(800), marks = named.map((_, i) => lens[Math.round((i / (named.length - 1)) * 800)] / long);
  const at = nodes.map((id, i) => { const seg = Math.min(named.length - 2, Math.floor(i / 4)); return marks[seg] + (marks[seg + 1] - marks[seg]) * ((i - seg * 4) / 4); });
  return { nodes, curve: new Lane(curve, marks, named), at, long };
});
/** Where each space is, and which way it faces: round to the side, and up the hill. */
export const SPOT = {}, WAY = {};
for (const { nodes, curve, at } of CURVES) nodes.forEach((id, i) => { const u = Math.min(1, at[i]), p = curve.getPointAt(u), t = curve.getTangentAt(u); SPOT[id] = [p.x, p.y, p.z].map((v) => +v.toFixed(3)); if (i < nodes.length - 1 || id === FINISH) WAY[id] ??= [Math.atan2(t.x, t.z), Math.asin(t.y)].map((v) => +v.toFixed(3)); });

if (process.argv[1]?.endsWith('layout.mjs')) {
  const ids = Object.keys(SPOT).map(Number), far = (a, b) => Math.hypot(SPOT[a][0] - SPOT[b][0], SPOT[a][2] - SPOT[b][2]);
  const steps = ids.flatMap((id) => GRAPH[id].next.map((to) => far(id, to))), next = new Set(ids.flatMap((id) => GRAPH[id].next.flatMap((to) => [`${id},${to}`, `${to},${id}`])));
  const near = ids.flatMap((a) => ids.filter((b) => b > a && !next.has(`${a},${b}`)).map((b) => [far(a, b), a, b])).sort((a, b) => a[0] - b[0]).slice(0, 6);
  console.log(ids.length, 'spaces; step', Math.min(...steps).toFixed(2), 'to', Math.max(...steps).toFixed(2), '; closest strangers', near.map(([d, a, b]) => `${a}-${b} ${d.toFixed(2)}`).join(', '));
  console.log(ROADS.map((r) => `${r[0]}>${r.at(-1)} ${r.length - 1} steps`).join(', '));
}
