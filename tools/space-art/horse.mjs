/**
 * Makes public/space/horse.dat: the running horse of the Ludo table.
 *
 *   node tools/space-art/horse.mjs "<gaming-skill-test>/ludo/horse-shape.js" [share of the points to keep]
 *
 * The horse was sculpted for the skill-games project. There are sixteen on our board instead of eight,
 * so this keeps fewer points: the ones that carry the least shape are folded into a neighbour.
 *
 * The file: one line of JSON with the sizes, then for each part the points (int16 x3, 20000 to the unit),
 * the direction of the light on them (int8 x3), four bones and four weights (uint8 x4 each), and the
 * triangles (uint16 x3). All of it zipped. Not called .bin: download managers grab those.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { BufferAttribute, BufferGeometry } from 'three';
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';

const [, , from, keep = '0.45'] = process.argv;
const shape = JSON.parse(readFileSync(from, 'utf8').match(/Horse\.SHAPE\s*=\s*(\{[\s\S]*\})/)[1]);
const parts = [];
const sizes = [];
for (const name of ['skin', 'trim']) {
  const [p, b, t] = shape[name].map((s) => Buffer.from(s, 'base64'));
  const P = new Int16Array(p.buffer.slice(p.byteOffset, p.byteOffset + p.length));
  const T = new Uint16Array(t.buffer.slice(t.byteOffset, t.byteOffset + t.length));
  const n = P.length / 3;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3));
  g.setIndex(new BufferAttribute(T, 1));
  const small = new SimplifyModifier().modify(g, Math.floor(n * (1 - Number(keep))));
  // Every point that is left is one of the old ones, so its light and its bones come along.
  const old = new Map();
  for (let i = 0; i < n; i += 1) old.set(`${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`, i);
  const Q = small.attributes.position;
  const m = Q.count;
  const [at, light, bones, weights] = [new Int16Array(m * 3), new Int8Array(m * 3), new Uint8Array(m * 4), new Uint8Array(m * 4)];
  for (let i = 0; i < m; i += 1) {
    const q = [Q.getX(i), Q.getY(i), Q.getZ(i)].map(Math.round);
    const j = old.get(q.join());
    if (j === undefined) throw new Error(`Lost a point of the ${name}`);
    at.set(q, i * 3);
    for (let c = 0; c < 3; c += 1) light[i * 3 + c] = b[j * 11 + c] - 128;
    for (let c = 0; c < 4; c += 1) {
      bones[i * 4 + c] = b[j * 11 + 3 + c];
      weights[i * 4 + c] = b[j * 11 + 7 + c];
    }
  }
  const index = Uint16Array.from(small.index.array);
  sizes.push([m, index.length]);
  parts.push(...[at, light, bones, weights, index].map((a) => Buffer.from(a.buffer)));
  console.log(name, n, '->', m, 'points,', index.length / 3, 'triangles');
}
const all = gzipSync(Buffer.concat([Buffer.from(`${JSON.stringify(sizes)}\n`), ...parts]), { level: 9 });
writeFileSync('public/space/horse.dat', all);
console.log(Math.round(all.length / 1024), 'KB');
