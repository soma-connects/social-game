// The blocks of the road: chunky, glossy and brightly coloured, one for every space. A special space is round, has a colour of its own and shows what it does.
import * as THREE from 'three';
import { BOARD_GRAPH } from '@/lib/gameRules';
import { drawMarks, MARKS, markOf } from './marks';
import { HUE, kindOf } from './road';
import { AIR, CLEAR, LIGHT, type WorldFile } from './world';

const { PI, exp, abs } = Math;
/** The steps in between take turns with these. */
export const CANDY = ['#ffc42e', '#ff5468', '#2fbdf5', '#ff7fce', '#fff0d4'];
const STEP = { r: 0.8, high: 0.3 }, ROUND = { r: 1.05, high: 0.36 };

/** A block with soft edges. The outline is `square` for a step and round for a special space. */
const blockShape = (r: number, high: number, square: boolean) => {
  const s = new THREE.Shape(), b = square ? 0.085 : 0.1, w = r - b, c = square ? w * 0.46 : w;
  if (square) {
    s.moveTo(-w + c, -w).lineTo(w - c, -w);
    s.quadraticCurveTo(w, -w, w, -w + c).lineTo(w, w - c);
    s.quadraticCurveTo(w, w, w - c, w).lineTo(-w + c, w);
    s.quadraticCurveTo(-w, w, -w, w - c).lineTo(-w, -w + c);
    s.quadraticCurveTo(-w, -w, -w + c, -w);
  } else s.absarc(0, 0, w, 0, PI * 2, false);
  return new THREE.ExtrudeGeometry(s, { depth: high - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: square ? 4 : 24 }).rotateX(-PI / 2).translate(0, b - high, 0);
};

/** How many steps every space is from the start, so that the colours follow each other down both ways of a fork. */
const farOf = () => {
  const far: Record<number, number> = { 0: 0 }, queue = [0];
  for (const id of queue) for (const to of BOARD_GRAPH[id].next) if (far[to] === undefined) queue.push(((far[to] = far[id] + 1), to));
  return far;
};

export interface Lamp {
  ink: THREE.Color;
  /** From 0 to about 1. From two thirds on, the block is wholly that colour. */
  power: number;
}

export const addTiles = (scene: THREE.Scene, about: WorldFile) => {
  const ids = Object.keys(BOARD_GRAPH).map(Number), far = farOf(), marks = drawMarks();
  const t = { value: 0 }, at = new THREE.Object3D(), hue = new THREE.Color(), where = new Map<number, { set: number; i: number }>(), dip = new Map<number, number>();
  const make = (list: number[], round: boolean, set: number) => {
    const size = round ? ROUND : STEP, g = blockShape(size.r, size.high, !round), n = list.length, lit = new Float32Array(n * 3), glow = new Float32Array(n * 4), cell = new Float32Array(n), glowing = new THREE.InstancedBufferAttribute(glow, 4);
    g.setAttribute('lit', new THREE.InstancedBufferAttribute(lit, 3)).setAttribute('glow', glowing).setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 1));
    glowing.setUsage(THREE.DynamicDrawUsage);
    const o = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      uniforms: { t, clear: CLEAR, dusk: AIR, marks: { value: marks } },
      vertexShader: `attribute vec3 lit;attribute vec4 glow;attribute float cell;varying vec3 p,n,c,l,q;varying vec4 e;varying vec2 m;void main(){vec4 w=instanceMatrix*vec4(position,1.);q=position;p=w.xyz;n=mat3(instanceMatrix)*normal;c=instanceColor;l=lit;e=glow;
        m=(vec2(mod(cell,${MARKS.WIDE}.),${MARKS.HIGH - 1}.-floor(cell/${MARKS.WIDE}.))+clamp(vec2(-position.x,position.z)/1.18+.5,.01,.99))/vec2(${MARKS.WIDE}.,${MARKS.HIGH}.);gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `varying vec3 p,n,c,l,q;varying vec4 e;varying vec2 m;uniform float t;uniform sampler2D marks;${LIGHT}
        void main(){
          vec3 N=normalize(n),E=cameraPosition-p;float d=length(E);E/=d;
          float top=smoothstep(.75,.98,N.y),r=${round ? 'length(q.xz)/1.05' : 'pow(pow(abs(q.x/.8),4.)+pow(abs(q.z/.8),4.),.25)'};
          // A raised rim, a dish inside it, and the colour a little deeper in the dish.
          float rim=smoothstep(.70,.75,r)*smoothstep(.98,.93,r)*top,dish=smoothstep(.72,.66,r)*top;
          vec3 k=mix(c,e.rgb,min(1.,e.a*1.5)),base=mix(k,k*k*.75+k*.18,dish*${round ? '.72' : '.42'});base=mix(base,mix(k,vec3(1.),.55),rim*.75);
          N=normalize(N+vec3(q.x,0.,q.z)/max(r,.1)*(smoothstep(.62,.72,r)*smoothstep(.80,.72,r))*top*-.55);
          ${round ? `// The sign is raised too: it catches light on one edge and drops a small shadow at the other.
          float ink=texture2D(marks,m).a*top,under=texture2D(marks,m+vec2(-.0042,.0062)).a*top;
          base*=1.-.55*under*(1.-ink)*dish;base=mix(base,vec3(1.,.985,.95),ink);` : 'float ink=0.;'}
          vec3 light=mix(l*.62+vec3(.05,.05,.14),l,clamp(N.y*.6+.55,0.,1.));
          vec3 o=base*light;
          float f=.05+.95*pow(1.-max(dot(N,E),0.),5.);
          o+=shineOf(reflect(-E,N),.86)*(f*.9+.05)*clamp(l.g,0.25,1.);
          // Candy lets a little light through at its edges.
          o+=k*pow(1.-max(dot(N,E),0.),2.)*.28*l;
          o+=vec3(1.,.97,.9)*ink*.16;
          o+=e.rgb*e.a*(.16+.42*rim+.34*(1.-top)+ink*.3);
          gl_FragColor=vec4(air(o,d),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), n);
    o.frustumCulled = false;
    list.forEach((id, i) => {
      where.set(id, { set, i });
      o.setColorAt(i, hue.set(round ? HUE[kindOf(id)] : CANDY[far[id] % CANDY.length]));
      lit.set(about.lit[id] ?? [1, 1, 1], i * 3);
      cell[i] = Math.max(0, markOf(kindOf(id)));
    });
    scene.add(o);
    return { o, list, glow, glowing };
  };
  const sets = [make(ids.filter((id) => kindOf(id) === 'step'), false, 0), make(ids.filter((id) => kindOf(id) !== 'step'), true, 1)];
  const lay = (id: number, down: number) => {
    const { set, i } = where.get(id)!;
    at.position.set(...about.spots[id]);
    at.position.y -= down;
    at.rotation.set(-about.ways[id][1], about.ways[id][0], 0, 'YXZ');
    at.updateMatrix();
    sets[set].o.setMatrixAt(i, at.matrix);
    sets[set].o.instanceMatrix.needsUpdate = true;
  };
  ids.forEach((id) => lay(id, 0));

  // A big flat ring of invisible rounds, so that a finger does not have to be exact.
  const touch = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.15, 1.15, 0.5, 10), new THREE.MeshBasicMaterial({ visible: false }), ids.length);
  ids.forEach((id, i) => {
    at.position.set(...about.spots[id]);
    at.rotation.set(0, 0, 0);
    at.updateMatrix();
    touch.setMatrixAt(i, at.matrix);
  });
  touch.computeBoundingSphere();
  scene.add(touch);

  return {
    touch,
    idOf: (instance: number) => ids[instance],
    /** Somebody lands on it: it gives a little, and comes back. */
    press: (id: number) => void dip.set(id, 0),
    /** `lamps` are the blocks that are lit from inside, and how brightly. */
    beat: (time: number, dt: number, lamps: Map<number, Lamp>) => {
      t.value = time;
      dip.forEach((age, id) => {
        const now = age + dt;
        lay(id, now < 0.9 ? 0.2 * exp(-now * 7) * abs(Math.cos(now * 13)) : 0);
        if (now < 0.9) dip.set(id, now);
        else dip.delete(id);
      });
      sets.forEach(({ list, glow, glowing }) => {
        let changed = false;
        list.forEach((id, i) => {
          const lamp = lamps.get(id), q = i * 4, power = lamp?.power ?? 0;
          if (!power && !glow[q + 3]) return;
          // The colour stays while the light goes out.
          if (lamp) lamp.ink.toArray(glow, q);
          glow[q + 3] = power || (glow[q + 3] > 0.02 ? glow[q + 3] * exp(-dt * 7) : 0);
          changed = true;
        });
        if (changed) glowing.needsUpdate = true;
      });
    },
  };
};
