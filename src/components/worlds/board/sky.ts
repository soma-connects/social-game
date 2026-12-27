// The sky over the board: a whole galaxy ahead, a second one over the start, the Milky Way on the far side, and stars that stay sharp on any screen.
import * as THREE from 'three';
import type { MapTheme } from '@/lib/types';
import { AIR, type Art } from './world';

const { PI, sin, cos, sqrt, random, min, max, floor } = Math;
const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();
const across = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Vector3().crossVectors(a, b).normalize();
const UP = new THREE.Vector3(0, 1, 0);

/** Where things in the sky are. The Milky Way runs round `P`, with its bright middle at `C` and `S` a quarter turn on. */
const G = dir(0.05, -0.02, -1), G2 = dir(0.985, 0.13, -0.035);
const C = dir(-1, 0.05, 0.2), P = across(C, dir(-0.05, 0.86, 0.5)), S = new THREE.Vector3().crossVectors(P, C);
/** Half the height of the Milky Way's picture, as an angle. */
const TALL = PI / 8;

/** The sky for every theme: its colour below and above, and what the galaxies are washed with. */
type Ink = [number, number, number];
const NIGHTS: Record<MapTheme, { low: Ink; high: Ink; wash: Ink }> = {
  space: { low: [0.078, 0.068, 0.225], high: [0.135, 0.105, 0.335], wash: [1, 1, 1] },
  forest: { low: [0.035, 0.1, 0.17], high: [0.05, 0.17, 0.24], wash: [0.78, 1.12, 0.95] },
  village: { low: [0.115, 0.06, 0.19], high: [0.225, 0.1, 0.25], wash: [1.14, 0.96, 0.9] },
  desert: { low: [0.125, 0.07, 0.15], high: [0.25, 0.13, 0.17], wash: [1.2, 0.98, 0.76] },
  snow: { low: [0.05, 0.1, 0.235], high: [0.085, 0.18, 0.35], wash: [0.8, 1, 1.22] },
  volcano: { low: [0.11, 0.035, 0.115], high: [0.225, 0.05, 0.125], wash: [1.26, 0.82, 0.74] },
  cyberpunk: { low: [0.08, 0.035, 0.225], high: [0.2, 0.035, 0.31], wash: [1.12, 0.84, 1.26] },
};

/** What `openWorld` needs to paint the sky. The pictures are handed over once they have arrived. */
export const makeSky = () => {
  const X = across(G, UP), X2 = across(G2, UP), a = 0.49, b = 2.15, k = 0.62;
  // The second galaxy is the same picture seen from another side: mirrored, turned and lying flatter.
  const flat = [cos(a), sin(a), -sin(a), cos(a)], spin = [-cos(b), -sin(b), -sin(b), cos(b)];
  const lie = new THREE.Vector4(flat[0] * spin[0] + (flat[2] * spin[1]) / k, flat[1] * spin[0] + (flat[3] * spin[1]) / k, flat[0] * spin[2] + (flat[2] * spin[3]) / k, flat[1] * spin[2] + (flat[3] * spin[3]) / k);
  const sky: Record<string, THREE.IUniform> = {
    low: { value: new THREE.Vector3() }, high: { value: new THREE.Vector3() }, wash: { value: new THREE.Vector3(1, 1, 1) }, galaxy: { value: null }, milky: { value: null }, turn: { value: new THREE.Matrix3() }, G: { value: G }, GX: { value: X }, GY: { value: new THREE.Vector3().crossVectors(X, G) },
    G2: { value: G2 }, X2: { value: X2 }, Y2: { value: new THREE.Vector3().crossVectors(X2, G2) }, lie: { value: lie }, C: { value: C }, S: { value: S }, P: { value: P },
  };
  /** The host's choice of theme colours the night. */
  const dye = (theme: MapTheme) => {
    const { low, high, wash } = NIGHTS[theme] ?? NIGHTS.space;
    sky.low.value.set(...low);
    sky.high.value.set(...high);
    sky.wash.value.set(...wash);
    // The same colour for things far away. The camera's film darkens deep colours a little, so that is added here.
    const ink = low.map((v, i) => ((v + high[i]) / 2) ** 2.2), least = min(...ink), more = sqrt(least / 6.25) - least;
    AIR.value.set(ink[0] + more, ink[1] + more, ink[2] + more);
  };
  dye('space');
  return {
    endless: true,
    sky,
    dye,
    use: (art: Art) => {
      sky.galaxy.value = art.galaxy;
      sky.milky.value = art.milky;
    },
    declare: `uniform sampler2D galaxy,milky;uniform mat3 turn;uniform vec3 low,high,wash;uniform vec3 G,GX,GY,G2,X2,Y2,C,S,P;uniform vec4 lie;`,
    body: `
      vec3 w=turn*v;
      c=mix(low,high,smoothstep(-.7,.6,w.y));
      // Thin veils of colour, so that no part of the sky is empty.
      float lace=smoothstep(.2,1.,haze(.0004).r)*smoothstep(.05,.7,mist(.0003).r+.1);
      c+=mix(vec3(.20,.05,.27),vec3(.02,.13,.29),smoothstep(-.8,.8,w.x+w.z*.6))*wash*lace*.8;
      float b=asin(clamp(dot(w,P),-1.,1.)),l=atan(dot(w,S),dot(w,C)),far=smoothstep(1.15,2.05,abs(l));
      float along=.5+(abs(l)>1.5708?sign(l)*3.14159265-l:l)/3.14159265;
      vec2 m=vec2(along,.5-b/${(TALL * 2).toFixed(5)});
      float fade=smoothstep(.0,.16,m.y)*smoothstep(1.,.84,m.y);
      if(fade>0.){
        vec3 k=textureLod(milky,m,0.).rgb;float y=dot(k,vec3(.3,.5,.2));
        // Cream and rose in the light, violet in the dust: a night sky, not a fire.
        k=mix(vec3(y),k,.62)*mix(vec3(.80,.74,1.22),vec3(1.,.93,.92),smoothstep(.1,.7,y));
        c+=k*wash*fade*mix(.62,.24,far);
      }
      float ahead=dot(w,G);
      if(ahead>.7){vec2 q=vec2(dot(w,GX),dot(w,GY))/ahead/.57735;float rim=smoothstep(1.,.8,max(abs(q.x),abs(q.y)));if(rim>0.)c+=textureLod(galaxy,q*vec2(.5,-.5)+.5,0.).rgb*wash*rim*1.05;
        c+=vec3(.30,.17,.18)*exp(-dot(q,q)*3.2)*.45;}
      ahead=dot(w,G2);
      if(ahead>.9){vec2 u=vec2(dot(w,X2),dot(w,Y2))/ahead/.27,q=vec2(lie.x*u.x+lie.z*u.y,lie.y*u.x+lie.w*u.y);float rim=smoothstep(1.,.7,max(abs(q.x),abs(q.y)));
        if(rim>0.)c+=textureLod(galaxy,q*vec2(.5,-.5)+.5,0.).rgb*wash*rim*vec3(1.05,1.,1.12);
        c+=vec3(.26,.20,.34)*exp(-dot(u,u)*2.2)*.5;}
    `,
  };
};
export type BoardSky = ReturnType<typeof makeSky>;

/** Places in the Milky Way, more of them where its picture is bright. */
const dust = (art: Art, n: number) => {
  const c = document.createElement('canvas'), w = (c.width = 384), h = (c.height = 96), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(art.milky.image as CanvasImageSource, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, sum = new Float32Array(w * h);
  let all = 0;
  for (let i = 0; i < w * h; i += 1) sum[i] = all += ((d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765) ** 1.4;
  return Array.from({ length: n }, () => {
    const want = random() * all;
    let a = 0, b = w * h - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (sum[m] < want) a = m + 1;
      else b = m;
    }
    const far = random() < 0.24, l = ((a % w) + random()) / w - 0.5, t = (0.5 - (floor(a / w) + random()) / h) * TALL * 2, q = far ? PI - l * PI : l * PI, e = t;
    return { far, at: new THREE.Vector3().addScaledVector(C, cos(q) * cos(e)).addScaledVector(S, sin(q) * cos(e)).addScaledVector(P, sin(e)), ink: [d[a * 4], d[a * 4 + 1], d[a * 4 + 2]] };
  });
};

/** Stars as points: many faint ones, most of them in the Milky Way, and a few near ones with four long rays. */
export const addStars = (scene: THREE.Scene, art: Art) => {
  const loose = 2300, band = dust(art, 3600), near = 52, n = loose + band.length + near, at = new Float32Array(n * 3), ink = new Float32Array(n * 3), size = new Float32Array(n * 2);
  const warm = [[0.62, 0.76, 1], [0.85, 0.92, 1], [1, 1, 1], [1, 0.9, 0.72], [1, 0.72, 0.5]];
  for (let i = 0; i < n; i += 1) {
    const star = band[i - loose], big = i >= loose + band.length, y = random() * 2 - 1, a = random() * PI * 2, r = sqrt(1 - y * y);
    const k = big ? 1 : star ? (0.16 + random() ** 4 * 0.84) * (star.far ? 0.6 : 1) : 0.14 + random() ** 5 * 0.86, c = warm[floor(random() * warm.length)];
    at.set(star ? star.at.toArray() : [cos(a) * r, y, sin(a) * r], i * 3);
    const most = star ? max(...star.ink, 1) : 1;
    ink.set(c.map((v, j) => (star ? v * 0.45 + (star.ink[j] / most) * 0.55 : v) * k), i * 3);
    size.set([big ? 13 + random() ** 2 * 24 : 1.35 + k * 2.1, random() * 100], i * 2);
  }
  const t = { value: 0 }, sharp = { value: 1 }, turn = { value: new THREE.Matrix3() };
  const o = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)).setAttribute('ink', new THREE.BufferAttribute(ink, 3)).setAttribute('big', new THREE.BufferAttribute(size, 2)),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t, sharp, turn },
      // The sky turns the other way round: its paint asks where in the sky a place on the screen is.
      vertexShader: `attribute vec3 ink;attribute vec2 big;uniform float t,sharp;uniform mat3 turn;varying vec3 c;varying float s;
        void main(){vec3 p=position*turn;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*p*50.,1.)).xyww;s=big.x;c=ink*(big.x>8.?.62+.38*sin(t*1.3+big.y):.82+.18*sin(t*2.4+big.y));gl_PointSize=big.x*sharp;}`,
      fragmentShader: `varying vec3 c;varying float s;void main(){vec2 q=gl_PointCoord*2.-1.;float r=length(q),k;
        if(s>8.){float ray=max(0.,1.-abs(q.x)*22.)*pow(max(1e-4,1.-abs(q.y)),2.6)+max(0.,1.-abs(q.y)*22.)*pow(max(1e-4,1.-abs(q.x)),2.6);k=ray*.85+exp(-r*r*70.)*1.6+exp(-r*r*9.)*.20;}else k=exp(-r*r*3.2);
        gl_FragColor=vec4(c*k,1.);}`,
    })
  );
  o.frustumCulled = false;
  o.renderOrder = 2;
  scene.add(o);
  return (time: number, dots: number, way: THREE.Matrix3) => {
    t.value = time;
    sharp.value = max(1, min(3, dots));
    turn.value.copy(way);
  };
};
