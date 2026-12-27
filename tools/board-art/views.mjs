// Picks where the camera stands for every space, so that nothing gets between it and the player. Also runs on its own on a finished world.dat: node views.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import { GRAPH, ROADS, SPOT } from './layout.mjs';
import { buildBoxes, tracer } from './rays.mjs';

const { sin, cos, abs, hypot, atan2, tan, PI } = Math;
/** These three have to match `openBoard.ts`: how far the camera is, how far ahead of the player it looks, and how high. */
export const EYE = { phone: { far: 13, ahead: 3.9, fov: 60, wide: 0.6 }, pc: { far: 12.4, ahead: 3.9, fov: 46, wide: 1.9 } }, LIFT = 0.8;
const SIDES = [0.2, -0.2, 0.35, -0.35, 0.5, -0.5, 0.05, -0.05, 0.68, -0.68], TILTS = [0.25, 0.31, 0.38, 0.46, 0.56];

/** The middle of where the road goes, `n` spaces on. Both ways count at a fork. */
const further = (id, n) => { let on = [id]; for (let i = 0; i < n; i += 1) on = on.flatMap((x) => (GRAPH[x].next.length ? GRAPH[x].next : [x])); return [0, 1, 2].map((k) => on.reduce((s, x) => s + SPOT[x][k], 0) / on.length); };

/** `tris` holds nine numbers for every triangle. Gives back [side, tilt] for a phone and for a computer, for every space. */
export const findViews = (tris) => {
  const hit = tracer(buildBoxes(tris)), out = {}, seen = (o, x, y, z) => { const d = [x - o[0], y - o[1], z - o[2]], l = hypot(...d); return hit(o[0], o[1], o[2], d[0] / l, d[1] / l, d[2] / l, l - 0.35, true).tri < 0; };
  const cost = {}, options = SIDES.flatMap((s) => TILTS.map((t) => [s, t])); let hidden = 0;
  for (const [shape, { far, ahead, fov, wide }] of Object.entries(EYE)) {
    cost[shape] = {};
    for (const id of Object.keys(SPOT).map(Number)) {
      const p = SPOT[id], w = further(id, 3).map((v, k) => v - p[k]), l = hypot(w[0], w[2]), way = l > 0.4 ? [w[0] / l, w[2] / l] : [-0.6, -0.8], f = [p[0] + way[0] * (l > 0.4 ? ahead : 0), p[1] + LIFT, p[2] + way[1] * (l > 0.4 ? ahead : 0)];
      cost[shape][id] = options.map(([side, tilt]) => {
        const turn = atan2(way[0], way[1]) + side, dir = [sin(turn) * cos(tilt), -sin(tilt), cos(turn) * cos(tilt)], o = f.map((v, k) => v - dir[k] * far), right = [-cos(turn), 0, sin(turn)], up = [right[1] * dir[2] - right[2] * dir[1], right[2] * dir[0] - right[0] * dir[2], right[0] * dir[1] - right[1] * dir[0]];
        let bad = 0;
        // Everything of the player should show, and the road ahead for the most part.
        for (const [a, b] of [[0, 0.35], [0, 1], [0, 1.6], [0.5, 1], [-0.5, 1], [0.35, 1.45], [-0.35, 1.45]]) if (!seen(o, p[0] + right[0] * a, p[1] + b, p[2] + right[2] * a)) bad += 1.3;
        // Two who share a space stand side by side.
        for (const [a, b] of [[1, 0.4], [-1, 0.4], [1.05, 1.2], [-1.05, 1.2]]) if (!seen(o, p[0] + right[0] * a, p[1] + b, p[2] + right[2] * a)) bad += 0.6;
        let on = [id]; for (let i = 0; i < 6; i += 1) { on = on.flatMap((x) => GRAPH[x].next); for (const x of on) for (const [a, b] of [[0, 0], [0.42, 0], [-0.42, 0], [0, 0.42], [0, -0.42]]) if (!seen(o, SPOT[x][0] + a, SPOT[x][1] + 0.14, SPOT[x][2] + b)) bad += [0.3, 0.3, 0.26, 0.2, 0.12, 0.08][i] / on.length; }
        // Nothing big right in front of the lens.
        let near = 0, all = 0; const h = tan((fov * PI) / 360);
        for (let i = -3; i <= 3; i += 1) for (let j = -3; j <= 4; j += 1) { const a = (i / 3) * h * wide * 0.95, b = (j / 4) * h * 0.9, d = dir.map((v, k) => v + right[k] * a + up[k] * b), m = hypot(...d); all += 1; const r = hit(o[0], o[1], o[2], d[0] / m, d[1] / m, d[2] / m, 8.2, false); if (r.tri >= 0) near += r.t < 3 ? 2 : r.t < 6.2 ? 1 : 0.6; }
        return bad + (near / all) * 5 + abs(abs(side) - 0.2) * 0.9 + (side < 0 ? 0.05 : 0) + (tilt - 0.25) * 3;
      });
    }
    // Go along each stretch and pick what costs least altogether, counting how far the camera has to swing between two spaces.
    const swing = (a, b) => abs(options[a][0] - options[b][0]) * 1.5 + abs(options[a][1] - options[b][1]) * 2.4, pick = {};
    for (const road of ROADS) {
      const at = road.map(() => options.map(() => ({ sum: Infinity, from: -1 })));
      options.forEach((_, i) => (at[0][i] = { sum: pick[road[0]] === undefined || pick[road[0]] === i ? cost[shape][road[0]][i] : Infinity, from: -1 }));
      for (let k = 1; k < road.length; k += 1) options.forEach((_, i) => { if (pick[road[k]] !== undefined && pick[road[k]] !== i) return; let best = Infinity, from = -1; options.forEach((__, j) => { const s = at[k - 1][j].sum + swing(i, j); if (s < best) { best = s; from = j; } }); at[k][i] = { sum: best + cost[shape][road[k]][i], from }; });
      let i = at[road.length - 1].reduce((b, v, j, l) => (v.sum < l[b].sum ? j : b), 0); for (let k = road.length - 1; k >= 0; k -= 1) { pick[road[k]] = i; i = at[k][i].from; }
    }
    for (const [id, i] of Object.entries(pick)) { (out[id] ??= []).push(...options[i]); if (cost[shape][id][i] > 2.6) { hidden += 1; console.log(`  ! ${shape} at space ${id}: still ${cost[shape][id][i].toFixed(1)} in the way`); } }
  }
  console.log(`views: ${Object.keys(out).length} spaces, ${hidden} not quite clear`);
  return out;
};

if (process.argv[1]?.endsWith('views.mjs')) {
  const file = new URL('../../public/board/world.dat', import.meta.url), raw = inflateSync(readFileSync(file)), long = raw.readUInt32LE(0), about = JSON.parse(raw.subarray(4, 4 + long)), { corners: n, index: m, box } = about; let at = 4 + long; const row = (s) => raw.subarray(at, (at += s)), p = new Float32Array(n * 3);
  for (let k = 0; k < 3; k += 1) { const lo = row(n), hi = row(n); let v = 0; for (let i = 0; i < n; i += 1) { v = (v + lo[i] + (hi[i] << 8)) & 65535; p[i * 3 + k] = box[k] + (v / 65535) * (box[k + 3] - box[k]); } }
  at += n * 12; const b = [row(m), row(m), row(m)], tris = new Float32Array(new SharedArrayBuffer(m * 12)); let v = 0; for (let i = 0; i < m; i += 1) { v = (v + b[0][i] + (b[1][i] << 8) + (b[2][i] << 16)) & 0xffffff; for (let k = 0; k < 3; k += 1) tris[i * 3 + k] = p[v * 3 + k]; }
  about.eyes = findViews(tris); const text = Buffer.from(JSON.stringify(about)), size = Buffer.alloc(4); size.writeUInt32LE(text.length); writeFileSync(file, deflateSync(Buffer.concat([size, text, raw.subarray(4 + long)]), { level: 9 }));
}
