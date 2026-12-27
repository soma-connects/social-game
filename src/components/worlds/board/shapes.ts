// Small things made of simple shapes: the ships, the astronauts in them, and the space stations. Each is one mesh, however many parts it has.
import * as THREE from 'three';
import { AIR, CLEAR, LIGHT } from './world';

type Three = [number, number, number];
export interface Look {
  at?: Three;
  turn?: Three;
  size?: number | Three;
  /** How much of its colour is the player's own, from 0 to 1. */
  own?: number;
  gloss?: number;
  /** How much light it gives by itself. */
  glow?: number;
}
/** What a part hangs on, when it moves on its own. The order matters: the shader below knows them by number. */
export const LIMBS = { ship: 0, head: 1, arm: 2, eyes: 3 };
/** How high the eyes are over the neck. They are shaped round nought, so that they can close. */
export const EYES = 0.305;

/** Collects shapes, each with its own colour and feel, into one. */
export const heap = () => {
  const list: { g: THREE.BufferGeometry; to: THREE.Matrix4; flip: boolean; like: number[] }[] = [], o = new THREE.Object3D(), ink = new THREE.Color();
  let limb = 0;
  const put = (shape: THREE.BufferGeometry, color: string, { at = [0, 0, 0], turn = [0, 0, 0], size = 1, own = 0, gloss = 0.4, glow = 0 }: Look = {}, flip = false) => {
    o.position.set(...at);
    o.rotation.set(...turn);
    if (typeof size === 'number') o.scale.setScalar(size);
    else o.scale.set(...size);
    o.updateMatrix();
    ink.set(color);
    // Not a moved copy: to copy one, three first builds another of the same kind and throws it away.
    list.push({ g: shape, to: o.matrix.clone(), flip, like: [ink.r, ink.g, ink.b, own, gloss, glow, limb] });
  };
  return {
    put,
    /** The same thing on both sides, as in a mirror. */
    pair: (g: THREE.BufferGeometry, color: string, look: Look) => {
      put(g, color, look);
      put(g, color, look, true);
    },
    /** Whatever is put after this moves with that limb. */
    on: (name: keyof typeof LIMBS) => void (limb = LIMBS[name]),
    done: () => {
      const corners = list.reduce((n, { g }) => n + g.attributes.position.count, 0), sides = list.reduce((n, { g }) => n + (g.index ?? g.attributes.position).count, 0);
      const place = new Float32Array(corners * 3), way = new Float32Array(corners * 3), tint = new Float32Array(corners * 4), feel = new Float32Array(corners * 3), index = new Uint16Array(sides);
      const p = new THREE.Vector3(), turn = new THREE.Matrix3();
      let v = 0, k = 0;
      for (const { g, to, flip, like } of list) {
        turn.getNormalMatrix(to);
        const P = g.attributes.position.array, N = g.attributes.normal.array, n = g.attributes.position.count, m = (g.index ?? g.attributes.position).count;
        for (let i = 0; i < n; i += 1) {
          p.fromArray(P, i * 3).applyMatrix4(to);
          if (flip) p.x *= -1;
          p.toArray(place, (v + i) * 3);
          p.fromArray(N, i * 3).applyMatrix3(turn).normalize();
          if (flip) p.x *= -1;
          p.toArray(way, (v + i) * 3);
          for (let j = 0; j < 3; j += 1) feel[(v + i) * 3 + j] = like[4 + j];
          for (let j = 0; j < 4; j += 1) tint[(v + i) * 4 + j] = like[j];
        }
        // In a mirror the corners go round the other way.
        for (let i = 0; i < m; i += 1) {
          const j = flip ? i - (i % 3) + 2 - (i % 3) : i;
          index[k + i] = v + (g.index ? g.index.array[j] : j);
        }
        v += n;
        k += m;
      }
      return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(place, 3)).setAttribute('normal', new THREE.BufferAttribute(way, 3))
        .setAttribute('ink', new THREE.BufferAttribute(tint, 4)).setAttribute('feel', new THREE.BufferAttribute(feel, 3)).setIndex(new THREE.BufferAttribute(index, 1));
    },
  };
};

/** A solid cut out of a flat outline, lying on the ground: x to the side, y ahead. */
export const slab = (outline: [number, number][], thick: number, soft = 0.02) => {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: soft, bevelThickness: soft, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, -thick / 2).rotateX(Math.PI / 2);
};
/** Turned on a lathe, and laid down so that it points ahead. `points` go from the tail to the nose: how wide, how far. */
export const hull = (points: [number, number][], sides = 22) => new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), sides).rotateX(Math.PI / 2);

/**
 * The paint they all share. `sunny` is how much daylight reaches the place where it is.
 * What is held in front of the camera (`close`) takes its light along, so it looks as good from every side.
 */
export const skin = (own = '#ffffff', close = false) =>
  new THREE.ShaderMaterial({
    uniforms: { clear: CLEAR, dusk: AIR, own: { value: new THREE.Color(own) }, sunny: { value: 1 }, cold: { value: 0 }, blink: { value: 1 }, head: { value: new THREE.Matrix4() }, arm: { value: new THREE.Matrix4() } },
    vertexShader: `attribute vec4 ink;attribute vec3 feel;uniform mat4 head,arm;uniform float blink;varying vec3 n,p;varying vec4 c;varying vec2 f;
      void main(){vec4 q=vec4(position,1.);vec3 m=normal;
        if(feel.z>2.5)q.y=q.y*blink+${EYES};
        if(feel.z>1.5&&feel.z<2.5){q=arm*q;m=mat3(arm)*m;}else if(feel.z>.5){q=head*q;m=mat3(head)*m;}
        vec4 w=${close ? 'modelViewMatrix' : 'modelMatrix'}*q;p=w.xyz;n=mat3(${close ? 'modelViewMatrix' : 'modelMatrix'})*m;c=ink;f=feel.xy;gl_Position=projectionMatrix*${close ? '' : 'viewMatrix*'}w;}`,
    fragmentShader: `varying vec3 n,p;varying vec4 c;varying vec2 f;uniform vec3 own;uniform float sunny,cold;${LIGHT}
      void main(){vec3 N=normalize(n),E=${close ? '-p' : 'cameraPosition-p'};float d=length(E);E/=d;
        float k=dot(N,SUN),edge=1.-max(dot(N,E),0.),fr=.04+.96*pow(edge,5.);
        vec3 base=mix(mix(c.rgb,own,c.a),vec3(.50,.78,1.),cold*.62);
        vec3 light=vec3(1.18,1.05,.86)*smoothstep(-.2,1.,k)*sunny+vec3(.30,.29,.50)*(.75+.35*N.y)+vec3(.26,.10,.30)*max(-N.y,0.);
        ${close ? 'light+=vec3(.40,.37,.33)*max(N.z,0.);' : ''}
        vec3 o=base*light;
        o+=shineOf(reflect(-E,N),f.x)*mix(fr*.25,fr+.06,f.x)*f.x*mix(.55,1.,sunny);
        o+=base*f.y*(1.-cold*.7);
        o+=vec3(.58,.48,1.)*pow(max(edge,1e-4),3.)*.30;
        gl_FragColor=vec4(air(o,d),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
