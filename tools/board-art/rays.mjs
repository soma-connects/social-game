// Finds what a ray of light hits, quickly. The triangles are sorted into nested boxes first.
const { min, max } = Math;

/** `P` holds nine numbers for every triangle. Everything is kept in shared memory, so several workers can use it at once. */
export const buildBoxes = (P) => {
  const n = P.length / 9, order = new Int32Array(new SharedArrayBuffer(n * 4)), mid = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3);
  for (let t = 0; t < n; t += 1) { order[t] = t; for (let k = 0; k < 3; k += 1) { const a = P[t * 9 + k], b = P[t * 9 + 3 + k], c = P[t * 9 + 6 + k]; lo[t * 3 + k] = min(a, b, c); hi[t * 3 + k] = max(a, b, c); mid[t * 3 + k] = (lo[t * 3 + k] + hi[t * 3 + k]) / 2; } }
  const box = new Float32Array(new SharedArrayBuffer(n * 2 * 6 * 4)), info = new Int32Array(new SharedArrayBuffer(n * 2 * 2 * 4)); let used = 1;
  const fit = (node, a, b) => { const q = node * 6; box.fill(1e9, q, q + 3); box.fill(-1e9, q + 3, q + 6); for (let i = a; i < b; i += 1) { const t = order[i]; for (let k = 0; k < 3; k += 1) { if (lo[t * 3 + k] < box[q + k]) box[q + k] = lo[t * 3 + k]; if (hi[t * 3 + k] > box[q + 3 + k]) box[q + 3 + k] = hi[t * 3 + k]; } } };
  const todo = [[0, 0, n]]; fit(0, 0, n);
  const BINS = 16, area = (b) => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x < 0 ? 0 : x * y + y * z + z * x; };
  while (todo.length) {
    const [node, a, b] = todo.pop(), many = b - a; info[node * 2] = a; info[node * 2 + 1] = many; if (many <= 4) continue;
    let best = Infinity, axis = -1, cut = 0;
    for (let k = 0; k < 3; k += 1) {
      let m0 = 1e9, m1 = -1e9; for (let i = a; i < b; i += 1) { const m = mid[order[i] * 3 + k]; if (m < m0) m0 = m; if (m > m1) m1 = m; }
      if (m1 - m0 < 1e-6) continue;
      const bins = Array.from({ length: BINS }, () => ({ n: 0, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] })), s = BINS / (m1 - m0);
      for (let i = a; i < b; i += 1) { const t = order[i], q = bins[min(BINS - 1, ((mid[t * 3 + k] - m0) * s) | 0)]; q.n += 1; for (let j = 0; j < 3; j += 1) { if (lo[t * 3 + j] < q.b[j]) q.b[j] = lo[t * 3 + j]; if (hi[t * 3 + j] > q.b[j + 3]) q.b[j + 3] = hi[t * 3 + j]; } }
      const right = new Float64Array(BINS); let r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], rn = 0; const join = (x, y) => { for (let j = 0; j < 3; j += 1) { x[j] = min(x[j], y[j]); x[j + 3] = max(x[j + 3], y[j + 3]); } };
      for (let i = BINS - 1; i > 0; i -= 1) { join(r, bins[i].b); rn += bins[i].n; right[i] = area(r) * rn; }
      r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; let ln = 0;
      for (let i = 0; i < BINS - 1; i += 1) { join(r, bins[i].b); ln += bins[i].n; const cost = area(r) * ln + right[i + 1]; if (ln && ln < many && cost < best) { best = cost; axis = k; cut = m0 + (i + 1) / s; } }
    }
    if (axis < 0) continue;
    let i = a, j = b - 1; while (i <= j) { if (mid[order[i] * 3 + axis] < cut) i += 1; else { const t = order[i]; order[i] = order[j]; order[j] = t; j -= 1; } }
    if (i === a || i === b) continue;
    const l = used; used += 2; info[node * 2] = l; info[node * 2 + 1] = 0; fit(l, a, i); fit(l + 1, i, b); todo.push([l, a, i], [l + 1, i, b]);
  }
  return { P, order, box, info };
};

export const tracer = ({ P, order, box, info }) => {
  const stack = new Int32Array(96), out = { t: 0, tri: -1, u: 0, v: 0, back: false };
  /** The first thing hit within `far`. With `any`, the first thing found will do. */
  return (ox, oy, oz, dx, dy, dz, far, any) => {
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9); let best = far, tri = -1, bu = 0, bv = 0, back = false, top = 0; stack[top++] = 0;
    const enter = (q) => { const o = q * 6; let a = (box[o] - ox) * ix, b = (box[o + 3] - ox) * ix, lo = a < b ? a : b, hi = a < b ? b : a; a = (box[o + 1] - oy) * iy; b = (box[o + 4] - oy) * iy; let l = a < b ? a : b, h = a < b ? b : a; if (l > lo) lo = l; if (h < hi) hi = h; a = (box[o + 2] - oz) * iz; b = (box[o + 5] - oz) * iz; l = a < b ? a : b; h = a < b ? b : a; if (l > lo) lo = l; if (h < hi) hi = h; return hi >= lo && hi > 0 && lo < best ? lo : 1e9; };
    while (top) {
      const node = stack[--top], first = info[node * 2], many = info[node * 2 + 1];
      if (!many) { const a = enter(first), b = enter(first + 1); if (a < b) { if (b < 1e9) stack[top++] = first + 1; stack[top++] = first; } else { if (a < 1e9) stack[top++] = first; if (b < 1e9) stack[top++] = first + 1; } continue; }
      for (let i = first; i < first + many; i += 1) {
        const t = order[i] * 9, ax = P[t], ay = P[t + 1], az = P[t + 2], e1x = P[t + 3] - ax, e1y = P[t + 4] - ay, e1z = P[t + 5] - az, e2x = P[t + 6] - ax, e2y = P[t + 7] - ay, e2z = P[t + 8] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-12 && det < 1e-12) continue;
        const inv = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv; if (d > 1e-4 && d < best) { best = d; tri = order[i]; bu = u; bv = v; back = det < 0; if (any) { out.tri = tri; out.t = d; return out; } }
      }
    }
    out.tri = tri; out.t = best; out.u = bu; out.v = bv; out.back = back; return out;
  };
};
