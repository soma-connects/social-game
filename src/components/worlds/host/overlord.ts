// The game master's dark side: a being older than the stars, in a hood cut out of the night sky, with a star burning in its chest.
import * as THREE from 'three';
import { TAU, group, halo, mesh, shiny } from '../../lobby/arcade/things';
import { NOISE, faceUniforms, visorGlass, type FaceUniforms } from './face';
import { ball, front, fuse, lathe, pebble, piping, plate, ring, sheet, shell, type Part } from './form';
import { makeHand } from './glove';
import { NECK_Y, SKULL_Y, rigUp } from './rigging';

const { PI, sin, cos, abs, max, min, exp } = Math;
const STONE = '#1b1530', EDGE = '#3a2c5c', DEEP = '#0b0816';
type P3 = [number, number, number];
/** One half of his face, corner by corner. The middle line comes first. */
const CORNERS: Record<string, P3> = {
  a0: [0, 1.0, 0.2], a1: [0, 0.64, 0.68], a2: [0, 0.27, 0.86], a3: [0, 0.1, 0.68], a4: [0, -0.17, 0.93], a5: [0, -0.25, 0.72], a6: [0, -0.66, 0.68], a7: [0, -0.8, 0.86], a8: [0, -1.1, 0.56],
  b0: [0.42, 0.92, 0.1], b1: [0.3, 0.6, 0.55], b2: [0.22, 0.27, 0.78], b3: [0.76, 0.6, 0.34], b4: [0.86, 0.66, 0], b5: [0.12, 0.05, 0.56], b6: [0.38, 0.24, 0.53], b7: [0.68, 0.34, 0.34], b8: [0.38, -0.04, 0.6],
  b9: [0.13, -0.19, 0.7], b10: [0.46, -0.17, 0.74], b11: [0.86, 0.16, 0.3], b12: [0.94, 0.1, -0.05], b13: [0.37, -0.46, 0.5], b14: [0.62, -0.56, 0.26], b15: [0.74, -0.5, -0.05], b16: [0.17, -0.66, 0.62], b17: [0.24, -0.9, 0.6], b18: [0.4, -1.0, 0.15],
};
const CUTS = 'a0b0b1 a0b1a1 a1b1b2 a1b2a2 b0b4b3 b0b3b1 b1b3b2 a2b2b5 a2b5a3 b2b6b5 b2b3b6 b3b7b6 b3b4b7 b4b11b7 b4b12b11 b5b6b8 b6b7b8 a3b5b9 a3b9a4 a4b9a5 b5b8b9 b8b10b9 b8b7b11 b8b11b10 b10b11b14 b10b14b13 b11b12b15 b11b15b14 b9b10b13 a5b9b13 a5b13b16 a5b16a6 a6b16a7 a7b16b17 a7b17a8 b13b14b17 b13b17b16 b14b18b17 b14b15b18 b17b18a8'
  .split(' ').map((t) => t.match(/[ab]\d+/g)!.map((n) => CORNERS[n]));
/** How far forward his face comes at this place. */
const deepAt = (x: number, y: number) => {
  let z = 0;
  for (const [a, b, c] of CUTS) {
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]), u = ((b[1] - c[1]) * (abs(x) - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (abs(x) - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) z = max(z, u * a[2] + v * b[2] + (1 - u - v) * c[2]);
  }
  return z;
};
/** The face, cut out of one black crystal: every surface is flat, and no two of them catch the light alike. */
const cutFace = () => {
  const place: number[] = [], way: number[] = [], uv: number[] = [], ink: number[] = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), color = new THREE.Color(), dark = new THREE.Color('#1a1430'), pale = new THREE.Color('#4d3f78');
  CUTS.forEach((cut, i) => [1, -1].forEach((side) => {
    const [a, b, c] = cut.map(([x, y, z]) => [x * side, y, z] as P3);
    A.set(...a), B.set(...b), C.set(...c);
    n.crossVectors(B.clone().sub(A), C.clone().sub(A)).normalize();
    const list = n.z < 0 ? [a, c, b] : [a, b, c];
    if (n.z < 0) n.negate();
    color.lerpColors(dark, pale, ((i * 37) % 11) / 11);
    for (const [x, y, z] of list) {
      place.push(x, y, z);
      way.push(n.x, n.y, n.z);
      uv.push(x * 1.04, y * 0.98 - 0.03);
      ink.push(color.r, color.g, color.b);
    }
  }));
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', place, 3], ['normal', way, 3], ['uv', uv, 2], ['color', ink, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  return g;
};
const BUST = pebble(1.12, 1.0, 0.6, 2.5, 0.22), BUST_Y = -0.42;

/** Black crystal, with fire in its cracks that flares up when he speaks. */
const crystal = (u: FaceUniforms, grain: number, more: THREE.MeshPhysicalMaterialParameters = {}) => {
  const m = shiny('#ffffff', 0.35, 0.2, { vertexColors: true, envMapIntensity: 0.9, ...more });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tone: u.ink, loud: u.loud, secs: u.time });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 seat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nseat=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 seat;uniform vec3 tone;uniform float loud,secs;${NOISE}`).replace('#include <emissivemap_fragment>', `
      {vec3 q=seat*${grain.toFixed(2)};q+=vec3(soft3(q*2.),soft3(q*2.+9.),soft3(q*2.+21.))*.55;
      float n=abs(soft3(q)*2.-1.),w=fwidth(n)+.012,where=smoothstep(.42,.72,soft3(seat*1.7+4.));
      totalEmissiveRadiance+=tone*(tone+.18)*(1.-smoothstep(w*.4,w*2.2,n))*where*(1.1+2.6*loud+.35*sin(secs*2.+seat.y*5.));
      totalEmissiveRadiance+=tone*tone*exp(-n*13.)*where*(.10+.45*loud);}`);
  };
  return m;
};

/** Cloth that is a window: whichever way it hangs, the same stars stand behind it. */
const nightCloth = (u: FaceUniforms, side: THREE.Side = THREE.FrontSide, power = 1) => {
  const m = shiny('#0a0718', 0, 0.72, { clearcoat: 0, sheen: 1, sheenColor: new THREE.Color('#6a48e0'), sheenRoughness: 0.38, side });
  m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tone: u.ink, loud: u.loud, secs: u.time });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 tone;uniform float loud,secs;${NOISE}
      float spark(vec2 p,float fine){vec2 i=floor(p),f=fract(p)-.5;float h=rnd3(vec3(i,3.)),g=rnd3(vec3(i,8.));f+=(vec2(g,fract(h*57.))-.5)*.6;float r=length(f),w=max(length(fwidth(p)),.04);
        return smoothstep(fine,1.,h)*smoothstep(w*1.25,0.,r)*(.55+.45*sin(secs*(1.+g*3.)+h*40.));}`).replace('#include <emissivemap_fragment>', `
      {vec2 q=vViewPosition.xy/vViewPosition.z*24.;q.y-=secs*.02;
      float a=soft3(vec3(q*.42,secs*.03)),b=soft3(vec3(q*1.05+a*1.6,4.+secs*.05)),c=soft3(vec3(q*2.6-b,9.));
      float mist=smoothstep(.38,.86,a*.5+b*.34+c*.2),facing=clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.,1.);
      vec3 sky=mix(vec3(.05,.018,.20),vec3(.30,.05,.42),b)*mist*.95+tone*tone*pow(mist,3.)*(.20+.55*loud);
      sky+=vec3(.85,.88,1.)*(spark(q*3.1,.80)*1.5+spark(q*6.7+3.,.72)*.8);
      totalEmissiveRadiance+=sky*(.30+.70*facing)*${power.toFixed(2)};}`);
  };
  return m;
};

/** A small sun: it boils, and it is white where you look straight at it. */
const starSkin = (u: FaceUniforms) =>
  new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: { tone: u.ink, loud: u.loud, secs: u.time },
    vertexShader: 'varying vec3 n,e,q;void main(){vec4 w=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;e=-w.xyz;q=position;gl_Position=projectionMatrix*w;}',
    fragmentShader: `varying vec3 n,e,q;uniform vec3 tone;uniform float loud,secs;${NOISE}
      void main(){float f=clamp(dot(normalize(n),normalize(e)),0.,1.),b=soft3(q*26.+vec3(0.,-secs*1.1,secs*.5))*.6+soft3(q*60.-secs)*.4;
        gl_FragColor=vec4(mix(tone*1.1,vec3(1.,.95,.84),smoothstep(.25,.95,f*(.55+b*.75)+loud*.25))*(1.+loud*.5),1.);}`,
  });

/** A splinter: thickest a third of the way up, and pointed at both ends. Every face is flat. */
const splinter = (thick: number, long: number, sides = 5) => {
  const g = lathe([[0, 0], [thick, long * 0.3], [thick * 0.62, long * 0.72], [0, long]], sides).toNonIndexed();
  g.computeVertexNormals();
  return g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
};

export const makeOverlord = async (stopped: () => Promise<boolean>) => {
  const face = faceUniforms();
  face.dark.value = 1;
  const stone = crystal(face, 2.6), plateStone = crystal(face, 1.9, { roughness: 0.26 }), gold = shiny('#8d6a3c', 0.95, 0.32, { emissive: '#2a1400', emissiveIntensity: 0.4 });
  const cloth = nightCloth(face), inside = shiny('#07040f', 0, 0.9, { clearcoat: 0, side: THREE.BackSide }), glow = new THREE.MeshBasicMaterial({ color: '#ff7a2a', toneMapped: false });
  if (await stopped()) return null;

  // ---- The face: a mask of black stone, and nobody behind it ----
  const front1 = mesh(cutFace(), visorGlass(face, true));
  front1.position.z = 0.16;
  const skull = group(front1);
  // Cheeks and brow of the mask, cut from the same crystal.
  const cheek = (side: number): Part[] => [
    { g: splinter(0.1, 0.92, 4), at: [side * 0.5, -0.92, 0.5], turn: [-0.16, side * 0.5, -side * 0.3], size: [1, 1, 0.5], c: STONE },
    { g: splinter(0.07, 0.6, 4), at: [side * 0.3, -1.02, 0.56], turn: [-0.2, side * 0.4, -side * 0.5], size: [1, 1, 0.5], c: EDGE },
  ];
  const jaw = mesh(fuse([...cheek(-1), ...cheek(1), { g: splinter(0.12, 0.62, 4), at: [0, -0.86, 0.74], turn: [PI - 0.16, 0, 0], size: [1, 1, 0.6], c: EDGE }]), stone);
  skull.add(jaw);

  // ---- The hood ----
  const hoodAt = (u: number, v: number): [number, number, number] => {
    const a = (u - 0.5) * 5.3, top = exp(-((a / 0.5) ** 2)), low = max(0, abs(a) - 1.9), k = -0.46 + v * (PI / 2 + 0.44), R = cos(k) / cos(-0.46);
    const fold = 0.035 * sin(a * 7 + v * 3) * sin(v * PI) + 0.02 * sin(a * 15) * v * (1 - v) * 4;
    const x = sin(a) * (1.0 - low * 0.12) * (R + fold), y = cos(a) * (1.1 + top * 0.06) * (R + fold) + 0.03, back = sin(v * PI) * 0.24 * max(0, cos(a));
    return [x, y + back * 0.5, 0.18 - sin(k) * 1.02 + top * 0.46 * (1 - v) ** 3 - low * 0.18 - back * 0.4];
  };
  const hood = sheet(hoodAt, 84, 22);
  const lip = sheet((u, v) => {
    // The edge turns inwards, and is dark from there on.
    const [x, y, z] = hoodAt(u, 0), k = 1 - v * 0.2;
    return [x * k, (y - 0.05) * k + 0.05, z - v * 0.42];
  }, 84, 3);
  const rim = Array.from({ length: 61 }, (_, i) => new THREE.Vector3(...hoodAt(i / 60, 0)));
  const hem = (out: number, thick: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim.map((p) => new THREE.Vector3(p.x * out, (p.y - 0.05) * out + 0.05, p.z + 0.01))), 120, thick, 7);
  skull.add(mesh(hood, cloth), mesh(hood, inside), mesh(lip, inside), mesh(hem(1.0, 0.034), gold), mesh(hem(0.955, 0.011), glow, 0, 0, 0, false));
  // The turned edge is seen from its other side too.
  const lipBack = shiny('#0a0615', 0, 0.8, { clearcoat: 0 });
  skull.add(mesh(lip, lipBack));
  if (await stopped()) return null;

  // ---- A crown of splinters, held up by nothing ----
  const spikes = Array.from({ length: 15 }, (_, i): Part => {
    const k = i / 14 - 0.5, a = k * 2.75, tall = i % 2 ? 0.66 - abs(k) * 0.5 : 0.4 - abs(k) * 0.2;
    return { g: splinter(i % 2 ? 0.115 : 0.075, tall, 5), at: [sin(a) * 1.17, cos(a) * 1.27, 0.02 - abs(k) * 0.16], turn: [-0.1, 0, -a], c: i % 2 ? STONE : EDGE };
  });
  const arcAt = (out: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 31 }, (_, i) => { const a = (i / 30 - 0.5) * 2.86; return new THREE.Vector3(sin(a) * 1.2 * out, cos(a) * 1.3 * out, 0.06 - abs(i / 30 - 0.5) * 0.18); })), 90, 0.02, 6);
  const crown = group(mesh(fuse(spikes), stone), mesh(arcAt(1.0), glow, 0, 0, 0, false)), hat = group(crown);
  skull.add(hat);

  // Two blades of light for brows.
  const blade = () => {
    const g = lathe([[0, -0.2], [0.036, -0.06], [0.03, 0.08], [0, 0.23]], 8).rotateZ(PI / 2), Q = g.attributes.position;
    for (let i = 0; i < Q.count; i += 1) Q.setXYZ(i, Q.getX(i), Q.getY(i) * 1.1 - Q.getX(i) ** 2 * 0.7, Q.getZ(i) * 0.55 - Q.getX(i) ** 2 * 0.5);
    return g;
  };
  const brows = [-1, 1].map((side) => {
    const o = mesh(blade(), glow, 0, 0, 0, false), holder = group(o);
    o.rotation.y = side < 0 ? 0 : PI;
    o.rotation.z = side * 0.24;
    skull.add(holder);
    return holder;
  });
  if (await stopped()) return null;

  const head = group(skull);
  skull.position.y = SKULL_Y;
  head.position.y = NECK_Y;
  head.rotation.order = 'YXZ';

  // ---- The body: the same night sky, under armour ----
  const robe = mesh(shell(BUST, 56, 40), cloth);
  const guard = plate(BUST, (a) => {
    // A long shield, pointed below.
    const x = sin(a), y = cos(a), r = 1 / (abs(x) ** 1.25 / 0.52 + abs(y) ** 1.25 / (y > 0 ? 0.52 : 0.98));
    return [x * r, y * r];
  }, (k) => 0.09 * (1 - k ** 3) + 0.03, 10, 48, [0, 0.16]);
  guard.setAttribute('color', new THREE.BufferAttribute(new Float32Array(guard.attributes.position.count * 3).map((_, i) => new THREE.Color(STONE).toArray()[i % 3]), 3));
  const outline = Array.from({ length: 48 }, (_, i): [number, number] => { const a = (i / 48) * TAU, x = sin(a), y = cos(a), r = 1 / (abs(x) ** 1.25 / 0.52 + abs(y) ** 1.25 / (y > 0 ? 0.52 : 0.98)); return [x * r, y * r + 0.16]; });
  const chestAt = front(BUST, 0, 0.2) + 0.13;
  const body = group(robe, mesh(guard, plateStone), mesh(piping(BUST, outline, 0.02, 0.035, true, 6), gold), mesh(ring(0.2, 0.034, 40), gold, 0, 0.2, chestAt), mesh(ring(0.265, 0.012, 40), glow, 0, 0.2, chestAt - 0.015, false));
  body.position.y = BUST_Y;
  // The star in his chest.
  const core = group(mesh(ball(0.15, 28), starSkin(face), 0, 0, 0, false)), blaze = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
  blaze.scale.setScalar(1.1);
  blaze.renderOrder = 4;
  core.add(blaze);
  core.position.set(0, BUST_Y + 0.2, chestAt + 0.02);

  // Splinters growing out of both shoulders.
  const grown = (side: number) => ([[0.05, 0.72, 0.14, 0], [0.5, 0.84, 0.15, -0.1], [0.98, 0.74, 0.13, 0.12], [1.42, 0.52, 0.1, 0], [0.3, 0.5, 0.1, 0.55], [0.78, 0.56, 0.11, 0.62], [1.25, 0.42, 0.085, 0.6], [0.62, 0.5, 0.1, -0.6]] as const).map(([a, long, thick, fore], i): Part => ({
    g: splinter(thick, long, 5), at: [side * (0.92 + sin(a) * 0.12), 0.44 - a * 0.1, fore * 0.42], turn: [fore * 0.7, 0, -side * (a * 0.92 + 0.16)], c: i % 3 === 1 ? EDGE : STONE,
  }));
  const shoulders = mesh(fuse([...grown(-1), ...grown(1), { g: ball(0.3, 14), at: [-0.94, 0.34, 0], size: [1, 0.7, 1.15], c: DEEP }, { g: ball(0.3, 14), at: [0.94, 0.34, 0], size: [1, 0.7, 1.15], c: DEEP }]), stone);
  body.add(shoulders);
  if (await stopped()) return null;

  // ---- What hangs from his shoulders ----
  const mantle = sheet((u, v) => {
    // Round the back and over both shoulders. The chest stays free.
    const a = 0.62 + u * (TAU - 1.24), drop = v ** 1.5, fold = 0.055 * v * sin(a * 11) + 0.03 * v * sin(a * 23 + 1), R = 0.52 + v * 0.72 + fold;
    return [sin(a) * R * 1.04, 0.4 - drop * 0.56, cos(a) * R * 0.74];
  }, 110, 10);
  const cape = sheet((u, v) => {
    const a = (u - 0.5) * 4.5, side = abs(u - 0.5) * 2, fold = 0.1 * v * sin(u * 38) + 0.04 * v * sin(u * 83), fall = v * v * (3 - 2 * v);
    return [sin(a) * (0.9 + 0.8 * v ** 0.5 + fall * 0.4 + fold), 0.34 - v * 1.8 - 0.12 * side, -cos(a) * (0.5 + v ** 0.5 * 0.55 + fold) - 0.1];
  }, 110, 12);
  const torso = group(body, core, mesh(mantle, cloth), mesh(mantle, inside), mesh(cape, cloth), mesh(cape, inside));

  const hands = [0, 1].map(() => {
    const made = makeHand(stone, glow, gold, { shell: STONE, joint: '#4a3a70', seam: EDGE, claw: true });
    // A torn sleeve of night behind each hand.
    const sleeve = sheet((u, v) => {
      const a = u * TAU, tear = v * (0.16 * abs(sin(a * 4.5)) + 0.1 * abs(sin(a * 7 + 1))), R = 0.24 + v * 0.17 + 0.03 * v * sin(a * 9);
      return [sin(a) * R, -0.32 - v * 0.42 + tear, cos(a) * R];
    }, 72, 6);
    made.all.add(mesh(sleeve, cloth), mesh(sleeve, inside));
    return made;
  });
  hands[0].all.scale.x = -1;
  const all = group(torso, head, hands[0].all, hands[1].all);
  if (await stopped()) return null;

  return rigUp({
    all, torso, head, skull, hat, hands, face, glow, brows,
    hatAt: { y: 0.02, tilt: 0 },
    browAt: (x, y) => 0.16 + max(deepAt(x, min(y, 0.7)), 0.56) + 0.06,
    speak: (voice, t) => {
      jaw.position.y = -0.045 * voice;
      crown.position.y = 0.03 * sin(t * 1.3);
      core.scale.setScalar(1 + 0.05 * sin(t * 2.6) + voice * 0.4);
      blaze.material.color.copy(face.ink.value);
      blaze.material.opacity = 0.42 + voice * 0.45;
    },
  });
};
