// Paints the six planets as maps, two in a row: gold, violet, ocean, moon, ember, ice.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { blend, cells, clamp, dim, fbm, ink, noise, rng, ss } from './kit.mjs';

const W = 768, H = 384, { PI, sin, cos, abs, hypot, floor, atan2, exp } = Math, OUT = new URL('../../public/board/', import.meta.url);
const ramp = (list, t) => { const i = clamp(t) * (list.length - 1), k = Math.min(list.length - 2, floor(i)); return blend(list[k], list[k + 1], ss(0, 1, i - k)); };
/** Swirls: a place moved about by noise. */
const swirl = (x, y, z, k, f, s) => [x + k * fbm(x * f + s, y * f, z * f, 4), y + k * fbm(x * f, y * f + s + 7, z * f, 4), z + k * fbm(x * f + 3, y * f, z * f + s, 4)];
const spots = (seed, n, r0, r1) => { const r = rng(seed); return Array.from({ length: n }, () => { const y = r() * 2 - 1, a = r() * PI * 2, q = Math.sqrt(1 - y * y); return [cos(a) * q, y, sin(a) * q, r0 + (r1 - r0) * r() ** 3]; }); };
const HOLES = spots(4, 230, 0.025, 0.24), STORMS = spots(9, 9, 0.05, 0.16).map((s) => [s[0], s[1] * 0.55, s[2], s[3]]);
/** Holes in the ground, lit from one side, with bright dust thrown out of the big ones. */
const holes = (x, y, z) => { let s = 0; for (const [a, b, c, r] of HOLES) { const d = hypot(x - a, y - b, z - c) / r; if (d > 3.2) continue; const side = ((x - a) * -0.6 + (y - b) * 0.7) / r; s += d < 1 ? -0.16 * (1 - d * d) - side * 0.34 * d : exp(-(d - 1) * 5) * (0.2 + side * 0.16); if (r > 0.13 && d < 3.2) s += 0.1 * ss(3.2, 1, d) * ss(0.1, 0.5, noise(atan2(y - b, x - a) * 5, r * 40)); } return s; };
const giant = (x, y, z, list, f, k, seed) => { const [a, b, c] = swirl(x, y * 2.2, z, 0.16, 1.7, seed), [d, e, g] = swirl(a * 1.3, b * 2.6, c * 1.3, 0.3, 2.6, seed + 4), band = 0.5 + 0.5 * sin(y * f + 1.1 * fbm(d, e, g, 4) * k + 0.5 * sin(y * f * 0.37)); let col = ramp(list, band * 0.86 + 0.14 * (0.5 + fbm(d * 3, e * 6, g * 3, 4))); for (const [p, q, r, s] of STORMS) { const u = hypot((x - p) / 1.6, (y - q) * 1.5, (z - r) / 1.6) / s; if (u < 1.4) col = blend(col, list[list.length - 1], ss(1.2, 0.75, u) * (0.45 + 0.4 * sin(u * 13 + fbm(x * 9, y * 9, z * 9) * 4))); } return col; };
const PAINT = [
  (x, y, z) => giant(x, y, z, ['#a8542a', '#e08a3a', '#ffc35a', '#ffe2a0', '#fff3d6'], 13, 3.4, 1),
  (x, y, z) => { const [a, b, c] = swirl(x, y, z, 0.42, 1.5, 3), [d, e, g] = swirl(a, b, c, 0.32, 3.1, 9), n = 0.5 + fbm(d * 1.6, e * 2.6, g * 1.6, 5) * 1.25; return blend(ramp(['#33108f', '#6a2be0', '#a64dff', '#ff7ae0', '#ffd0f4'], n), '#5fe0ff', ss(0.3, 0.55, fbm(a * 2.2 + 8, b * 3, c * 2.2, 4)) * 0.6); },
  (x, y, z) => { const [a, b, c] = swirl(x, y, z, 0.3, 1.9, 5), h = fbm(a * 1.35 + 2, b * 1.35, c * 1.35, 6) + 0.03, lat = abs(y); let col = h > 0.045 ? ramp(['#d9c57a', '#4fae4a', '#2f8a4f', '#8a7a4a', '#f4f6ff'], clamp((h - 0.045) * 3.1 + (lat > 0.72 ? (lat - 0.72) * 4 : 0))) : ramp(['#0b2f8f', '#1160cf', '#1fa0e8', '#5fe0f0'], ss(-0.42, 0.045, h)); col = blend(col, '#ffffff', ss(0.84, 0.9, lat + 0.06 * noise(x * 6, y * 6, z * 6))); const [d, e, g] = swirl(x, y * 1.4, z, 0.5, 2.3, 11); return blend(col, '#ffffff', ss(0.02, 0.32, fbm(d * 2.1, e * 3.2, g * 2.1, 5) - 0.02) * 0.92); },
  (x, y, z) => { const sea = ss(0.02, 0.22, fbm(x * 1.2 + 4, y * 1.2, z * 1.2, 5)), h = holes(x, y, z); return dim(blend(blend('#cfc8ea', '#8f88b8', sea), '#f4efff', clamp(fbm(x * 5, y * 5, z * 5, 4) * 0.7)), clamp(1 + h * 1.5, 0.35, 1.45)); },
  (x, y, z) => { const [a, b, c] = swirl(x, y, z, 0.26, 2.2, 7), q = cells(a * 2.3, b * 2.3, c * 2.3), r = cells(a * 5.2 + 3, b * 5.2, c * 5.2), k = Math.max(ss(0.12, 0.01, q.d2 - q.d1), 0.6 * ss(0.09, 0.0, r.d2 - r.d1)) * ss(-0.22, 0.12, noise(x * 1.7, y * 1.7, z * 1.7 + 3)); return blend(dim(blend('#4a2233', '#8a4038', 0.4 + 0.9 * fbm(x * 4, y * 4, z * 4, 5)), 0.72 + 0.5 * q.id), ramp(['#c92a0c', '#ff7a1a', '#ffe07a'], k), k); },
  (x, y, z) => giant(x, y, z, ['#2f8fd8', '#5fc4f2', '#9fe6fa', '#d6f8ff', '#ffffff'], 8, 2.2, 6),
];
const all = Buffer.alloc(W * 2 * H * 3 * 3), out = (v) => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
PAINT.forEach((f, n) => { const ox = (n % 2) * W, oy = floor(n / 2) * H; for (let j = 0; j < H; j += 1) { const lat = PI / 2 - ((j + 0.5) / H) * PI, y = sin(lat), r = cos(lat); for (let i = 0; i < W; i += 1) { const a = ((i + 0.5) / W) * PI * 2, c = ink(f(cos(a) * r, y, sin(a) * r)), k = ((oy + j) * W * 2 + ox + i) * 3; all[k] = out(c[0]); all[k + 1] = out(c[1]); all[k + 2] = out(c[2]); } } });
const path = (name) => decodeURIComponent(new URL(name, OUT).pathname.replace(/^\/(\w:)/, '$1')); writeFileSync(path('planets.raw'), all);
execFileSync('python', ['-c', 'from PIL import Image; import sys, os; Image.frombytes("RGB", (int(sys.argv[3]), int(sys.argv[4])), open(sys.argv[1], "rb").read()).save(sys.argv[2], quality=80, method=6); os.remove(sys.argv[1])', path('planets.raw'), path('planets.webp'), String(W * 2), String(H * 3)]);
