// Paints the two pictures of the sky: a whole galaxy, and the Milky Way seen from inside one. Both are light followed
// through the same model of a galaxy (sky.glsl): old stars, young stars, glowing gas, and dust that reddens what is behind it.
//
//   node tools/board-art/sky.mjs [folder to write to]
//
// A graphics card does the work, by way of a Chrome that nobody sees. Set CHROME to its path if it is not found.
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../../public/board/', import.meta.url));
/** `light` and `stretch` develop it, the way sky photographers do; `tone` cools what is faint. */
const PICTURES = [
  { name: 'galaxy', what: 0, W: 2048, H: 2048, shots: 2, light: 1.7, stretch: 14, colour: 1.2, tone: 0.45 },
  { name: 'milkyway', what: 1, W: 4096, H: 1024, shots: 2, light: 3.4, stretch: 16, colour: 1.12, tone: 1 },
];
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
if (!CHROME) throw new Error('No Chrome here. Set CHROME to the path of one.');

/** Runs in the browser. */
const paint = async (FRAG, PICTURES) => {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  gl.getExtension('EXT_color_buffer_float');
  // ---- Noise that repeats in all three directions: three sizes of it, and how far the nearest seed is ----
  const n = 128, data = new Float32Array(n * n * n * 4), cells = 12;
  let seed = 9;
  const chance = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), mix = (a, b, t) => a + (b - a) * t, fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const perlin = (many) => {
    const ways = Array.from({ length: many ** 3 }, () => { const z = chance() * 2 - 1, a = chance() * 6.2832, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
    return (x, y, z) => {
      const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), a = x - X, b = y - Y, c = z - Z, u = fade(a), v = fade(b), w = fade(c);
      const d = (i, j, k) => { const q = ways[(((Z + k) % many) * many + ((Y + j) % many)) * many + ((X + i) % many)]; return q[0] * (a - i) + q[1] * (b - j) + q[2] * (c - k); };
      return mix(mix(mix(d(0, 0, 0), d(1, 0, 0), u), mix(d(0, 1, 0), d(1, 1, 0), u), v), mix(mix(d(0, 0, 1), d(1, 0, 1), u), mix(d(0, 1, 1), d(1, 1, 1), u), v), w) * 1.5;
    };
  };
  const A = perlin(6), B = perlin(13), D = perlin(27), seeds = Array.from({ length: cells ** 3 }, () => [chance(), chance(), chance()]);
  for (let z = 0, i = 0; z < n; z += 1) for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1, i += 4) {
    const X = x / n, Y = y / n, Z = z / n, a = X * cells, b = Y * cells, c = Z * cells, ix = Math.floor(a), iy = Math.floor(b), iz = Math.floor(c);
    let near = 9;
    for (let k = -1; k < 2; k += 1) for (let j = -1; j < 2; j += 1) for (let h = -1; h < 2; h += 1) {
      const q = seeds[(((iz + k + cells) % cells) * cells + ((iy + j + cells) % cells)) * cells + ((ix + h + cells) % cells)];
      near = Math.min(near, (ix + h + q[0] - a) ** 2 + (iy + j + q[1] - b) ** 2 + (iz + k + q[2] - c) ** 2);
    }
    data.set([A(X * 6, Y * 6, Z * 6), B(X * 13, Y * 13, Z * 13), Math.sqrt(near), D(X * 27, Y * 27, Z * 27)], i);
  }
  gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, data);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);

  const program = gl.createProgram();
  for (const [kind, code] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}'], [gl.FRAGMENT_SHADER, FRAG]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  // ---- A small square at a time, so that no single one of them takes the graphics card too long ----
  const T = 192, square = new Float32Array(T * T * 4), at = (name) => gl.getUniformLocation(program, name);
  gl.activeTexture(gl.TEXTURE1);
  const target = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, target);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, T, T);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  gl.viewport(0, 0, T, T);
  gl.uniform1i(at('N'), 0);
  for (const { name, what, W, H, shots } of PICTURES) {
    const light = new Float32Array(W * H * 3);
    gl.uniform1i(at('what'), what);
    gl.uniform2f(at('size'), W, H);
    for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) for (let shot = 0; shot < shots; shot += 1) {
      gl.uniform2f(at('at'), x, y);
      gl.uniform1f(at('shot'), shot);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, T, T, gl.RGBA, gl.FLOAT, square);
      for (let j = 0; j < T && y + j < H; j += 1) for (let i = 0; i < T && x + i < W; i += 1) for (let k = 0; k < 3; k += 1) light[((y + j) * W + x + i) * 3 + k] += square[(j * T + i) * 4 + k] / shots;
    }
    await fetch(`/light/${name}`, { method: 'POST', body: light });
  }
};

/** Turns recorded light into a picture: faint things are lifted, bright ones keep their colour. */
const develop = (light, { W, H, light: more, stretch, colour, tone }) => {
  const dots = Buffer.alloc(W * H * 3), most = Math.asinh(stretch), { min, max, asinh, random } = Math, grey = (r, g, b) => 0.3 * r + 0.5 * g + 0.2 * b;
  for (let i = 0; i < light.length; i += 3) {
    let c = [light[i] * more, light[i + 1] * more, light[i + 2] * more];
    const l = grey(...c);
    if (l > 0) {
      c = c.map((v) => (v * asinh(stretch * l)) / most / l);
      const m = grey(...c), q = min(1, m / 0.42), faint = (1 - q * q * (3 - 2 * q)) * tone;
      c = c.map((v, k) => (m + (v - m) * colour) * (1 + [-0.3, -0.26, 0.42][k] * faint));
      const top = max(...c), white = min(1, (top - 1) * 0.8);
      if (top > 1) c = c.map((v) => min(1, v / top + (1 - v / top) * white));
    }
    // A little chance hides the steps between one dark colour and the next.
    const d = random();
    for (let k = 0; k < 3; k += 1) { const v = max(0, c[k]); dots[i + k] = max(0, min(255, 255 * (v * v * (3 - 2 * v) * 0.4 + v * 0.6) + d)); }
  }
  return dots;
};

mkdirSync(OUT, { recursive: true });
const began = Date.now(), profile = mkdtempSync(join(tmpdir(), 'board-sky-')), left = new Set(PICTURES.map((p) => p.name));
const page = `<!doctype html><script type="module">(${paint})(${JSON.stringify(readFileSync(new URL('./sky.glsl', import.meta.url), 'utf8'))}, ${JSON.stringify(PICTURES)}).catch((e) => fetch('/failed', { method: 'POST', body: String(e) }))</script>`;
await new Promise((done, fail) => {
  const server = createServer((ask, answer) => {
    if (ask.method !== 'POST') return answer.setHeader('content-type', 'text/html').end(ask.url === '/' ? page : '');
    const parts = [];
    ask.on('data', (part) => parts.push(part)).on('end', () => {
      answer.end();
      const body = Buffer.concat(parts), picture = PICTURES.find((p) => ask.url === `/light/${p.name}`);
      if (!picture) return fail(new Error(body.toString()));
      const raw = join(profile, `${picture.name}.raw`), { W, H, name } = picture;
      writeFileSync(raw, develop(new Float32Array(new Uint8Array(body).buffer), picture));
      execFileSync('python', ['-c', 'from PIL import Image; import sys; Image.frombytes("RGB", (int(sys.argv[3]), int(sys.argv[4])), open(sys.argv[1], "rb").read()).save(sys.argv[2], quality=84, method=6)', raw, join(OUT, `${name}.webp`), String(W), String(H)]);
      console.log(`${name}.webp, ${W} by ${H}, after ${((Date.now() - began) / 1000).toFixed(0)} s`);
      left.delete(name);
      if (!left.size) server.close(), done();
    });
  }).listen(0, '127.0.0.1', () => {
    const chrome = spawn(CHROME, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' });
    chrome.on('exit', () => left.size && fail(new Error('Chrome stopped before the sky was finished')));
    server.on('close', () => chrome.kill());
  });
});
await new Promise((go) => setTimeout(go, 800));
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
process.exit(0);
