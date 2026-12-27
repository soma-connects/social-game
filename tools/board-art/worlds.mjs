// The ten worlds the road runs through, in the order they are reached.
import { TAU, blend, cells, clamp, dim, fbm, ink, mix, noise, rng, ss } from './kit.mjs';
import { TRACK, deck, world } from './land.mjs';
import { SPOT } from './layout.mjs';
import * as P from './props.mjs';
import * as Q from './props2.mjs';
import * as R from './props3.mjs';

const { PI, sin, cos, min, max, abs, hypot, floor, atan2 } = Math;
/** Puts `n` things on open ground by chance, never on the road and never on each other. */
const scatter = (land, n, seed, gap, f, { off = 1.75, edge = 0.5, tries = 40 } = {}) => {
  const r = rng(seed), [x0, z0, x1, z1] = land.rect, taken = (land.taken ??= []); let put = 0;
  for (let i = 0; i < n * tries && put < n; i += 1) { const x = mix(x0, x1, r()), z = mix(z0, z1, r()), q = land.place(x, z); if (q.inside < edge || q.dr < off || taken.some(([a, b, g]) => hypot(a - x, b - z) < gap + g)) continue; taken.push([x, z, gap]); f([x, q.y - 0.02, z], r, put); put += 1; }
  return put;
};
/** A chosen place on the ground. Says so when something would hang over the edge or stand in the road. */
const stand = (land, x, z, gap = 0.8) => { const q = land.place(x, z); if (q.inside < gap * 0.35 || q.dr < gap + 0.95) console.log(`  ! ${land.id} ${x},${z}: ${q.inside.toFixed(1)} from the edge, ${q.dr.toFixed(1)} from the road`); (land.taken ??= []).push([x, z, gap]); return [x, q.y - 0.03, z]; };
/** Turns a thing so that its front looks at a place. */
const facing = ([x, , z], a, b) => atan2(a - x, b - z);
/** A place beside a space: `side` to the right (1) or left (-1) of the way the road runs, `off` away, `on` further along. */
export const beside = (id, side, off, on = 0) => { const [x, , z] = SPOT[id]; let best = TRACK[0], d = 99; for (const p of TRACK) { const q = hypot(p.x - x, p.z - z); if (q < d) { d = q; best = p; } } return [x - best.tz * side * off + best.tx * on, z + best.tx * side * off + best.tz * on]; };
const paving = (x, z, size, turn = 0) => { const a = (x * cos(turn) - z * sin(turn)) / size, b = (x * sin(turn) + z * cos(turn)) / size, u = floor(a), v = floor(b); return { u, v, edge: min(a - u, 1 - a + u, b - v, 1 - b + v), even: (u + v) & 1, id: abs(sin(u * 127.1 + v * 311.7) * 43758.5) % 1 }; };

export const home = async (heap) => {
  const land = await world(heap, {
    id: 'home', seed: 3, discs: [[-10.4, 21.7, 3.4], [-6.6, 21.6, 3.3], [-2.7, 21.2, 3.2], [-6.8, 18.3, 2.7], [-11.6, 18.9, 2.6], [-0.4, 17.6, 2.5], [-3.6, 17.8, 2.2]],
    shape: (x, z, { inside }) => 0.5 * ss(0.4, 2.2, inside) * (0.5 + 0.9 * fbm(x * 0.32, z * 0.32, 3, 3)) * ss(1.6, 2.6, hypot(x + 0.3, z - 17.0)) + 0.55 * ss(3.2, 0.6, hypot(x + 12.6, z - 19.2)),
    ground: (x, z, { dr, inside }) => {
      const n = fbm(x * 0.55, z * 0.55, 5, 4), m = fbm(x * 3.1, z * 3.1, 2, 3), stripe = 0.5 + 0.5 * sin((x * 0.8 + z * 0.6) * 2.1 + n * 2);
      let c = blend('#1d8a4c', '#86d443', 0.42 + n * 1.15 + m * 0.5 + stripe * 0.12); c = blend(c, '#d6f27a', ss(0.24, 0.5, fbm(x * 1.4 + 9, z * 1.4, 1, 3)) * 0.6);
      const edge = dr + 0.28 * fbm(x * 1.7, z * 1.7, 8, 3); c = blend('#f3d79a', c, ss(1.5, 1.72, edge)); c = blend(c, '#d39a55', ss(1.42, 1.52, edge) * ss(1.74, 1.6, edge) * 0.8);
      const p = cells(x * 1.9, z * 1.9); c = blend(c, dim('#fff1cf', 0.9 + 0.2 * p.id), ss(1.44, 1.3, edge) * ss(0.05, 0.12, p.d2 - p.d1) * 0.75);
      const f = cells(x * 2.3, z * 2.3); if (dr > 1.9 && f.d1 < 0.12 && f.id > 0.5) c = ink(['#ff8fc4', '#fff6a8', '#ffffff', '#ffb35c'][floor(f.id * 97) % 4]);
      return dim(c, 0.9 + 0.16 * ss(0.2, 1.4, inside));
    },
    edge: '#1b6a3d', cliff: ['#d2935a', '#a3613c', '#74405a', '#43306e'],
  });
  const [x, y, z] = stand(land, -0.4, 17.1, 1.5), pad = P.at(heap, [x, y + 0.03, z]);
  pad(P.spun([[1.5, -0.4], [1.58, 0.05], [1.48, 0.18], [1.2, 0.18], [0.8, 0.18], [0, 0.18]], 36), { paint: (v) => (hypot(v.x, v.z) > 1.4 ? '#ffb52e' : hypot(v.x, v.z) > 1.1 ? '#fff0d2' : '#3d4591'), gloss: 0.4 });
  for (let i = 0; i < 12; i += 1) pad(P.ball(0), { at: [cos((i / 12) * TAU) * 1.32, 0.22, sin((i / 12) * TAU) * 1.32], size: 0.08, color: i % 2 ? '#ff7a3c' : '#7be8ff', glow: 3.4 });
  P.rocket(heap, [x, y + 0.22, z], 1.12, 2.1); P.gantry(heap, [x + 1.25, y + 0.2, z - 0.35], 1.05, PI); R.live(heap, 'smoke', [x, y + 0.35, z], { r: 1.1 });
  { const [a, b] = beside(1, 1, 3.05, 0.9), p = stand(land, a, b, 1); R.portal(heap, p, -1.35, 1.02); }
  P.flag(heap, stand(land, -13.4, 21.0, 0.3), 1.2, 0.2, ['#ff5468', '#fff1d6']); P.flag(heap, stand(land, -12.4, 24.1, 0.3), 1.05, 0.1, ['#2fbdf5', '#fff1d6']);
  [[-7.6, 17.4, 1.12, 2], [-9.6, 24.5, 0.95, 5], [-5.6, 24.4, 0.85, 8]].forEach(([a, b, s, k]) => P.palm(heap, stand(land, a, b, 0.5), s, k));
  [[-11.9, 17.6, 1.1, 3], [-4.5, 17.5, 0.78, 7], [1.4, 18.6, 0.7, 11]].forEach(([a, b, s, k], i) => P.tree(heap, stand(land, a, b, 0.7), s, k, undefined, undefined, i === 1 ? '#ff5468' : undefined));
  scatter(land, 8, 21, 0.45, (p, r, i) => P.bush(heap, p, 0.75 + r() * 0.5, i + 3, undefined, i % 2 ? '#ff5d7a' : null)); scatter(land, 6, 33, 0.35, (p, r, i) => P.rock(heap, p, 0.22 + r() * 0.24, i + 2));
  scatter(land, 14, 45, 0.16, (p, r, i) => P.flower(heap, p, 0.9 + r() * 0.5, i, ['#ff6fae', '#ffffff', '#ffb35c', '#b98bff'][i % 4]), { off: 1.7 }); scatter(land, 34, 57, 0.1, (p, r, i) => P.tuft(heap, p, 0.8 + r() * 0.6, i), { off: 1.7, edge: 0.15 });
  return land;
};

export const show = async (heap) => {
  const floorOf = (x, z) => { const q = paving(x, z, 0.92, 0.5); return { ...q, on: q.id > 0.72 }; };
  const land = await world(heap, {
    id: 'show', seed: 11, discs: [[4.9, 21.5, 2.9], [8.5, 20.6, 2.9], [11.7, 17.8, 3.2], [13.6, 20.0, 2.4], [15.2, 16.0, 2.7], [7.6, 18.2, 2.2]], wobble: 0.8,
    ground: (x, z, { dr, inside }) => {
      const q = floorOf(x, z), base = blend(q.even ? '#4a1f94' : '#35167a', '#7a2fc0', 0.35 * q.id), light = blend('#ff4fb0', '#8f4bff', q.id * 3 - 2.1);
      let c = q.on ? light : base; c = blend('#1c0c4e', c, ss(0.02, 0.055, q.edge)); c = blend('#ffcf8a', c, ss(1.36, 1.46, dr) + ss(1.3, 1.22, dr)); return blend('#ffb52e', c, ss(0.18, 0.34, inside));
    },
    glow: (x, z, { dr }) => { const q = floorOf(x, z); return q.on && dr > 1.4 && q.edge > 0.055 ? 1.1 : 0; },
    edge: '#ffb52e', cliff: ['#b04bd0', '#7a2fa8', '#4a2288', '#2b1a66'], vein: ['#ff5fd2', 1.8], shine: 0.35,
  });
  const s = stand(land, 15.3, 15.9, 1.9); Q.stage(heap, s, facing(s, 9.5, 20.0), 0.98);
  { const p = stand(land, 13.6, 20.4, 1.1); R.dareSpot(heap, p, facing(p, 8, 20), 0.98); }
  R.discoBall(heap, stand(land, 7.9, 18.3, 0.6), 1.0);
  const line = (list) => list.map(([a, b]) => stand(land, a, b, 0.25)); Q.garland(heap, line([[2.9, 23.1], [5.5, 24.0], [8.3, 23.0], [10.8, 21.4]])); Q.garland(heap, line([[3.4, 19.2], [5.6, 18.6], [6.6, 17.2]]), ['#37e6ff', '#ff7fce', '#ffc42e', '#8f6bff']);
  const balloon = (p, c, r) => { const put = P.at(heap, p); for (let i = 0; i < 3; i += 1) { const a = i * 2.1 + r * 9, h = 1.5 + i * 0.42, x = cos(a) * 0.32, z = sin(a) * 0.32; put(P.rope([[0, 0, 0], [x * 0.4, h * 0.5, z * 0.4], [x, h, z]], 0.012, 5, 4), { color: '#fff1d6' }); put(P.bend(P.ball(3), (v) => { if (v.y < 0) { v.x *= 1 + v.y * 0.28; v.z *= 1 + v.y * 0.28; v.y *= 1.12; } }), { at: [x, h + 0.36, z], size: [0.32, 0.37, 0.32], color: c[i], gloss: 0.9 }); } };
  balloon(stand(land, 12.0, 21.4, 0.4), ['#ff5468', '#ffc42e', '#2fbdf5'], 0.2); balloon(stand(land, 3.0, 20.0, 0.4), ['#ff7fce', '#2fbdf5', '#ffc42e'], 0.7); balloon(stand(land, 6.8, 23.3, 0.4), ['#8f6bff', '#ff5468', '#fff1d6'], 0.5);
  scatter(land, 5, 5, 0.4, (p) => P.lamp(heap, p, 1.15, '#ff9be0'), { off: 1.75, edge: 0.4 }); scatter(land, 5, 8, 0.4, (p, r, i) => P.crystals(heap, p, 0.5 + r() * 0.3, i, ['#8f2fd0', '#ff9be8'], 0.8, 4), { off: 1.8, edge: 0.35 });
  return land;
};

export const station = async (heap) => {
  const white = '#e6eaff', grey = '#a9b3dc';
  const land = deck(heap, {
    id: 'station', decks: [[4.8, 14.0, 3.6, 1.0, 0.2], [-2.6, 12.6, 3.6, 1.4, 0], [-10.0, 10.0, 3.7, 1.8, 0.4]],
    ground: (x, z, { inside, dr, deck: [a, b] }) => {
      const q = paving(x - a, z - b, 1.12, 0.3), s = paving(x - a, z - b, 0.28, 0.3); let c = dim(blend('#8f9acb', '#c3cbee', q.id), 0.86 + 0.16 * (q.even ? 1 : 0)); if (q.id > 0.8) c = blend(c, '#4f5ea8', 0.8 * (s.edge > 0.12 ? 1 : 0)); c = blend('#4a568f', c, ss(0.012, 0.04, q.edge));
      const w = abs(dr - 1.62); c = blend('#ffb52e', c, ss(0.05, 0.075, w)); if (inside < 0.62 && inside > 0.2) c = ink((((x + z) * 1.7) % 1 + 1) % 1 > 0.5 ? '#ffb52e' : '#2b2f66'); return c;
    },
    hull: (h, o, r) => {
      h.add(P.spun([[r + 0.1, -0.16], [r, 0]], 8), { ...o, color: '#ffb52e', gloss: 0.7 }); h.add(P.spun([[r + 0.1, -0.62], [r + 0.1, -0.16]], 8), { ...o, color: white, gloss: 0.6 }); h.add(P.spun([[r + 0.02, -0.74], [r + 0.1, -0.62]], 8), { ...o, color: '#ff7a3c', gloss: 0.6 });
      h.add(P.spun([[r * 0.93, -0.92], [r + 0.02, -0.74]], 8), { ...o, color: grey, gloss: 0.5 }); h.add(P.spun([[r * 0.9, -1.35], [r * 0.93, -0.92]], 8), { ...o, color: '#3a4690', gloss: 0.6 }); h.add(P.spun([[r * 0.62, -2.0], [r * 0.9, -1.35]], 8), { ...o, color: white, gloss: 0.6 }); h.add(P.spun([[r * 0.6, -2.35], [r * 0.62, -2.0]], 8), { ...o, color: '#ffb52e', gloss: 0.7 });
      h.add(P.spun([[r * 0.34, -3.0], [r * 0.6, -2.35]], 8), { ...o, color: grey, gloss: 0.5 }); h.add(P.spun([[r * 0.44, -3.75], [r * 0.3, -3.3], [r * 0.34, -3.0]], 8), { ...o, color: '#4a568f', gloss: 0.7 }); h.add(P.spun([[0, -3.45], [r * 0.4, -3.7]], 8), { ...o, color: '#57e8ff', glow: 4 }); R.live(h, 'jet', [o.at[0], o.at[1] - 3.7, o.at[2]], { r: r * 0.4 });
      for (let i = 0; i < 24; i += 1) { const a = o.turn[1] + (floor(i / 3) / 8) * TAU + PI / 8, k = (i % 3) - 1, d = (r + 0.1) * cos(PI / 8) + 0.005; h.add(P.chip(0.44, 0.2, 0.06, 0.02), { at: [o.at[0] + sin(a) * d + cos(a) * k * 0.68, o.at[1] - 0.49, o.at[2] + cos(a) * d - sin(a) * k * 0.68], turn: [0, a, 0], color: '#bdf4ff', glow: 2.1, gloss: 0.8 }); }
      for (let i = 0; i < 8; i += 1) { const a = o.turn[1] + (i / 8) * TAU, d = r + 0.06; h.add(P.chip(0.3, 0.74, 0.3, 0.05), { at: [o.at[0] + sin(a) * d, o.at[1] - 0.7, o.at[2] + cos(a) * d], turn: [0, a, 0], color: '#ff7a3c', gloss: 0.6 }); }
    },
  });
  // First deck: a shuttle and its fuel, with wings of solar panels.
  { const p = stand(land, 3.4, 16.1, 1.1); Q.shuttle(heap, p, -2.0, 1.0); } Q.tank(heap, stand(land, 5.1, 16.4, 0.45), 0.92); Q.tank(heap, stand(land, 6.0, 16.6, 0.45), 0.92, '#f2f4ff', '#ff5468'); Q.cabin(heap, stand(land, 5.9, 11.5, 0.9), 0.4, 0.86);
  Q.solar(heap, [7.9, 0.55, 12.2], 0.3, 0.8, 2, 0.4); Q.dish(heap, stand(land, 3.1, 11.8, 0.6), 2.6, 0.92, 0.75);
  // Second deck: the wormhole.
  { const p = stand(land, -3.5, 15.3, 1); R.portal(heap, p, 1.15, 1.02); } Q.cabin(heap, stand(land, -1.2, 10.0, 0.8), 0, 0.8, '#2fbdf5'); Q.dish(heap, stand(land, -3.8, 9.9, 0.6), 3.4, 0.95, 0.8, ['#f2f4ff', '#ffb52e']); Q.tank(heap, stand(land, -1.2, 15.2, 0.4), 0.85);
  Q.solar(heap, [-2.2, 1.1, 9.0], PI / 2 + 0.05, 0.82, 2, 0.4);
  // Third deck: the shield, and a garden under glass.
  { const [a, b] = beside(6, -1, 2.45, 0.1); R.shield(heap, stand(land, a, b, 0.9), 0.98); }
  { const p = stand(land, -11.6, 11.9, 0.9); P.at(heap, p)(Q.plate(1.05, 0.3, 28), { color: '#e6eaff', gloss: 0.6 }); P.at(heap, p)(P.spun([[0.98, 0.3], [0, 0.34]], 24), { color: '#3f9a45' }); P.tree(heap, [p[0], p[1] + 0.3, p[2]], 0.52, 4, undefined, undefined, '#ff5468'); P.bush(heap, [p[0] + 0.5, p[1] + 0.32, p[2] + 0.35], 0.5, 2); R.live(heap, 'glass', [p[0], p[1] + 0.32, p[2]], { r: 1.02 }); }
  Q.solar(heap, [-13.1, 1.55, 9.4], PI - 0.1, 1, 3, 0.4); Q.tank(heap, stand(land, -8.4, 12.3, 0.4), 0.85, '#f2f4ff', '#2fbdf5');
  const mast = P.at(heap, stand(land, -12.0, 8.2, 0.3)); mast(P.tube(0.08, 0.03, 3.6, 8), { color: '#dfe5ff', gloss: 0.7 }); for (const h of [1.2, 2.0, 2.8]) mast(P.chip(0.9 - h * 0.2, 0.06, 0.06, 0.02), { at: [0, h, 0], color: '#ff7a3c' }); mast(P.ball(1), { at: [0, 3.7, 0], size: 0.12, color: '#ff4d5e', glow: 4 });
  scatter(land, 9, 14, 0.35, (p, r, i) => Q.crate(heap, p, r() * 3, 0.36 + r() * 0.16, ['#ff7a3c', '#2fbdf5', '#7a6bff'][i % 3]), { off: 1.95, edge: 0.7 });
  return land;
};

export const lava = async (heap) => {
  const V = [16.7, 5.4], river = (x, z) => { const t = clamp((x - 13.9) / (V[0] - 13.9)), path = 5.4 + 1.1 * sin(t * 3.0 + 0.3) - 0.3, w = 0.34 + 0.1 * noise(x * 2, z * 2); return x > 13.6 && x < V[0] + 0.2 ? ss(w + 0.12, w - 0.1, abs(z - path)) : 0; };
  const hot = (x, z, dr) => { const w = 0.35 * fbm(x * 0.9, z * 0.9, 4, 3), c = cells(x * 0.72 + w, z * 0.72 + w); return max(ss(0.085, 0.015, c.d2 - c.d1) * ss(-0.12, 0.2, noise(x * 0.5, z * 0.5, 9)), ss(0.62, 0.5, hypot(x - V[0], z - V[1]))) * ss(1.45, 1.75, dr); };
  const land = await world(heap, {
    id: 'lava', seed: 17, discs: [[13.5, 9.9, 3.0], [12.7, 6.2, 2.7], [10.8, 2.6, 3.0], [16.4, 5.6, 3.4], [15.6, 8.6, 2.2]], tall: 5.4,
    shape: (x, z) => { const d = hypot(x - V[0], z - V[1]), a = atan2(z - V[1], x - V[0]), k = clamp(1 - d / 3.15), rim = 0.12 * sin(a * 5) + 0.1 * noise(x * 1.4, z * 1.4); return 4.3 * k ** 1.35 * (1 + rim) - 2.4 * ss(0.95, 0.35, d) + 0.35 * fbm(x * 0.8, z * 0.8, 2, 3) + 0.2 - 0.3 * river(x, z); },
    ground: (x, z, { dr }) => { const c = cells(x * 0.72 + 0.35 * fbm(x * 0.9, z * 0.9, 4, 3), z * 0.72 + 0.35 * fbm(x * 0.9, z * 0.9, 4, 3)), h = max(hot(x, z, dr), river(x, z)); let b = blend('#3b2a44', '#6b4a5c', 0.35 + 0.5 * c.id + 0.8 * fbm(x * 2.2, z * 2.2, 7, 3)); b = blend(b, '#1f1430', ss(0.3, 0.1, c.d2 - c.d1) * 0.7); b = blend(b, '#8d5a52', ss(1.75, 1.4, dr) * 0.7); return blend(b, blend('#ff4a12', '#ffc23c', ss(0.6, 1, h)), ss(0.15, 0.5, h)); },
    glow: (x, z, { dr }) => 1.9 * ss(0.2, 0.7, max(hot(x, z, dr), river(x, z))),
    edge: '#3a2540', cliff: ['#5b3b52', '#3d2742', '#2a1c3a', '#1c1430'], vein: ['#ff6a1c', 3.4], shine: 0.25,
  });
  R.live(heap, 'embers', [V[0], land.place(V[0], V[1]).y + 2.6, V[1]], { r: 1.5, c: '#ff7a1f' }); R.live(heap, 'plume', [V[0], land.place(V[0], V[1]).y + 1.6, V[1]], { r: 1.0 });
  { const [a, b] = beside(7, -1, 2.55, 0.2); R.meteor(heap, stand(land, a, b, 0.9), 0.92, 3); } R.meteor(heap, stand(land, 11.4, 11.5, 0.5), 0.5, 5);
  { const [a, b] = beside(8, 1, 2.35, 0.1), [c, d] = beside(8, -1, 2.4, 0.3); R.mine(heap, stand(land, a, b, 0.8), 1.05, 1); R.mine(heap, stand(land, c, d, 0.8), 0.92, 2); }
  scatter(land, 9, 3, 0.45, (p, r, i) => { const s = 0.5 + r() * 0.6; P.crystal(heap, p, s, i, ['#2b1a35', '#7a4a5e'], 0, [(r() - 0.5) * 0.5, (r() - 0.5) * 0.5], 1.3); P.rock(heap, [p[0] + 0.25, p[1], p[2] + 0.1], s * 0.4, i, ['#6b4a5c', '#2b1a35']); }, { off: 1.9, edge: 0.45 });
  scatter(land, 7, 9, 0.35, (p, r, i) => P.rock(heap, p, 0.2 + r() * 0.3, i + 4, ['#7a5668', '#33203c']), { off: 1.75 }); scatter(land, 3, 12, 0.5, (p, r, i) => P.crystals(heap, p, 0.5 + r() * 0.2, i + 2, ['#b3200f', '#ffb03c'], 1.6, 4), { off: 2 });
  return land;
};

export const gold = async (heap) => {
  const land = await world(heap, {
    id: 'gold', seed: 23, discs: [[3.6, 0.3, 3.3], [0.6, 2.4, 2.8], [-2.8, 4.7, 3.2], [0.6, -1.9, 2.4], [-1.9, 7.0, 2.0], [4.4, 3.0, 1.9]],
    shape: (x, z, { inside }) => 0.5 * ss(0.3, 1.8, inside) * (0.55 + 0.5 * sin(x * 0.9 + z * 0.55 + 1.4 * noise(x * 0.4, z * 0.4))) * ss(2.4, 3.2, hypot(x - 3.5, z - 0.2)) * ss(1.5, 2.4, hypot(x - 0.4, z + 2.0)),
    ground: (x, z, { dr }) => {
      const q = hypot(x - 3.5, z - 0.2), a = atan2(z - 0.2, x - 3.5), rip = 0.5 + 0.5 * sin((x * 0.75 + z * 0.66) * 6.5 + 3.5 * fbm(x * 0.7, z * 0.7, 3, 3)); let c = blend('#e9a24a', '#ffdc8f', 0.4 + 0.35 * rip + 0.9 * fbm(x * 0.7, z * 0.7, 1, 3)); c = blend(c, '#fff0c4', ss(1.9, 1.4, dr) * 0.55);
      if (q < 3.05) { const ring = floor(q / 0.62), w = 6 + ring * 6, k = ((a / TAU) * w + ring * 0.5) % 1, e = min(abs(((k % 1) + 1) % 1 - 0.5) * 2, 1), joint = min((1 - e) * q * 0.4, min(q % 0.62, 0.62 - (q % 0.62))); const stone = dim('#ffe3b0', 0.84 + 0.22 * (abs(sin(ring * 12.9 + floor((a / TAU) * w + ring * 0.5) * 78.2) * 437.5) % 1)); c = blend('#b8763a', stone, ss(0.015, 0.05, joint)); if (ring === 4) c = blend(c, '#ff6a4a', 0.55); } return c;
    },
    edge: '#c9813c', cliff: ['#f0b05c', '#d9803f', '#a85a48', '#5f3a5c'],
  });
  { const [a, b] = beside(9, 1, 2.5, 0), [c, d] = beside(9, -1, 2.5, 0); const p = stand(land, a, b, 0.9), q = stand(land, c, d, 0.9), [x, , z] = SPOT[9]; R.lectern(heap, p, facing(p, x, z), 1.05, '#ff4560'); R.lectern(heap, q, facing(q, x, z), 1.05, '#2f8dff'); }
  for (const [i, a] of [-0.05, -0.55, -1.05, -1.95, 0.85, 1.35].entries()) { const x = 3.5 + cos(a) * 3.15, z = 0.2 + sin(a) * 3.15, q = land.place(x, z); if (q.dr > 1.7 && q.inside > 0.15) Q.column(heap, [x, q.y - 0.03, z], 0.92, [1.9, 1.2, 1.9, 0.8, 1.9, 1.4][i], i % 2 === 1); }
  Q.pyramid(heap, stand(land, 0.4, -2.0, 1.5), 0.5, 1.02);
  { const [a, b] = beside(10, 1, 2.75, 0.2); const p = stand(land, a, b, 0.9); Q.chest(heap, p, facing(p, 0.4, 4.6), 1.05); Q.coins(heap, [p[0] + 0.7, p[1], p[2] + 0.75], 0.7, 12, 4); } { const [a, b] = beside(10, -1, 2.5, 0.4); R.drop(heap, stand(land, a, b, 0.8), 0.98); }
  [[-1.2, 8.0, 0.95, 2], [5.2, 3.2, 0.9, 6]].forEach(([a, b, s, k]) => P.palm(heap, stand(land, a, b, 0.5), s, k)); scatter(land, 6, 31, 0.45, (p, r, i) => Q.cactus(heap, p, 0.6 + r() * 0.45, i + 1), { off: 1.9 }); scatter(land, 7, 37, 0.35, (p, r, i) => P.rock(heap, p, 0.2 + r() * 0.24, i + 7, ['#f0b56a', '#a8603f'])); scatter(land, 12, 41, 0.15, (p, r, i) => P.tuft(heap, p, 0.8 + r() * 0.4, i, ['#8a9a3c', '#e8e07a']), { off: 1.75, edge: 0.2 });
  return land;
};

export const crystal = async (heap) => {
  const seam = (x, z) => { const c = cells(x * 0.95, z * 0.95); return ss(0.09, 0.02, c.d2 - c.d1) * ss(-0.1, 0.25, noise(x * 0.6, z * 0.6, 3)); };
  const land = await world(heap, {
    id: 'crystal', seed: 29, discs: [[-6.4, -1.7, 3.0], [-7.4, -4.0, 2.3], [-4.4, -3.4, 1.9]], deep: 1.25,
    shape: (x, z, { inside }) => 0.5 * ss(0.3, 1.6, inside) * (0.6 + fbm(x * 0.6, z * 0.6, 3, 3)),
    ground: (x, z, { dr }) => { const c = cells(x * 0.95, z * 0.95); return blend(blend(dim(blend('#4a2fb0', '#8a63e8', 0.3 + 0.6 * c.id + 0.5 * fbm(x * 1.6, z * 1.6, 5, 3)), 1), '#d8c4ff', ss(1.7, 1.35, dr) * 0.6), '#8ff0ff', seam(x, z) * ss(1.45, 1.7, dr)); },
    glow: (x, z, { dr }) => 1.6 * seam(x, z) * ss(1.45, 1.7, dr), edge: '#4a2fa0', cliff: ['#7a55d8', '#5a39b8', '#3c2690', '#241a66'], vein: ['#5fe8ff', 2.8], shine: 0.5,
  });
  { const p = stand(land, -7.5, -4.6, 1.1); R.dareSpot(heap, p, facing(p, -4.4, 1.5), 1.02, ['#37e6ff', '#ff4fb0']); }
  P.crystals(heap, stand(land, -4.0, -3.9, 0.8), 1.55, 3, ['#5a22c8', '#e2b8ff'], 0.75, 6); P.crystals(heap, stand(land, -9.0, -2.4, 0.6), 1.15, 5, ['#1a55d0', '#a8f2ff'], 0.8, 5); P.crystals(heap, stand(land, -8.9, -4.7, 0.5), 1.35, 8, ['#a01f9a', '#ffb8f0'], 0.75, 5); P.crystals(heap, stand(land, -5.7, -5.3, 0.5), 0.95, 9, ['#1a55d0', '#a8f2ff'], 0.8, 4);
  scatter(land, 9, 6, 0.3, (p, r, i) => P.crystals(heap, p, 0.35 + r() * 0.35, i + 20, [['#5a22c8', '#e2b8ff'], ['#1a55d0', '#a8f2ff'], ['#a01f9a', '#ffb8f0']][i % 3], 0.8, 4), { off: 1.85, edge: 0.3 }); scatter(land, 6, 7, 0.3, (p, r, i) => P.rock(heap, p, 0.2 + r() * 0.2, i, ['#8a6be0', '#3c2690']));
  return land;
};

export const ice = async (heap) => {
  const pond = (x, z) => ss(1.75, 1.5, hypot((x + 16.1) * 0.95, z + 5.4) + 0.25 * noise(x * 0.9, z * 0.9));
  const land = await world(heap, {
    id: 'ice', seed: 37, discs: [[-13.2, 2.3, 3.4], [-14.2, -1.4, 3.3], [-14.0, -5.2, 3.5], [-13.2, -8.9, 3.2], [-11.4, -12.1, 3.4], [-16.4, -4.6, 2.6], [-15.6, 1.4, 2.4], [-10.9, -5.6, 1.6]],
    shape: (x, z, { inside }) => (0.75 * ss(0.3, 2.0, inside) * (0.55 + 0.9 * fbm(x * 0.4, z * 0.4, 2, 3))) * (1 - pond(x, z)),
    ground: (x, z, { dr }) => { const p = pond(x, z), c = cells(x * 0.9, z * 0.9), n = fbm(x * 0.9, z * 0.9, 4, 4); let s = blend('#a9cdf5', '#ffffff', 0.62 + n * 1.2); s = blend(s, '#7fb2ea', ss(1.5, 1.34, dr) * 0.45); const lake = blend(blend('#3f8fe0', '#8fdcff', 0.4 + n * 1.4), '#eafaff', ss(0.07, 0.01, c.d2 - c.d1) * 0.9); return blend(s, lake, ss(0.45, 0.6, p)); },
    edge: '#8fc0f0', cliff: ['#cfeaff', '#7fbcf0', '#4a7fd0', '#2f4aa0'], vein: ['#8ff4ff', 1.4], shine: 0.55, blocky: 1.35,
  });
  Q.igloo(heap, stand(land, -16.0, 0.9, 1.1), 1.35, 1.05); Q.snowman(heap, stand(land, -15.4, -1.9, 0.5), 1.4, 1.05); { const [a, b] = beside(13, -1, 2.5, 0); R.shield(heap, stand(land, a, b, 0.9), 0.98); } R.meteor(heap, stand(land, -14.0, -12.7, 0.9), 0.95, 7, ['#9ac4ee', '#7fb2ea'], '#4fe6ff');
  [[-13.6, 4.9, 1.0, 1], [-15.4, 3.6, 0.85, 2], [-17.0, -1.0, 1.15, 3], [-11.4, -2.0, 0.85, 4], [-16.0, -8.0, 1.1, 5], [-15.4, -10.2, 0.9, 6], [-10.8, -8.0, 0.95, 7], [-14.6, -14.0, 1.0, 8], [-11.6, -14.6, 0.8, 9], [-15.0, 5.0, 0.7, 10]].forEach(([a, b, s, k]) => { const q = land.place(a, b); if (q.inside > 0.2 && q.dr > 1.6) Q.pine(heap, stand(land, a, b, 0.55), s, k); });
  P.crystals(heap, stand(land, -18.0, -5.4, 0.6), 1.2, 4, ['#3f8fe0', '#e6fbff'], 0.3, 5); scatter(land, 10, 16, 0.4, (p, r, i) => P.crystals(heap, p, 0.4 + r() * 0.45, i + 40, ['#3f8fe0', '#e6fbff'], 0.3, 4), { off: 1.9, edge: 0.35 }); scatter(land, 8, 19, 0.35, (p, r, i) => P.rock(heap, p, 0.25 + r() * 0.3, i + 3, ['#ffffff', '#8fbdf0'], 0.6)); R.live(heap, 'snow', [-13.4, 3.4, -4.6], { r: 7 });
  return land;
};

export const moon = async (heap) => {
  const HOLES = [[-1.0, -6.6, 1.0], [-5.6, -11.4, 0.8], [2.2, -10.4, 0.95], [6.7, -10.6, 1.15], [7.8, -5.8, 0.85], [9.4, -11.9, 0.7], [2.0, -5.4, 0.6], [13.9, -10.9, 0.7], [-3.9, -7.3, 0.5]], hole = (x, z) => HOLES.reduce((s, [a, b, r]) => { const q = hypot(x - a, z - b) / r; return s + r * (q < 1 ? -0.42 * (1 - q * q) + 0.2 * q ** 4 : 0.2 * max(0, 1 - (q - 1) * 2.4) ** 2); }, 0);
  const land = await world(heap, {
    id: 'moon', seed: 43, discs: [[-3.4, -9.7, 3.3], [0.4, -8.4, 3.3], [4.2, -7.7, 3.4], [7.9, -8.1, 3.3], [11.5, -8.9, 3.4], [1.0, -11.0, 2.2]],
    shape: (x, z, { inside }) => 0.35 * ss(0.3, 1.8, inside) * (0.4 + fbm(x * 0.5, z * 0.5, 6, 3)) + hole(x, z) * 1.15,
    ground: (x, z, { dr }) => { const n = fbm(x * 0.8, z * 0.8, 6, 5), c = cells(x * 2.6, z * 2.6); let g = blend('#8a83b8', '#e6e0ff', 0.5 + n * 1.1); g = dim(g, 1 - 0.28 * ss(0.22, 0.08, c.d1) * (c.id > 0.6 ? 1 : 0)); g = dim(g, 1 + clamp(hole(x, z) * 1.1, -0.35, 0.18)); return blend(g, '#fff3e0', ss(1.7, 1.4, dr) * 0.4); },
    edge: '#9a93c8', cliff: ['#b8b0dc', '#8a82ba', '#5c5694', '#383470'],
  });
  { const [a, b] = beside(15, -1, 2.45, 0.1); R.drop(heap, stand(land, a, b, 0.8), 1.02, ['#ff7a3c', '#fff0d2']); } Q.lander(heap, stand(land, 0.7, -11.6, 1.1), 0.6, 0.98); P.flag(heap, stand(land, -1.4, -11.5, 0.3), 1.05, 0.2, ['#2fbdf5', '#fff1d6']); Q.rover(heap, stand(land, 0.4, -5.9, 0.7), 1.0, 1.05);
  { const [a, b] = beside(16, 1, 2.3, 0.2), [c, d] = beside(16, -1, 2.35, -0.2); R.mine(heap, stand(land, a, b, 0.8), 1.05, 3); R.mine(heap, stand(land, c, d, 0.8), 0.92, 4); }
  { const [a, b] = beside(17, 1, 2.3, -0.3), [c, d] = beside(17, -1, 2.3, -0.3), [x, , z] = SPOT[17], p = stand(land, a, b, 0.8), q = stand(land, c, d, 0.8); R.lectern(heap, p, facing(p, x, z), 0.98, '#ff4560'); R.lectern(heap, q, facing(q, x, z), 0.98, '#2f8dff'); }
  { const p = stand(land, -4.2, -7.0, 0.5); Q.astronaut(heap, p, facing(p, -9, -6), 0.95); } { const p = stand(land, 8.6, -5.9, 0.5); Q.astronaut(heap, p, facing(p, 2, -6), 0.95, '#fff3e0', '#7a5bff'); } Q.dish(heap, stand(land, 6.0, -10.9, 0.6), 2.5, 0.95, 0.8);
  scatter(land, 14, 23, 0.3, (p, r, i) => P.rock(heap, p, 0.16 + r() * 0.3, i + 5, ['#d8d2f5', '#7a73a8']), { off: 1.8 }); scatter(land, 4, 27, 0.45, (p, r, i) => P.crystals(heap, p, 0.45 + r() * 0.2, i + 60, ['#3a55d8', '#b8e6ff'], 0.7, 4), { off: 2 });
  return land;
};

export const forest = async (heap) => {
  const lace = (x, z) => { const c = cells(x * 1.05, z * 1.05); return ss(0.07, 0.015, c.d2 - c.d1) * ss(0, 0.3, noise(x * 0.5, z * 0.5, 5)); }, dots = (x, z) => { const c = cells(x * 2.1 + 7, z * 2.1); return c.id > 0.55 ? ss(0.16, 0.09, c.d1) : 0; };
  const land = await world(heap, {
    id: 'forest', seed: 53, discs: [[-13.3, -19.4, 3.2], [-10.4, -21.8, 2.9], [-7.0, -24.0, 3.3], [-4.0, -21.6, 2.9], [-0.9, -19.1, 3.1], [2.2, -16.8, 2.8], [5.2, -14.6, 3.0], [-4.6, -25.4, 2.2]],
    shape: (x, z, { inside }) => 0.7 * ss(0.3, 1.9, inside) * (0.55 + 0.9 * fbm(x * 0.45, z * 0.45, 9, 3)),
    ground: (x, z, { dr }) => { const n = fbm(x * 0.7, z * 0.7, 9, 4), m = fbm(x * 3, z * 3, 2, 3); let c = blend('#0c3f5c', '#1fa38c', 0.42 + n * 1.2 + m * 0.4); c = blend(c, '#6b3fc0', ss(0.1, 0.42, fbm(x * 0.6 + 20, z * 0.6, 3, 3)) * 0.8); c = blend(c, '#c9b0ff', ss(1.72, 1.42, dr) * 0.55); const g = ss(1.5, 1.8, dr); c = blend(c, '#5fffd8', lace(x, z) * g); return blend(c, (cells(x * 2.1 + 7, z * 2.1).id * 7) % 1 > 0.5 ? '#ff8ff0' : '#fff3a0', dots(x, z) * g); },
    glow: (x, z, { dr }) => ss(1.5, 1.8, dr) * (0.95 * lace(x, z) + 0.9 * dots(x, z)), edge: '#0f5a60', cliff: ['#2c5a86', '#2f3f7f', '#33286e', '#241a52'], vein: ['#4fffd0', 1.9],
  });
  { const [a, b] = beside(18, 1, 2.55, 0); const p = stand(land, a, b, 1); R.dareSpot(heap, p, facing(p, -12, -14), 1.02, ['#ff62cf', '#5fffd8']); } { const [a, b] = beside(19, 1, 2.6, 0.3); const p = stand(land, a, b, 0.9); R.portal(heap, p, facing(p, -11, -20), 1.04, '#1f8f96', '#ff7fdc'); } { const [a, b] = beside(21, -1, 2.45, 0); R.shield(heap, stand(land, a, b, 0.9), 0.98); }
  const cap = [{ cap: ['#6a26c9', '#ff62cf'] }, { cap: ['#0f6fa8', '#5fffe0'], under: '#d8fff2', spot: '#ffd2f5' }, { cap: ['#c92f5a', '#ffb14a'], under: '#fff0d2' }];
  [[-9.4, -18.6, 2.1, 0], [-15.4, -17.4, 1.7, 1], [-4.2, -18.2, 2.0, 2], [-3.0, -24.3, 2.3, 0], [-10.6, -24.8, 1.8, 1], [1.6, -20.4, 1.9, 1], [2.0, -13.4, 1.6, 0], [6.6, -16.9, 1.35, 2], [-15.9, -21.4, 1.4, 2]].forEach(([a, b, s, k], i) => { const q = land.place(a, b); if (q.inside > 0.15 && q.dr > 1.75) R.live(heap, 'spores', [a, q.y + 1.6 * s, b], { r: s }), P.at, Q.mushroom(heap, stand(land, a, b, 0.55 * min(1.5, s)), s, i + 2, cap[k]); });
  scatter(land, 16, 61, 0.3, (p, r, i) => { const s = 0.4 + r() * 0.55; Q.mushroom(heap, p, s, i + 30, cap[i % 3]); if (i % 2) Q.mushroom(heap, [p[0] + s * 0.7, p[1], p[2] + s * 0.4], s * 0.55, i + 50, cap[i % 3]); }, { off: 1.85, edge: 0.4 }); scatter(land, 12, 67, 0.35, (p, r, i) => Q.fern(heap, p, 0.7 + r() * 0.5, i), { off: 1.8, edge: 0.3 }); scatter(land, 9, 71, 0.4, (p, r, i) => Q.lantern(heap, p, 0.75 + r() * 0.3, i, ['#8fffd9', '#ffd27a', '#ff9be8'][i % 3]), { off: 1.8 }); scatter(land, 26, 73, 0.12, (p, r, i) => P.tuft(heap, p, 0.8 + r() * 0.6, i, ['#0f6a70', '#6ff5cf'], 5, 0.35), { off: 1.75, edge: 0.15 });
  R.live(heap, 'fireflies', [-7, 6.4, -21], { r: 8 });
  return land;
};

export const palace = async (heap) => {
  const [fx, , fz] = SPOT[23], tile = (x, z) => { const q = hypot(x - fx, z - fz), a = atan2(z - fz, x - fx); return { q, a }; };
  const land = await world(heap, {
    id: 'palace', seed: 61, discs: [[12.4, -17.0, 3.1], [11.3, -20.4, 2.9], [7.2, -23.8, 4.3], [14.6, -17.6, 1.8]], deep: 1.2, wobble: 0.5,
    ground: (x, z, { dr, inside }) => { const { q, a } = tile(x, z); let c; if (q < 4.6) { const ray = abs(((a / TAU) * 16 + 0.5) % 1) - 0.5; c = blend('#e2d3ff', '#fffaff', 0.5 + 0.5 * sin(q * 2.6)); if (abs(q - 3.2) < 0.06 || abs(q - 4.2) < 0.05) c = ink('#ffb52e'); if (q < 4.2 && q > 3.2 && abs(ray) < 0.06) c = ink('#ffb52e'); if (q < 4.2 && q > 3.26 && abs(ray) > 0.4) c = ink('#8a5be8'); } else { const p = paving(x, z, 1.0, 0.72); c = blend(p.even ? '#cdb8f5' : '#fbf5ff', '#b79af0', 0.25 * p.id); c = blend('#ffb52e', c, ss(0.02, 0.045, p.edge)); } return blend('#ffb52e', c, ss(0.22, 0.36, inside) * (dr < 1.42 && dr > 1.3 ? 0 : 1)); },
    edge: '#ffb52e', cliff: ['#f4eaff', '#c9b2f2', '#8f73d0', '#4f3f98'], vein: ['#ffc94a', 2.4], shine: 0.5,
  });
  { const [a, b] = beside(22, 1, 2.5, 0); const p = stand(land, a, b, 0.9); R.portal(heap, p, facing(p, 8, -14.5), 1.05); }
  const back = SPOT[98], dx = fx - back[0], dz = fz - back[2], l = hypot(dx, dz), ux = dx / l, uz = dz / l, rel = (on, side) => [fx + ux * on - uz * side, fz + uz * on + ux * side];
  { const [a, b] = rel(3.15, 0), q = land.place(a, b); const p = [a, q.y - 0.03, b]; land.taken = [...(land.taken ?? []), [a, b, 2.2]]; Q.gate(heap, p, atan2(-ux, -uz), 1.95, 1.3, '#ffb52e', '#fff0b8', '#fbf5ff'); R.live(heap, 'portal', [a, p[1] + 1.5 * 1.95, b], { turn: atan2(-ux, -uz), r: 1.14 * 1.95, gold: 1 }); const put = P.at(heap, p, atan2(-ux, -uz), 1); for (const [i, s] of [0, 1, 2].entries()) put(P.chip(5.2 - i * 0.7, 0.16, 1.9 - i * 0.35, 0.03), { at: [0, s * 0.15, 0], color: i === 1 ? '#ffb52e' : '#fbf5ff', gloss: 0.5 }); }
  for (const s of [-1, 1]) { for (const [on, off, tall] of [[2.6, 2.9, 3.4], [0.5, 3.45, 2.9], [-1.7, 3.3, 2.4]]) { const [a, b] = rel(on, s * off), q = land.place(a, b); if (q.inside > 0.2 && q.dr > 1.5) { land.taken.push([a, b, 0.6]); Q.pillar(heap, [a, q.y - 0.03, b], 1, tall); } else console.log('  ! palace pillar', on, s * off, q.inside.toFixed(1), q.dr.toFixed(1)); } }
  { const [a, b] = rel(1.6, 2.25), q = land.place(a, b); const p = [a, q.y, b]; P.at(heap, p)(Q.plate(0.55, 0.62, 24), { color: '#fbf5ff', gloss: 0.6 }); P.at(heap, p)(P.spun([[0.6, 0.5], [0.6, 0.6]], 24), { color: '#ffb52e', gloss: 0.9 }); Q.cup(heap, [p[0], p[1] + 0.62, p[2]], 0.92); R.live(heap, 'glint', [p[0], p[1] + 1.6, p[2]], { r: 1.1, c: '#ffe9a8' }); }
  scatter(land, 5, 81, 0.5, (p, r, i) => Q.pillar(heap, p, 0.62, 1.4, true), { off: 1.95, edge: 0.45 }); scatter(land, 8, 83, 0.4, (p, r, i) => P.crystals(heap, p, 0.45 + r() * 0.35, i + 80, i % 2 ? ['#a066ff', '#ffe2ff'] : ['#ff9a1f', '#fff0b0'], 0.8, 4), { off: 1.9, edge: 0.3 }); scatter(land, 6, 87, 0.3, (p, r, i) => Q.gem(heap, [p[0], p[1] + 0.2, p[2]], 0.75, ['#ff5fd2', '#37e6ff', '#ffc42e'][i % 3]), { off: 1.8 });
  R.live(heap, 'beam', [fx, SPOT[23][1] + 0.05, fz], { r: 1.0 });
  return land;
};

/** Loose pieces floating between the worlds. */
export const islets = async (heap) => {
  const list = [[-15.6, -1.4, 14.6, 1.0, 'green'], [1.6, -2.2, 24.6, 0.75, 'green'], [9.2, -1.6, 13.0, 0.8, 'fungus'], [18.4, -0.4, 12.4, 1.0, 'ember'], [7.2, 0.0, 6.4, 0.8, 'ember'], [18.9, 1.0, 1.0, 0.85, 'ember'], [-6.6, 0.2, 5.4, 0.7, 'sand'], [7.9, 0.8, -3.0, 0.75, 'sand'], [-2.0, 1.4, -5.6, 0.7, 'marble'], [-17.6, 1.6, 6.4, 0.9, 'ice'], [-18.6, 2.0, -11.6, 1.0, 'ice'], [-6.6, 2.2, -15.6, 0.85, 'fungus'], [15.6, 3.0, -5.0, 0.8, 'moon'], [7.6, 3.4, -12.2, 0.6, 'moon'], [-16.8, 2.4, -25.0, 1.0, 'fungus'], [1.4, 4.0, -25.2, 0.9, 'marble'], [13.6, 5.0, -24.6, 1.05, 'marble'], [17.6, 4.4, -13.4, 0.8, 'marble']];
  list.forEach(([x, y, z, s, kind], i) => R.islet(heap, [x, y, z], s, i + 2, kind)); return { id: 'islets' };
};
export const WORLDS = [home, show, station, lava, gold, crystal, ice, moon, forest, palace, islets];
