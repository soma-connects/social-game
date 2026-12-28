// The game master himself: a robot showman in a ringmaster's coat, with a crown, headphones, and two hands that follow him about.
import * as THREE from 'three';
import { TAU, group, mesh, shiny } from '../../lobby/arcade/things';
import { makeCrown } from './crown';
import { faceUniforms, visorGlass } from './face';
import { ball, facing, front, fuse, lathe, pebble, pill, piping, plate, ring, sheet, shell, squircle, type Part, type Solid } from './form';
import { makeHand } from './glove';
import { NECK_Y, SKULL_Y, rigUp } from './rigging';

const { PI, sin, cos, abs, min, max, exp, sqrt } = Math;
const WHITE = '#f1f0f6', GREY = '#2a2d3e', COAT = '#8c1230', SATIN = '#1a1230', CLOAK = '#150f2c', LINING = '#a3123a';

/** The head, the middle of the visor on it, and the shoulders. Each is measured from its own middle. */
const HEAD = pebble(1.02, 0.86, 0.84, 2.75, 0.07), VISOR_Y = -0.03, VISOR = squircle(0.82, 0.515, 3.6);
const BUST = pebble(1.12, 1.0, 0.6, 2.7, 0.2), BUST_Y = -0.42;

/** Paint that takes its colour from every part it covers. */
const coat = (more: THREE.MeshPhysicalMaterialParameters = {}) => shiny('#ffffff', 0, 0.3, { vertexColors: true, ...more });

/** A plate cut along the lapel of the coat. */
const lapel = (f: Solid, side: 1 | -1) => {
  // From the neck down to the button, with the notch every lapel has.
  const line: [number, number][] = [[0.27, 0.86], [0.5, 0.8], [0.68, 0.56], [0.5, 0.5], [0.56, 0.36], [0.3, -0.12], [0.03, -0.46], [0.14, 0.12]];
  const shape = new THREE.Shape(line.map(([x, y]) => new THREE.Vector2(x, y))), flat = new THREE.ShapeGeometry(shape), P = flat.attributes.position;
  // Cut finer, so that it can lie on the round of the chest.
  const place: number[] = [], split = (a: number[], b: number[], c: number[], n: number) => {
    if (!n) return void place.push(...a, ...b, ...c);
    const m = (p: number[], q: number[]) => p.map((v, i) => (v + q[i]) / 2), ab = m(a, b), bc = m(b, c), ca = m(c, a);
    split(a, ab, ca, n - 1), split(ab, b, bc, n - 1), split(ca, bc, c, n - 1), split(ab, bc, ca, n - 1);
  };
  const I = flat.index!, at = (i: number) => [P.getX(I.getX(i)), P.getY(I.getX(i))];
  for (let i = 0; i < I.count; i += 3) split(at(i), at(i + 1), at(i + 2), 3);
  const out: number[] = [], way: number[] = [], n = new THREE.Vector3();
  for (let i = 0; i < place.length; i += 2) {
    const x = place[i] * side, y = place[i + 1], z = front(f, x, y);
    facing(f, x, y, z, n);
    out.push(x + n.x * 0.035, y + n.y * 0.035, z + n.z * 0.035);
    way.push(n.x, n.y, n.z);
  }
  const index = Array.from({ length: out.length / 3 }, (_, i) => (side > 0 ? i : i - (i % 3) + 2 - (i % 3)));
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(way, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((out.length / 3) * 2), 2)).setIndex(index);
  return { g, edge: piping(f, [...line, line[0]].flatMap(([x, y], i, all) => (i ? [0.5, 1].map((k): [number, number] => [(all[i - 1][0] * (1 - k) + x * k) * side, all[i - 1][1] * (1 - k) + y * k]) : [])), 0.017, 0.04, true, 6) };
};

/** Two brows of white shell, standing just off the glass. */
const makeBrow = (skin: THREE.Material) => {
  const bar = pill(0.062, 0.29, 14).rotateZ(PI / 2), P = bar.attributes.position;
  // Bent, so that it follows the round of the head.
  for (let i = 0; i < P.count; i += 1) P.setXYZ(i, P.getX(i), P.getY(i) - P.getX(i) ** 2 * 0.35, P.getZ(i) * 0.85 - P.getX(i) ** 2 * 0.45);
  bar.computeVertexNormals();
  return mesh(fuse([{ g: bar, c: WHITE }]), skin);
};

export const makeFigure = async (stopped: () => Promise<boolean>) => {
  const face = faceUniforms();
  const skin = coat(), dark = shiny(GREY, 0.55, 0.32), gold = shiny('#ffbf45', 0.96, 0.24, { emissive: '#8a4c00', emissiveIntensity: 0.22 });
  const cloth = shiny(CLOAK, 0, 0.62, { clearcoat: 0.12, clearcoatRoughness: 0.5, sheen: 1, sheenColor: new THREE.Color('#5a45c8'), sheenRoughness: 0.45, side: THREE.DoubleSide });
  const satin = shiny(SATIN, 0.1, 0.34, { clearcoat: 0.6, clearcoatRoughness: 0.28, sheen: 1, sheenColor: new THREE.Color('#6f5ae0'), sheenRoughness: 0.35 }), lining = shiny(LINING, 0.05, 0.5, { clearcoat: 0.3, clearcoatRoughness: 0.4 });
  lining.side = THREE.BackSide;
  /** Everything on him that shines in the colour of his mood. */
  const glow = new THREE.MeshBasicMaterial({ color: '#4de8ff', toneMapped: false });
  const red = shiny('#ff2f55', 0.1, 0.08, { emissive: '#d00026', emissiveIntensity: 0.3 }), blue = shiny('#1273ff', 0.1, 0.08, { emissive: '#0038d0', emissiveIntensity: 0.4 });

  // ---- The head ----
  const helmet = shell(HEAD, 88, 60), P = helmet.attributes.position, ink = new Float32Array(P.count * 3), c = new THREE.Color(), WARM = new THREE.Color(WHITE), SHADE = new THREE.Color('#8f90b4');
  for (let i = 0; i < P.count; i += 1) {
    // Darker underneath and round the glass, where less light would reach.
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), rim = z > 0 ? max(0, (abs(x / 0.88) ** 3.6 + abs((y - VISOR_Y) / 0.575) ** 3.6) ** (1 / 3.6) - 1) : 1;
    c.copy(WARM).lerp(SHADE, min(1, max(0, -y - 0.42) * 1.15 + exp(-rim * 16) * 0.55));
    c.toArray(ink, i * 3);
  }
  helmet.setAttribute('color', new THREE.BufferAttribute(ink, 3));
  if (await stopped()) return null;
  // Seams in the shell. Painted, so they stay thin however near you are.
  skin.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 seat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nseat=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 seat;');
  };
  const shellSkin = coat();
  shellSkin.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 seat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nseat=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 seat;').replace('#include <color_fragment>', `#include <color_fragment>
      {vec3 q=seat;float s1=q.z>0.&&q.y>.4?abs(abs(q.x)-.30-.22*(q.y-.4)):9.,s2=q.z>0.&&q.y<-.5?abs(abs(q.x)-.40+.30*(q.y+.5)):9.,s3=abs(length(q.yz-vec2(.02,-.02))-.60)+step(abs(q.x),.62)*9.,s4=q.z<.05?abs(q.y-.1):9.;
      float d=min(min(s1,s2),min(s3,s4)),w=fwidth(d);float line=1.-smoothstep(.007,.007+max(w,.004),d);
      float edge=1.-smoothstep(.0,.035,d);diffuseColor.rgb*=(1.-.72*line)*(1.-.10*edge);}`);
  };

  const skull = group(mesh(helmet, shellSkin));
  const glass = mesh(plate(HEAD, VISOR, (k) => 0.052 * sqrt(max(0, 1 - k ** 5)) + 0.004, 16, 80, [0, VISOR_Y]), visorGlass(face));
  // The face is drawn from the middle of the glass.
  const U = glass.geometry.attributes.uv;
  for (let i = 0; i < U.count; i += 1) U.setY(i, U.getY(i) - VISOR_Y);
  const outline = (grow: number) => Array.from({ length: 60 }, (_, i): [number, number] => { const [x, y] = squircle(0.82 + grow, 0.515 + grow, 3.6)((i / 60) * TAU); return [x, y + VISOR_Y]; });
  skull.add(glass, mesh(piping(HEAD, outline(0.02), 0.05, 0.012, true, 10), dark), mesh(piping(HEAD, outline(0.078), 0.017, 0.016, true, 8), gold));
  // The amber plate on his chin, which drops when he speaks.
  const chin = mesh(plate(HEAD, (a) => { const [x, y] = squircle(0.2, 0.085, 4)(a); return [x * (1 + y * 1.6), y]; }, (k) => 0.04 * sqrt(max(0, 1 - k ** 4)), 8, 40, [0, -0.705]), gold);
  skull.add(chin);
  if (await stopped()) return null;

  // ---- Headphones ----
  const ear = lathe([[0, 0.17], [0.13, 0.17], [0.15, 0.135], [0.25, 0.135], [0.27, 0.17], [0.31, 0.17], [0.335, 0.13], [0.34, 0]], 40), pad = lathe([[0.3, 0.02], [0.4, 0], [0.42, -0.08], [0.38, -0.16], [0.2, -0.18]], 40);
  const ears = [-1, 1].map((side) => {
    const cup = group(mesh(ear, gold), mesh(pad, dark), mesh(ring(0.2, 0.05, 40), glow, 0, 0.13, 0, false), mesh(ball(0.075), dark, 0, 0.17, 0));
    cup.children[2].rotation.x = PI / 2;
    cup.children[2].scale.z = 0.5;
    cup.rotation.z = -side * PI / 2;
    cup.position.set(side * 1.115, 0, -0.02);
    skull.add(cup);
    return cup;
  });
  const arc = (R: number, H: number, wide: number, thick: number) => sheet((u, v) => {
    const a = PI * u, q = v * TAU, r = thick * cos(q), z = wide * sin(q);
    return [-cos(a) * (R + r), sin(a) * (H + r), z - 0.02];
  }, 48, 12);
  skull.add(mesh(arc(1.12, 0.985, 0.13, 0.036), gold), mesh(arc(1.085, 0.945, 0.1, 0.03), dark));

  const crown = makeCrown(gold, red, blue), hat = group(crown);
  hat.position.set(0.17, 0.92, 0.04);
  hat.rotation.z = -0.17;
  crown.scale.setScalar(1.04);
  skull.add(hat);
  const brows = [-1, 1].map(() => { const b = makeBrow(skin); skull.add(b); return b; });
  if (await stopped()) return null;

  const head = group(skull);
  skull.position.y = SKULL_Y;
  head.position.y = NECK_Y;
  head.rotation.order = 'YXZ';

  // ---- The coat ----
  const bust = shell(BUST, 56, 40), chest = shiny('#ffffff', 0, 0.5, { vertexColors: true, clearcoat: 0.25, clearcoatRoughness: 0.4, sheen: 0.8, sheenColor: new THREE.Color('#ff5a78'), sheenRoughness: 0.4 });
  chest.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 seat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nseat=position;');
    // A white shirt where the coat is open.
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 seat;').replace('#include <color_fragment>', `#include <color_fragment>
      {float open=seat.z>0.?abs(seat.x)-(seat.y+.50)*.42:9.,w=max(fwidth(open),.002);float shirt=1.-smoothstep(-w,w,open);
      float pleat=smoothstep(.004,.012,abs(mod(seat.x+.045,.09)-.045));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.85,.95)*(.72+.28*pleat),shirt);}`);
  };
  const laps = [1, -1].map((side) => lapel(BUST, side as 1 | -1));
  const studs = [-0.62, -0.8].flatMap((y) => [-0.24, 0.24].map((x): Part => ({ g: ball(0.05, 14), at: [x, y, front(BUST, x, y) + 0.02], size: [1, 1, 0.6] })));
  const fringe = (side: number) => Array.from({ length: 17 }, (_, i): Part => { const a = -PI * 0.1 + (i / 16) * PI * 1.2; return { g: pill(0.03, 0.2, 6), at: [side * (1.13 + sin(a) * 0.37), 0.41, cos(a) * 0.44], turn: [-cos(a) * 0.12, 0, side * sin(a) * 0.12] }; });
  const pads = [-1, 1].flatMap((side): Part[] => [
    { g: lathe([[0.43, -0.02], [0.42, 0.06], [0.35, 0.16], [0.21, 0.24], [0, 0.27]], 32), at: [side * 1.12, 0.53, 0], turn: [0, 0, -side * 0.22], size: [0.94, 1, 1.1] },
    { g: ring(0.41, 0.055, 36), at: [side * 1.12, 0.53, 0], turn: [PI / 2, side * 0.22, 0], size: [0.94, 1.1, 1] },
    ...fringe(side),
  ]);
  const body = group(
    mesh(fuse([{ g: bust, c: COAT }]), chest),
    mesh(fuse(laps.map(({ g }) => ({ g }))), satin),
    mesh(fuse([...laps.map(({ edge }) => ({ g: edge })), ...studs, ...pads]), gold)
  );
  body.position.y = BUST_Y;
  // The pads are measured from the ground, not from the middle of the chest.
  const tie = group(mesh(fuse([
    { g: shell(pebble(0.2, 0.14, 0.09, 2.6, 0), 22, 16), at: [-0.2, 0, 0], turn: [0, 0.2, 0.05] },
    { g: shell(pebble(0.2, 0.14, 0.09, 2.6, 0), 22, 16), at: [0.2, 0, 0], turn: [0, -0.2, -0.05] },
  ]), satin), mesh(shell(pebble(0.075, 0.085, 0.09, 2.6), 16, 12), gold, 0, 0, 0.045));
  tie.position.set(0, 0.36, 0.56);
  const neck = mesh(fuse([0, 1, 2, 3].map((i): Part => ({ g: ring(0.3 - i * 0.012, 0.055, 28), at: [0, 0.42 + i * 0.085, -0.02], turn: [PI / 2, 0, 0], c: i % 2 ? '#3d4158' : GREY }))), skin);

  // ---- A collar that stands up behind his head, and the cape below it ----
  const collarAt = (u: number, v: number): [number, number, number] => {
    const a = (u - 0.5) * 3.5, side = abs(u - 0.5) * 2, high = 1.72 - 0.42 * side ** 3 + 0.1 * cos(a * 2), R = 0.62 + v * (0.98 - 0.12 * side) + 0.1 * v * v;
    return [sin(a) * R * 1.05, 0.28 + v * high * 0.92, -cos(a) * R * 0.62 - 0.02 - 0.1 * v];
  };
  const collar = sheet(collarAt, 48, 14), edge = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...Array.from({ length: 6 }, (_, i) => new THREE.Vector3(...collarAt(0, i / 6))), ...Array.from({ length: 41 }, (_, i) => new THREE.Vector3(...collarAt(i / 40, 1))), ...Array.from({ length: 6 }, (_, i) => new THREE.Vector3(...collarAt(1, 1 - (i + 1) / 6)))]), 150, 0.026, 7);
  const cape = sheet((u, v) => {
    const a = (u - 0.5) * 4.7, side = abs(u - 0.5) * 2, fold = 0.075 * v * sin(u * 46), fall = v * v * (3 - 2 * v);
    return [sin(a) * (0.72 + 0.72 * v ** 0.42 + fall * 0.22 + fold), 0.34 - v * 1.7 - 0.1 * side, -cos(a) * (0.42 + v ** 0.5 * 0.5 + fold) - 0.06];
  }, 120, 10);
  const lined = (g: THREE.BufferGeometry) => { const inner = mesh(g, lining), outer = mesh(g, cloth); return [inner, outer]; };
  const cloak = group(...lined(collar), ...lined(cape), mesh(edge, gold));
  // The cloth is seen from both sides, but only one of them is lining.
  cloth.side = THREE.FrontSide;

  const torso = group(body, tie, neck, cloak), hands = [0, 1].map(() => makeHand(skin, glow, gold, { shell: WHITE, joint: GREY, seam: '#a9adc4' }));
  hands[0].all.scale.x = -1;
  const all = group(torso, head, hands[0].all, hands[1].all);
  if (await stopped()) return null;

  return rigUp({
    all, torso, head, skull, hat, hands, face, glow, brows,
    hatAt: { y: 0.92, tilt: -0.17 },
    browAt: (x, y) => front(HEAD, x, min(y, 0.7)) + 0.105,
    speak: (voice) => {
      chin.position.y = -0.05 * voice;
      ears.forEach((e) => e.scale.set(1, 1 + voice * 0.12, 1));
    },
  });
};
