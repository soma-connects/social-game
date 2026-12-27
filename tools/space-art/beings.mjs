// Sculpts the great beings that watch the game: Sun, Moon, Elder, Night and Horn.
//
//   node tools/space-art/beings.mjs
//
// One unit is about the height of a head. They face +z. Every being is a face, its regalia and a robe.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { carve, cord, egg, hoop, melt, pack, skin, stick } from './sculpt.mjs';

const { min, max, abs, sin, cos, atan2, hypot, PI } = Math, clamp = (v) => min(1, max(0, v));

/** A calm, heavy face like the old bronze heads. It is the same on both sides, so only one half is described. */
const face = ({ wide = 1, jaw = 1, lip = 1, nose = 1, brow = 1, long = 1, ears = true } = {}) => {
  const list = [
    [egg([0, 0.16, -0.06], [0.385, 0.46, 0.45])], [egg([0, -0.2, 0.04], [0.29 * jaw, 0.36, 0.33]), 0.14], [egg([0.2, -0.09, 0.25], [0.125, 0.1, 0.12]), 0.1], [egg([0, -0.47, 0.235], [0.12 * jaw, 0.08, 0.09]), 0.09],
    [stick([0.05, 0.12, 0.392], [0.275, 0.13, 0.27], 0.042 * brow, 0.034 * brow), 0.06]];
  const socket = egg([0.172, 0.01, 0.43], [0.12, 0.066, 0.095]), lid = egg([0.17, 0, 0.306], [0.107, 0.064, 0.08]), slit = egg([0.17, -0.004, 0.4], [0.087, 0.029, 0.075]);
  const later = [
    [cord([[0, 0.1, 0.39, 0.03], [0, -0.13, 0.478, 0.047 * nose]]), 0.05], [egg([0, -0.145, 0.485], [0.06 * nose, 0.05, 0.055]), 0.03], [egg([0.06 * nose, -0.165, 0.435], [0.042 * nose, 0.036, 0.046]), 0.025],
    [egg([0, -0.3, 0.33], [0.17, 0.12, 0.1]), 0.08], [cord([[0, -0.268, 0.43, 0.023 * lip], [0.045, -0.258, 0.427, 0.027 * lip], [0.125, -0.3, 0.358, 0.011]]), 0.018], [cord([[0, -0.338, 0.417, 0.035 * lip], [0.06, -0.332, 0.402, 0.029 * lip], [0.122, -0.304, 0.354, 0.011]]), 0.018]];
  const cut = [[cord([[0, -0.3, 0.462, 0.008], [0.06, -0.295, 0.442, 0.008], [0.135, -0.303, 0.37, 0.007]]), 0.012], [egg([0.03, -0.197, 0.465], [0.018, 0.014, 0.024]), 0.01]];
  const ear = egg([0.392, -0.01, -0.03], [0.045, 0.14, 0.088]), hollow = egg([0.442, 0.01, -0.012], [0.026, 0.085, 0.048]), neck = stick([0, -0.35, -0.08], [0, -1.05, -0.1], 0.2, 0.235);
  return (X, y0, z) => {
    const x = abs(X) / wide, y = y0 / long; let d = list[0][0](x, y, z); for (let i = 1; i < list.length; i += 1) d = melt(d, list[i][0](x, y, z), list[i][1]);
    if (ears) d = melt(d, carve(ear(x, y, z), hollow(x, y, z), 0.02), 0.03);
    d = carve(d, socket(x, y, z), 0.05); d = melt(d, lid(x, y, z), 0.018); for (const [f, k] of later) d = melt(d, f(x, y, z), k); for (const [f, k] of cut) d = carve(d, f(x, y, z), k);
    d = carve(d, slit(x, y, z), 0.01); return melt(d, neck(x, y, z), 0.09) * min(wide, long, 1);
  };
};
const LIFT = 0.2;
const both = (f) => (x, y, z) => f(abs(x), y, z), join = (list, k = 0) => (x, y, z) => { let d = 9; for (const f of list) d = k ? melt(d, f(x, y, z), k) : min(d, f(x, y, z)); return d; };

/** Broad shoulders under a robe that falls in folds and goes on down into the dark. */
const robe = ({ wide = 1, hood = null, folds = 13 } = {}) => {
  const top = [egg([0, -1.12, -0.12], [0.5 * wide, 0.22, 0.36]), stick([0.22, -1.12, -0.12], [0.86 * wide, -1.4, -0.12], 0.2, 0.25), stick([0.86 * wide, -1.4, -0.12], [1.02 * wide, -2.6, 0.02], 0.25, 0.32), egg([0, -2.1, -0.08], [0.95 * wide, 1.25, 0.52])];
  return (X, y0, z) => { const x = abs(X), y = y0 - LIFT; let d = top[0](x, y, z); for (let i = 1; i < top.length; i += 1) d = melt(d, top[i](x, y, z), 0.24); if (hood) d = melt(d, hood(x, y0, z), 0.22);
    const a = atan2(x, z + 0.12), low = clamp((-1.05 - y) / 1.1); return (d + low * 0.05 * sin(a * folds + y * 1.3 + sin(y * 3) * 0.4)) * 0.8; };
};
// Beads are not part of the skins: they are listed one by one [x, y, z, which way it points (3), thickness, length] and drawn as copies of one little ball.
const beads = {}, string = (name, at, way, r, long = r) => (beads[name] ??= []).push([...at, ...way, r, long]);
/** Rows of long beads lying on the cloth, each row a step further from the throat. */
const collar = (name, cloth, rows, from = 0.36, r = 0.038) => {
  const on = (R, a) => { let lo = -1.5, hi = 1.4; const at = (e) => [sin(a) * cos(e) * R, -0.78 + sin(e) * R, cos(a) * cos(e) * R - 0.1]; for (let i = 0; i < 24; i += 1) { const e = (lo + hi) / 2; if (cloth(...at(e)) > r * 0.4) hi = e; else lo = e; } return at(lo); };
  for (let i = 0; i < rows; i += 1) { const R = from + i * r * 3.5, n = Math.round((R * 2 * PI) / (r * 2.15)); for (let k = 0; k < n; k += 1) { const a = ((k + (i % 2) / 2) / n) * 2 * PI - PI; if (abs(a) > 2.1) continue; const p = on(R, a), q = on(R + 0.03, a), l = hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); string(name, p, [(q[0] - p[0]) / l, (q[1] - p[1]) / l, (q[2] - p[2]) / l], r, r * 1.7); } }
};

const parts = {}, box = (a, b) => [a, b], FACE = box([-0.62, -0.98, -0.66], [0.62, 0.72, 0.62]), ROBE = box([-1.5, -2.45, -0.85], [1.5, 0.95, 0.75]);
const add = (name, f, [lo, hi], cell) => { parts[name] = skin(f, lo, hi, cell); }, fine = 0.031, mid = 0.037, wide = 0.085;

// ---- Sun: a gold face in a wheel of flames ----
{ const n = 28, ring = (x, y, z) => { const Y = y - 0.08, r = hypot(x, Y), a = ((atan2(x, Y) / (2 * PI)) * n + 100) % 1 - 0.5, odd = Math.floor((atan2(x, Y) / (2 * PI)) * n + 100) % 2, long = odd ? 0.62 : 0.4, t = clamp((r - 0.66) / long), sway = odd ? 0.05 * sin(t * PI * 1.6) : 0, side = a * ((2 * PI) / n) * r - sway, w = (odd ? 0.066 : 0.046) * (1 - t) ** 0.8 + 0.004;
    const flame = r < 0.62 ? 9 : hypot(max(0, abs(side) - w * 0.4), z + 0.2) - w * 0.75 + max(0, r - 0.66 - long); const disc = (hypot((r - 0.605) / 0.12, (z + 0.2) / 0.042) - 1) * 0.04; let d = min(disc, flame * 0.75); d = min(d, hypot(r - 0.52, z + 0.17) - 0.036, hypot(r - 0.695, z + 0.17) - 0.03); return d; }, cloth = robe({ wide: 1.04 });
  add('sun.face', face({ wide: 1.04, lip: 1.05 }), FACE, fine); collar('sun', cloth, 5); for (let i = 0; i < 40; i += 1) { const a = (i / 40) * 2 * PI; string('sun.head', [sin(a) * 0.607, 0.08 + cos(a) * 0.607, -0.15], [cos(a), -sin(a), 0], 0.034); }
  add('sun.crown', ring, [[-1.36, -1.3, -0.36], [1.36, 1.46, 0]], mid); add('sun.robe', cloth, ROBE, wide); }

// ---- Moon: a silver face under a veil, the crescent standing on her brow ----
{ const veil = (x, y, z) => { const out = egg([0, 0.12, -0.16], [0.56, 0.68, 0.56])(x, y, z), skirt = stick([0.3, -0.1, -0.22], [0.42, -1.0, -0.16], 0.24, 0.26)(x, y, z), inn = egg([0, -0.05, 0.3], [0.4, 0.62, 0.62])(x, y, z); return carve(melt(out, skirt, 0.2), inn, 0.06); };
  const N = 36, bow = cord(Array.from({ length: N + 1 }, (_, i) => { const t = i / N, a = -PI / 2 + (t - 0.5) * 4.5; return [cos(a) * 0.62, 1.24 + sin(a) * 0.62, 0, 0.012 + 0.115 * sin(t * PI) ** 0.9]; })), moon = (x, y, z) => bow(x, y, (z + 0.02) * 1.5) * 0.66, cloth = robe({ wide: 0.9, hood: veil });
  const band = (x, y, z) => { const q = hypot(x, (z + 0.06) / 1.12), Y = y - 0.36 - 0.1 * clamp(z + 0.1); return hypot(q - 0.4, Y) - 0.03; };
  add('moon.face', face({ wide: 0.94, jaw: 0.9, nose: 0.86, brow: 0.7, ears: false }), FACE, fine); collar('moon', cloth, 6, 0.36, 0.032); string('moon.head', [0, 0.385, 0.425], [0, 1, 0], 0.05, 0.075); for (let i = 1; i < 5; i += 1) for (const s of [-1, 1]) string('moon.head', [s * 0.1 * i, 0.36 - i * 0.014, 0.415 - i * i * 0.014], [0, 1, 0], 0.026, 0.044);
  add('moon.crown', join([moon, band]), [[-0.9, 0.1, -0.6], [0.9, 1.9, 0.62]], mid); add('moon.robe', cloth, ROBE, 0.066); }

// ---- Elder: a bronze king in a tall crown of beads, with a plaited beard ----
{ const wide1 = (y) => { const t = clamp((y - 0.3) / 1.25); return 0.45 + 0.1 * sin(t * PI) - 0.34 * t ** 1.6; }, crown = (x, y, z) => max(hypot(x, (z + 0.08) / 1.08) - wide1(y), y - 1.55, 0.3 - y) * 0.8;
  const top = join([egg([0, 1.68, -0.08], [0.1, 0.14, 0.1]), hoop(1.55, 0.15, 0.035, 1, -0.08), hoop(0.32, 0.5, 0.05, 1.08, -0.08), hoop(0.42, 0.53, 0.032, 1.08, -0.08), hoop(0.98, wide1(0.98) + 0.01, 0.036, 1.08, -0.08), egg([0, 0.68, 0.5], [0.1, 0.13, 0.07]), egg([0, 0.68, 0.57], [0.045, 0.06, 0.04])]);
  for (let y = 0.52, i = 0; y < 1.5; y += 0.088, i += 1) { const R = wide1(y), n = Math.round((R * 2 * PI) / 0.088); if (abs(y - 0.98) > 0.05) for (let k = 0; k < n; k += 1) { const a = ((k + (i % 2) / 2) / n) * 2 * PI; if (abs(a - PI) > 0.9) string('elder.head', [sin(a) * R, y, cos(a) * R * 1.08 - 0.08], [0, 1, 0], 0.04); } }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i += 1) { const a = 0.95 + i * 0.26; for (let y = 0.26, k = 0; y > -0.58 + i * 0.05; y -= 0.078, k += 1) string('elder.head', [s * sin(a) * 0.52, y, cos(a) * 0.54 - 0.08], [0, 1, 0], k % 4 === 3 ? 0.042 : 0.033, 0.04); }
  const beard = both(join([0, 1, 2, 3].map((i) => cord([[0.055 * i, -0.47 + 0.03 * i, 0.27 - 0.022 * i, 0.045], [0.06 * i, -0.62 + 0.02 * i, 0.3 - 0.03 * i, 0.05], [0.05 * i, -0.8 + 0.035 * i, 0.28 - 0.02 * i, 0.034], [0.045 * i, -0.93 + 0.06 * i, 0.26, 0.014]])), 0.02));
  const cloth = robe({ wide: 1.1 });
  add('elder.face', face({ wide: 1.02, jaw: 1.06, lip: 1.16, nose: 1.16, brow: 1.2 }), FACE, fine); collar('elder', cloth, 6, 0.36, 0.042); add('elder.crown', join([crown, top]), [[-0.7, 0.2, -0.76], [0.7, 1.86, 0.7]], 0.046); add('elder.beard', beard, [[-0.4, -1.02, 0], [0.4, -0.3, 0.45]], fine); add('elder.robe', cloth, ROBE, wide); }

// ---- Night: a deep hood with stars where a face should be ----
{ const hood = (x, y, z) => { const out = melt(egg([0, 0.12, -0.12], [0.58, 0.74, 0.6])(x, y, z), stick([0, 0.62, -0.1], [0, 1.02, -0.42], 0.3, 0.06)(x, y, z), 0.3), skirt = stick([0.3, -0.2, -0.16], [0.5, -1.0, -0.14], 0.28, 0.24)(x, y, z), inn = egg([0, -0.02, 0.34], [0.39, 0.6, 0.62])(x, y, z); return carve(melt(out, skirt, 0.2), inn, 0.07); };
  const rim = (x, y, z) => { const a = atan2(x, y + 0.02), r = hypot(x / 0.415, (y + 0.02) / 0.63), Z = 0.33 - 0.12 * (1 - cos(a)) * 0.5; return hypot((r - 1) * 0.46, z - Z - 0.02) - 0.026; };
  const cloth = robe({ wide: 1.06, hood, folds: 9 });
  add('night.face', face({ wide: 0.96, jaw: 0.94, ears: false }), FACE, fine); collar('night', cloth, 3, 0.42, 0.036); add('night.crown', (x, y, z) => (y < -0.55 ? 9 : rim(x, y, z) * 0.7), [[-0.6, -0.7, -0.1], [0.6, 0.8, 0.5]], mid); add('night.robe', cloth, [[-1.6, -2.45, -0.95], [1.6, 1.3, 0.75]], 0.068); }

// ---- Horn: a copper face with the great ridged horns of a ram ----
{ const N = 40, curve = Array.from({ length: N + 1 }, (_, i) => { const t = i / N, a = -0.5 + t * 5.4, r = 0.72 * (1 - t * 0.6); return [0.36 + 0.42 * t + r * 0.55 * (1 - cos(a)) * 0.5 + 0.12 * t, 0.42 + r * sin(a) * 0.95 - 0.1 * t, -0.16 - r * 0.72 * (cos(a) - 0.8) - 0.12, 0.18 * (1 - t) ** 0.72 + 0.012 + 0.012 * sin(t * 92) * (1 - t)]; });
  const horns = both(cord(curve)), cloth = robe({ wide: 1.14 }), band = (x, y, z) => { const q = hypot(x, (z + 0.07) / 1.13), Y = y - 0.43 - 0.08 * clamp(z + 0.1); return min(hypot(q - 0.37, Y) - 0.032, hypot(q - 0.345, Y - 0.07) - 0.02); };
  const plate = both(join([egg([0, 0.5, 0.42], [0.07, 0.12, 0.06]), egg([0.12, 0.47, 0.41], [0.035, 0.06, 0.04]), egg([0.2, 0.45, 0.375], [0.028, 0.045, 0.035])]));
  add('horn.face', face({ wide: 0.98, long: 1.05, jaw: 1.02, nose: 1.1, brow: 1.35 }), [[-0.62, -1.12, -0.68], [0.62, 0.74, 0.64]], fine); collar('horn', cloth, 4, 0.38, 0.05); add('horn.crown', join([horns, band, plate]), [[-1.7, -0.9, -0.95], [1.7, 1.5, 1.05]], 0.041); add('horn.robe', cloth, ROBE, wide); }

// Not .bin: download managers such as IDM take every .bin a page asks for, and the page gets nothing.
const file = pack(parts, { beads: Object.fromEntries(Object.entries(beads).map(([k, l]) => [k, l.flatMap((q) => q.map((v) => Math.round(v * 200)))])) }), out = fileURLToPath(new URL('../../public/space/beings.dat', import.meta.url)); writeFileSync(out, file);
for (const [k, m] of Object.entries(parts)) console.log(k.padEnd(12), m.pos.length / 3, 'points', m.idx.length / 3, 'triangles'); for (const [k, l] of Object.entries(beads)) console.log(k, l.length, 'beads'); console.log(Math.round(file.length / 1024), 'KB');
