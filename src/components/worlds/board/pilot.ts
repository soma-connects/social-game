// Everybody on the board is an astronaut in a small ship of their own colour. There are four kinds of ship.
import * as THREE from 'three';
import { EYES, heap, hull, slab } from './shapes';

const { PI, sin, cos, sqrt } = Math, TAU = PI * 2;
const WHITE = '#f3f4ff', DARK = '#1b1a44', STEEL = '#b9c2ea', GOLD = '#ffc24a', CYAN = '#7be8ff';
const ball = (r: number, sides = 14) => new THREE.SphereGeometry(r, sides, Math.round(sides * 0.65));
const knob = (r: number) => new THREE.SphereGeometry(r, 8, 3, 0, TAU, 0, PI / 2);
const tube = (r: number, long: number, r2 = r, sides = 12) => new THREE.CylinderGeometry(r2, r, long, sides);
const pill = (r: number, long: number, sides = 9) => new THREE.CapsuleGeometry(r, long, 3, sides);
const ring = (R: number, r: number, sides = 22) => new THREE.TorusGeometry(R, r, 6, sides);
type Heap = ReturnType<typeof heap>;

/** Where the head and the waving arm are joined to the rest. */
export const NECK = new THREE.Vector3(0, 0.6, 0), SHOULDER = new THREE.Vector3(0.215, 0.44, 0.02);
const HEAD = 0.36;

/** From the waist up, looking ahead. The rest of them is inside the ship. */
const astronaut = ({ put, pair, on }: Heap) => {
  on('ship');
  put(new THREE.LatheGeometry([[0, 0], [0.2, 0.01], [0.25, 0.14], [0.24, 0.3], [0.17, 0.43], [0, 0.47]].map(([r, y]) => new THREE.Vector2(r, y)), 18), WHITE, { at: [0, 0.1, 0], size: [1, 1, 0.92] });
  put(ring(0.243, 0.03), WHITE, { at: [0, 0.24, 0], turn: [PI / 2, 0, 0], size: [1, 0.92, 1], own: 1, gloss: 0.6 });
  // What they breathe, and the lamps on it.
  put(pill(0.155, 0.17, 12), WHITE, { at: [0, 0.37, -0.25], size: [1.15, 1, 0.72], own: 1, gloss: 0.7 });
  pair(pill(0.055, 0.22), WHITE, { at: [0.125, 0.37, -0.34], gloss: 0.7 });
  put(new THREE.BoxGeometry(0.13, 0.028, 0.02), CYAN, { at: [0, 0.4, -0.366], glow: 2.6 });
  // The panel on the chest.
  put(new THREE.BoxGeometry(0.2, 0.12, 0.05), DARK, { at: [0, 0.36, 0.215], turn: [-0.12, 0, 0], gloss: 0.8 });
  [['#ff5468', -0.055], ['#ffd25a', 0], ['#54ffb0', 0.055]].forEach(([c, x]) => put(ball(0.018, 6), c as string, { at: [x as number, 0.365, 0.243], glow: 3 }));
  put(ring(0.165, 0.05), WHITE, { at: [0, 0.555, 0], turn: [PI / 2, 0, 0], own: 1, gloss: 0.7 });
  // One hand stays on the stick.
  put(pill(0.072, 0.17), WHITE, { at: [-0.25, 0.375, 0.08], turn: [0.75, 0, -0.18] });
  put(pill(0.065, 0.13), WHITE, { at: [-0.215, 0.275, 0.23], turn: [1.35, 0.35, 0] });
  put(ball(0.082, 10), WHITE, { at: [-0.17, 0.27, 0.335], own: 0.85, gloss: 0.5 });
  put(tube(0.02, 0.2, 0.02, 8), STEEL, { at: [-0.17, 0.2, 0.345], turn: [0.25, 0, 0], gloss: 0.8 });

  on('arm');
  put(pill(0.075, 0.13), WHITE, { at: [0, -0.1, 0] });
  put(ring(0.07, 0.022, 18), WHITE, { at: [0, -0.2, 0], turn: [PI / 2, 0, 0], own: 1 });
  put(pill(0.066, 0.11), WHITE, { at: [0, -0.265, 0] });
  put(ball(0.088, 10), WHITE, { at: [0, -0.385, 0], own: 0.85, gloss: 0.5 });
  put(pill(0.032, 0.05, 8), WHITE, { at: [-0.075, -0.37, 0.02], turn: [0, 0, -0.9], own: 0.85, gloss: 0.5 });

  on('head');
  const c = EYES + 0.005;
  put(ball(HEAD, 26), WHITE, { at: [0, c, 0], size: [1, 0.96, 0.98], gloss: 0.85 });
  // The visor, and its frame, which lies on the round of the helmet.
  put(new THREE.SphereGeometry(1, 22, 9, 0, TAU, 0, 1.4).rotateX(PI / 2), '#10143a', { at: [0, c - 0.005, 0.1], size: [0.336, 0.262, 0.286], gloss: 1 });
  const frame = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * TAU, x = cos(a) * 0.3, y = sin(a) * 0.228; return new THREE.Vector3(x, c + y, sqrt(Math.max(0.001, 0.366 ** 2 - x * x - (y * 1.04) ** 2))); });
  put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(frame, true), 34, 0.034, 6, true), GOLD, { gloss: 0.9, glow: 0.12 });
  // A stripe in their colour from front to back, for whoever sees them from behind.
  put(new THREE.TorusGeometry(HEAD - 0.006, 0.05, 6, 18, PI * 0.95).rotateY(PI / 2), WHITE, { at: [0, c, 0], turn: [-0.55, 0, 0], size: [1, 0.96, 1], own: 1, gloss: 0.75 });
  pair(tube(0.105, 0.09, 0.095, 14), WHITE, { at: [0.355, c, -0.02], turn: [0, 0, PI / 2], own: 1, gloss: 0.7 });
  pair(tube(0.055, 0.1, 0.055, 10), WHITE, { at: [0.362, c, -0.02], turn: [0, 0, PI / 2], gloss: 0.8 });
  put(tube(0.013, 0.2, 0.013, 6), STEEL, { at: [0.355, c + 0.19, -0.02], gloss: 0.8 });
  put(ball(0.036, 8), GOLD, { at: [0.355, c + 0.3, -0.02], glow: 2.4 });

  // Two lights behind the visor, for eyes.
  on('eyes');
  pair(pill(0.042, 0.066, 8), '#d7faff', { at: [0.108, 0, 0.352], turn: [0, 0.29, 0], glow: 2.2 });
};

const cockpit = ({ put }: Heap, y = 0.15, r = 0.31) => {
  put(new THREE.CircleGeometry(r, 18).rotateX(-PI / 2), '#0d0a2a', { at: [0, y - 0.035, 0], gloss: 0.1 });
  put(ring(r, 0.042), WHITE, { at: [0, y - 0.015, 0], turn: [PI / 2, 0, 0], gloss: 0.8 });
};
/** Where fire comes out: the place, and how wide. */
type Nozzle = [number, number, number, number];
const nozzles = ({ put }: Heap, list: Nozzle[]) => {
  for (const [x, y, z, r] of list) {
    put(tube(r * 0.78, r * 1.1, r, 14), STEEL, { at: [x, y, z + r * 0.45], turn: [-PI / 2, 0, 0], gloss: 0.9 });
    put(ring(r * 0.98, r * 0.14, 14), GOLD, { at: [x, y, z - r * 0.08], gloss: 0.9 });
    put(new THREE.CircleGeometry(r * 0.86, 12).rotateY(PI), CYAN, { at: [x, y, z - r * 0.09], glow: 3.2 });
  }
};

interface Craft {
  fire: Nozzle[];
  make: (h: Heap) => void;
}
const CRAFTS: Craft[] = [
  // A stubby rocket with a booster on each side.
  {
    fire: [[0, 0.02, -0.66, 0.2], [0.5, -0.05, -0.5, 0.115], [-0.5, -0.05, -0.5, 0.115]],
    make: (h) => {
      const { put, pair } = h, body: [number, number][] = [[0, -0.62], [0.24, -0.62], [0.35, -0.42], [0.42, -0.1], [0.42, 0.14], [0.36, 0.42], [0.24, 0.66], [0.13, 0.79], [0, 0.83]];
      put(hull(body), WHITE, { size: [1, 0.68, 1], own: 1, gloss: 0.8 });
      put(hull([[0.137, 0.785], [0.14, 0.8], [0.09, 0.87], [0, 0.9]]), WHITE, { size: [1, 0.7, 1], gloss: 0.8 });
      put(ring(0.375, 0.03), WHITE, { at: [0, 0, 0.375], size: [1, 0.68, 1], gloss: 0.8 });
      put(ring(0.345, 0.03), GOLD, { at: [0, 0, -0.44], size: [1, 0.68, 1], gloss: 0.9 });
      pair(new THREE.BoxGeometry(0.3, 0.06, 0.34), WHITE, { at: [0.42, -0.05, -0.14], own: 0.8, gloss: 0.6 });
      pair(hull([[0, -0.44], [0.12, -0.44], [0.145, -0.2], [0.145, 0.16], [0.09, 0.33], [0, 0.4]], 12), WHITE, { at: [0.5, -0.05, -0.02], gloss: 0.8 });
      pair(hull([[0.146, 0.155], [0.148, 0.17], [0.094, 0.335], [0, 0.408]], 12), WHITE, { at: [0.5, -0.05, -0.02], own: 1, gloss: 0.8 });
      pair(slab([[0, 0], [0.3, -0.34], [0.3, -0.5], [0, -0.34]], 0.035), WHITE, { at: [0.19, 0.16, -0.24], turn: [0, 0, 1.0], own: 0.75, gloss: 0.7 });
      pair(ball(0.05, 10), '#fff3c8', { at: [0.2, 0.045, 0.7], glow: 2.4 });
    },
  },
  // A saucer, with lamps all the way round.
  {
    fire: [[0.2, -0.03, -0.72, 0.13], [-0.2, -0.03, -0.72, 0.13]],
    make: (h) => {
      const { put, pair } = h;
      put(new THREE.LatheGeometry([[0, -0.21], [0.26, -0.2], [0.62, -0.07], [0.745, 0], [0.75, 0.035], [0.64, 0.09], [0.42, 0.155], [0.3, 0.16]].map(([r, y]) => new THREE.Vector2(r, y)), 32), WHITE, { own: 1, gloss: 0.8 });
      put(ring(0.735, 0.034, 32), WHITE, { at: [0, 0.017, 0], turn: [PI / 2, 0, 0], gloss: 0.85 });
      for (let i = 0; i < 14; i += 1) { const a = (i / 14) * TAU + 0.22; put(knob(0.048), i % 2 ? '#fff3c8' : CYAN, { at: [sin(a) * 0.61, 0.1, cos(a) * 0.61], glow: 2.2 }); }
      put(ring(0.33, 0.045), CYAN, { at: [0, -0.205, 0], turn: [PI / 2, 0, 0], glow: 2.2 });
      pair(slab([[0, 0.1], [0.2, -0.22], [0.2, -0.36], [0, -0.22]], 0.035), WHITE, { at: [0.26, 0.12, -0.42], turn: [0, 0, 1.15], gloss: 0.7 });
      put(ball(0.075, 10), '#fff3c8', { at: [0, 0.03, 0.75], glow: 2.6 });
    },
  },
  // A racer, all wing.
  {
    fire: [[0.17, 0.02, -0.62, 0.135], [-0.17, 0.02, -0.62, 0.135]],
    make: (h) => {
      const { put, pair } = h;
      put(hull([[0, -0.56], [0.24, -0.56], [0.33, -0.3], [0.36, 0], [0.32, 0.28], [0.2, 0.62], [0.08, 0.92], [0, 0.98]]), WHITE, { size: [1, 0.66, 1], own: 1, gloss: 0.8 });
      put(hull([[0.115, 0.83], [0.118, 0.845], [0.07, 0.96], [0, 1.0]]), WHITE, { size: [1, 0.72, 1], gloss: 0.8 });
      const wing: [number, number][] = [[0.18, 0.4], [0.72, -0.26], [0.8, -0.5], [0.72, -0.54], [0.18, -0.4]];
      pair(slab(wing, 0.05), WHITE, { at: [0, -0.03, 0], turn: [0, 0, 0.1], gloss: 0.75 });
      pair(slab(wing.map(([x, y]) => [x * 0.94 + 0.03, y * 0.2 - 0.3] as [number, number]), 0.06), WHITE, { at: [0, -0.025, 0], turn: [0, 0, 0.1], own: 1, gloss: 0.75 });
      pair(new THREE.BoxGeometry(0.4, 0.014, 0.035), CYAN, { at: [0.45, 0.053, 0.0], turn: [0, 0.88, 0.1], glow: 2 });
      pair(slab([[0, 0], [0.24, -0.2], [0.24, -0.36], [0, -0.3]], 0.035), WHITE, { at: [0.76, 0.05, -0.24], turn: [0, 0, 1.35], own: 1, gloss: 0.75 });
      pair(ball(0.042, 10), '#fff3c8', { at: [0.13, 0.03, 0.78], glow: 2.6 });
    },
  },
  // A little planet, ring and all.
  {
    fire: [[0, -0.02, -0.6, 0.19]],
    make: (h) => {
      const { put, pair } = h;
      put(ball(0.55, 26), WHITE, { at: [0, -0.09, 0], size: [1, 0.62, 1], own: 1, gloss: 0.8 });
      put(ring(0.548, 0.03, 28), WHITE, { at: [0, -0.09, 0], turn: [PI / 2, 0, 0], gloss: 0.8 });
      put(new THREE.TorusGeometry(0.76, 0.085, 7, 36).scale(1, 1, 0.26), GOLD, { at: [0, -0.06, 0], turn: [PI / 2 - 0.13, 0, 0.1], size: 1, gloss: 0.9, glow: 0.08 });
      put(new THREE.TorusGeometry(0.625, 0.022, 5, 36).scale(1, 1, 0.5), CYAN, { at: [0, -0.06, 0], turn: [PI / 2 - 0.13, 0, 0.1], glow: 1.8 });
      put(ball(0.09, 10), '#fff3c8', { at: [0, 0.0, 0.53], glow: 2.4 });
      pair(ball(0.05, 8), WHITE, { at: [0.2, 0.0, 0.49], gloss: 0.8 });
    },
  },
];

/** The fire behind it: cones that fade away from the nozzle. */
const fireShape = (list: Nozzle[]) => {
  const h: number[] = [], where: number[] = [];
  for (const [x, y, z, r] of list) {
    const cone = new THREE.CylinderGeometry(r * 0.1, r * 0.8, 1, 12, 5, true).translate(0, 0.5, 0).rotateX(-PI / 2).toNonIndexed(), P = cone.attributes.position;
    for (let i = 0; i < P.count; i += 1) { h.push(P.getX(i), P.getY(i), P.getZ(i)); where.push(x, y, z - r * 0.1, r); }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(h, 3)).setAttribute('where', new THREE.Float32BufferAttribute(where, 4));
};

const made: ({ body: THREE.BufferGeometry; fire: THREE.BufferGeometry } | undefined)[] = [];
/** The shape of a ship with its pilot. Made once, however many players fly the same one. */
export const craft = (kind: number) => {
  const i = kind % CRAFTS.length;
  return (made[i] ??= (() => {
    const h = heap(), { make, fire } = CRAFTS[i];
    h.on('ship');
    make(h);
    nozzles(h, fire);
    cockpit(h);
    astronaut(h);
    const body = h.done();
    // Wide enough for whatever the arm and the head may do.
    body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 1.35);
    return { body, fire: fireShape(fire) };
  })());
};
export const CRAFT_KINDS = CRAFTS.length;
/** Which ship somebody flies. It comes from who they are, so it is the same on every screen. */
export const shipOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % CRAFT_KINDS;

export const firePaint = () =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { push: { value: 0.3 }, t: { value: 0 } },
    vertexShader: 'attribute vec4 where;uniform float push,t;varying float k;varying vec3 n;void main(){k=-position.z;vec3 q=position;q.z*=where.w*(2.+push*7.)*(1.+.12*sin(t*43.+where.x*9.));q.xy*=1.+.35*sin(k*3.1)*push;gl_Position=projectionMatrix*modelViewMatrix*vec4(q+where.xyz,1.);}',
    fragmentShader: 'varying float k;uniform float push;void main(){float a=(1.-k)*(1.-k);gl_FragColor=vec4(mix(vec3(.10,.42,1.),vec3(.75,.96,1.),a*a)*a*(.45+push*.75),1.);}',
  });
