// Paints the Earth that hangs behind the chess board: its day side, and its clouds and city lights.
//
//   node tools/space-art/earth.mjs        needs python with Pillow, to fill the coastlines and write the pictures
//
// Coastlines: Natural Earth, public domain, from land-50m.json of the world-atlas package (ISC).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const W = 2048, H = 1024, here = (p) => fileURLToPath(new URL(p, import.meta.url)), tmp = mkdtempSync(join(tmpdir(), 'earth-'));
const { min, max, abs, floor, sin, cos, PI, exp, hypot, sqrt } = Math, mix = (a, b, t) => a + (b - a) * t, clamp = (v) => min(1, max(0, v)), step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- Coastlines ----
const land = join(tmp, 'land.raw');
execFileSync('python', ['-c', `
import json, sys
from PIL import Image, ImageDraw
t = json.load(open(sys.argv[1])); s, o = t['transform']['scale'], t['transform']['translate']; W, H = 6144, 3072
arcs = []
for a in t['arcs']:
    x = y = 0; out = []
    for d in a: x += d[0]; y += d[1]; out.append(((x * s[0] + o[0] + 180) / 360 * W, (90 - y * s[1] - o[1]) / 180 * H))
    arcs.append(out)
def ring(r):
    pts = []
    for i in r: pts += (arcs[i] if i >= 0 else arcs[~i][::-1])[1 if pts else 0:]
    return pts
im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
def draw(r, ink):
    # A coast that leaves the map on one side goes on past the edge; one that rings the pole is closed below it.
    out, turn = [], 0
    for x, y in ring(r):
        if out and abs(x + turn - out[-1][0]) > W / 2: turn += W if x + turn < out[-1][0] else -W
        out.append((x + turn, y))
    if abs(out[-1][0] - out[0][0]) > W / 2: out += [(out[-1][0], H + 9), (out[0][0], H + 9)]
    for k in (-W, 0, W): d.polygon([(x + k, y) for x, y in out], fill=ink)
for g in t['objects']['land']['geometries']:
    for poly in (g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']]):
        draw(poly[0], 255)
        for hole in poly[1:]: draw(hole, 0)
open(sys.argv[2], 'wb').write(im.resize((${W}, ${H}), Image.LANCZOS).tobytes())
`, here('./land-50m.json'), land]);
const LAND = readFileSync(land);

// ---- Noise on a ball ----
const table = new Float32Array(4096); { let s = 7; for (let i = 0; i < 4096; i += 1) table[i] = (s = (s * 16807) % 2147483647) / 2147483647; }
const at = (x, y, z) => table[(((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) & 4095], fade = (t) => t * t * (3 - 2 * t);
const noise = (x, y, z) => { const X = floor(x), Y = floor(y), Z = floor(z), u = fade(x - X), v = fade(y - Y), w = fade(z - Z); return mix(mix(mix(at(X, Y, Z), at(X + 1, Y, Z), u), mix(at(X, Y + 1, Z), at(X + 1, Y + 1, Z), u), v), mix(mix(at(X, Y, Z + 1), at(X + 1, Y, Z + 1), u), mix(at(X, Y + 1, Z + 1), at(X + 1, Y + 1, Z + 1), u), v), w); };
const fbm = (x, y, z, n) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < n; i += 1) { s += a * noise(x, y, z); t += a; a *= 0.52; x = x * 2.03 + 11.3; y = y * 2.03 + 5.1; z = z * 2.03 + 7.7; } return s / t; };

// ---- What grows where: [longitude, latitude, width, height, how much] ----
const DRY = [[10, 23, 34, 11, 1], [47, 23, 13, 11, 1], [58, 31, 12, 8, 0.8], [70, 41, 14, 7, 0.55], [100, 42, 17, 6, 0.85], [72, 27, 6, 5, 0.8], [132, -25, 17, 8.5, 0.95], [20, -23, 7, 7, 0.75], [-70, -24, 3, 9, 0.9], [-69, -42, 4, 8, 0.6], [-111, 33, 8, 7, 0.75], [45, 6, 6, 6, 0.6]];
const LUSH = [[-62, -5, 15, 11, 1], [20, 0, 11, 6, 1], [8, 6, 13, 3, 0.8], [112, 0, 24, 9, 1], [100, 17, 9, 9, 0.6], [-85, 13, 8, 6, 0.7], [47, -19, 3, 6, 0.6], [145, -7, 9, 5, 1]];
const SNOW = [[-42, 73, 17, 13, 1.4], [95, 33, 11, 4, 0.45]];
const share = (list, lon, lat) => { let s = 0; for (const [x, y, w, h, k] of list) s = max(s, k * exp(-(((lon - x) / w) ** 2 + ((lat - y) / h) ** 2) * 1.1)); return s; };
/** The biggest cities, by where they are: [longitude, latitude, size]. */
const CITIES = [[3.4, 6.5, 3], [7.5, 9.1, 1.3], [7, 4.8, 1.2], [8.5, 12, 1.4], [3.9, 7.4, 1.3], [-0.2, 5.6, 1.4], [-4, 5.3, 1.3], [-17.4, 14.7, 1], [31.2, 30, 3], [29.9, 31.2, 1.2], [3, 36.7, 1], [-7.6, 33.6, 1.2], [32.5, 15.6, 1], [38.7, 9, 1.1], [36.8, -1.3, 1.3], [39.3, -6.8, 1.1], [15.3, -4.3, 1.8], [13.2, -8.8, 1.2], [28, -26.2, 2.2], [18.4, -33.9, 1.3], [31, -29.9, 1.1], [-0.1, 51.5, 2.4], [2.3, 48.9, 2.4], [13.4, 52.5, 1.6], [4.9, 52.4, 1.8], [7, 51.4, 2.2], [9.2, 45.5, 1.8], [12.5, 41.9, 1.5], [-3.7, 40.4, 1.8], [2.2, 41.4, 1.4], [-9.1, 38.7, 1.1], [21, 52.2, 1.4], [14.4, 50.1, 1.2], [16.4, 48.2, 1.2], [19, 47.5, 1.1], [26.1, 44.4, 1.1], [23.7, 38, 1.2], [29, 41, 2.4], [32.9, 39.9, 1.3], [30.5, 50.4, 1.3], [37.6, 55.8, 2.6], [30.3, 59.9, 1.6], [18.1, 59.3, 1], [-6.3, 53.3, 1], [-2.2, 53.5, 1.7], [51.4, 35.7, 2], [44.4, 33.3, 1.7], [46.7, 24.7, 1.6], [55.3, 25.2, 1.7], [39.2, 21.5, 1.2], [35, 31.9, 1.3], [67, 24.9, 2.2], [74.3, 31.5, 2], [77.2, 28.6, 3], [72.9, 19, 2.8], [77.6, 13, 1.9], [80.3, 13.1, 1.8], [78.5, 17.4, 1.7], [88.4, 22.6, 2.4], [90.4, 23.8, 2.5], [79.9, 6.9, 1], [100.5, 13.8, 2.1], [106.7, 10.8, 1.9], [105.8, 21, 1.6], [101.7, 3.1, 1.6], [103.8, 1.3, 1.5], [106.8, -6.2, 2.8], [112.7, -7.3, 1.5], [121, 14.6, 2.4], [114.1, 22.4, 2.4], [113.3, 23.1, 2.8], [121.5, 31.2, 3], [116.4, 39.9, 3], [117.2, 39.1, 1.8], [104.1, 30.7, 1.8], [106.5, 29.6, 1.7], [114.3, 30.6, 1.7], [108.9, 34.3, 1.5], [123.4, 41.8, 1.4], [120.4, 36.1, 1.4], [121.5, 25, 1.6], [127, 37.6, 2.6], [129, 35.2, 1.4], [139.7, 35.7, 3.2], [135.5, 34.7, 2.4], [136.9, 35.2, 1.6], [130.4, 33.6, 1.2], [151.2, -33.9, 1.6], [145, -37.8, 1.5], [153, -27.5, 1.1], [115.9, -32, 1], [174.8, -36.8, 1], [-74, 40.7, 3], [-71.1, 42.4, 1.7], [-75.2, 39.9, 1.8], [-77, 38.9, 1.9], [-79.4, 43.7, 1.8], [-73.6, 45.5, 1.4], [-87.6, 41.9, 2.3], [-83, 42.3, 1.6], [-84.4, 33.7, 1.8], [-80.2, 25.8, 1.8], [-82.5, 28, 1.3], [-95.4, 29.8, 2], [-96.8, 32.8, 2.1], [-97.7, 30.3, 1.2], [-104.9, 39.7, 1.4], [-112, 33.4, 1.6], [-118.2, 34, 2.8], [-117.1, 32.7, 1.4], [-122.4, 37.8, 2], [-122.3, 47.6, 1.5], [-123.1, 49.3, 1.2], [-93.3, 45, 1.3], [-90.2, 38.6, 1.2], [-99.1, 19.4, 2.7], [-103.3, 20.7, 1.5], [-100.3, 25.7, 1.4], [-90.5, 14.6, 1.1], [-82.4, 23.1, 1], [-69.9, 18.5, 1.1], [-66.9, 10.5, 1.3], [-74.1, 4.7, 1.8], [-75.6, 6.2, 1.2], [-78.5, -0.2, 1], [-77, -12, 1.7], [-46.6, -23.5, 2.9], [-43.2, -22.9, 2.2], [-43.9, -19.9, 1.4], [-47.9, -15.8, 1.2], [-38.5, -13, 1.2], [-34.9, -8, 1.3], [-38.5, -3.7, 1.2], [-58.4, -34.6, 2.4], [-70.7, -33.4, 1.6], [-56.2, -34.9, 1]];
const cells = new Map(); for (const c of CITIES) for (let x = -1; x <= 1; x += 1) for (let y = -1; y <= 1; y += 1) { const k = `${floor(c[0] / 6) + x},${floor(c[1] / 6) + y}`; cells.set(k, [...(cells.get(k) ?? []), c]); }

const day = Buffer.alloc(W * H * 3), two = Buffer.alloc(W * H * 2), SEA = [5, 22, 58], SHELF = [16, 74, 110], shade = (list, t) => { const i = min(list.length - 2, floor(t * (list.length - 1))), f = t * (list.length - 1) - i; return list[i].map((v, k) => mix(v, list[i + 1][k], f)); };
const near = new Float32Array(W * H); // how close to the coast, by smearing the land
for (let j = 0; j < H; j += 1) for (let i = 0; i < W; i += 1) near[j * W + i] = LAND[j * W + i] / 255;
for (let pass = 0; pass < 3; pass += 1) for (const [dx, dy] of [[1, 0], [0, 1]]) { const from = near.slice(), r = 5; for (let j = 0; j < H; j += 1) for (let i = 0; i < W; i += 1) { let s = 0; for (let k = -r; k <= r; k += 1) s += from[min(H - 1, max(0, j + k * dy)) * W + ((i + k * dx + W) % W)]; near[j * W + i] = s / (2 * r + 1); } }

for (let j = 0; j < H; j += 1) {
  const lat = 90 - ((j + 0.5) / H) * 180, cl = cos((lat * PI) / 180), y = sin((lat * PI) / 180);
  for (let i = 0; i < W; i += 1) {
    const lon = ((i + 0.5) / W) * 360 - 180, a = (lon * PI) / 180, x = cl * cos(a), z = cl * sin(a), k = j * W + i, l = LAND[k] / 255;
    const n = fbm(x * 3.2 + 4, y * 3.2, z * 3.2, 6), ridge = 1 - abs(fbm(x * 7 + 9, y * 7, z * 7, 6) - 0.5) * 2, high = clamp((ridge - 0.72) * 3) * step(0.42, 0.62, n);
    let c = SEA.map((v, q) => mix(v, SHELF[q], step(0.05, 0.6, near[k]) * 0.75 + (n - 0.5) * 0.1));
    if (l > 0.01) {
      const wob = (n - 0.5) * 22, cold = step(50, 72, abs(lat) + wob * 0.7), dry = clamp(share(DRY, lon + wob * 0.5, lat + wob * 0.3) * 1.25 + (n - 0.5) * 0.9 * step(12, 28, abs(lat)) * (1 - cold)), lush = share(LUSH, lon + wob * 0.4, lat + wob * 0.3);
      let g = shade([[58, 84, 38], [86, 102, 50], [122, 120, 66]], clamp(n * 1.5 - 0.25));
      g = g.map((v, q) => mix(v, [22, 62, 24][q], lush)); g = g.map((v, q) => mix(v, shade([[186, 146, 88], [214, 178, 118], [168, 112, 66]], clamp(ridge * 1.6 - 0.7))[q], clamp(dry - lush * 0.8)));
      g = g.map((v, q) => mix(v, [84, 92, 74][q], cold * 0.7)); g = g.map((v) => v * (0.78 + ridge * 0.34));
      const ice = clamp(max(step(64, 76, abs(lat) + wob * 0.5) * (lat < 0 ? 1.4 : 0.85), share(SNOW, lon, lat) + (n - 0.5) * 0.7, high * step(30, 48, abs(lat)) * 0.8)); g = g.map((v, q) => mix(v, [232, 240, 248][q], ice));
      c = c.map((v, q) => mix(v, g[q], l));
    } else { const pack = step(74, 84, abs(lat) + (n - 0.5) * 26); c = c.map((v, q) => mix(v, [214, 228, 240][q], pack)); }
    for (let q = 0; q < 3; q += 1) day[k * 3 + q] = clamp(c[q] / 255) * 255;
    // Clouds: bands that swirl, thick at the equator and round the poles
    const w = fbm(x * 2 + 20, y * 2, z * 2, 3) - 0.5, wx = x + w * 0.7, wy = y * 1.7 + w * 0.5, wz = z - w * 0.7, puff = fbm(wx * 4.2, wy * 4.2 + 3, wz * 4.2, 7), belt = 0.5 + 0.5 * cos((abs(lat) / 90) * PI * 3) * 0.55;
    two[k] = 255 * step(0.52, 0.76, puff + (belt - 0.5) * 0.18) * (0.75 + 0.25 * fbm(x * 30, y * 30, z * 30, 3));
    // Lights: every big city with its roads and suburbs, then small towns where the land is kind
    let glow = 0; for (const [cx, cy, s] of cells.get(`${floor(lon / 6)},${floor(lat / 6)}`) ?? []) { const d = hypot((lon - cx) * cl, lat - cy) / s; glow = max(glow, exp(-d * d * 9) * 1.1 + exp(-d * 1.5) * 0.5 * step(0.5, 0.68, noise(x * 210, y * 210, z * 210))); }
    const kind = l * step(66, 50, abs(lat)) * (1 - share(DRY, lon, lat)) * (1 - share(LUSH, lon, lat) * 0.75), town = step(0.8, 0.93, noise(x * 260 + 3, y * 260, z * 260)) * step(0.46, 0.66, fbm(x * 9 + 1, y * 9, z * 9, 3)) * (0.35 + (lat > 24 ? 0.4 : 0));
    two[W * H + k] = 255 * clamp((glow + town * kind) * step(0.2, 0.7, l));
  }
}
writeFileSync(join(tmp, 'day.raw'), day); writeFileSync(join(tmp, 'two.raw'), two);
execFileSync('python', ['-c', `
import sys
from PIL import Image
t, o = sys.argv[1:]
Image.frombytes('RGB', (${W}, ${H}), open(t + '/day.raw', 'rb').read()).save(o + 'earth.webp', quality=82, method=6)
Image.frombytes('L', (${W}, ${H * 2}), open(t + '/two.raw', 'rb').read()).save(o + 'earth-sky.webp', quality=74, method=6)
`, tmp, here('../../public/space/')]);
rmSync(tmp, { recursive: true, force: true });
