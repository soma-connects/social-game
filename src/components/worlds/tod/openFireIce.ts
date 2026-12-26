// Truth or Dare's world: half of it frozen, half of it burning, with a wheel of everybody's faces where they meet.
import * as THREE from 'three';
import { M, TAU, ball, block, cutout, group, hoop, lay, lettering, lit, melt, mesh, paint, shiny, turned } from '../../lobby/arcade/things';
import { makeCoin, scrap, type Friend } from '../../lobby/arcade/studio';
import { bits, openWorld, type World, type WorldOptions } from '../openWorld';

const { PI, sin, cos, min, max, abs, random, exp, floor } = Math;

/** How long the wheel turns, or the card takes to flip. The words wait for this. */
export const LANDING_MS = { wheel: 3600, card: 1300 };

/** What there is to see. The game sends a new one whenever the room changes. */
export interface Scene {
  friends: Friend[];
  mode: 'wheel' | 'card';
  /** `turning` lasts from the button until the wheel has stopped. */
  beat: 'waiting' | 'turning' | 'choosing' | 'prompt' | 'done' | 'forfeit';
  callerId: string;
  targetId: string;
  choice: 'truth' | 'dare' | null;
  /** The same on every screen, so everybody's wheel stops on the same spot. */
  luck: number;
}

export interface FireIce extends World {
  show: (scene: Scene) => void;
}

const R = 1.62, GROUND = -2.2;

/** Where fire takes over from ice. `lean` is -1 for a world of ice, 1 for a world of fire. */
const SIDE = `
float sideOf(vec3 v,float n){return smoothstep(-.42,.42,v.x*1.9+lean*1.75+(n-.5)*.5);}
vec3 cold(float h){return mix(mix(vec3(.40,.84,1.),vec3(.06,.26,.68),smoothstep(-.005,.055,h)),vec3(.012,.025,.17),smoothstep(.03,.21,h));}
vec3 hot(float h){return mix(mix(vec3(1.,.64,.28),vec3(.76,.13,.16),smoothstep(-.005,.055,h)),vec3(.13,.008,.10),smoothstep(.03,.21,h));}`;

/** A clump of crystals or rocks, standing on the ground and leaning away from its middle. */
const clump = (geometry: THREE.BufferGeometry, material: THREE.Material, places: number[][]) => {
  const o = new THREE.InstancedMesh(geometry, material, places.length), at = new THREE.Object3D(), ink = new THREE.Color();
  places.forEach(([x, z, tall, wide, tip = 0], i) => {
    lay(at, x, 0, z, 0, i * 1.9, 0);
    at.rotation.order = 'ZYX';
    at.rotation.z = tip;
    at.scale.set(wide, tall, wide);
    at.updateMatrix();
    o.setMatrixAt(i, at.matrix);
    o.setColorAt(i, ink.setScalar(0.72 + ((i * 7) % 5) * 0.09));
  });
  o.frustumCulled = false;
  return o;
};

/** Every flame in one piece. Each stands on its own spot and always faces you. */
const makeFlames = (sky: Record<string, THREE.IUniform>, grow: THREE.IUniform, places: number[][]) => {
  const base: number[] = [], uv: number[] = [], own: number[] = [], index: number[] = [];
  places.forEach(([x, y, z, wide, tall, extra], i) => {
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      base.push(x, y, z);
      uv.push(u, v);
      own.push(wide, tall, (i * 0.377) % 1, extra);
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((n) => n + i * 4));
  });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(base, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setAttribute('own', new THREE.Float32BufferAttribute(own, 4)).setIndex(index);
  const o = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { a: sky.a, b: sky.b, t: sky.t, grow },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 own;uniform vec2 grow;varying vec2 u;varying float s,k;void main(){u=uv;s=own.z;k=own.w>.5?grow.y:grow.x;vec4 p=modelViewMatrix*vec4(position,1.);p.x+=(uv.x-.5)*own.x*(.5+.5*k);p.y+=uv.y*own.y*k;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `uniform sampler2D a,b;uniform float t;varying vec2 u;varying float s,k;void main(){
      float n=texture2D(a,vec2(u.x*.20+s,u.y*.26-t*.30+s*5.)).r,m=texture2D(b,vec2(u.x*.62-s,u.y*.55-t*.56)).r;
      float x=(u.x-.5)*2.+(n-.40)*1.0*u.y+(m-.35)*.55*(.3+u.y);
      float wide=.82*pow(max(0.,1.-u.y),.62)*smoothstep(-.08,.16,u.y)+.02;
      float f=clamp(1.-abs(x)/wide,0.,1.);
      f*=smoothstep(1.,.45,u.y+m*.45);f*=.72+.5*m;
      vec3 c=mix(vec3(.62,.03,.08),vec3(1.,.30,.04),smoothstep(.06,.42,f));
      c=mix(c,vec3(1.,.74,.26),smoothstep(.40,.95,f-u.y*.42));
      gl_FragColor=vec4(c,1.)*smoothstep(.0,.36,f)*.92*min(1.,k*1.4);}`,
  }));
  o.frustumCulled = false;
  o.renderOrder = 5;
  return o;
};

const makeWheel = (friends: Friend[], redraw: () => void) => {
  const n = max(2, friends.length), slice = TAU / n, turn = group(), coins = friends.map((f) => makeCoin(f, redraw));
  const face = paint(1024, 1024, (c) => {
    c.translate(512, 512);
    for (let i = 0; i < n; i += 1) {
      const from = -PI / 2 + (i - 0.5) * slice, ink = new THREE.Color(friends[i % friends.length].color);
      const g = c.createRadialGradient(0, 0, 90, 0, 0, 512);
      g.addColorStop(0, ink.clone().lerp(new THREE.Color('#20041f'), 0.78).getStyle());
      g.addColorStop(0.62, ink.clone().lerp(new THREE.Color('#3a0838'), 0.42).getStyle());
      g.addColorStop(1, ink.clone().lerp(new THREE.Color('#ffffff'), 0.12).getStyle());
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 512, from, from + slice);
      c.closePath();
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = '#ffe9c4';
      c.lineWidth = 7;
      c.stroke();
    }
  });
  const disc = mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshPhysicalMaterial({ map: face, metalness: 0.1, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.1, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 0.34 }), 0, 0, 0.07);
  turn.add(disc);
  // Smaller coins when the wheel is crowded, so no two faces touch.
  const at = R * 0.7, scale = min(1.95, (at * 2 * sin(slice / 2)) / 0.44);
  coins.forEach(({ coin }, i) => {
    coin.scale.setScalar(scale);
    coin.position.set(sin(i * slice) * at, cos(i * slice) * at + 0.03, 0.14);
    // In front of the rim, which would cut the lowest names in half.
    coin.children[3].position.z = 0.16;
    turn.add(coin);
  });
  // Pegs between the slices: the pointer clicks over them.
  const pegs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.052, 14, 10), M.gold, n), spot = new THREE.Object3D();
  for (let i = 0; i < n; i += 1) {
    lay(spot, sin((i + 0.5) * slice) * (R - 0.02), cos((i + 0.5) * slice) * (R - 0.02), 0.13);
    spot.updateMatrix();
    pegs.setMatrixAt(i, spot.matrix);
  }
  turn.add(pegs);
  return { turn, coins, slice, n };
};

/** The wheel's frame: a gold ring of bulbs, a hub, the pointer and its stand. */
const makeFrame = () => {
  const ring = mesh(new THREE.TorusGeometry(R + 0.14, 0.13, 18, 96), M.gold), back = mesh(new THREE.CylinderGeometry(R + 0.1, R + 0.1, 0.1, 72), shiny('#2a0628', 0.3, 0.3), 0, 0, -0.02);
  back.rotation.x = PI / 2;
  const leg = (side: number) => lay(block(0.24, 2.9, 0.2, 0.08, shiny('#6d1150', 0.35, 0.24)), side * 0.74, -1.2, -0.34, 0, 0, side * 0.36);
  const foot = lay(block(3, 0.26, 1.1, 0.1, shiny('#3a0a35', 0.3, 0.26)), 0, GROUND + 0.13, -0.2);
  const still = melt(group(ring, back, leg(-1), leg(1), foot, lay(hoop(0.4, 0.05, M.gold), 0, 0, 0.12, 0), lay(ball(0.33, M.pearl), 0, 0, 0.1)));
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 12, 10), new THREE.MeshBasicMaterial({ toneMapped: false }), 32), at = new THREE.Object3D();
  for (let i = 0; i < 32; i += 1) {
    lay(at, sin((i / 32) * TAU) * (R + 0.14), cos((i / 32) * TAU) * (R + 0.14), 0.135);
    at.updateMatrix();
    bulbs.setMatrixAt(i, at.matrix);
    bulbs.setColorAt(i, new THREE.Color('#ffffff'));
  }
  const pointer = group(cutout([[-0.2, 0.2], [0, 0.32], [0.2, 0.2], [0, -0.34]], 0.1, shiny('#ffffff', 0, 0.2, { emissive: '#ff8fc4', emissiveIntensity: 0.25 }), 0.035), ball(0.08, shiny('#ff5fa8', 0, 0.2), 0, 0.1, 0.1));
  pointer.position.set(0, R + 0.34, 0.26);
  return { still, bulbs, pointer };
};

const makeCard = () => {
  const back = paint(512, 720, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#2f9bff');
    g.addColorStop(0.5, '#b32a86');
    g.addColorStop(1, '#ff6a2c');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ffffff2e';
    c.lineWidth = 10;
    for (let i = -8; i < 16; i += 1) {
      c.beginPath();
      c.moveTo(i * 66, 0);
      c.lineTo(i * 66 + h, h);
      c.moveTo(i * 66 + h, 0);
      c.lineTo(i * 66, h);
      c.stroke();
    }
    c.strokeStyle = '#ffffffd9';
    c.lineWidth = 12;
    c.strokeRect(30, 30, w - 60, h - 60);
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(w / 2, h / 2, 128, 0, TAU);
    c.fill();
    c.fillStyle = '#7c145f';
    c.font = `800 190px ${lettering.family}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('?', w / 2, h / 2 + 10);
  });
  const front = paint(512, 720, (c, w, h) => {
    c.fillStyle = '#fff3e4';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ff9bcb';
    c.lineWidth = 12;
    c.strokeRect(30, 30, w - 60, h - 60);
  });
  const all = group(block(2.02, 2.84, 0.07, 0.16, shiny('#fff6ea', 0, 0.3), 0.03));
  const side = (map: THREE.Texture, z: number) => {
    const o = mesh(new THREE.PlaneGeometry(1.9, 2.7), new THREE.MeshPhysicalMaterial({ map, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.3 }), 0, 0, z);
    if (z < 0) o.rotation.y = PI;
    return o;
  };
  all.add(side(back, 0.04), side(front, -0.04));
  return all;
};

export const openFireIce = (host: HTMLElement, options: WorldOptions & { onTap: () => void; onClick: () => void }, signal: AbortSignal): Promise<FireIce | null> => {
  let now: Scene | null = null, apply: (next: Scene) => void = () => {};
  const lean = { value: 0 }, gloom = { value: 0 };
  return openWorld(
    host,
    options,
    signal,
    {
      stars: 900,
      declare: `uniform float lean,gloom;${SIDE}`,
      sky: { lean, gloom },
      body: `float h=v.y;vec3 m=mist(.003),n=haze(.002);float w=sideOf(v,m.r);
        c=mix(cold(h),hot(h),w);
        c+=vec3(.08,.80,.78)*n*(1.-w)*.62*smoothstep(.03,.11,h)*smoothstep(.6,.2,h);
        c+=vec3(1.,.26,.10)*m*w*.55*smoothstep(.0,.07,h)*smoothstep(.6,.2,h);
        float seam=exp(-abs(v.x*1.9+lean*1.75)*7.);
        c+=vec3(.95,.40,1.)*seam*(.20+n*.5)*smoothstep(.45,.0,h);
        c*=1.-gloom*.62;`,
    },
    async ({ scene, cam, calm, sky, stopped }) => {
      const still = calm ? 0 : 1;
      const cool = new THREE.PointLight('#5cc8ff', 60, 0, 1.6), warm = new THREE.PointLight('#ff7a2c', 60, 0, 1.6), key = new THREE.DirectionalLight('#fff1e6', 1.3);
      cool.position.set(-4.4, 1.4, 2.6);
      warm.position.set(4.4, 1.2, 2.6);
      key.position.set(0.6, 4, 6);
      scene.add(cool, warm, key);

      // ---- The ground ----
      const land = new THREE.Mesh(new THREE.PlaneGeometry(170, 170), new THREE.ShaderMaterial({
        uniforms: { a: sky.a, b: sky.b, t: sky.t, lean, gloom },
        vertexShader: 'varying vec3 w,d;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;d=p.xyz-cameraPosition;gl_Position=projectionMatrix*viewMatrix*p;}',
        fragmentShader: `uniform sampler2D a,b;uniform float t,lean,gloom;varying vec3 w,d;${SIDE}
          vec2 spot(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5);}
          // How far this place is from the nearest edge between two plates.
          float plates(vec2 p){vec2 i=floor(p),f=fract(p);float x=9.,y=9.;for(int j=-1;j<2;j++)for(int k=-1;k<2;k++){vec2 g=vec2(float(k),float(j)),r=g+spot(i+g)*.86-f;float d=dot(r,r);if(d<x){y=x;x=d;}else if(d<y)y=d;}return sqrt(y)-sqrt(x);}
          void main(){
          float n=texture2D(a,w.xz*.05).r,m=texture2D(b,w.xz*.21).r,far=length(w.xz),e=plates(w.xz*.95+m*.22);
          float k=smoothstep(-.5,.5,w.x*.62+lean*9.+(n-.5)*1.3);
          float crack=smoothstep(.13,.02,e),warmth=smoothstep(.42,.0,e);
          vec3 ice=mix(vec3(.05,.24,.60),vec3(.38,.78,.98),n*.55+m*.35);ice+=vec3(.20,.42,.50)*warmth*.45;ice=mix(ice,vec3(.88,1.,1.),crack*.75);
          float heat=.85+.25*sin(t*1.3+w.x*1.7+w.z);vec3 lava=mix(vec3(.08,.02,.06),vec3(.24,.05,.08),m);lava+=vec3(.85,.12,.03)*warmth*warmth*heat+vec3(.7,.5,.12)*crack*heat;
          vec3 c=mix(ice,lava,k);
          c+=vec3(1.,.5,.95)*exp(-abs(w.x*.62+lean*9.+(n-.5)*1.3)*3.4)*.55;
          vec3 v=normalize(d);
          c=mix(c,mix(cold(0.),hot(0.),sideOf(v,.5)),smoothstep(7.,30.,far));
          gl_FragColor=vec4(c*(1.-gloom*.62),1.);}`,
      }));
      land.rotation.x = -PI / 2;
      land.position.y = GROUND;
      scene.add(land);

      // ---- Crystals on one side, rocks and flames on the other, and a second set for when one side wins ----
      // Cut from facets, so each one is worked out from the shape itself rather than from smoothed corners.
      const cut = (body: string) =>
        new THREE.ShaderMaterial({
          uniforms: { a: sky.a, b: sky.b, t: sky.t, gloom },
          vertexShader: 'varying vec3 w,o;varying float s;void main(){o=position;vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);s=fract(instanceMatrix[3].x*3.7+instanceMatrix[3].z*1.3);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
          fragmentShader: `uniform sampler2D a,b;uniform float t,gloom;varying vec3 w,o;varying float s;void main(){vec3 n=normalize(cross(dFdx(w),dFdy(w))),e=normalize(cameraPosition-w),c;float rim=pow(1.-abs(dot(n,e)),2.2);${body}gl_FragColor=vec4(c*(1.-gloom*.5),1.);}`,
        });
      const ice = cut(`float up=clamp(o.y/1.05,0.,1.),key=max(0.,dot(n,normalize(vec3(-.45,.75,.6)))),in1=texture2D(a,vec2(w.x*.23+s,w.y*.16+n.x*.4)).r;
        c=mix(vec3(.04,.20,.62),vec3(.24,.70,.98),up*.75+in1*.25);c=mix(c,vec3(.80,.97,1.),key*key*.72);
        c+=vec3(.95,.45,1.)*max(0.,dot(n,normalize(vec3(.9,.1,.3))))*.24;c+=vec3(.45,.90,1.)*rim*.7;
        c+=vec3(.8,1.,1.)*smoothstep(.86,1.,sin(w.y*1.3+w.x*.7-t*.9+s*6.))*key*.5;`);
      const rock = cut(`float key=max(0.,dot(n,normalize(vec3(.4,.8,.5)))),m=texture2D(b,vec2(w.x+w.z*.6,w.y*1.2)*.16+s).r,vein=smoothstep(.13,.0,abs(m-.36));
        c=mix(vec3(.10,.03,.07),vec3(.40,.13,.14),key);c+=vec3(1.,.40,.08)*vein*(.75+.25*sin(t*1.6+s*9.));c+=vec3(1.,.35,.12)*rim*.45;c+=vec3(.60,.10,.03)*smoothstep(.5,.0,w.y+2.2);`);
      const crystal = turned([[0, -0.1], [0.3, 0], [0.36, 0.72], [0.0, 1.05]], 6), stone = new THREE.DodecahedronGeometry(0.5, 0);
      const row = [[-2.35, 0.9, 1.5, 0.95, 0.16], [-1.95, 1.5, 0.75, 0.7, 0.3], [-2.9, 0.1, 2.5, 1.15, 0.1], [-2.35, -1.3, 3.4, 1.1, 0.12], [-3.3, -1.7, 4.4, 1.5, 0.16], [-1.6, -2.4, 3.6, 0.9, 0.05], [-4.2, -0.4, 3, 1.4, 0.3], [-4.9, -2.6, 5.2, 1.9, 0.2], [-3.4, 1.3, 1.3, 0.9, 0.35], [-6.2, -1.2, 3.8, 1.9, 0.3], [-6.6, -4.4, 6, 2.4, 0.16], [-2.9, -4.6, 5, 1.6, 0.06]];
      const over = (list: number[][]) => list.map(([x, z, tall, wide, tip]) => [-x, z, tall, wide, -tip]);
      const icy = [clump(crystal, ice, row), clump(crystal, ice, over(row))];
      const stones = [[2.2, 1.1, 0.7, 0.9], [2.8, 0.3, 1.1, 1.2], [2.5, -1.4, 1.3, 1.5], [3.7, -0.9, 1.8, 1.7], [1.8, -2.6, 1, 1.2], [4.8, -2.4, 2.4, 2.4], [3.6, 1.2, 0.8, 1.2], [6.3, -1.4, 2, 2.4], [6.8, -4.6, 3, 3.2], [3.2, -4.8, 2, 2.2]];
      const rocky = [clump(stone, rock, stones), clump(stone, rock, stones.map(([x, ...rest]) => [-x, ...rest]))];
      [...icy, ...rocky].forEach((o) => {
        o.position.y = GROUND;
        scene.add(o);
      });
      const fires = [[2.35, 0.1, 0.8, 1.2, 1.7], [2.9, 0.4, -0.1, 1.7, 3], [2.4, 0.4, -1.5, 1.8, 4], [3.5, 0.5, -1.2, 2.3, 4.8], [1.75, 0.2, -2.7, 1.6, 3.8], [4.4, 0.6, -0.6, 2.2, 3.8], [5, 0.8, -2.7, 3, 6], [3.4, 0.2, 1.1, 1.4, 1.6], [6.4, 0.7, -1.5, 2.8, 4.6], [7, 1, -4.8, 4, 7], [3.2, 0.6, -5, 2.8, 5.6]];
      const grow = { value: new THREE.Vector2(1, 0) };
      scene.add(makeFlames(sky, grow, [...fires.map(([x, y, z, w, h]) => [x, GROUND + y - 0.2, z, w, h, 0]), ...fires.map(([x, y, z, w, h]) => [-x, GROUND + y - 0.2, z, w, h, 1])]));
      if (await stopped()) return null;

      // ---- Snow falling on one side, embers rising on the other ----
      const N = 170, spots = Float32Array.from({ length: N * 3 }, (_, i) => (i % 3 === 0 ? (random() - 0.5) * 13 : i % 3 === 1 ? random() * 7 : random() * 7.5 - 4.5)), tall = { value: 800 };
      const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(spots, 3)), new THREE.ShaderMaterial({
        uniforms: { t: sky.t, lean, tall },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `uniform float t,lean,tall;varying float k;varying float s;void main(){s=fract(position.x*7.3);k=step(0.,position.x*.5+lean*5.);float y=mod(position.y+(k>.5?t*(.5+s*.8):-t*(.18+s*.25)),7.);vec4 p=modelViewMatrix*vec4(position.x+sin(t*(.5+s)+position.z*3.)*.25,y${GROUND.toFixed(1)},position.z,1.);gl_PointSize=tall*(.030+.030*s)/-p.z;s=smoothstep(0.,.8,y)*smoothstep(7.,5.,y)*(.6+.4*sin(t*(2.+s*5.)+s*40.));gl_Position=projectionMatrix*p;}`,
        fragmentShader: `varying float k;varying float s;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(mix(vec3(.82,.95,1.),vec3(1.,.52,.12),k),1.)*smoothstep(1.,.15,r)*s*.9;}`,
      }));
      dust.frustumCulled = false;
      dust.renderOrder = 6;
      scene.add(dust);

      // ---- The wheel, the card, and the one who was picked ----
      const frame = makeFrame(), card = makeCard(), spinner = group(frame.still, frame.bulbs, frame.pointer), cardStand = group(card);
      scene.add(spinner, cardStand);
      let wheel: ReturnType<typeof makeWheel> | null = null, made = '', cardFace: THREE.Object3D | null = null;
      const hero = group();
      const spikes = new THREE.InstancedMesh(turned([[0, 0], [0.1, 0.03], [0.11, 0.24], [0, 0.44]], 6), ice, 16), blaze = { value: 0 }, half = { value: 0 };
      const aura = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 3.7), new THREE.ShaderMaterial({
        uniforms: { a: sky.a, b: sky.b, t: sky.t, k: blaze, half_: half },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `uniform sampler2D a,b;uniform float t,k,half_;varying vec2 u;void main(){
          float r=length(u),g=atan(u.x,u.y)/6.2832;
          float n=texture2D(a,vec2(g*2.,r*.30-t*.26)).r,m=texture2D(b,vec2(g*5.+.5,r*.55-t*.42)).r;
          float edge=.47+(.10+n*.34+m*.24)*(1.+u.y*.55),f=smoothstep(edge,.38,r)*smoothstep(.30,.36,r)*smoothstep(1.,.82,r);
          vec3 c=mix(vec3(.75,.05,.08),vec3(1.,.36,.05),smoothstep(.05,.45,f));c=mix(c,vec3(1.,.84,.40),smoothstep(.5,1.,f));
          gl_FragColor=vec4(c,1.)*smoothstep(.0,.4,f)*k*mix(1.,smoothstep(-.04,.10,u.x),half_);}`,
      }));
      aura.position.z = -0.12;
      aura.renderOrder = 5;
      hero.add(spikes, aura);
      hero.visible = false;
      scene.add(hero);
      let person: ReturnType<typeof makeCoin> | null = null, personId = '';
      const cloudInk = paint(512, 288, (c) => {
        for (const [x, y, r] of [[120, 190, 78], [205, 128, 96], [310, 112, 102], [398, 184, 84], [258, 196, 88]]) {
          const g = c.createRadialGradient(x - r * 0.3, y - r * 0.5, r * 0.1, x, y, r);
          g.addColorStop(0, '#eef3ff');
          g.addColorStop(0.6, '#a9b5d2');
          g.addColorStop(1, '#6f7a9c');
          c.fillStyle = g;
          c.beginPath();
          c.arc(x, y, r, 0, TAU);
          c.fill();
        }
      });
      const grey = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudInk, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
      grey.scale.set(2.05, 1.15, 1);
      grey.renderOrder = 7;
      hero.add(grey);
      const paper = bits(scene, 150, 0.12, false), sparks = bits(scene, 90, 0.22), rain = bits(scene, 36, 0.09);

      // ---- What is going on ----
      let began = 0, from = 0, to = 0, notch = 0, party = 0, drip = 0, flick = 0, turnedOnce = false;
      const setPerson = (id: string) => {
        if (id === personId) return;
        if (person) {
          person.coin.removeFromParent();
          scrap(person.coin);
        }
        const friend = now?.friends.find((f) => f.id === id);
        person = friend ? makeCoin({ ...friend, away: false }, () => {}) : null;
        personId = person ? id : '';
        if (!person) return;
        person.coin.scale.setScalar(4.3);
        // The words below say the name in full.
        const tag = person.coin.children[3];
        tag.scale.multiplyScalar(0.62);
        tag.position.y = -0.25;
        tag.renderOrder = 8;
        (tag as THREE.Sprite).material.depthTest = false;
        hero.add(person.coin);
      };
      /** The turn that puts this player under the pointer, a little off the middle so it looks like luck. */
      const restOf = (id: string, luck: number) => {
        const i = now!.friends.findIndex((f) => f.id === id);
        return i < 0 || !wheel ? 0 : (i + (luck - 0.5) * 0.62) * wheel.slice;
      };
      const build = (next: Scene) => {
        const sign = next.friends.map((f) => [f.id, f.name, f.color, f.face, f.away].join()).join('|');
        if (sign === made) return;
        const turn = wheel?.turn.rotation.z ?? 0;
        if (wheel) {
          wheel.turn.removeFromParent();
          scrap(wheel.turn);
        }
        made = sign;
        wheel = makeWheel(next.friends, () => {});
        wheel.turn.rotation.z = turn;
        spinner.add(wheel.turn);
      };
      apply = (next) => {
        const was = now;
        now = next;
        build(next);
        const id = next.mode === 'card' ? next.callerId : next.targetId;
        if (next.mode === 'card' && cardFace?.userData.id !== next.callerId) {
          cardFace?.removeFromParent();
          if (cardFace) scrap(cardFace);
          const friend = next.friends.find((f) => f.id === next.callerId);
          cardFace = friend ? makeCoin(friend, () => {}).coin : null;
          if (cardFace) {
            cardFace.userData.id = next.callerId;
            lay(cardFace, 0, 0.12, -0.09, 0, PI, 0, 4.4);
            card.add(cardFace);
          }
        }
        if (next.beat === 'turning' && was?.beat !== 'turning') {
          began = performance.now();
          from = wheel!.turn.rotation.z % TAU;
          // Several times round, always the same way, ending on whoever was picked.
          to = restOf(id, next.luck);
          while (to < from + TAU * (calm ? 0.6 : 5)) to += TAU;
          notch = floor(from / wheel!.slice);
          turnedOnce = true;
        }
        if (next.beat === 'waiting') turnedOnce = false;
        const on = next.beat !== 'waiting' && next.beat !== 'turning';
        if (on) setPerson(id);
        if (on && (!was || was.beat === 'waiting' || was.beat === 'turning')) {
          if (wheel && !turnedOnce) wheel.turn.rotation.z = restOf(id, next.luck);
          if (was) sparks.fire(new THREE.Vector3(0, next.mode === 'wheel' ? R * 0.7 : 0.2, 0.7), ['#ffffff', '#ff9bcb', '#ffd27a', '#8fe3ff'], 3.4);
        }
        if (was && was.choice !== next.choice && next.choice) sparks.fire(new THREE.Vector3(0, 0.2, 1.5), next.choice === 'truth' ? ['#ffffff', '#8fe3ff', '#4db4ff'] : ['#fff0b8', '#ff9a3c', '#ff4d2c'], 4.4);
        if (next.beat === 'done' && was?.beat !== 'done') party = was ? 3 : 0;
      };

      const ink = new THREE.Color(), focus = new THREE.Vector3(), eye = new THREE.Vector3(), spike = new THREE.Object3D();
      let settled = false, gone = 0, away = 0, flip = 0, shown = 0, frost = 0, tallest = 4.3, widest = 4.15;
      return {
        tap: (hit) => {
          if (now?.beat === 'waiting' && hit([spinner, cardStand])) options.onTap();
        },
        beat: (t, dt, view) => {
          if (!now || !wheel) return;
          const ms = performance.now(), { beat, choice, mode } = now;
          const ease = (x: number, y: number, k: number) => (settled ? x + (y - x) * (1 - exp(-dt * k)) : y);
          const on = beat !== 'waiting' && beat !== 'turning', side = on && beat !== 'choosing' ? (choice === 'truth' ? -1 : choice === 'dare' ? 1 : 0) : 0;
          tall.value = view.height * min(window.devicePixelRatio || 1, 2);

          // The whole world freezes or burns.
          lean.value = ease(lean.value, side, 2.4);
          gloom.value = ease(gloom.value, beat === 'forfeit' ? 1 : 0, 2.2);
          const l = lean.value, breath = 0.06 * sin(t * 2.1) * still;
          // While they make up their mind, the two sides pull at them in turn.
          const pull = beat === 'choosing' ? sin(t * 1.9) * 0.16 * still : 0;
          icy[0].scale.y = max(0.001, 1 - max(0, l) * 1.05 + max(0, -l) * 0.22 - pull);
          icy[1].scale.y = max(0.001, max(0, -l) * 1.1);
          rocky[0].scale.y = max(0.001, 1 - max(0, -l) * 1.05);
          rocky[1].scale.y = max(0.001, max(0, l));
          [icy[1], icy[0], rocky[0], rocky[1]].forEach((o) => (o.visible = o.scale.y > 0.02));
          const damp = 1 - gloom.value * 0.55;
          grow.value.set(max(0, 1 - max(0, -l) * 1.05 + max(0, l) * 0.25 + breath + pull) * damp, max(0, l) * (1 + breath) * damp);
          cool.intensity = (60 - 60 * max(0, l) + 50 * max(0, -l)) * damp;
          warm.intensity = (60 - 60 * max(0, -l) + 50 * max(0, l) + 9 * sin(t * 9) * still) * damp;

          // ---- The wheel ----
          spinner.visible = mode === 'wheel' && gone < 0.98;
          cardStand.visible = mode === 'card' && gone < 0.98;
          const { turn, slice, coins } = wheel;
          if (beat === 'turning' && mode === 'wheel') {
            const k = min(1, (ms - began) / (LANDING_MS.wheel - 250)), out = 1 - (1 - k) ** 3.2;
            turn.rotation.z = from + (to - from) * out;
          } else if (beat === 'waiting') turn.rotation.z += (sin(t * 0.9) * 0.05 + 0.1) * dt * still;
          else if (turnedOnce) turn.rotation.z = to;
          coins.forEach(({ coin }) => (coin.rotation.z = -turn.rotation.z));
          const passed = floor(turn.rotation.z / slice + 0.5);
          if (passed !== notch) {
            notch = passed;
            flick = 1;
            if (beat === 'turning') options.onClick();
          }
          flick = max(0, flick - dt * 9);
          frame.pointer.rotation.z = -flick * 0.42;
          const chase = beat === 'turning' ? 15 : 3.2;
          for (let i = 0; i < 32; i += 1) {
            const lamp = on ? 0.65 + 0.35 * sin(t * 7 + i * PI) : max(0, cos((i / 32) * TAU * 4 - t * chase)) ** 2;
            frame.bulbs.setColorAt(i, ink.set(i % 2 ? '#ffd9a0' : '#ff9bcb').multiplyScalar(0.34 + lamp * 1.15));
          }
          frame.bulbs.instanceColor!.needsUpdate = true;
          // Once somebody is picked the wheel has done its job, and lifts away behind them.
          away = ease(away, on ? 1 : 0, 4);
          gone = ease(gone, on ? 1 : 0, 2.2);
          for (const o of [spinner, cardStand]) {
            o.position.set(0, away * 0.35 + gone * 7, -away * 2.6 - gone * 2);
            o.rotation.y = still * sin(t * 0.55) * 0.05;
          }

          // ---- The card ----
          if (mode === 'card') {
            const up = beat === 'turning' ? min(1, (ms - began) / (LANDING_MS.card - 200)) : on ? 1 : 0;
            flip = beat === 'turning' ? up * up * (3 - 2 * up) : up;
            card.rotation.set(sin(t * 1.1) * 0.05 * still, flip * PI + sin(t * 0.8) * 0.16 * still * (1 - flip), 0);
            card.position.set(0, sin(t * 1.4) * 0.07 * still + sin(flip * PI) * 0.35, sin(flip * PI) * 0.9);
          }

          // ---- Whoever was picked ----
          shown = ease(shown, on ? 1 : 0, 5.5);
          hero.visible = !!person && shown > 0.03;
          if (person) {
            const start = mode === 'wheel' ? R * 0.7 : 0.12, bob = sin(t * 1.7) * 0.05 * still * (1 - gloom.value);
            hero.position.set(0, start * (1 - shown) + bob - gloom.value * 0.14 + abs(sin(t * 4.4)) * 0.055 * max(0, party) * still, 0.2 + shown * 1.3);
            hero.scale.setScalar(0.42 + shown * 0.58);
            person.coin.rotation.z = gloom.value * 0.2;
            person.coin.children[3].visible = view.height > 420;
            const torn = beat === 'choosing' ? 1 : 0;
            frost = ease(frost, side < 0 ? 1 : torn, 4.5);
            half.value = ease(half.value, torn, 4.5);
            for (let i = 0; i < 16; i += 1) {
              const a = (i / 16) * TAU + 0.12, under = cos(a) < -0.8 ? 0 : 1, here = frost * under * (sin(a) > 0 ? 1 - half.value : 1), size = here * (0.8 + ((i * 5) % 7) * 0.12);
              lay(spike, sin(a) * 0.8, cos(a) * 0.8 - 0.02, -0.06 - (i % 2) * 0.05, 0, 0, -a, 1);
              spike.scale.set(max(0.001, here), max(0.001, size), max(0.001, here));
              spike.updateMatrix();
              spikes.setMatrixAt(i, spike.matrix);
            }
            spikes.instanceMatrix.needsUpdate = true;
            spikes.visible = frost > 0.02;
            blaze.value = ease(blaze.value, side > 0 ? 1 - gloom.value * 0.75 : torn, 4);
            aura.visible = blaze.value > 0.02;
            grey.material.opacity = min(1, gloom.value * 1.3);
            grey.position.set(sin(t * 0.8) * 0.06 * still, 1.12 + (1 - gloom.value) * 0.5, 0.3);
          }
          if (party > 0) {
            const before = party;
            party -= dt;
            if (floor(before / 1.45) !== floor(party / 1.45) || before === 3) paper.fire(new THREE.Vector3((random() - 0.5) * 1.6, 0.6, 1.6), ['#ff9bcb', '#ffd23f', '#5ce1ff', '#7dff9b', '#ffffff'], 3.2, { up: 1.8, fall: 1.5, life: 1.9 });
          }
          drip -= dt;
          if (beat === 'forfeit' && drip < 0 && still) {
            drip = 0.75;
            rain.fire(new THREE.Vector3((random() - 0.5) * 1.1, 1.05, 1.9), ['#a9d8ff', '#dff1ff'], 0.55, { fall: 3.4, life: 1 });
          }
          paper.beat(dt);
          sparks.beat(dt);
          rain.beat(dt);

          // ---- Where to look from ----
          const near = on ? 1 : 0;
          focus.set(0, ease(focus.y, near ? 0.12 : -0.02, 4), ease(focus.z, near * 1.3, 4));
          tallest = ease(tallest, near ? (beat === 'choosing' ? 3 : 2.7) : 4.45, 4);
          widest = ease(widest, near ? 3.1 : 4.2, 4);
          eye.set(sin(t * 0.21) * 0.035 * still, 0.055, 1);
          view.frame(focus, eye, tallest, widest);
          settled = true;
        },
      };
    }
  ).then((world) => (world ? { ...world, show: (next: Scene) => apply(next) } : null));
};
