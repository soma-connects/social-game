// How the game master's parts are shaped: skins laid over soft solids, and many small parts joined into one.
import * as THREE from 'three';

const { PI, sin, cos, abs, hypot, max } = Math, TAU = PI * 2;
/** Below zero inside, above it outside. */
export type Solid = (x: number, y: number, z: number) => number;
type Three = [number, number, number];

/** A pebble: how far it reaches each way, and how square it is (2 is an egg, 6 is nearly a box). `narrow` makes the bottom slimmer than the top. */
export const pebble = (a: number, b: number, c: number, p: number, narrow = 0): Solid => (x, y, z) =>
  (abs(x / (a * (1 + (narrow * y) / b))) ** p + abs(y / b) ** p + abs(z / c) ** p) ** (1 / p) - 1;

/** The point where the solid ends, going straight on from its middle. */
const reach = (f: Solid, x: number, y: number, z: number) => {
  let lo = 0, hi = 4;
  for (let i = 0; i < 22; i += 1) {
    const r = (lo + hi) / 2;
    if (f(x * r, y * r, z * r) > 0) hi = r;
    else lo = r;
  }
  return lo;
};
/** How far forward the solid comes at this place on its front. */
export const front = (f: Solid, x: number, y: number) => {
  let lo = 0, hi = 4;
  if (f(x, y, 0) > 0) return 0;
  for (let i = 0; i < 22; i += 1) {
    const z = (lo + hi) / 2;
    if (f(x, y, z) > 0) hi = z;
    else lo = z;
  }
  return lo;
};
/** Which way its surface faces there. */
export const facing = (f: Solid, x: number, y: number, z: number, out = new THREE.Vector3()) => {
  const e = 1e-3;
  return out.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
};

const solidOf = (place: number[], way: number[], uv: number[], index: number[]) =>
  new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(place, 3))
    .setAttribute('normal', new THREE.Float32BufferAttribute(way, 3))
    .setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    .setIndex(index);

/** The whole skin of a solid. */
export const shell = (f: Solid, across = 72, down = 48) => {
  const g = new THREE.SphereGeometry(1, across, down), P = g.attributes.position, N = g.attributes.normal, n = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 1) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = reach(f, x, y, z);
    P.setXYZ(i, x * r, y * r, z * r);
    facing(f, x * r, y * r, z * r, n);
    N.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
};

/** A plate lying on the front of a solid. `edge` gives its outline, `lift` how far it stands off the skin: k is 0 in the middle and 1 at the edge. */
export const plate = (f: Solid, edge: (a: number) => [number, number], lift: (k: number) => number, rings = 14, sides = 72, middle: [number, number] = [0, 0]) => {
  const place: number[] = [], way: number[] = [], uv: number[] = [], index: number[] = [], n = new THREE.Vector3(), rise = 1e-3;
  for (let r = 0; r <= rings; r += 1) {
    // Closer together near the edge, where it bends most.
    const k = 1 - (1 - r / rings) ** 1.7;
    for (let s = 0; s <= sides; s += 1) {
      const [ex, ey] = edge((s / sides) * TAU), x = middle[0] + ex * k, y = middle[1] + ey * k, z = front(f, x, y), up = lift(k);
      facing(f, x, y, z, n);
      place.push(x + n.x * up, y + n.y * up, z + n.z * up);
      // The edge rolls over, so the light catches it.
      const roll = ((lift(k + rise) - up) / rise) / max(0.05, hypot(ex, ey)), d = hypot(ex, ey) || 1;
      n.x -= (ex / d) * roll;
      n.y -= (ey / d) * roll;
      n.normalize();
      way.push(n.x, n.y, n.z);
      uv.push(x, y);
      if (r && s) {
        const w = sides + 1, a = (r - 1) * w + s - 1, b = r * w + s - 1;
        index.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  }
  return solidOf(place, way, uv, index);
};

/** A soft line along the front of a solid, such as a frame or a seam. */
export const piping = (f: Solid, points: [number, number][], thick: number, lift = 0, closed = false, sides = 8) => {
  const n = new THREE.Vector3(), line = points.map(([x, y]) => {
    const z = front(f, x, y);
    facing(f, x, y, z, n);
    return new THREE.Vector3(x + n.x * lift, y + n.y * lift, z + n.z * lift);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line, closed), points.length * 2, thick, sides, closed);
};

/** A sheet of cloth or metal: `at` says where every place on it is, for u and v from 0 to 1. */
export const sheet = (at: (u: number, v: number) => Three, nu: number, nv: number) => {
  const place: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= nv; j += 1)
    for (let i = 0; i <= nu; i += 1) {
      place.push(...at(i / nu, j / nv));
      uv.push(i / nu, j / nv);
      if (i && j) {
        const w = nu + 1, a = (j - 1) * w + i - 1, b = j * w + i - 1;
        index.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  const g = solidOf(place, place, uv, index);
  g.computeVertexNormals();
  return g;
};

export interface Part {
  g: THREE.BufferGeometry;
  c?: string;
  at?: Three;
  turn?: Three;
  size?: number | Three;
}
/** Joins parts into one shape, each in its own colour: a phone draws one thing instead of twenty. */
export const fuse = (parts: Part[]) => {
  const place: number[] = [], way: number[] = [], ink: number[] = [], uv: number[] = [], index: number[] = [];
  const o = new THREE.Object3D(), color = new THREE.Color(), p = new THREE.Vector3(), turn = new THREE.Matrix3();
  let start = 0;
  for (const { g, c = '#ffffff', at = [0, 0, 0] as Three, turn: spin = [0, 0, 0] as Three, size = 1 } of parts) {
    o.position.set(...at);
    o.rotation.set(...spin);
    if (typeof size === 'number') o.scale.setScalar(size);
    else o.scale.set(...size);
    o.updateMatrix();
    turn.getNormalMatrix(o.matrix);
    color.set(c);
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, flip = o.matrix.determinant() < 0;
    for (let i = 0; i < P.count; i += 1) {
      p.fromBufferAttribute(P, i).applyMatrix4(o.matrix);
      place.push(p.x, p.y, p.z);
      p.fromBufferAttribute(N, i).applyMatrix3(turn).normalize();
      way.push(p.x, p.y, p.z);
      ink.push(color.r, color.g, color.b);
      uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
    }
    const n = g.index ? g.index.count : P.count;
    for (let i = 0; i < n; i += 1) {
      const j = flip ? i - (i % 3) + 2 - (i % 3) : i;
      index.push(start + (g.index ? g.index.getX(j) : j));
    }
    start += P.count;
  }
  return solidOf(place, way, uv, index).setAttribute('color', new THREE.Float32BufferAttribute(ink, 3));
};

/** An outline between a circle and a box. */
export const squircle = (w: number, h: number, p: number) => (a: number): [number, number] => {
  const x = cos(a), y = sin(a), r = (abs(x / w) ** p + abs(y / h) ** p) ** (-1 / p);
  return [x * r, y * r];
};
export const pill = (r: number, long: number, sides = 14) => new THREE.CapsuleGeometry(r, long, 6, sides);
export const ball = (r: number, sides = 20) => new THREE.SphereGeometry(r, sides, Math.round(sides * 0.7));
export const ring = (R: number, r: number, sides = 40, round = 10) => new THREE.TorusGeometry(R, r, round, sides);
export const lathe = (points: [number, number][], sides = 40) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);
