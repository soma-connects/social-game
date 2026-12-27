// Shapes one world on a core of its own, and works out its ground picture's places and colours.
import { parentPort, workerData } from 'node:worker_threads';
import { Heap, ink } from './kit.mjs';
import { TRACK } from './land.mjs';
import { WORLDS } from './worlds.mjs';

const { name, dots } = workerData, { max, min, ceil, hypot } = Math, heap = new Heap(), notes = [], say = console.log;
heap.extras = []; console.log = (...a) => notes.push(a.join(' '));
const land = await WORLDS.find((w) => w.name === name)(heap), out = { name, id: land.id, extras: heap.extras, i: Uint32Array.from(heap.i) };
for (const k of ['p', 'n', 'c', 'gloss', 'glow', 'ground']) out[k] = Float32Array.from(heap[k]);
if (land.place) {
  const [x0, z0, x1, z1] = land.rect, w = ceil((x1 - x0) * dots), h = ceil((z1 - z0) * dots), n = w * h, spots = new Float32Array(n * 3), ways = new Float32Array(n * 3), tint = new Float32Array(n * 3), lamp = land.glow ? new Float32Array(n) : null, high = new Float32Array(n), q0 = new Array(n);
  for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) { const q = land.place(x0 + (i + 0.5) / dots, z0 + (j + 0.5) / dots), k = j * w + i; high[k] = q.y; if (q.inside > -0.35) q0[k] = q; }
  for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) { const k = j * w + i, q = q0[k]; if (!q) continue; const x = x0 + (i + 0.5) / dots, z = z0 + (j + 0.5) / dots, dx = (high[j * w + min(w - 1, i + 1)] - high[j * w + max(0, i - 1)]) * dots * 0.5, dz = (high[min(h - 1, j + 1) * w + i] - high[max(0, j - 1) * w + i]) * dots * 0.5, r = hypot(dx, 1, dz); ways.set([-dx / r, 1 / r, -dz / r], k * 3); spots.set([x, high[k] + 0.045, z], k * 3); tint.set(ink(land.ground(x, z, { ...q, slope: 1 - 1 / r })), k * 3); if (lamp) lamp[k] = land.glow(x, z, q); }
  Object.assign(out, { rect: land.rect, w, h, spots, ways, tint, lamp, over: Float32Array.from(TRACK, (p) => (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1 ? land.place(p.x, p.z).inside : -9)) });
}
notes.push(`${land.id} ${heap.i.length / 3} triangles`); console.log = say; parentPort.postMessage({ ...out, notes });
