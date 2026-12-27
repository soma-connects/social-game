// Turns soft shapes into smooth 3D skins (surface nets) and packs them small.
import { gzipSync } from 'node:zlib';

const { min, max, abs, hypot, ceil, round } = Math;

// ---- Soft shapes: each is a function (x, y, z) => how far away the surface is, below zero inside ----
/** An egg: middle, then how far it reaches on each side. */
export const egg = ([a, b, c], [p, q, r]) => (x, y, z) => { const X = (x - a) / p, Y = (y - b) / q, Z = (z - c) / r, k = hypot(X, Y, Z); return k < 1e-6 ? -min(p, q, r) : (k * (k - 1)) / hypot(X / p, Y / q, Z / r); };
/** A rounded stick from one point to another, thicker at one end. */
export const stick = ([a, b, c], [p, q, r], ra, rb = ra) => { const X = p - a, Y = q - b, Z = r - c, n = X * X + Y * Y + Z * Z || 1; return (x, y, z) => { const t = min(1, max(0, ((x - a) * X + (y - b) * Y + (z - c) * Z) / n)); return hypot(x - a - X * t, y - b - Y * t, z - c - Z * t) - ra - (rb - ra) * t; }; };
/** A line of sticks through points [x, y, z, thickness]. */
export const cord = (list) => { const s = list.slice(1).map((q, i) => stick(list[i], q, list[i][3], q[3])); return (x, y, z) => { let d = 9; for (const f of s) d = min(d, f(x, y, z)); return d; }; };
/** A ring lying flat round the y axis, squeezed front to back. */
export const hoop = (y0, r, t, flat = 1, z0 = 0) => (x, y, z) => hypot(hypot(x, (z - z0) / flat) - r, y - y0) - t;
export const melt = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - (h * h * k) / 4; };
export const carve = (a, b, k) => { const h = max(k - abs(-b - a), 0) / k; return max(a, -b) + (h * h * k) / 4; };

/** Makes the skin of a shape inside a box. `cell` is how fine it is. */
export const skin = (f, lo, hi, cell) => {
  const [nx, ny, nz] = lo.map((v, a) => ceil((hi[a] - v) / cell / 4) * 4 + 1), at = (i, j, k) => i + nx * (j + ny * k), val = new Float32Array(nx * ny * nz).fill(1), P = (i, a) => lo[a] + i * cell, far = cell * 4 * 2.2;
  for (let k = 0; k < nz - 1; k += 4) for (let j = 0; j < ny - 1; j += 4) for (let i = 0; i < nx - 1; i += 4) { if (abs(f(P(i + 2, 0), P(j + 2, 1), P(k + 2, 2))) > far) continue; for (let c = k; c <= k + 4; c += 1) for (let b = j; b <= j + 4; b += 1) for (let a = i; a <= i + 4; a += 1) { const q = at(a, b, c); if (val[q] === 1) val[q] = f(P(a, 0), P(b, 1), P(c, 2)); } }
  const pos = [], idx = [], id = new Int32Array(nx * ny * nz).fill(-1), E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k += 1) for (let j = 0; j < ny - 1; j += 1) for (let i = 0; i < nx - 1; i += 1) {
    let neg = 0; for (let c = 0; c < 8; c += 1) { v[c] = val[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (v[c] < 0) neg += 1; } if (!neg || neg === 8) continue;
    let x = 0, y = 0, z = 0, m = 0; for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; m += 1; }
    id[at(i, j, k)] = pos.length / 3; pos.push(P(i + x / m, 0), P(j + y / m, 1), P(k + z / m, 2)); }
  const quad = (a, b, c, d, turn) => { if (min(a, b, c, d) >= 0) turn ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k += 1) for (let j = 1; j < ny - 1; j += 1) for (let i = 1; i < nx - 1; i += 1) { const s = val[at(i, j, k)] < 0;
    if (s !== val[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== val[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== val[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s); }
  // Pull every point onto the real surface and take the slope there, so the light runs smoothly over it.
  const n = pos.length / 3, nor = new Float32Array(n * 3), e = cell * 0.22;
  for (let i = 0; i < n; i += 1) { let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gx, gy, gz;
    for (let r = 0; r < 2; r += 1) { gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e); const l = hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; if (!r) { const s = max(-cell, min(cell, f(x, y, z))) * 0.9; x -= gx * s; y -= gy * s; z -= gz * s; } }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nor[i * 3] = gx; nor[i * 3 + 1] = gy; nor[i * 3 + 2] = gz; }
  return { pos, nor, idx };
};

/**
 * Packs skins into one squeezed file: a line of JSON that says what is where, then the numbers.
 * Points are whole numbers in 1/`fine` of a unit, slopes are rounded to 1/`slope`, and corners are kept as the step from the one before, which squeezes well.
 */
export const pack = (parts, extra = {}, fine = 900, slope = 31) => {
  const list = [], blobs = [];
  for (const [name, m] of Object.entries(parts)) {
    const n = m.pos.length / 3; if (n > 65535) throw Error(`${name}: too many points (${n})`);
    // Number the points in the order the triangles use them, so neighbours sit together.
    const turn = new Int32Array(n).fill(-1), order = []; for (const i of m.idx) if (turn[i] < 0) { turn[i] = order.length; order.push(i); }
    const p = new Int16Array(order.length * 3), s = new Int8Array(order.length * 3), t = new Int16Array(m.idx.length); let last = 0;
    for (let a = 0; a < 3; a += 1) { let was = 0; order.forEach((from, i) => { const v = round(m.pos[from * 3 + a] * fine); p[a * order.length + i] = v - was; was = v; s[a * order.length + i] = round(m.nor[from * 3 + a] * slope); }); }
    m.idx.forEach((q, i) => { t[i] = turn[q] - last; last = turn[q]; });
    list.push([name, order.length, m.idx.length]); blobs.push(Buffer.from(p.buffer), Buffer.from(t.buffer), Buffer.from(s.buffer)); if (blobs.at(-1).length % 2) blobs.push(Buffer.from([0]));
  }
  let head = JSON.stringify({ fine, slope, parts: list, ...extra }); if (head.length % 2 === 0) head += ' ';
  return gzipSync(Buffer.concat([Buffer.from(`${head}\n`), ...blobs]), { level: 9 });
};
