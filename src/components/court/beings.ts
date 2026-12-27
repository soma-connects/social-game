import * as THREE from 'three';
import { painted } from './shapes';

/**
 * The great beings that watch: Elder, Sun, Moon, Night and Horn.
 *
 * Their shapes come from one small file made by tools/space-art/beings.mjs. Faces and regalia are
 * polished metal, robes are pieces of the night sky, and their eyes follow the play.
 */

interface Sculpt {
  shapes: Record<string, { pos: Float32Array; nor: Float32Array; idx: Uint16Array }>;
  /** Eight numbers a bead: where it is, which way it points, how thick and how long. */
  beads: Record<string, number[]>;
}

const LOOKS = {
  elder: { face: '#8f5c2e', crown: '#c23a26', sky: '#ff7a52', eyes: '#ffdf9a' },
  sun: { face: '#e9b64f', crown: '#ffc861', sky: '#ffab4a', eyes: '#fff0bd' },
  moon: { face: '#c4d0e8', crown: '#e8eefc', sky: '#a9c1ff', eyes: '#e4eeff' },
  night: { face: null, crown: '#8c9cf0', sky: '#7c8cff', eyes: '#d5dcff' },
  horn: { face: '#a5532c', crown: '#7a5230', sky: '#5fd6b4', eyes: '#ffd08a' },
} as const;
export type BeingName = keyof typeof LOOKS;
export const BEINGS = Object.keys(LOOKS) as BeingName[];

export async function unzip(file: Response): Promise<ArrayBuffer> {
  if (typeof DecompressionStream !== 'undefined') return new Response(file.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js');
  return gunzipSync(new Uint8Array(await file.arrayBuffer())).slice().buffer as ArrayBuffer;
}

let kept: Promise<Sculpt> | null = null;
/** Fetched once, then kept for the next game. */
export function fetchBeings(): Promise<Sculpt> {
  kept ??= (async () => {
    const res = await fetch('/space/beings.dat');
    if (!res.ok) throw new Error('beings');
    const all = await unzip(res);
    const end = new Uint8Array(all).indexOf(10);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 0, end)));
    const shapes: Sculpt['shapes'] = {};
    let at = end + 1;
    for (const [name, n, m] of head.parts as [string, number, number][]) {
      const p = new Int16Array(all, at, n * 3);
      const steps = new Int16Array(all, (at += n * 6), m);
      const slopes = new Int8Array(all, (at += m * 2), n * 3);
      at += n * 3 + ((n * 3) % 2);
      const [pos, nor, idx] = [new Float32Array(n * 3), new Float32Array(n * 3), new Uint16Array(m)];
      for (let a = 0; a < 3; a += 1) {
        for (let i = 0, v = 0; i < n; i += 1) {
          v += p[a * n + i];
          pos[i * 3 + a] = v / head.fine;
          nor[i * 3 + a] = slopes[a * n + i] / head.slope;
        }
      }
      for (let i = 0, v = 0; i < m; i += 1) idx[i] = v += steps[i];
      shapes[name] = { pos, nor, idx };
    }
    return { shapes, beads: head.beads };
  })();
  // A download that failed can be tried again by the next game.
  kept.catch(() => (kept = null));
  return kept;
}

/** Cloth cut from the night sky: folds, stars, and light catching the edge. It fades out towards the ground. */
const cloth = (sky: string, deep: boolean) =>
  new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { sky: { value: new THREE.Color(sky) }, time: { value: 0 }, stir: { value: 0 }, deep: { value: deep ? 1 : 0 } },
    vertexShader: `varying vec3 O,N,V;void main(){O=position;N=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);V=cameraPosition-w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 O,N,V;uniform vec3 sky;uniform float time,stir,deep;
      float h(vec3 p){p=fract(p*.3183+vec3(.1,.7,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float no(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+1.),f.x),f.y),f.z);}
      vec3 stars(vec3 p,float many){vec3 i=floor(p),f=fract(p);float k=h(i+3.1);vec3 at=vec3(h(i+7.7),h(i+1.9),h(i+5.3))*.6+.2;float d=length(f-at);float s=smoothstep(.13,.0,d)*step(1.-many,k);return mix(vec3(.75,.85,1.),vec3(1.,.85,.6),h(i+9.))*s*s*(.6+.4*sin(time*1.3+k*40.));}
      void main(){vec3 n=normalize(N),v=normalize(V);float e=1.-max(dot(n,v),0.),lit=.5+.5*dot(n,normalize(vec3(-.45,.75,.45)));
        float mist=no(O*2.3+vec3(0.,time*.02,0.))*.6+no(O*5.1)*.4;
        vec3 c=mix(vec3(.004,.006,.018),vec3(.022,.03,.075),lit*lit)*(1.-deep*.6);
        c+=sky*mist*mist*(.05+.05*deep)*lit;
        c+=stars(O*7.,.3+deep*.25)*1.5+stars(O*15.+4.,.28)*.8;
        c+=sky*pow(e,3.2)*(.55+stir*.6)+vec3(.35,.5,1.)*pow(e,5.)*.5;
        gl_FragColor=vec4(c,deep>.5?1.:smoothstep(-2.3,-1.1,O.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

export class Being {
  readonly root = new THREE.Group();
  private head = new THREE.Group();
  private eyes: THREE.Mesh[] = [];
  private eyeInk: THREE.ShaderMaterial;
  private halo: THREE.Sprite;
  private night: THREE.ShaderMaterial[] = [];
  private owned: { dispose: () => void }[] = [];
  private seed = Math.random() * 20;
  private blink = 0;
  private turn = new THREE.Vector2();
  private aim = new THREE.Vector3();

  constructor(readonly name: BeingName, { shapes, beads }: Sculpt) {
    const look = LOOKS[name];
    const shape = (part: string) => {
      const s = shapes[`${name}.${part}`];
      const g = this.own(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(s.nor, 3));
      g.setIndex(new THREE.BufferAttribute(s.idx, 1));
      return g;
    };
    const metal = (color: string, roughness: number, extra = {}) => this.own(new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, envMapIntensity: 1.15, ...extra }));
    const starry = (deep: boolean) => {
      const m = this.own(cloth(look.sky, deep));
      this.night.push(m);
      return m;
    };
    const crown = metal(look.crown, 0.28);
    const robe = new THREE.Mesh(shape('robe'), starry(false));
    robe.renderOrder = 1;
    this.head.add(new THREE.Mesh(shape('face'), look.face ? metal(look.face, 0.33) : starry(true)), new THREE.Mesh(shape('crown'), crown));
    if (shapes[`${name}.beard`]) this.head.add(new THREE.Mesh(shape('beard'), metal('#2a1f1c', 0.5)));

    const ball = this.own(new THREE.SphereGeometry(1, 9, 6));
    for (const [set, holder] of [[name, this.root], [`${name}.head`, this.head]] as const) {
      const list = beads[set];
      if (!list) continue;
      const copies = new THREE.InstancedMesh(ball, crown, list.length / 8);
      const one = new THREE.Object3D();
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < copies.count; i += 1) {
        const q = list.slice(i * 8, i * 8 + 8).map((v) => v / 200);
        one.position.set(q[0], q[1], q[2]);
        one.quaternion.setFromUnitVectors(up, this.aim.set(q[3], q[4], q[5]).normalize());
        one.scale.set(q[6], q[7], q[6]);
        one.updateMatrix();
        copies.setMatrixAt(i, one.matrix);
      }
      copies.renderOrder = 2;
      this.owned.push(copies);
      holder.add(copies);
    }

    // An eye is a small lamp with a white-hot middle that points where it looks.
    this.eyeInk = this.own(
      new THREE.ShaderMaterial({
        uniforms: { ink: { value: new THREE.Color(look.eyes) }, power: { value: 1 }, look: { value: new THREE.Vector3(0, 0, 1) } },
        vertexShader: `varying vec3 O;void main(){O=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec3 O;uniform vec3 ink,look;uniform float power;void main(){float d=distance(normalize(O),look);vec3 c=mix(ink*.42,ink*1.25,smoothstep(.75,.2,d))+vec3(1.)*smoothstep(.36,.12,d);gl_FragColor=vec4(c*power,1.);
          #include <colorspace_fragment>
        }`,
      })
    );
    const eye = this.own(new THREE.SphereGeometry(0.075, 18, 12));
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(eye, this.eyeInk);
      m.position.set(0.168 * side, 0, 0.292);
      this.eyes.push(m);
      this.head.add(m);
    }
    const soft = this.own(painted(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#ffffffcc'); g.addColorStop(0.35, '#ffffff33'); g.addColorStop(1, '#ffffff00'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
    this.halo = new THREE.Sprite(this.own(new THREE.SpriteMaterial({ map: soft, color: look.eyes, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.2 })));
    this.halo.scale.set(1.15, 0.5, 1);
    this.halo.position.set(0, 0, 0.5);
    this.halo.renderOrder = 3;
    this.head.add(this.halo);
    this.root.add(robe, this.head);
  }

  private own<T extends { dispose: () => void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  /** `at` is what they look at, in the world. `stir` is how moved they are, 0 to 1. */
  tick(now: number, dt: number, at: THREE.Vector3, stir: number, calm: boolean): void {
    const s = now / 1000 + this.seed;
    this.night.forEach((m) => {
      m.uniforms.time.value = s;
      m.uniforms.stir.value = stir;
    });
    const there = this.root.worldToLocal(this.aim.copy(at)).normalize();
    const k = calm ? 1 : 1 - Math.exp(-dt * 1.6);
    this.turn.x += (THREE.MathUtils.clamp(Math.atan2(there.x, there.z) * 0.5, -0.3, 0.3) - this.turn.x) * k;
    this.turn.y += (THREE.MathUtils.clamp(-there.y * 0.35, -0.12, 0.3) - this.turn.y) * k;
    const sway = calm ? 0 : 1;
    this.head.rotation.set(this.turn.y + Math.sin(s * 0.31) * 0.018 * sway, this.turn.x + Math.sin(s * 0.23) * 0.03 * sway, Math.sin(s * 0.19) * 0.012 * sway);
    this.head.position.y = Math.sin(s * 0.55) * 0.012 * sway;
    this.root.updateMatrixWorld();
    const eye = this.head.worldToLocal(this.aim.copy(at)).normalize();
    eye.x = THREE.MathUtils.clamp(eye.x, -0.55, 0.55);
    eye.y = THREE.MathUtils.clamp(eye.y, -0.3, 0.2);
    eye.z = 1;
    (this.eyeInk.uniforms.look.value as THREE.Vector3).lerp(eye.normalize(), calm ? 1 : 1 - Math.exp(-dt * 5)).normalize();
    // A slow blink every few seconds, never two of them together.
    if (!calm && s % 6.3 < dt) this.blink = now;
    const shut = Math.max(0, 1 - Math.abs(now - this.blink - 90) / 90);
    this.eyeInk.uniforms.power.value = (1 + stir * 0.5) * (1 - shut * 0.92);
    this.halo.material.opacity = (0.14 + stir * 0.5) * (1 - shut);
  }

  dispose(): void {
    this.owned.forEach((o) => o.dispose());
  }
}
