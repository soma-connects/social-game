// What people have built out here: turning space stations, and ships that fly between the worlds.
import * as THREE from 'three';
import { streak } from './heavens';
import { CRAFT_KINDS, craft, NECK, SHOULDER } from './pilot';
import { heap, skin } from './shapes';

const { PI, sin, cos } = Math, TAU = PI * 2;

/** A wheel that turns, so that people inside have something to stand on. Its axle is the z axis. */
const wheelShape = () => {
  const { put, done } = heap(), R = 3.1;
  put(new THREE.TorusGeometry(R, 0.44, 12, 72), '#eef0ff', { gloss: 0.7 });
  put(new THREE.TorusGeometry(R, 0.462, 6, 72).scale(1, 1, 0.34), '#ffb52e', { gloss: 0.7 });
  put(new THREE.TorusGeometry(R - 0.52, 0.07, 5, 60), '#5a63b0');
  const pane = new THREE.BoxGeometry(0.15, 0.1, 0.05);
  for (let i = 0; i < 52; i += 1) {
    const a = (i / 52) * TAU;
    // Lit windows on both faces. Somebody is always asleep.
    if (i % 13 !== 6) for (const z of [-1, 1]) put(pane, i % 5 ? '#ffe3a0' : '#8fe9ff', { at: [cos(a) * (R + 0.05), sin(a) * (R + 0.05), z * 0.415], turn: [0, 0, a + PI / 2], glow: 2.4 });
  }
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU, x = cos(a), y = sin(a), turn: [number, number, number] = [0, 0, a - PI / 2];
    put(new THREE.CylinderGeometry(0.1, 0.1, 2.4, 8), '#c9d0f5', { at: [x * 1.7, y * 1.7, 0], turn });
    put(new THREE.CylinderGeometry(0.21, 0.21, 0.5, 12), i % 2 ? '#ff5468' : '#2fbdf5', { at: [x * 1.75, y * 1.75, 0], turn });
    // Where ships tie up.
    put(new THREE.CylinderGeometry(0.2, 0.26, 0.34, 12), '#aab3dd', { at: [x * (R + 0.52), y * (R + 0.52), 0], turn });
    put(new THREE.SphereGeometry(0.075, 8, 6), i % 2 ? '#ff4d5e' : '#54ffb0', { at: [x * (R + 0.76), y * (R + 0.76), 0], glow: 4 });
  }
  put(new THREE.CylinderGeometry(0.66, 0.66, 1.1, 24).rotateX(PI / 2), '#eef0ff', { gloss: 0.7 });
  put(new THREE.TorusGeometry(0.67, 0.07, 6, 28), '#ffb52e', { gloss: 0.7 });
  return done();
};
/** What the wheel turns round: a long boom with sails that catch the sun. */
const boomShape = () => {
  const { put, done } = heap();
  put(new THREE.CylinderGeometry(0.17, 0.17, 7.4, 10).rotateX(PI / 2), '#aab3dd');
  put(new THREE.SphereGeometry(0.6, 20, 9, 0, TAU, 0, PI / 2).rotateX(PI / 2), '#7fe6ff', { at: [0, 0, 0.55], size: [1, 1, 0.8], gloss: 0.9, glow: 0.5 });
  put(new THREE.CylinderGeometry(0.42, 0.3, 0.9, 16).rotateX(PI / 2), '#dfe3f7', { at: [0, 0, -0.9] });
  put(new THREE.CylinderGeometry(0.34, 0.34, 0.8, 16).rotateX(PI / 2), '#ff7a3c', { at: [0, 0, 2.2] });
  for (const z of [-2.9, 3.4]) {
    put(new THREE.BoxGeometry(5.6, 0.09, 0.09), '#dfe3f7', { at: [0, 0, z] });
    for (const x of [-2.15, -1.05, 1.05, 2.15]) {
      put(new THREE.BoxGeometry(1.0, 1.7, 0.035), '#dfe3f7', { at: [x, 0, z] });
      for (const y of [-0.42, 0.42]) for (const k of [-0.235, 0.235]) put(new THREE.BoxGeometry(0.43, 0.77, 0.055), '#2c55e8', { at: [x + k, y, z], gloss: 0.9, glow: 0.12 });
    }
  }
  put(new THREE.SphereGeometry(0.09, 8, 6), '#ff4d5e', { at: [0, 0, 3.75], glow: 5 });
  return done();
};

/** Placed so that one is in sight from most of the road: see where the camera looks in `openBoard.ts`. */
const STATIONS: { at: [number, number, number]; size: number; turn: [number, number]; spin: number }[] = [
  { at: [37, 7.2, 0], size: 1.05, turn: [0.42, -1.05], spin: 0.16 },
  { at: [-37, 8.6, -5], size: 1.0, turn: [-0.3, 1.2], spin: -0.14 },
  { at: [-25, 11.5, -47], size: 1.25, turn: [0.35, 0.5], spin: 0.12 },
];

/** `stopped` lets the page breathe, and says when nobody wants this any more. */
export const addTraffic = async (scene: THREE.Scene, calm: boolean, stopped: () => Promise<boolean>) => {
  const steel = skin(), wheel = wheelShape(), boom = boomShape();
  for (let kind = 0; kind < CRAFT_KINDS; kind += 1) {
    if (await stopped()) return null;
    craft(kind);
  }
  const stations = STATIONS.map(({ at, size, turn, spin }) => {
    const all = new THREE.Group(), round = new THREE.Mesh(wheel, steel);
    all.position.set(...at);
    all.scale.setScalar(size);
    all.rotation.set(turn[0], turn[1], 0, 'YXZ');
    all.add(round, new THREE.Mesh(boom, steel));
    scene.add(all);
    return { all, round, spin, y: at[1] };
  });
  // Others are out for a flight as well, in ships just like yours.
  const lanes = [
    { kind: 2, color: '#ff5468', trail: '#7fd8ff', r: 27, y: 9.5, by: 0.075, a: 0.3, tip: 0.12 },
    { kind: 0, color: '#7a4dff', trail: '#ffb86b', r: 32, y: 6.5, by: -0.058, a: 2.6, tip: -0.1 },
    { kind: 1, color: '#38d9a0', trail: '#c79bff', r: 24, y: 13, by: 0.064, a: 4.5, tip: 0.2 },
  ];
  const ships = lanes.map((lane) => {
    const o = new THREE.Mesh(craft(lane.kind).body, skin(lane.color)), tail = streak(scene, lane.trail, 0.012, 4);
    o.scale.setScalar(1.15);
    o.rotation.order = 'YXZ';
    // They sit still in there: the head on its neck, and the hands down.
    o.material.uniforms.head.value.makeTranslation(NECK);
    o.material.uniforms.arm.value.makeRotationX(-0.95).setPosition(SHOULDER);
    scene.add(o);
    return { ...lane, o, tail };
  });
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const on = (s: (typeof ships)[number], a: number, out: THREE.Vector3) => out.set(cos(a) * s.r * 1.02, s.y + sin(a * 2 + s.a) * 1.6 + sin(a) * s.r * s.tip, sin(a) * s.r * 1.16);
  return (t: number, cam: THREE.PerspectiveCamera) => {
    stations.forEach((s, i) => {
      s.round.rotation.z = t * s.spin;
      s.all.position.y = s.y + sin(t * 0.21 + i * 2) * 0.25;
    });
    ships.forEach((s) => {
      const a = s.a + t * s.by, way = Math.sign(s.by);
      on(s, a, s.o.position);
      on(s, a + way * 0.05, v).sub(s.o.position).normalize();
      s.o.rotation.set(-Math.asin(v.y), Math.atan2(v.x, v.z), way * 0.32);
      s.tail.u.asp.value = cam.aspect;
      s.tail.u.b.value.copy(s.o.position).addScaledVector(v, -0.7);
      s.tail.u.a.value.copy(on(s, a - way * 0.17, w));
      s.tail.u.k.value = calm ? 0.5 : 0.8 + 0.12 * sin(t * 17 + s.a);
      // Narrower the further away it is.
      s.tail.u.wide.value = 0.32 / Math.max(8, s.o.position.distanceTo(cam.position));
    });
  };
};
