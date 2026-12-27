// Works out how much light, and of what colour, reaches every corner and every dot of ground: a warm sun with soft shadows, the glow of the galaxy, and light that bounces off or shines out of things.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { buildBoxes, tracer } from './rays.mjs';

const { PI, sin, cos, sqrt, hypot, max } = Math;
const unit = (v) => { const l = hypot(...v); return v.map((x) => x / l); };
export const SUN = { way: unit([-0.5, 0.86, 0.42]), color: [1.42, 1.25, 1.0], size: 0.07 };
/** The glow of space from each side: violet from above, warm from the galaxy's core, magenta from below. */
export const glowOf = (x, y, z) => {
  const up = max(0, y), down = max(0, -y), core = max(0, -z * 0.92 - y * 0.12) ** 3, side = max(0, x * 0.9 + 0.2) ** 2;
  return [0.085 + up * 0.13 + down * 0.13 + core * 0.52 + side * 0.03, 0.095 + up * 0.17 + down * 0.05 + core * 0.27 + side * 0.10, 0.23 + up * 0.36 + down * 0.27 + core * 0.33 + side * 0.24];
};

const bounce = (o, n, first, far) => {
  // Evenly spread directions, turned by chance for every place, leaning towards straight out.
  const r1 = far(), r2 = far(), r = sqrt(r1), a = 2 * PI * r2, x = r * cos(a), y = r * sin(a), z = sqrt(max(0, 1 - r1));
  const s = n[2] >= 0 ? 1 : -1, k = -1 / (s + n[2]), b = n[0] * n[1] * k;
  o[0] = x * (1 + s * n[0] * n[0] * k) + y * b + z * n[0]; o[1] = x * s * b + y * (s + n[1] * n[1] * k) + z * n[1]; o[2] = -x * s * n[0] - y * n[1] + z * n[2];
};

if (!isMainThread) {
  const { boxes, spots, ways, out, buried, tint, shine, lit, corners, rays, suns, from, to, step } = workerData, hit = tracer(boxes), d = [0, 0, 0], n = [0, 0, 0];
  let seed = 1234567 + from * 7919 + step * 131; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const [sx, sy, sz] = SUN.way;
  for (let i = from; i < to; i += 1) {
    n[0] = ways[i * 3]; n[1] = ways[i * 3 + 1]; n[2] = ways[i * 3 + 2]; if (n[0] === 0 && n[1] === 0 && n[2] === 0) continue;
    const x = spots[i * 3] + n[0] * 0.025, y = spots[i * 3 + 1] + n[1] * 0.025, z = spots[i * 3 + 2] + n[2] * 0.025; let r = 0, g = 0, b = 0;
    if (suns) { let seen = 0; for (let k = 0; k < suns; k += 1) { const a = rnd() * 2 * PI, q = sqrt(rnd()) * SUN.size, dx = sx + cos(a) * q, dy = sy + sin(a) * q * 0.6, dz = sz + sin(a) * q; const l = hypot(dx, dy, dz), f = (n[0] * dx + n[1] * dy + n[2] * dz) / l; if (f > 0 && hit(x, y, z, dx / l, dy / l, dz / l, 60, true).tri < 0) seen += f; } seen /= suns; r += SUN.color[0] * seen; g += SUN.color[1] * seen; b += SUN.color[2] * seen; }
    if (rays) {
      let p = 0, q = 0, s = 0, backs = 0;
      for (let k = 0; k < rays; k += 1) {
        bounce(d, n, 0, rnd); const h = hit(x, y, z, d[0], d[1], d[2], 40, false);
        if (h.tri < 0) { const c = glowOf(d[0], d[1], d[2]); p += c[0]; q += c[1]; s += c[2]; continue; }
        if (h.back) { backs += 1; continue; }
        const A = corners[h.tri * 3], B = corners[h.tri * 3 + 1], C = corners[h.tri * 3 + 2], u = h.u, v = h.v, w = 1 - u - v;
        for (let j = 0; j < 3; j += 1) { const e = lit[A * 3 + j] * tint[A * 3 + j] * w + lit[B * 3 + j] * tint[B * 3 + j] * u + lit[C * 3 + j] * tint[C * 3 + j] * v + (shine[A] * tint[A * 3 + j] * w + shine[B] * tint[B * 3 + j] * u + shine[C] * tint[C * 3 + j] * v) * 1.5; if (j === 0) p += e; else if (j === 1) q += e; else s += e; }
      }
      if (buried) buried[i] = backs / rays; const seen = max(1, rays - (buried ? 0 : backs)); r += p / seen; g += q / seen; b += s / seen;
    }
    out[i * 3] = r; out[i * 3 + 1] = g; out[i * 3 + 2] = b;
  }
  parentPort.postMessage('done');
}

const shared = (a) => { const s = new Float32Array(new SharedArrayBuffer(a.length * 4)); s.set(a); return s; };
/** Uses six of the eight threads, so the computer stays usable. */
const spread = async (n, data, threads = 6) => {
  const size = Math.ceil(n / threads);
  await Promise.all(Array.from({ length: threads }, (_, t) => new Promise((ok, no) => { const from = t * size, to = Math.min(n, from + size); if (from >= to) return ok(); const w = new Worker(fileURLToPath(import.meta.url), { workerData: { ...data, from, to } }); w.once('message', () => { ok(); }); w.once('error', no); })));
};

/** `quick` is for looking, not for keeping. */
export const lightUp = async (heap, grounds, { quick = false } = {}) => {
  const tris = new Float32Array(new SharedArrayBuffer(heap.i.length * 3 * 4)), corners = new Int32Array(new SharedArrayBuffer(heap.i.length * 4)); corners.set(heap.i);
  heap.i.forEach((q, k) => { tris[k * 3] = heap.p[q * 3]; tris[k * 3 + 1] = heap.p[q * 3 + 1]; tris[k * 3 + 2] = heap.p[q * 3 + 2]; });
  const t0 = Date.now(), boxes = buildBoxes(tris), spots = shared(heap.p), ways = shared(heap.n), tint = shared(heap.c), shine = shared(heap.glow), n = heap.size, sun = shared(new Float32Array(n * 3)), base = { boxes, tint, shine, corners };
  await spread(n, { ...base, spots, ways, lit: sun, out: sun, rays: 0, suns: quick ? 6 : 24, step: 1 });
  const one = shared(new Float32Array(n * 3)), all = shared(new Float32Array(n * 3)), buried = shared(new Float32Array(n));
  await spread(n, { ...base, spots, ways, lit: sun, out: one, rays: quick ? 40 : 96, suns: 0, step: 2 }); for (let i = 0; i < n * 3; i += 1) one[i] += sun[i];
  await spread(n, { ...base, spots, ways, lit: one, out: all, buried, rays: quick ? 64 : 256, suns: 0, step: 3 }); for (let i = 0; i < n * 3; i += 1) all[i] += sun[i];
  // Join corners in the same place, then let the open ones share with the buried ones next to them, step by step.
  const same = new Map(), id = new Int32Array(n); for (let i = 0; i < n; i += 1) { const k = `${Math.round(heap.p[i * 3] * 500)},${Math.round(heap.p[i * 3 + 1] * 500)},${Math.round(heap.p[i * 3 + 2] * 500)}`; if (!same.has(k)) same.set(k, same.size); id[i] = same.get(k); }
  const m = same.size, sum = new Float32Array(m * 3), many = new Float32Array(m), pair = []; for (let i = 0; i < n; i += 1) if (buried[i] < 0.42) { many[id[i]] += 1; for (let k = 0; k < 3; k += 1) sum[id[i] * 3 + k] += all[i * 3 + k]; }
  for (let t = 0; t < heap.i.length; t += 3) { const [a, b, c] = [id[heap.i[t]], id[heap.i[t + 1]], id[heap.i[t + 2]]]; if (!many[a] || !many[b] || !many[c]) pair.push([a, b], [b, c], [c, a]); }
  for (let pass = 0; pass < 12; pass += 1) { const more = new Map(); for (const [a, b] of pair) for (const [x, y] of [[a, b], [b, a]]) if (!many[x] && many[y]) { const v = more.get(x) ?? [0, 0, 0, 0]; for (let k = 0; k < 3; k += 1) v[k] += sum[y * 3 + k] / many[y]; v[3] += 1; more.set(x, v); } if (!more.size) break; for (const [x, v] of more) { many[x] = 1; for (let k = 0; k < 3; k += 1) sum[x * 3 + k] = v[k] / v[3]; } }
  for (let i = 0; i < n; i += 1) if (buried[i] >= 0.42 && many[id[i]]) for (let k = 0; k < 3; k += 1) all[i * 3 + k] = sum[id[i] * 3 + k] / many[id[i]];
  const t1 = Date.now();
  for (const g of grounds) { g.light = shared(new Float32Array(g.spots.length)); g.buried = shared(new Float32Array(g.spots.length / 3)); await spread(g.spots.length / 3, { ...base, spots: shared(g.spots), ways: shared(g.ways), lit: one, out: g.light, buried: g.buried, rays: quick ? 20 : 110, suns: quick ? 5 : 20, step: 4 }); }
  console.log(`light: ${n} corners in ${((t1 - t0) / 1000).toFixed(1)} s, ground in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
  return all;
};
