// Paints the world each voice game is played over: the top of a planet with its air, and what hangs in the sky above it.
//   node tools/space-art/homes.mjs [name ...] [--draft]
// Each one is a still picture with a see-through sky, so a phone that is busy listening has nothing to draw.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { blend, cells, clamp, dim, fbm, ink, mix, noise, ridge, rng, ss } from '../board-art/kit.mjs';

const { PI, sin, cos, abs, hypot, floor, sqrt, exp, max, min, acos, atan2 } = Math;
/** The picture, and how far down it the ground begins. */
const W = 1600, H = 960, TOP = 360, R = 1050;
const args = process.argv.slice(2), draft = args.includes('--draft'), names = args.filter((a) => !a.startsWith('--'));

const unit = (x, y, z) => { const l = hypot(x, y, z); return [x / l, y / l, z / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const ramp = (list, t) => { const i = clamp(t) * (list.length - 1), k = min(list.length - 2, floor(i)); return blend(list[k], list[k + 1], ss(0, 1, i - k)); };
const swirl = (x, y, z, k, f, s) => [x + k * fbm(x * f + s, y * f, z * f, 4), y + k * fbm(x * f, y * f + s + 7, z * f, 4), z + k * fbm(x * f + 3, y * f, z * f + s, 4)];
const NONE = [0, 0, 0];

const giant = (x, y, z, list, f, k, seed) => {
  const [a, b, c] = swirl(x, y * 2.2, z, 0.16, 1.7, seed), [d, e, g] = swirl(a * 1.3, b * 2.6, c * 1.3, 0.3, 2.6, seed + 4);
  const band = 0.5 + 0.5 * sin(y * f + 1.1 * fbm(d, e, g, 5) * k + 0.5 * sin(y * f * 0.37));
  return ramp(list, band * 0.84 + 0.16 * (0.5 + fbm(d * 4, e * 9, g * 4, 5)));
};
const spots = (seed, n, r0, r1) => { const r = rng(seed); return Array.from({ length: n }, () => { const y = r() * 2 - 1, a = r() * PI * 2, q = sqrt(1 - y * y); return [cos(a) * q, y, sin(a) * q, r0 + (r1 - r0) * r() ** 3]; }); };
/** Only the ones on the side that can be seen. */
const HOLES = spots(12, 2600, 0.007, 0.15).filter(([, y, z]) => y > 0.15 && z > -0.2);
/** How high the ground is round the holes in it. */
const holes = (x, y, z) => { let s = 0; for (const [a, b, c, r] of HOLES) { const d = hypot(x - a, y - b, z - c) / r; if (d < 1.7) s += r * (d < 1 ? min(0.24, -0.34 + 0.62 * d ** 3) : 0.26 * exp(-(d - 1) * 6)) * ss(1.7, 1.2, d); } return s; };
/** Honeycomb: how far in from the edge of its cell this is (0 to 1), and which cell. */
const hexes = (u, v) => {
  const q = u * 1.1547, a = v + u * 0.57735, x = floor(q), y = floor(a), fx = q - x, fy = a - y;
  // The nearest of the four middles round here.
  let best = 9, next = 9, id = 0;
  for (let i = -1; i < 3; i += 1) for (let j = -1; j < 3; j += 1) {
    const X = x + i, Y = y + j, px = X / 1.1547, py = Y - px * 0.57735, d = hypot(u - px, v - py);
    if (d < best) { next = best; best = d; id = X * 71 + Y * 137; } else if (d < next) next = d;
  }
  return { in: clamp((next - best) * 1.35), id: abs(sin(id * 12.9898) * 43758.5453) % 1, fx, fy };
};

// ---- The worlds ----
// Each gives a place on the ground (x to the right, y up, z towards you) a colour `c`, a height `h`, and light of its own `e`.
const EPIC = [unit(0.03, 0.8, 0.55), unit(-0.5, 0.72, 0.45), unit(0.62, 0.7, 0.3)];
const WORLDS = {
  // Sound going out over a dark sea, from where somebody is speaking.
  arena: { air: '#7f8bff', sun: [-0.5, 0.78, -0.28], land: ([x, y, z]) => {
    let h = 0, e = 0;
    EPIC.forEach((p, k) => {
      const a = acos(min(1, x * p[0] + y * p[1] + z * p[2])), far = exp(-a * (k ? 7 : 2.6)), beat = sin(a * 88 + fbm(x * 3, y * 3, z * 3) * 1.2);
      h += beat * far * 0.0075 * (k ? 0.6 : 1);
      e += ss(0.8, 1, sin(a * 22 - 0.6)) * ss(0.4, 1, beat) * far * (k ? 0.5 : 1);
    });
    const deep = 0.5 + fbm(x * 2.2 + 3, y * 2.2, z * 2.2, 5);
    return { c: ramp(['#0b0a30', '#1c1a63', '#3a36a8'], deep), h: h + fbm(x * 30, y * 30, z * 30, 3) * 0.0012, e: dim('#ffc95c', e * 1.3) };
  } },
  // A giant with rings like the grooves of a record.
  karaoke: { air: '#ff8fc0', sun: [-0.55, 0.74, -0.2], ring: { n: unit(0.16, 0.6, 0.78), from: 1.2, to: 1.64, ink: ['#ffd0e4', '#c2447f', '#ffb0d2', '#7a2358'] }, land: ([x, y, z]) => ({ c: giant(x * 0.9 + 0.2, y, z, ['#1c0320', '#5a0c40', '#a82a68', '#e87aa8', '#ffd3e3'], 34, 4.6, 2), h: 0, e: NONE }) },
  // Wax and honey.
  bee: { air: '#ffc861', sun: [-0.5, 0.78, -0.26], land: ([x, y, z]) => {
    // Laid flat round a point in front, so the cells stay even where they are seen best.
    const t = 0.72, up = y * cos(t) - z * sin(t), out = y * sin(t) + z * cos(t), far = acos(clamp(out, -1, 1)) / max(1e-6, hypot(x, up));
    const cell = hexes(x * far * 15, up * far * 15), wax = ss(0.16, 0.05, cell.in), full = cell.id > 0.34, dome = ss(0, 0.8, cell.in);
    const c = wax > 0.5 ? '#7a4307' : full ? ramp(['#8a4a05', '#c97a10', '#eda321', '#ffc94d'], cell.id * 0.7 + dome * 0.3) : '#2b1503';
    return { c: blend(c, '#5c3206', wax * 0.5 + 0.2 * fbm(x * 40, y * 40, z * 40)), h: (wax * 0.011 + (full ? dome * 0.006 : -dome * 0.014)), e: dim('#ff9d1f', cell.id > 0.8 ? dome * 0.75 : 0), wet: full && wax < 0.5 ? 0.8 : 0.1 };
  } },
  // One half says one thing, the other half another.
  bluff: { air: '#9ff2e4', sun: [-0.4, 0.8, -0.3], land: ([x, y, z]) => {
    const seam = x - 0.02 + fbm(x * 3, y * 5, z * 5, 5) * 0.2, side = ss(-0.012, 0.012, seam), hot = exp(-abs(seam) * 90);
    const [a, b, c] = swirl(x, y, z, 0.3, 2.4, 5), foam = ss(0.02, 0.34, fbm(a * 3, b * 6, c * 3, 5));
    const calm = blend(ramp(['#04292e', '#0b6a6c', '#3fc7bb'], 0.5 + fbm(a * 2, b * 2, c * 2, 5)), '#e9fffb', foam * 0.75);
    const q = cells(a * 5, b * 5, c * 5), crack = ss(0.09, 0, q.d2 - q.d1), dry = ramp(['#3a0a1c', '#8a2240', '#c9526a'], 0.42 + 0.3 * q.id + fbm(x * 8, y * 8, z * 8, 4));
    return { c: blend(calm, dry, side), h: mix(foam * 0.004, -crack * 0.012 + fbm(x * 9, y * 9, z * 9, 5) * 0.012, side), e: plus(dim('#ff5a6e', crack * side * 0.5), dim('#fff2d0', hot * 1.2)), wet: 0.5 * (1 - side) };
  } },
  // A world with weather, towns with their lights on, and a moon to tell stories under.
  story: { air: '#86b6ff', sun: [-0.62, 0.66, -0.42], land: ([x, y, z]) => {
    const [a, b, c] = swirl(x, y, z, 0.3, 1.9, 5), h = fbm(a * 2.1 + 2.4, b * 2.1, c * 2.1, 7) + 0.02, dry = h > 0.03;
    const rock = ridge(x * 7, y * 7, z * 7, 5), ground = dry ? ramp(['#8a7a4a', '#3f7a3a', '#2a5a34', '#6a5a40', '#e8ecf6'], clamp((h - 0.03) * 2.8 + (rock - 0.5) * 0.2)) : ramp(['#051a4a', '#0a3a86', '#1a74b8'], ss(-0.4, 0.03, h));
    const [d, e, g] = swirl(x, y * 1.4, z, 0.5, 2.3, 11), cloud = ss(0.05, 0.36, fbm(d * 3, e * 4.6, g * 3, 6));
    const q = cells(x * 60, y * 60, z * 60), town = dry ? ss(0.25, 0.08, q.d1) * ss(0.02, 0.24, fbm(x * 6 + 4, y * 6, z * 6, 3)) * (0.4 + q.id) : 0;
    return { c: blend(ground, '#ffffff', cloud * 0.92), h: (dry ? 0.004 + rock * 0.014 : 0) * (1 - cloud) + cloud * 0.004, e: dim('#ffb45a', town * (1 - cloud) * 1.6), wet: dry || cloud > 0.2 ? 0 : 0.8, night: true };
  } },
  // Two of them, face to face, with a star between.
  debate: { air: '#8fb8ff', two: true },
  // Somebody is speaking, and this is all you get to see of them.
  voice: { air: '#b79bff', sun: [-0.5, 0.7, -0.5], veil: true, land: ([x, y, z]) => {
    const [a, b, c] = swirl(x, y, z, 0.4, 2, 3), n = 0.5 + fbm(a * 2, b * 5, c * 2, 6);
    return { c: ramp(['#0c0824', '#241452', '#4a2b8e', '#8f6fd0'], n), h: 0, e: NONE };
  } },
  // A town that is all market, and never shuts.
  market: { air: '#5cc8e8', sun: [-0.6, 0.66, -0.55], land: ([x, y, z]) => {
    const q = cells(x * 9, y * 9, z * 9), lane = ss(0.09, 0.02, q.d2 - q.d1), r = cells(x * 34 + 3, y * 34, z * 34), alley = ss(0.12, 0.02, r.d2 - r.d1), s = cells(x * 95, y * 95, z * 95), lamp = ss(0.34, 0.1, s.d1);
    const busy = ss(-0.12, 0.28, fbm(x * 2.6 + 1, y * 2.6, z * 2.6, 4)), tint = r.id < 0.25 ? '#ff7ac6' : r.id < 0.45 ? '#5be7ff' : '#ffc35a';
    return { c: ramp(['#04131f', '#0b2f40', '#14566a'], 0.4 + fbm(x * 5, y * 5, z * 5, 5) + r.id * 0.15), h: -alley * 0.003, e: plus(dim('#ffb648', lane * busy * 1.1 + lamp * alley * busy), dim(tint, lamp * busy * 1.5 + ss(0.7, 1, r.id) * 0.2 * busy)), night: true };
  } },
  // The hottest seat there is.
  roast: { air: '#ff7a45', sun: [-0.45, 0.72, -0.5], land: ([x, y, z]) => {
    const [a, b, c] = swirl(x, y, z, 0.24, 2.6, 7), q = cells(a * 4.4, b * 4.4, c * 4.4), r = cells(a * 12 + 3, b * 12, c * 12);
    const flow = max(ss(0.14, 0.01, q.d2 - q.d1), 0.6 * ss(0.1, 0, r.d2 - r.d1)) * ss(-0.3, 0.1, noise(x * 3, y * 3, z * 3 + 3)), crust = ridge(x * 8, y * 8, z * 8, 5);
    return { c: ramp(['#160709', '#3a1414', '#6a2a22'], crust * 0.9), h: crust * 0.016 - flow * 0.014, e: ramp(['#000000', '#b01c06', '#ff6a12', '#ffd977'], flow).map((v) => v * 1.7) };
  } },
  // The sun coming up over the finish.
  win: { air: '#ffd58a', sun: [0, 0.72, -0.62], dawn: true, land: ([x, y, z]) => {
    const [a, b, c] = swirl(x, y, z, 0.26, 2, 9), h = fbm(a * 2.2, b * 2.2, c * 2.2, 6), rock = ridge(x * 8, y * 8, z * 8, 5), q = cells(x * 70, y * 70, z * 70);
    return { c: ramp(['#1c1430', '#6a4a2c', '#d99a34', '#ffe2a0'], 0.45 + h * 1.1 + (rock - 0.5) * 0.3), h: rock * 0.013, e: dim('#ffc35a', ss(0.24, 0.08, q.d1) * ss(0.02, 0.2, h) * 1.3), night: true };
  } },
  bird: { air: '#9fe4ff', sun: [-0.5, 0.78, -0.16], land: ([x, y, z]) => {
    const [a, b, c] = swirl(x, y * 1.4, z, 0.45, 2.3, 11), cloud = ss(-0.02, 0.36, fbm(a * 3, b * 5, c * 3, 6));
    return { c: blend(ramp(['#063a6e', '#0f79b8', '#4fc3ec'], 0.5 + fbm(x * 3, y * 3, z * 3, 5)), '#ffffff', cloud), h: cloud * 0.009, e: NONE, wet: 0.7 * (1 - cloud) };
  } },
  trivia: { air: '#ffb46a', sun: [-0.5, 0.76, -0.22], ring: { n: unit(-0.2, 0.52, 0.83), from: 1.26, to: 1.5, ink: ['#ffe0a0', '#c9782c', '#ffc35a'] }, land: ([x, y, z]) => ({ c: giant(x, y, z, ['#3a0a3a', '#8a1f5a', '#e0594a', '#ffb04a', '#ffe9b0'], 26, 4.2, 6), h: 0, e: NONE }) },
  asteroid: { air: '#8fb0d8', thin: true, sun: [-0.62, 0.7, -0.3], rocks: 34, land: ([x, y, z]) => {
    const d = holes(x, y, z);
    return { c: ramp(['#2a2c36', '#5c5e6c', '#a8a49c'], 0.5 + fbm(x * 4, y * 4, z * 4, 6) * 0.9 + d * 1.6), h: d * 0.5 + fbm(x * 26, y * 26, z * 26, 4) * 0.004, e: NONE };
  } },
};
const ICE = ([x, y, z]) => { const [a, b, c] = swirl(x, y, z, 0.26, 2.2, 6), q = cells(a * 4, b * 4, c * 4), crack = ss(0.07, 0, q.d2 - q.d1); return { c: blend(ramp(['#0a2a78', '#1f6fd0', '#8fd0ff', '#ffffff'], 0.44 + fbm(a * 2.4, b * 4, c * 2.4, 6) * 1.2), '#0a3aa0', crack * 0.6), h: -crack * 0.01 + fbm(x * 8, y * 8, z * 8, 5) * 0.01, e: dim('#4fb0ff', crack * 0.25), wet: 0.6 }; };
const RUST = ([x, y, z]) => { const [a, b, c] = swirl(x, y, z, 0.24, 2.6, 7), crust = ridge(x * 6, y * 6, z * 6, 5), q = cells(a * 4.4, b * 4.4, c * 4.4), flow = ss(0.09, 0, q.d2 - q.d1) * ss(-0.2, 0.2, noise(x * 3, y * 3, z * 3)); return { c: ramp(['#3a0810', '#8a1f2c', '#d9584a', '#ffb494'], 0.36 + crust * 0.45 + fbm(a * 2, b * 2, c * 2, 5) * 0.7), h: crust * 0.018 - flow * 0.01, e: dim('#ff5a2a', flow * 0.9) }; };
const MOON = ([x, y, z]) => { const d = holes(x * 0.7, y * 0.7, z * 0.7); return { c: ramp(['#55576a', '#a5a6b6', '#efeef4'], 0.55 + fbm(x * 1.6 + 4, y * 1.6, z * 1.6, 5) * 1.1), h: d * 0.6, e: NONE }; };

/** One ball, seen from far away: its light, and how much of what is behind it shows through. */
const ball = (px, py, { x: cx, y: cy, r, land, sun, air, thin, airy = 1 }) => {
  const dx = (px - cx) / r, dy = (cy - py) / r, d = hypot(dx, dy), L = unit(...sun);
  const edge = [dx / (d || 1), dy / (d || 1), 0], day = ss(-0.35, 0.75, dot(edge, L)), glow = ink(air);
  if (d >= 1) {
    // The air outside: thin and bright at the ground, and nearly nothing a little way up.
    const up = (d - 1) * r / 1050, a = (exp(-up / 0.0045) * 0.95 + exp(-up / 0.02) * 0.34 + exp(-up / 0.07) * 0.1) * day * airy * (thin ? 0.14 : 1);
    return a < 0.003 ? null : { c: glow.map((v) => mix(v, 1, exp(-up / 0.003) * 0.55)), a: clamp(a) };
  }
  const n = [dx, dy, sqrt(1 - d * d)], here = land(n);
  let bent = n;
  if (here.h) {
    // Tilts the ground by looking a little to either side.
    const k = 0.0016 * (1050 / r) ** 0.5, s = unit(n[2], 0, -n[0]), t = [n[1] * s[2], n[2] * s[0] - n[0] * s[2], -n[1] * s[0]];
    const hs = land(unit(...plus(n, s, k))).h - here.h, ht = land(unit(...plus(n, t, k))).h - here.h;
    bent = unit(...plus(plus(n, s, (-hs / k) * 0.8), t, (-ht / k) * 0.8));
  }
  const lit = dot(bent, L), whole = dot(n, L), light = max(0, lit) * ss(-0.12, 0.12, whole) * 1.5 + 0.018, rim = (1 - n[2]) ** 3 * (thin ? 0.15 : 1);
  let c = ink(here.c).map((v) => v * light);
  if (here.wet) { const half = unit(L[0], L[1], L[2] + 1); c = plus(c, [1, 0.96, 0.88], max(0, dot(bent, half)) ** 60 * here.wet * 0.8 * ss(-0.05, 0.2, whole)); }
  c = plus(c, ink(here.e), here.night ? ss(0.42, 0.05, whole) : 1);
  c = plus(c, glow, (rim * 0.85 + 0.05 * (1 - n[2])) * ss(-0.3, 0.6, whole));
  return { c: c.map((v) => mix(v, 1, exp(-(1 - d) * r / 3) * day * (thin ? 0 : 0.35))), a: 1 };
};
const over = (top, under) => { if (!top) return under; if (!under) return top; const a = top.a + under.a * (1 - top.a); return { c: top.c.map((v, i) => (v * top.a + under.c[i] * under.a * (1 - top.a)) / (a || 1)), a }; };

/** The rings round a giant. In front of it, behind it, and in its shadow. */
const ringAt = (px, py, ring, sun) => {
  const x = (px - W / 2) / R, y = (TOP + R - py) / R, z = -(x * ring.n[0] + y * ring.n[1]) / ring.n[2], r = hypot(x, y, z);
  if (r < ring.from || r > ring.to) return null;
  const k = (r - ring.from) / (ring.to - ring.from), groove = 0.55 + 0.45 * noise(k * 46, 3) + 0.3 * sin(k * 210), gap = ss(0.012, 0.03, abs(k - 0.62));
  const L = unit(...sun), along = x * L[0] + y * L[1] + z * L[2], off = sqrt(max(0, r * r - along * along)), shade = along < 0 && off < 1 ? 0.08 : 1;
  return { front: z > 0, c: ramp(ring.ink, k).map((v) => v * (0.5 + groove * 0.5) * shade), a: clamp(ss(0, 0.05, k) * ss(1, 0.93, k) * gap * (0.3 + groove * 0.5)) * 0.62 };
};

const spin = rng(5), STONES = Array.from({ length: 60 }, () => ({ x: spin() * W, y: 40 + spin() ** 0.8 * 300, r: 3 + spin() ** 4 * 30, s: spin() * 90 }));
const stoneAt = (px, py, n, sun) => {
  for (const o of STONES.slice(0, n)) {
    const dx = (px - o.x) / o.r, dy = (o.y - py) / o.r, d = hypot(dx, dy); if (d > 1.35) continue;
    const a = atan2(dy, dx), edge = 0.82 + 0.3 * noise(cos(a) * 1.3 + o.s, sin(a) * 1.3, 2) + 0.1 * noise(cos(a) * 4 + o.s, sin(a) * 4, 5); if (d > edge) continue;
    const z = sqrt(max(0, 1 - (d / edge) ** 2)), n = unit(dx / edge + fbm(dx * 2 + o.s, dy * 2, z, 3) * 0.9, dy / edge + fbm(dx * 2, dy * 2 + o.s, z, 3) * 0.9, z);
    return { c: ink('#a39a90').map((v) => v * (max(0, dot(n, unit(sun[0], sun[1], 0.25))) * 1.3 + 0.03)), a: ss(0, 1.6, (edge - d) * o.r) };
  }
  return null;
};

const paint = (world) => (px, py) => {
  if (world.two) {
    const star = { c: [1, 0.96, 0.9], a: 0 }, dx = px - W / 2, dy = py - 560, d = hypot(dx, dy);
    star.a = clamp(exp(-d / 13) * 1.4 + exp(-d / 70) * 0.5 + exp(-abs(dy) / 2.2 - abs(dx) / 170) * 0.6 + exp(-abs(dx) / 2.2 - abs(dy) / 150) * 0.5);
    const left = ball(px, py, { x: W / 2 - 575, y: 900, r: 545, land: (p) => ICE([p[0] + 0.1, p[1], p[2]]), sun: [0.86, 0.42, 0.02], air: '#7fc0ff' });
    const right = ball(px, py, { x: W / 2 + 575, y: 900, r: 545, land: RUST, sun: [-0.86, 0.42, 0.02], air: '#ff8f74' });
    return over(over(left, right), star);
  }
  const L = world.sun;
  let sky = null;
  for (const m of world.moons ?? []) sky = over(ball(px, py, { x: m.x, y: m.y, r: m.r, land: MOON, sun: [-0.7, 0.42, 0.5], air: world.air, thin: true }), sky);
  if (world.rocks) sky = over(stoneAt(px, py, world.rocks, L), sky);
  if (world.veil) {
    // A voice, drawn in northern lights.
    const x = (px - W / 2) / W, up = TOP + R - sqrt(max(0, R * R - (px - W / 2) ** 2)) - py, say = abs(sin(x * 31) * cos(x * 13 + 1)) * 0.75 + abs(noise(x * 26, 4)) * 0.8, tall = 60 + 230 * say * ss(0.5, 0.1, abs(x));
    if (up > -6) { const line = 0.55 + 0.45 * noise(px * 0.13, py * 0.004, 2) + 0.35 * noise(px * 0.4, 9), k = up / tall; sky = over(sky, { c: ramp(['#e6dcff', '#b88cff', '#ff7ac6', '#ff7ac6'], k * 0.8), a: clamp(exp(-k * 1.35) * line * 1.25 * ss(-6, 6, up)) }); }
  }
  if (world.dawn) {
    const dx = px - W / 2, dy = py - TOP + 4, d = hypot(dx, dy), a = atan2(dy, dx), ray = 0.6 + 0.4 * noise(cos(a) * 9, sin(a) * 9, 3);
    sky = over({ c: ramp(['#fffdf4', '#ffe3a0', '#ffb04a'], d / 420), a: clamp(exp(-d / 26) * 1.7 + exp(-d / 105) * 0.62 * ray + exp(-d / 330) * 0.2 + exp(-abs(dy) / 2.6 - abs(dx) / 260) * 0.5) }, sky);
  }
  const ring = world.ring && ringAt(px, py, world.ring, L), home = ball(px, py, { x: W / 2, y: TOP + R, r: R, ...world });
  let all = ring && !ring.front ? over(home, over(ring, sky)) : over(home, sky);
  if (ring && ring.front) all = over(ring, all);
  if (world.dawn && all) { const d = hypot(px - W / 2, (py - TOP) * 1.5); all = { c: plus(all.c, [1, 0.8, 0.46], exp(-d / 60) * 0.7 + exp(-d / 220) * 0.16), a: all.a }; }
  return all;
};

const OUT = fileURLToPath(new URL('../../public/space/homes/', import.meta.url));
if (names.length !== 1) {
  mkdirSync(OUT, { recursive: true });
  const queue = names.length ? names : Object.keys(WORLDS), self = fileURLToPath(import.meta.url);
  // Leaves two cores for whatever else this computer is doing.
  const next = () => { const n = queue.shift(); if (n) spawn(process.execPath, [self, n, ...(draft ? ['--draft'] : [])], { stdio: 'inherit' }).on('exit', next); };
  for (let i = 0; i < 6; i += 1) next();
} else {
  const name = names[0], at = paint(WORLDS[name]), k = draft ? 0.5 : 1, w = W * k, h = H * k, raw = Buffer.alloc(w * h * 4), t0 = Date.now();
  const out = (v) => { const x = v > 0.7 ? 0.7 + 0.3 * (1 - exp(-(v - 0.7) / 0.3)) : max(0, v); return Math.round(255 * clamp(x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)); };
  for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) {
    // Finer along the edge of the planet, where steps would show.
    let r = 0, g = 0, b = 0, a = 0; const rim = hypot((i + 0.5) / k - W / 2, (j + 0.5) / k - TOP - R) - R, S = !draft && (abs(rim) < 3 || WORLDS[name].two || WORLDS[name].moons) ? 2 : 1;
    for (let s = 0; s < S * S; s += 1) { const p = at((i + ((s % S) + 0.5) / S) / k, (j + (floor(s / S) + 0.5) / S) / k); if (p) { r += p.c[0] * p.a; g += p.c[1] * p.a; b += p.c[2] * p.a; a += p.a; } }
    const o = (j * w + i) * 4; if (!a) continue;
    // Towards the bottom it goes out of sight, for the words and buttons that sit there.
    raw[o] = out(r / a); raw[o + 1] = out(g / a); raw[o + 2] = out(b / a); raw[o + 3] = Math.round((a / (S * S)) * 255 * ss(H, H - 190, (j + 0.5) / k) * ss(0, 150, (j + 0.5) / k));
  }
  writeFileSync(`${OUT}${name}.raw`, raw);
  execFileSync('python', ['-c', 'from PIL import Image; import sys; p=sys.argv[1]; Image.frombytes("RGBA", (int(sys.argv[2]), int(sys.argv[3])), open(p+".raw","rb").read()).save(p+".webp", quality=80, method=6, alpha_quality=85)', `${OUT}${name}`, String(w), String(h)]);
  rmSync(`${OUT}${name}.raw`);
  console.log(name, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
