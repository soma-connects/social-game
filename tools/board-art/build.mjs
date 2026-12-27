// Builds the board: shapes every world, lights it, and writes what the game loads. node build.mjs [quick] [only which worlds]
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { Heap, chip, spun, weld } from './kit.mjs';
import { SPOT, WAY } from './layout.mjs';
import { TRACK, special } from './land.mjs';
import { roads } from './road.mjs';
import { lightUp } from './light.mjs';
import { WORLDS } from './worlds.mjs';
import { findViews } from './views.mjs';

const args = process.argv.slice(2), quick = args.includes('quick'), only = args.filter((a) => a !== 'quick'), OUT = new URL('../../public/board/', import.meta.url), { max, min, round, hypot } = Math;
mkdirSync(OUT, { recursive: true });
const DOTS = quick ? 17 : 34, t0 = Date.now(), heap = new Heap(), lands = [], parts = []; heap.extras = [];
const part = (name, from) => parts.push({ name, from, to: heap.i.length });

// ---- Every world is shaped on a core of its own, six at a time ----
const names = WORLDS.map((w) => w.name).filter((n) => !only.length || only.includes(n)), made = {}, queue = [...names];
await Promise.all(Array.from({ length: 6 }, async () => { for (let name = queue.shift(); name; name = queue.shift()) made[name] = await new Promise((ok, no) => { const w = new Worker(new URL('./shape.mjs', import.meta.url), { workerData: { name, dots: DOTS } }); w.once('message', ok); w.once('error', no); }); }));
for (const name of names) {
  const m = made[name], base = heap.size, from = heap.i.length, n = m.gloss.length; console.log(m.notes.join('\n'));
  for (const k of ['p', 'n', 'c', 'gloss', 'glow', 'ground']) for (const v of m[k]) heap[k].push(v); for (let i = 0; i < n; i += 1) { heap.part.push(parts.length); heap.ghost.push(0); } for (const q of m.i) heap.i.push(q + base);
  heap.extras.push(...m.extras); part(m.id, from); if (m.rect) lands.push({ id: m.id, rect: m.rect, patch: [0, 0, m.w, m.h], spots: m.spots, ways: m.ways, tint: m.tint, lamp: m.lamp, over: m.over, part: parts.length - 1 });
}
let bulbs;
{ // The road asks whether there is a world under it.
  const from = heap.i.length, over = (x, z) => { let d = 9, at = 0; TRACK.forEach((p, i) => { const q = hypot(p.x - x, p.z - z); if (q < d) { d = q; at = i; } }); return max(-9, ...lands.map((l) => l.over[at])); };
  heap.now = parts.length; bulbs = roads(heap, undefined, over); part('road', from);
}
const loose = heap.size;
{ // The same corner used twice is one corner.
  const to = weld(heap), list = []; let at = 0;
  for (const p of parts) { const from = list.length; for (; at < p.to; at += 3) { const [a, b, c] = [to[heap.i[at]], to[heap.i[at + 1]], to[heap.i[at + 2]]]; if (a !== b && b !== c && c !== a) list.push(a, b, c); } p.from = from; p.to = list.length; }
  heap.i = list; console.log('joined', loose, 'corners into', heap.size);
}
const real = { corners: heap.size, index: heap.i.length };

// The tiles are drawn by the game itself, but they throw shadows and catch light like everything else.
heap.hidden = true; const tops = {};
for (const id of Object.keys(SPOT).map(Number)) { const a = heap.size, big = special(id); heap.add(big ? spun([[1.05, -0.3], [1.08, -0.05], [1.0, 0], [0, 0]], 20) : chip(1.6, 0.3, 1.6, 0.08).translate(0, -0.3, 0), { at: SPOT[id], turn: [-WAY[id][1], WAY[id][0], 0], color: '#e8b9a0' }); tops[id] = [a, heap.size]; }

// ---- The ground picture: one patch for every world ----
const WIDE = quick ? 1024 : 2048; let px = 0, py = 0, row = 0;
for (const l of [...lands].sort((a, b) => b.patch[3] - a.patch[3])) { const [, , w, h] = l.patch; if (px + w > WIDE) { px = 0; py += row + 2; row = 0; } l.patch = [px, py, w, h]; px += w + 2; row = max(row, h); }
const TALL = max(4, Math.ceil((py + row) / 4) * 4);
console.log('shaped in', ((Date.now() - t0) / 1000).toFixed(1), 's;', heap.size, 'corners', heap.i.length / 3, 'triangles; ground', WIDE + 'x' + TALL);
const light = await lightUp(heap, lands, { quick });

// ---- Writing it down ----
const crcs = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k += 1) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcs[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const png = (file, w, h, rgb) => { const rows = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y += 1) rows.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1); const chunk = (t, d) => { const l = Buffer.alloc(4), k = Buffer.alloc(4), b = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); k.writeUInt32BE(crc(b)); return Buffer.concat([l, b, k]); }, head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8); writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 3 })), chunk('IEND', Buffer.alloc(0))])); };
/** Amounts of light up to 3, kept the way eyes notice them. */
const keep = (v) => max(0, min(255, round((max(0, v) / 3) ** (1 / 2.2) * 255)));
const rgb = new Uint8Array(WIDE * TALL * 3);
for (const l of lands) {
  const [a, b, w, h] = l.patch, own = new Uint8Array(w * h * 3), have = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k += 1) { if (l.ways[k * 3 + 1] === 0 || l.buried[k] > 0.5) continue; have[k] = 1; const g = l.lamp?.[k] ?? 0; for (let c = 0; c < 3; c += 1) own[k * 3 + c] = keep(l.tint[k * 3 + c] * (l.light[k * 3 + c] + g)); }
  // Let the edges run out a little, so nothing dark creeps in when the picture is made smaller.
  for (let pass = 0; pass < (quick ? 6 : 12); pass += 1) { const add = []; for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) { const k = j * w + i; if (have[k]) continue; for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const x = i + u, y = j + v; if (x < 0 || y < 0 || x >= w || y >= h) continue; const q = y * w + x; if (have[q]) { add.push([k, q]); break; } } } for (const [k, q] of add) { own.set(own.subarray(q * 3, q * 3 + 3), k * 3); have[k] = 1; } }
  for (let j = 0; j < h; j += 1) rgb.set(own.subarray(j * w * 3, (j + 1) * w * 3), ((b + j) * WIDE + a) * 3);
}
const path = (f) => decodeURIComponent(new URL(f, OUT).pathname.replace(/^\/(\w:)/, '$1'));
png(path('ground.png'), WIDE, TALL, rgb);
execFileSync('python', ['-c', `from PIL import Image; import sys, os; Image.open(sys.argv[1]).save(sys.argv[2], quality=86, method=6); os.remove(sys.argv[1])`, path('ground.png'), path('ground.webp')]);

// Corners as small whole numbers, each kind in a row of its own and as steps from the last one, because that squeezes best.
const n = real.corners, box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < n; i += 1) for (let k = 0; k < 3; k += 1) { box[k] = min(box[k], heap.p[i * 3 + k]); box[k + 3] = max(box[k + 3], heap.p[i * 3 + k]); }
const planes = [], wide = (f) => { const lo = new Uint8Array(n), hi = new Uint8Array(n); let was = 0; for (let i = 0; i < n; i += 1) { const v = f(i), d = (v - was) & 65535; was = v; lo[i] = d & 255; hi[i] = d >> 8; } planes.push(lo, hi); }, slim = (f) => { const a = new Uint8Array(n); let was = 0; for (let i = 0; i < n; i += 1) { const v = f(i) & 255; a[i] = (v - was) & 255; was = v; } planes.push(a); };
for (let k = 0; k < 3; k += 1) wide((i) => round(((heap.p[i * 3 + k] - box[k]) / (box[k + 3] - box[k])) * 65535));
for (let k = 0; k < 3; k += 1) slim((i) => round(heap.n[i * 3 + k] * 127) + 128); slim((i) => heap.ground[i] * 255);
for (let k = 0; k < 3; k += 1) slim((i) => round(min(1, heap.c[i * 3 + k]) ** (1 / 2.2) * 255)); slim((i) => round(min(1, heap.gloss[i]) * 255));
for (let k = 0; k < 3; k += 1) slim((i) => round(min(1, (light[i * 3 + k] / 4)) ** 0.5 * 255)); slim((i) => round(min(1, heap.glow[i] / 5) * 255));
const idx = heap.i.slice(0, real.index), bytes = [new Uint8Array(idx.length), new Uint8Array(idx.length), new Uint8Array(idx.length)]; let was = 0; idx.forEach((q, i) => { const d = (q - was) & 0xffffff; was = q; bytes[0][i] = d & 255; bytes[1][i] = (d >> 8) & 255; bytes[2][i] = d >> 16; });
const lit = Object.fromEntries(Object.entries(tops).map(([id, [a, b]]) => { const s = [0, 0, 0]; let m = 0; for (let i = a; i < b; i += 1) if (heap.n[i * 3 + 1] > 0.9) { for (let k = 0; k < 3; k += 1) s[k] += light[i * 3 + k]; m += 1; } return [id, s.map((v) => +(v / m).toFixed(2))]; }));
/** A round space that holds all of a part, so that the game can leave out what nobody sees. */
const ballOf = (p) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = p.from; i < p.to; i += 1) for (let k = 0; k < 3; k += 1) { const v = heap.p[heap.i[i] * 3 + k]; lo[k] = min(lo[k], v); hi[k] = max(hi[k], v); } const c = lo.map((v, k) => (v + hi[k]) / 2); let r = 0; for (let i = p.from; i < p.to; i += 1) { const q = heap.i[i] * 3; r = max(r, hypot(heap.p[q] - c[0], heap.p[q + 1] - c[1], heap.p[q + 2] - c[2])); } return [...c, r].map((v) => +v.toFixed(2)); };
const about = Buffer.from(JSON.stringify({ corners: n, index: idx.length, box: box.map((v) => +v.toFixed(4)), parts: parts.map((p, i) => { const l = lands.find((q) => q.part === i); return { name: p.name, from: p.from, count: p.to - p.from, ball: ballOf(p), ...(l ? { ground: [l.rect[0], l.rect[1], l.patch[0] / WIDE, l.patch[1] / TALL, DOTS / WIDE, DOTS / TALL].map((v) => +v.toFixed(6)) } : {}) }; }), spots: SPOT, ways: WAY, lit, eyes: findViews(Float32Array.from(idx.flatMap((q) => [heap.p[q * 3], heap.p[q * 3 + 1], heap.p[q * 3 + 2]]))), extras: heap.extras, bulbs: bulbs.map((b) => b.map((v) => +v.toFixed(2))) })), size = Buffer.alloc(4); size.writeUInt32LE(about.length);
const packed = deflateSync(Buffer.concat([size, about, ...planes, ...bytes]), { level: 9 }); writeFileSync(path('world.bin'), packed);
console.log('world.bin', round(packed.length / 1024), 'KB; done in', ((Date.now() - t0) / 1000).toFixed(1), 's');
