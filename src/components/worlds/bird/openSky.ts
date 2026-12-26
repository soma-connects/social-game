// Pitch Bird's world: sunrise over a planet made of clouds, with organ pipes for gates.
import * as THREE from 'three';
import { TAU, ball, cutout, group, halo, lay, lit, melt, mesh, paint, shine, shiny, turned } from '../../lobby/arcade/things';
import { bands, globe } from '../../lobby/arcade/worlds';
import { bits, openWorld, type World, type WorldOptions } from '../openWorld';
import { BIRD, FIELD, GATE_W, type Advice, type Gate, type GateKind } from './flight';

const { PI, sin, cos, min, max, abs, random, exp } = Math;

/** What the sky shows. The game changes it; the sky reads it for every picture. */
export interface SkyState {
  /** The bird's height on the field, and which way it is going. */
  y: number;
  vy: number;
  gates: Pick<Gate, 'id' | 'x' | 'kind' | 'top' | 'floor' | 'done'>[];
  /** How far it has flown, in field units. Everything it passes moves by this. */
  distance: number;
  /** 0 to 1. */
  voice: number;
  hot: boolean;
  advice: Advice;
  down: boolean;
}

export interface Pilot {
  color: string;
  face?: string;
  name: string;
}

export interface Sky extends World {
  state: SkyState;
  /** Through a gate. */
  cheer: () => void;
  crash: () => void;
}

/** The gates' three colours, used by the words and the gauge too. */
export const GATE_INK: Record<GateKind, string> = { high: '#ff4d4d', low: '#1fb4ff', steady: '#ffb612' };

const U = 50, PIPES = 5, TALL = 14;
const up = (y: number) => (FIELD.h / 2 - y) / U;
const ahead = (x: number) => (x + GATE_W / 2 - BIRD.x) / U;

const makeBird = (pilot: Pilot) => {
  const coat = shiny(pilot.color, 0.05, 0.38), light = shiny(new THREE.Color(pilot.color).lerp(new THREE.Color('#fff8ea'), 0.78).getStyle(), 0, 0.5);
  const black = shiny('#11131f', 0.2, 0.15), white = shiny('#ffffff', 0, 0.2), gold = shiny('#ffc64a', 0.8, 0.25);
  const body = ball(0.5, coat), belly = ball(0.44, light, 0.09, -0.12, 0);
  body.scale.set(1.16, 1, 0.98);
  belly.scale.set(1.12, 0.94, 0.96);
  const still = group(body, belly);
  // Headphones: this bird sings for a living.
  const band = mesh(new THREE.TorusGeometry(0.53, 0.05, 10, 40, PI), black, 0.12, 0.04, 0);
  band.rotation.y = PI / 2;
  still.add(band);
  for (const z of [-1, 1]) {
    const cup = mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.13, 24), gold, 0.12, 0.05, z * 0.53), pad = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.15, 20), black, 0.12, 0.05, z * 0.54);
    cup.rotation.x = pad.rotation.x = PI / 2;
    const eye = ball(0.125, white, 0.45, 0.17, z * 0.24), dot = ball(0.066, black, 0.55, 0.18, z * 0.27), spark = ball(0.022, lit('#ffffff', 1.4), 0.605, 0.21, z * 0.27);
    still.add(cup, pad, eye, dot, spark);
  }
  for (const [x, y, r, s] of [[0.1, 0.62, 0.35, 1], [-0.04, 0.6, 0.75, 0.86], [-0.17, 0.53, 1.1, 0.7]]) still.add(lay(mesh(new THREE.CapsuleGeometry(0.055, 0.2, 4, 10), coat), x, y, 0, 0, 0, r, s));
  for (const z of [-1, 0, 1]) still.add(lay(cutout([[0, -0.06], [-0.55, -0.17], [-0.66, 0], [-0.55, 0.17], [0, 0.06]], 0.05, z ? coat : light), -0.46, 0.04, z * 0.09, PI / 2 + z * 0.25, 0, 0));
  melt(still);
  const beak = [1, -1].map((s) => {
    const cone = new THREE.ConeGeometry(0.135, 0.3, 20, 1, false, s > 0 ? -PI / 2 : PI / 2, PI);
    cone.rotateZ(-PI / 2);
    cone.translate(0.13, 0, 0);
    const half = mesh(cone, new THREE.MeshPhysicalMaterial({ color: '#ffb02e', roughness: 0.3, clearcoat: 1, side: THREE.DoubleSide }), 0.56, 0.02, 0);
    half.rotation.x = s > 0 ? -PI / 2 : PI / 2;
    return half;
  });
  const wings = [1, -1].map((z) => {
    const feather = (l: number, w: number, y: number, m: THREE.Material) => {
      const f = ball(0.5, m, -0.05, y, z * l * 0.5);
      f.scale.set(w, 0.12, l);
      return f;
    };
    const wing = group(feather(0.86, 0.62, 0, coat), feather(0.6, 0.46, 0.035, light));
    wing.position.set(-0.02, 0.1, z * 0.4);
    return wing;
  });
  // The player rides in a bubble on its back.
  const face = paint(160, 160, (c) => {
    c.fillStyle = pilot.color;
    c.fillRect(0, 0, 160, 160);
    c.fillStyle = '#10131f';
    c.font = '800 96px system-ui,sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(pilot.name.trim().charAt(0).toUpperCase() || '?', 80, 88);
  });
  if (pilot.face) {
    const img = new Image();
    img.onload = () => {
      const side = min(img.naturalWidth, img.naturalHeight);
      (face.image as HTMLCanvasElement).getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, 0, side, side, 0, 0, 160, 160);
      face.needsUpdate = true;
    };
    img.src = pilot.face;
  }
  const seat = group(
    new THREE.Mesh(new THREE.CircleGeometry(0.3, 40), new THREE.MeshBasicMaterial({ map: face, toneMapped: false, fog: false })),
    new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.035, 10, 48), gold)
  );
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.41, 32, 20), new THREE.MeshPhysicalMaterial({ color: '#dff6ff', transparent: true, opacity: 0.2, roughness: 0.02, clearcoat: 1, depthWrite: false }));
  const cab = group(seat, bubble);
  cab.position.set(-0.34, 0.74, 0);
  return { all: group(still, ...beak, ...wings, cab), beak, wings, seat, coat };
};

/** One gate: a row of pipes from below, a row from above, and a ring that marks the way through. */
const makeGate = (puff: THREE.Texture) => {
  const body = shiny('#fff', 0.3, 0.28, { emissive: '#fff', emissiveIntensity: 0.3 }), rim = lit('#fff', 1.5);
  const pipe = turned([[0.41, -TALL], [0.41, -1.5], [0.33, -1.42], [0.33, -1.02], [0.41, -0.94], [0.41, -0.3], [0.46, -0.22]], 26), collar = turned([[0.44, -0.24], [0.52, -0.2], [0.52, -0.03], [0.46, 0], [0.34, 0], [0.32, -0.3], [0, -0.32]], 26);
  const feet = Array.from({ length: 4 }, (_, i) => {
    const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: ['#ffb3a0', '#e98a92'][i % 2], transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, fog: false }));
    o.position.set(i % 2 ? 0.7 : -0.5, 0, (i - 1.5) * 1.5);
    o.scale.set(5, 3.4, 1);
    o.renderOrder = 4;
    return o;
  });
  const row = () => melt(group(...Array.from({ length: PIPES }, (_, i) => group(mesh(pipe, body, 0, 0, (i - (PIPES - 1) / 2) * 0.98, false), mesh(collar, rim, 0, 0, (i - (PIPES - 1) / 2) * 0.98, false)))));
  const below = row(), above = group(row());
  above.children[0].rotation.x = PI;
  const hoopInk = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, fog: false });
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.28, 0.075, 10, 64), hoopInk), glow = shine('#fff', 4.4, 0.3);
  hoop.rotation.y = PI / 2;
  const ring = group(hoop, glow), all = group(below, above, ring, ...feet);
  all.visible = false;
  return { all, below, above, ring, feet, hoop, hoopInk, glow, body, rim, id: 0, gone: 0 };
};

const makeRock = (seed: number) => {
  const stone = new THREE.MeshStandardMaterial({ color: '#7d4a63', roughness: 0.95, flatShading: true }), grass = new THREE.MeshStandardMaterial({ color: '#2fb59a', roughness: 0.8, flatShading: true });
  const g = new THREE.ConeGeometry(1.5, 2.6, 9, 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + sin(x * 7.1 + y * 4.3 + z * 5.7 + seed) * 0.17;
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  const rock = mesh(g, stone, 0, -1.3, 0, false);
  rock.rotation.x = PI;
  const top = mesh(new THREE.CylinderGeometry(1.58, 1.42, 0.3, 9), grass, 0, 0.05, 0, false), gem = lit('#7ff5ff', 0.9);
  const gems = Array.from({ length: 3 }, (_, i) => lay(mesh(new THREE.ConeGeometry(0.16, 0.85, 5), gem, 0, 0, 0, false), cos(i * 2.2 + seed) * 0.7, 0.55, sin(i * 2.2 + seed) * 0.7, 0.2, i, 0.18 - i * 0.16, 1 - i * 0.2));
  return melt(group(rock, top, ...gems));
};

export async function openSky(host: HTMLElement, options: WorldOptions, signal: AbortSignal, pilot: Pilot): Promise<Sky | null> {
  const state: SkyState = { y: FIELD.h / 2, vy: 0, gates: [], distance: 0, voice: 0, hot: false, advice: 'free', down: false };
  const sun = { value: new THREE.Vector3(1, 0, 0) };
  let cheer = () => undefined as void, crash = () => undefined as void;

  const world = await openWorld(
    host,
    options,
    signal,
    {
      stars: 260,
      sky: { sun },
      declare: 'uniform vec3 sun;',
      body: `float h=v.y,s=max(0.,dot(v,sun));
        c=mix(vec3(1.,.70,.45),vec3(.90,.40,.42),smoothstep(-.01,.055,h));
        c=mix(c,vec3(.10,.37,.47),smoothstep(.04,.135,h));
        c=mix(c,vec3(.02,.13,.27),smoothstep(.11,.24,h));
        c=mix(c,vec3(.008,.035,.11),smoothstep(.2,.4,h));
        c=mix(c,vec3(.72,.27,.36),smoothstep(.0,-.12,h));
        c+=vec3(1.,.50,.40)*mist(.002)*.34*smoothstep(.13,.01,abs(h-.07));
        c+=vec3(.12,.60,.70)*haze(.0012)*.30*smoothstep(.08,.24,h);
        c+=vec3(1.,.86,.58)*(smoothstep(.9988,.9992,s)*.9+pow(s,260.)*.55+pow(s,22.)*.26);`,
    },
    async ({ scene, cam, calm, stopped }) => {
      scene.environmentIntensity = 0.85;
      scene.fog = new THREE.Fog('#d9707a', 40, 96);
      const light = new THREE.DirectionalLight('#ffe2b0', 2.6), back = new THREE.DirectionalLight('#5fd6ff', 1.1);
      scene.add(light, light.target, back, new THREE.HemisphereLight('#bfeaff', '#ff8f6e', 1.1));

      // ---- The sea of clouds ----
      const roll = { value: 0 }, clouds = { a: { value: null }, roll };
      const puff = paint(256, 256, (c, w, h) => {
        for (let i = 0; i < 46; i += 1) {
          const a = random() * TAU, r = random() ** 0.6 * 74, x = w / 2 + cos(a) * r * 1.15, y = h * 0.56 + sin(a) * r * 0.62, s = 22 + random() * 34;
          const g = c.createRadialGradient(x, y - s * 0.25, 0, x, y, s);
          g.addColorStop(0, 'rgba(255,255,255,.34)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g;
          c.fillRect(x - s, y - s, s * 2, s * 2);
        }
      });
      const swirl = paint(256, 256, (c, w, h) => {
        c.fillStyle = '#000';
        c.fillRect(0, 0, w, h);
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 150; i += 1) {
          const x = random() * w, y = random() * h, s = 14 + random() * 46;
          // Drawn again past each edge, so the pattern joins up with itself.
          for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
            const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, s);
            g.addColorStop(0, 'rgba(255,255,255,.17)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            c.fillStyle = g;
            c.fillRect(x + dx - s, y + dy - s, s * 2, s * 2);
          }
        }
      });
      swirl.wrapS = swirl.wrapT = THREE.RepeatWrapping;
      swirl.colorSpace = THREE.NoColorSpace;
      clouds.a.value = swirl;
      const sea = new THREE.Mesh(
        new THREE.PlaneGeometry(260, 200),
        new THREE.ShaderMaterial({
          uniforms: clouds,
          transparent: true,
          depthWrite: false,
          vertexShader: 'varying vec3 w;varying float z;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;vec4 q=viewMatrix*p;z=-q.z;gl_Position=projectionMatrix*q;}',
          fragmentShader: `varying vec3 w;varying float z;uniform sampler2D a;uniform float roll;
            float n(vec2 p){return texture2D(a,p/30.).r*.62+texture2D(a,p/11.+.37).r*.38;}
            void main(){vec2 p=vec2(w.x+roll,w.z);float h=n(p),l=clamp((h-n(p+vec2(1.1,-.7)))*3.2+.45,0.,1.);
            vec3 c=mix(vec3(.30,.09,.27),vec3(.80,.32,.40),smoothstep(.12,.55,h));c=mix(c,vec3(1.,.74,.58),l*smoothstep(.3,.75,h));
            float far=smoothstep(30.,92.,z);gl_FragColor=vec4(mix(c,vec3(.96,.56,.46),far*.85),1.-smoothstep(70.,104.,z));}`,
        })
      );
      sea.rotation.x = -PI / 2;
      sea.position.set(20, -7.4, 0);
      sea.renderOrder = 3;
      scene.add(sea);
      if (await stopped()) return null;

      // ---- Far away: a striped world with rings, and its moon ----
      const planet = globe(paint(512, 256, (c) => bands(c, ['#ffd9a8', '#f39a7b', '#ffeccb', '#c9637a', '#ffc08a', '#8d3f6b'], 0.6)), '#ffd9b0', 0.05, 5.4);
      planet.rotation.z = 0.35;
      const rings = new THREE.Mesh(
        new THREE.RingGeometry(6.8, 10.6, 120),
        new THREE.MeshBasicMaterial({
          transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false,
          map: paint(512, 512, (c) => {
            for (let r = 164; r < 256; r += 1) {
              c.strokeStyle = `rgba(255,${200 + (r % 13) * 3},${170 + (r % 9) * 6},${r > 214 && r < 221 ? 0.04 : 0.2 + 0.4 * abs(sin(r / 6))})`;
              c.lineWidth = 1.6;
              c.beginPath();
              c.arc(256, 256, r, 0, TAU);
              c.stroke();
            }
          }),
        })
      );
      rings.rotation.set(1.25, 0.3, 0);
      const moon = globe(paint(256, 128, (c) => { c.fillStyle = '#8fd3d6'; c.fillRect(0, 0, 256, 128); }), '#e7ffff', 0.1, 0.9);
      moon.position.set(-9.5, 4.5, 3);
      const heaven = group(planet, rings, moon);
      scene.add(heaven);
      if (await stopped()) return null;

      // ---- What it flies past ----
      const passing: { o: THREE.Object3D; x: number; y: number; z: number; wide: number; bob: number }[] = [];
      for (let i = 0; i < 6; i += 1) {
        const o = makeRock(i * 3.1);
        o.scale.setScalar(0.75 + random() * 0.9);
        o.rotation.y = random() * TAU;
        passing.push({ o, x: -26 + i * 15 + random() * 6, y: -4.6 + random() * 7.4, z: -(8 + random() * 13), wide: 90, bob: random() * 9 });
        scene.add(o);
      }
      if (await stopped()) return null;
      for (let i = 0; i < 20; i += 1) {
        const near = i % 5 === 0, tint = ['#ffd3b8', '#ffb39c', '#fff1dd'][i % 3];
        const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: tint, transparent: true, opacity: near ? 0.5 : 0.72, depthWrite: false, fog: false }));
        const s = 5 + random() * 7;
        o.scale.set(s * 1.5, s, 1);
        o.renderOrder = 4;
        passing.push({ o, x: -34 + i * 5.2, y: near ? -7.4 - random() : -7 + random() * 2.4 + (i % 7 === 0 ? 8 : 0), z: near ? 3 + random() * 2 : -(4 + random() * 24), wide: 104, bob: random() * 9 });
        scene.add(o);
      }
      const DOTS = 90, streak = new Float32Array(DOTS * 3), drift = Array.from({ length: DOTS }, () => [random() * 44, -6 + random() * 13, -9 + random() * 13]);
      const specks = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(streak, 3)), new THREE.PointsMaterial({ size: 0.13, map: halo, color: '#fff3d6', transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      specks.frustumCulled = false;
      scene.add(specks);

      // ---- Gates ----
      const pool = Array.from({ length: 5 }, () => makeGate(puff));
      pool.forEach((g) => scene.add(g.all));
      if (await stopped()) return null;

      // ---- The bird, the song it leaves behind, and the line it is on ----
      const bird = makeBird(pilot);
      bird.all.scale.setScalar(1.34);
      bird.all.rotation.order = 'YZX';
      scene.add(bird.all);
      const aura = shine(pilot.color, 3, 0.3);
      scene.add(aura);
      const TRAIL = 56, place = new Float32Array(TRAIL * 6), ink = new Float32Array(TRAIL * 8), index: number[] = [];
      for (let i = 0; i < TRAIL - 1; i += 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      const tail = new THREE.Mesh(
        new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(place, 3)).setAttribute('color', new THREE.BufferAttribute(ink, 4)).setIndex(index),
        new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, fog: false })
      );
      tail.frustumCulled = false;
      tail.renderOrder = 5;
      scene.add(tail);
      let song: { d: number; y: number; v: number }[] = [];
      const notes = Array.from({ length: 9 }, (_, i) => {
        const o = new THREE.Sprite(new THREE.SpriteMaterial({
          map: paint(96, 96, (c) => {
            c.fillStyle = '#fff';
            c.font = '80px "Segoe UI Symbol",system-ui,sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(i % 2 ? '♪' : '♫', 48, 50);
          }),
          color: ['#fff', '#ffe08a', '#9ff3ff'][i % 3], transparent: true, opacity: 0, depthWrite: false, fog: false,
        }));
        o.scale.setScalar(0.62);
        o.renderOrder = 6;
        scene.add(o);
        return { o, d: 0, y: 0, z: 0, age: 9 };
      });
      let nextNote = 0, noteAt = 0;
      const LINE = 15, line = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, toneMapped: false, fog: false }), LINE), spot = new THREE.Object3D();
      line.frustumCulled = false;
      scene.add(line);

      const sparks = bits(scene, 90, 0.42), feathers = bits(scene, 70, 0.2, false);
      let shake = 0, fallen = 0, sank = 0, flap = 0, tilt = 0, joy = 0, followY = 0;
      cheer = () => {
        joy = 1;
        sparks.fire(new THREE.Vector3(0.4, up(state.y), 0), ['#fff2b8', '#ffd23f', '#7ff5ff'], 6, { along: -6, fall: 1.5, life: 1 });
      };
      crash = () => {
        shake = calm ? 0 : 1;
        feathers.fire(new THREE.Vector3(0.5, up(state.y), 0), [pilot.color, '#ffffff', '#ffe9c4'], 5, { fall: 1.2, life: 2.2 });
        sparks.fire(new THREE.Vector3(0.7, up(state.y), 0), ['#ffb02e', '#ff5a3c', '#fff'], 8, { fall: 3, life: 0.9 });
      };

      const focus = new THREE.Vector3(), from = new THREE.Vector3(), look = new THREE.Vector3(), tint = new THREE.Color(), cool = new THREE.Color(), white = new THREE.Color('#ffffff');
      return {
        beat: (t, dt, view) => {
          const { voice, down } = state, y = up(state.y), k = 1 - exp(-dt * 9), went = state.distance / U, still = calm ? 0 : 1;

          // ---- Camera: from the side on a wide screen, more from behind on a tall one, to see further ahead ----
          const shape = min(1, max(0, (view.width / max(1, view.floor - view.top) - 0.62) / 1)), yaw = (1 - shape) * 0.96 + shape * 0.42;
          followY += (y * 0.12 - followY) * (1 - exp(-dt * 3));
          shake = max(0, shake - dt * 1.9);
          focus.set(0, followY - 0.1 + sin(t * 61) * shake * 0.3, sin(t * 47) * shake * 0.3);
          from.set(-sin(yaw), 0.13, cos(yaw));
          view.frame(focus, from, 11.2, 6.4, -0.2 - shape * 0.12);
          cam.getWorldDirection(look);
          // The sun and the planet keep their places in the picture, whichever way the camera looks.
          const face = Math.atan2(look.z, look.x), turn = (cam.fov * PI) / 180 / view.height, middle = view.width * (0.3 - shape * 0.12), level = (view.top + view.floor) / 2;
          /** The direction of a place on the screen. */
          const toward = (x: number, y: number) => {
            const a = face + (x * view.width - middle) * turn;
            return new THREE.Vector3(cos(a), Math.tan((level - y) * turn), sin(a));
          };
          sun.value.copy(toward(0.6 + shape * 0.02, level - view.height * 0.085)).normalize();
          light.position.copy(sun.value).multiplyScalar(20).setY(14);
          back.position.set(-10, 6, 12);
          heaven.position.copy(toward(0.77, view.top + (view.floor - view.top) * 0.17)).multiplyScalar(66).add(cam.position);
          heaven.scale.setScalar(0.74);
          planet.rotation.y = t * 0.03 * still;

          // ---- The world goes by ----
          roll.value = went;
          for (const p of passing) {
            const x = ((((p.x - went) % p.wide) + p.wide) % p.wide) - p.wide * 0.36;
            p.o.position.set(x, p.y + sin(t * 0.6 + p.bob) * 0.18 * still, p.z);
          }
          drift.forEach((d, i) => streak.set([((((d[0] - went * 1.25) % 44) + 44) % 44) - 15, d[1], d[2]], i * 3));
          specks.geometry.attributes.position.needsUpdate = true;

          // ---- Gates ----
          for (const slot of pool) slot.all.visible = false;
          for (const gate of state.gates) {
            const slot = pool[gate.id % pool.length], open = up((gate.top + gate.floor) / 2);
            if (slot.id !== gate.id) {
              slot.id = gate.id;
              slot.gone = 0;
              tint.set(GATE_INK[gate.kind]);
              slot.body.color.copy(tint);
              slot.body.emissive.copy(tint);
              slot.rim.emissive.copy(tint).lerp(white, 0.35);
              slot.glow.material.color.copy(tint);
            }
            // Pipes sink away once they are passed, so they never hide the bird.
            slot.gone = gate.done && !down ? min(1, slot.gone + dt * 3.2) : 0;
            const sink = slot.gone * slot.gone * 13;
            slot.all.visible = true;
            slot.all.position.x = ahead(gate.x);
            slot.below.visible = gate.floor < FIELD.h;
            slot.above.visible = gate.top > 0;
            slot.below.position.y = up(gate.floor) - sink;
            slot.above.position.y = up(gate.top) + sink;
            slot.ring.position.y = open;
            slot.feet.forEach((f, i) => {
              f.visible = slot.below.visible && slot.gone < 1;
              f.position.y = -7 + sin(t * 0.8 + i * 2) * 0.12 * still;
              f.material.opacity = 0.95 * (1 - slot.gone);
            });
            const ready = state.advice === 'hold' && !gate.done;
            slot.hoop.rotation.x = t * 0.9 * still;
            slot.hoop.scale.setScalar((gate.kind === 'steady' ? 1 : 1.08) * (1 + slot.gone * 1.6 + (ready ? sin(t * 9) * 0.03 * still : 0)));
            slot.hoopInk.color.set(ready ? '#8dffba' : GATE_INK[gate.kind]).lerp(white, 0.25);
            slot.hoopInk.opacity = 0.95 * (1 - slot.gone);
            slot.glow.material.opacity = (ready ? 0.5 : 0.26) * (1 - slot.gone);
            slot.rim.emissiveIntensity = 1.2 + slot.gone * 3 + (gate.done ? 0 : sin(t * 5) * 0.25 * still);
          }

          // ---- The bird ----
          fallen = down ? fallen + dt : 0;
          sank = down ? fallen * 1.6 - fallen * fallen * 6 : 0;
          joy = max(0, joy - dt * 1.6);
          flap += dt * (down ? 26 : 8 + voice * 13 + max(0, -state.vy) * 2.4);
          tilt += ((down ? -1.2 : min(0.55, max(-0.6, -state.vy * 0.13))) - tilt) * k;
          const high = max(-8.6, y + sank);
          bird.all.position.set(down ? -min(1.4, fallen * 1.8) : 0, high + sin(t * 2.4) * 0.05 * still, 0);
          bird.all.rotation.set(joy ? sin(joy * PI) * TAU * 0.5 * still * (joy > 0.5 ? 1 : 0.6) : 0, -0.62 * (1 - shape) - 0.12, tilt - (down && !calm ? fallen * 7 : 0));
          bird.wings.forEach((w, i) => (w.rotation.x = (i ? 1 : -1) * (0.12 + sin(flap) * (0.42 + voice * 0.34))));
          bird.beak.forEach((b, i) => (b.rotation.z = (i ? -1 : 1) * (down ? 0.5 : min(0.62, voice * 0.95))));
          bird.seat.quaternion.copy(bird.all.quaternion).invert().multiply(cam.quaternion);
          bird.coat.emissive.set(state.hot ? '#ff2a00' : '#000000');
          bird.coat.emissiveIntensity = state.hot ? 0.5 + sin(t * 20) * 0.3 * still : 0;
          aura.position.set(bird.all.position.x, high, 0);
          aura.material.color.set(state.hot ? '#ff4a1c' : '#ffe6a8');
          aura.material.opacity = down ? 0 : 0.12 + voice * 0.5;
          aura.scale.setScalar(2.6 + voice * 2);

          // ---- The song ----
          if (!down && (!song.length || went - song[0].d > 0.12)) song = [{ d: went, y, v: voice }, ...song].slice(0, TRAIL);
          tail.visible = !down;
          tint.set(state.hot ? '#ff4a1c' : '#fff0c2');
          cool.set(pilot.color).lerp(tint, 0.2);
          for (let i = 0; i < TRAIL; i += 1) {
            const s = song[i], fade = s ? (1 - i / TRAIL) ** 1.6 * (0.1 + min(0.8, s.v * 1.5)) : 0, x = s ? -(went - s.d) - 0.55 : -0.55, h = s ? s.y : y, w = 0.03 + fade * 0.1;
            place.set([x, h + w, 0, x, h - w, 0], i * 6);
            for (let j = 0; j < 2; j += 1) { const c = j ? cool : tint; ink.set([c.r, c.g, c.b, fade], (i * 2 + j) * 4); }
          }
          tail.geometry.attributes.position.needsUpdate = tail.geometry.attributes.color.needsUpdate = true;
          noteAt -= dt;
          if (voice > 0.14 && noteAt < 0 && !down && !calm) {
            noteAt = 0.24;
            Object.assign(notes[nextNote], { d: went, y: y + 0.2, z: (random() - 0.5) * 1.2, age: 0 });
            nextNote = (nextNote + 1) % notes.length;
          }
          for (const n of notes) {
            n.age += dt;
            n.o.position.set(-(went - n.d) - 0.2 - n.age * 0.8, n.y + n.age * 0.85, n.z);
            n.o.material.opacity = max(0, 1 - n.age / 1.8) * 0.95;
            n.o.material.rotation = sin(n.age * 4 + n.d) * 0.3;
          }

          // ---- The line: where this note will take you ----
          const next = state.gates.find((g) => !g.done), reach = next ? min(13, max(0, ahead(next.x))) : 7;
          tint.set(state.advice === 'hold' ? '#8dffba' : state.advice === 'free' ? '#fff3d0' : '#ffffff');
          line.visible = !down;
          (line.material as THREE.MeshBasicMaterial).color.copy(tint);
          for (let i = 0; i < LINE; i += 1) {
            const at = ((i + ((t * 2.2) % 1) * still) / LINE) * reach;
            spot.position.set(1.05 + at, y, 0);
            spot.scale.setScalar(at + 1 > reach ? 0.001 : 1 - (i / LINE) * 0.45);
            spot.updateMatrix();
            line.setMatrixAt(i, spot.matrix);
          }
          line.instanceMatrix.needsUpdate = true;
          sparks.beat(dt);
          feathers.beat(dt);
        },
      };
    }
  );
  return world && { ...world, state, cheer: () => cheer(), crash: () => crash() };
}
