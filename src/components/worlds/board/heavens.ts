// What hangs in the sky round the board: planets with air and rings, a belt of rocks, a comet, and shooting stars.
import * as THREE from 'three';
import type { Art } from './world';

const { PI, sin, cos, random, sqrt } = Math;
const SUN = new THREE.Vector3(-0.4634, 0.797, 0.3893);
const sun = `const vec3 S=vec3(${SUN.toArray().map((v) => v.toFixed(4)).join()});`;

interface Globe {
  /** Which of the six painted maps: gold, violet, ocean, moon, ember, ice. */
  map: number;
  at: [number, number, number];
  r: number;
  air: string;
  lean?: number;
  spin?: number;
  rings?: [string, string];
  /** Shines by itself on its night side. */
  lamp?: number;
}

/** Far enough away to hang still, close enough to slide a little behind the board when the camera travels. */
const GLOBES: Globe[] = [
  // Ahead of the start, and again on the last stretch through the forest and over the moon.
  { map: 0, at: [104, 13.5, 27], r: 9.6, air: '#ffc98a', lean: 0.42, spin: 0.03, rings: ['#ffe9bd', '#b9763f'] },
  { map: 3, at: [84, 20, 8], r: 1.9, air: '#b9a8ff', spin: 0.01 },
  // Beside the galaxy, seen from the ice and the lava.
  { map: 1, at: [-30, 15, -108], r: 8.6, air: '#d08aff', lean: -0.3, spin: 0.02 },
  { map: 4, at: [58, 13.5, -86], r: 7, air: '#ff8a4a', lean: 0.2, spin: 0.015, lamp: 1.5 },
  // Ahead of the space station.
  { map: 2, at: [-108, 11.5, -27], r: 11.5, air: '#7fd0ff', lean: 0.35, spin: 0.018 },
  { map: 3, at: [-88, 19, -4], r: 2.3, air: '#b9a8ff', spin: 0.01 },
  // On the way down from the gold, and round the finish.
  { map: 5, at: [-74, 12, 66], r: 8, air: '#a8f0ff', lean: 0.5, spin: 0.02, rings: ['#dff8ff', '#6fb8e8'] },
  { map: 5, at: [88, 17, -40], r: 5, air: '#a8f0ff', lean: -0.7, spin: 0.02 },
];

const addGlobes = (scene: THREE.Scene, art: Art) => {
  const ball = new THREE.SphereGeometry(1, 48, 32), all: { o: THREE.Object3D; spin: number }[] = [];
  for (const g of GLOBES) {
    const group = new THREE.Group(), air = new THREE.Color(g.air), middle = new THREE.Vector3(...g.at), day = { value: SUN.clone().multiplyScalar(0.8).addScaledVector(middle.clone().normalize(), -0.95).normalize() };
    group.position.copy(middle);
    group.scale.setScalar(g.r);
    group.rotation.set(0.25, 0, g.lean ?? 0);
    const globe = new THREE.Mesh(ball, new THREE.ShaderMaterial({
      uniforms: { S: day, map: { value: art.planets }, cell: { value: new THREE.Vector2((g.map % 2) / 2, (Math.floor(g.map / 2) + 1) / 3) }, air: { value: air }, lamp: { value: g.lamp ?? 0 } },
      vertexShader: 'varying vec3 n,p;varying vec2 u;void main(){u=uv;n=mat3(modelMatrix)*normal;vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec3 n,p;varying vec2 u;uniform sampler2D map;uniform vec2 cell;uniform vec3 air,S;uniform float lamp;
        void main(){vec3 N=normalize(n),E=normalize(cameraPosition-p);float d=dot(N,S),day=smoothstep(-.10,.60,d),rim=1.-max(dot(N,E),0.);
          vec3 t=pow(textureLod(map,cell+vec2(.002,-.003)+u*vec2(.496,-.3273),0.).rgb,vec3(2.2));
          vec3 o=t*(vec3(1.18,1.08,.98)*day+vec3(.030,.030,.095));
          // The line between day and night is warm, as in pictures from orbit.
          o+=t*vec3(.55,.18,.10)*smoothstep(.30,.0,abs(d-.06))*.5;
          o+=t*lamp*(1.-day)*smoothstep(.25,.8,t.r);
          o=mix(o,air*(day*1.05+.05),pow(rim,2.6)*.72);
          gl_FragColor=vec4(o,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    const shell = new THREE.Mesh(ball, new THREE.ShaderMaterial({
      uniforms: { S: day, air: { value: air } }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 n,p;void main(){n=mat3(modelMatrix)*normal;vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec3 n,p;uniform vec3 air,S;void main(){vec3 N=normalize(n),E=normalize(cameraPosition-p);float v=max(-dot(N,E),0.);gl_FragColor=vec4(air*pow(smoothstep(0.,.52,v),2.4)*(.10+.62*smoothstep(-.25,.7,dot(N,S))),1.);}`,
    }));
    shell.scale.setScalar(1.17);
    shell.renderOrder = 3;
    group.add(globe, shell);
    if (g.rings) {
      const rings = new THREE.Mesh(new THREE.RingGeometry(1.34, 2.32, 110, 1).rotateX(-PI / 2), new THREE.ShaderMaterial({
        uniforms: { a: { value: new THREE.Color(g.rings[0]) }, b: { value: new THREE.Color(g.rings[1]) }, m: { value: middle }, r: { value: g.r }, S: day }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
        vertexShader: 'varying vec3 p;varying float k;void main(){k=(length(position)-1.34)/.98;vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `varying vec3 p;varying float k;uniform vec3 a,b,m,S;uniform float r;
          float h(float x){return fract(sin(floor(x)*91.7)*4375.5);}
          void main(){float x=k*46.,s=mix(h(x),h(x+1.),smoothstep(0.,1.,fract(x)));s=s*.6+.4*(.5+.5*sin(k*17.+1.));
            float gap=smoothstep(.0,.02,abs(k-.62)-.022)*smoothstep(.0,.015,abs(k-.86)-.008),al=(.35+.65*s)*gap*smoothstep(0.,.05,k)*smoothstep(1.,.93,k);
            vec3 q=p-m;float on=dot(q,S);float lit=on<0.?smoothstep(r*.93,r*1.06,length(q-S*on)):1.;
            gl_FragColor=vec4(mix(b,a,s)*(.10+.98*lit),al*.94);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }));
      rings.renderOrder = 4;
      group.add(rings);
    }
    scene.add(group);
    all.push({ o: globe, spin: g.spin ?? 0 });
  }
  return (t: number) => all.forEach(({ o, spin }, i) => (o.rotation.y = i * 1.7 + t * spin));
};

/** A rock with flat faces and shallow holes, cut by a few chance directions. */
export const rockShape = (shape: number) => {
  const g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position, v = new THREE.Vector3(), dents = Array.from({ length: 7 }, () => new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize());
  for (let i = 0; i < P.count; i += 1) {
    v.fromBufferAttribute(P, i);
    let k = 1.12;
    dents.forEach((d, j) => (k = Math.min(k, (0.74 + 0.07 * (j % 4)) / Math.max(0.35, v.dot(d)))));
    v.multiplyScalar(k * (1 + 0.05 * sin(v.x * 7 + shape) * cos(v.z * 6)));
    P.setXYZ(i, v.x * (1 + 0.25 * shape), v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
};

/** Rocks in a wide ring round the whole board, turning slowly. */
const addBelt = (scene: THREE.Scene) => {
  const group = new THREE.Group(), at = new THREE.Object3D(), hue = new THREE.Color(), sets: THREE.InstancedMesh[] = [];
  group.rotation.set(0.1, 0, -0.07);
  for (let shape = 0; shape < 3; shape += 1) {
    const n = 54, o = new THREE.InstancedMesh(rockShape(shape), new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 n,p,c;void main(){vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);p=w.xyz;n=mat3(modelMatrix)*mat3(instanceMatrix)*normal;c=instanceColor;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec3 n,p,c;${sun}void main(){vec3 N=normalize(n),E=normalize(cameraPosition-p);float d=dot(N,S);
        vec3 o=c*(vec3(1.5,1.32,1.08)*smoothstep(-.05,1.,d)+vec3(.07,.06,.17)+vec3(.10,.05,.17)*max(-N.y,0.))+vec3(.42,.30,.85)*pow(1.-max(dot(N,E),0.),3.)*.32;gl_FragColor=vec4(o,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }), n);
    for (let i = 0; i < n; i += 1) {
      const a = random() * PI * 2, r = 37 + random() ** 1.6 * 26, s = 0.13 + random() ** 4 * 1.25;
      at.position.set(cos(a) * r, (random() - 0.5) * 5 - 5, sin(a) * r * 1.12);
      at.rotation.set(random() * 6, random() * 6, random() * 6);
      at.scale.setScalar(s);
      at.updateMatrix();
      o.setMatrixAt(i, at.matrix);
      o.setColorAt(i, hue.set(['#8d80c4', '#6f6aa4', '#a08fc0', '#5c5a92'][i % 4]).multiplyScalar(0.55 + random() * 0.3));
    }
    o.frustumCulled = false;
    sets.push(o);
    group.add(o);
  }
  scene.add(group);
  return (t: number) => (group.rotation.y = t * 0.006);
};

/** A line of light from `a` to `b` that is widest and brightest at `b`, however it is looked at. */
export const streak = (scene: THREE.Scene, color: string, wide: number, soft = 6) => {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]);
  const u = { a: { value: new THREE.Vector3() }, b: { value: new THREE.Vector3() }, asp: { value: 1 }, wide: { value: wide }, c: { value: new THREE.Color(color) }, k: { value: 0 }, soft: { value: soft } };
  const o = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `uniform vec3 a,b;uniform float asp,wide;varying vec2 q;void main(){q=position.xy;vec4 A=projectionMatrix*viewMatrix*vec4(a,1.),B=projectionMatrix*viewMatrix*vec4(b,1.);
      vec2 d=(B.xy/B.w-A.xy/A.w)*vec2(asp,1.);float l=max(length(d),1e-4);d/=l;vec4 P=mix(A,B,position.x*1.04);P.xy+=vec2(-d.y/asp,d.x)*position.y*wide*P.w;gl_Position=P;}`,
    fragmentShader: `varying vec2 q;uniform vec3 c;uniform float k,soft;void main(){float x=q.x*1.04,y=abs(q.y),w=mix(.12,1.,pow(x,soft*.4));float body=pow(clamp(x,0.,1.),soft*.5)*exp(-pow(y/w,2.)*5.)*step(x,1.),head=exp(-pow((x-1.)*26.,2.)-y*y*9.);gl_FragColor=vec4(c*(body+head*1.4)*k,1.);}`,
  }));
  o.frustumCulled = false;
  o.renderOrder = 2;
  scene.add(o);
  return { o, u };
};

const addStreaks = (scene: THREE.Scene, calm: boolean) => {
  // The comet's two tails, both pointing away from the sun.
  const head = new THREE.Vector3(-0.3, 0.33, -0.9).normalize().multiplyScalar(150), blue = streak(scene, '#7fc4ff', 0.05, 3), dust = streak(scene, '#ffe0b0', 0.075, 4), side = new THREE.Vector3(0.62, 0.36, -0.2);
  const flying = calm ? [] : Array.from({ length: 3 }, (_, i) => ({ ...streak(scene, ['#dff0ff', '#ffe9c4', '#e6d2ff'][i], 0.011), from: new THREE.Vector3(), way: new THREE.Vector3(), age: 9, life: 1, wait: 0.6 + i * 1.9, long: 1 }));
  const right = new THREE.Vector3(), up = new THREE.Vector3(), ahead = new THREE.Vector3();
  return (dt: number, cam: THREE.PerspectiveCamera) => {
    for (const [s, long, bend, k] of [[blue, 46, 0, 0.75], [dust, 34, 9, 0.62]] as const) {
      s.u.b.value.copy(cam.position).add(head);
      s.u.a.value.copy(s.u.b.value).addScaledVector(side, long).addScaledVector(up.set(0, -1, 0), bend);
      s.u.asp.value = cam.aspect;
      s.u.k.value = k;
    }
    cam.matrixWorld.extractBasis(right, up, ahead);
    for (const f of flying) {
      f.age += dt;
      if (f.age > f.life) {
        f.u.k.value = 0;
        f.o.visible = false;
        if (f.age < f.life + f.wait) continue;
        // Always where somebody is looking, in the upper part of the picture.
        const half = Math.tan((cam.fov * PI) / 360), x = (random() * 2 - 1) * half * cam.aspect * 0.9, y = half * (0.15 + random() * 0.8);
        f.from.copy(cam.position).addScaledVector(ahead, -140).addScaledVector(right, x * 140).addScaledVector(up, y * 140);
        const a = -0.25 - random() * 0.7, to = random() < 0.5 ? -1 : 1;
        f.way.copy(right).multiplyScalar(cos(a) * to).addScaledVector(up, sin(a));
        Object.assign(f, { age: 0, life: 0.7 + random() * 0.6, wait: 1.4 + random() * 4.5, long: 26 + random() * 34 });
      }
      const p = f.age / f.life;
      f.o.visible = true;
      f.u.asp.value = cam.aspect;
      f.u.b.value.copy(f.from).addScaledVector(f.way, p * f.long);
      f.u.a.value.copy(f.u.b.value).addScaledVector(f.way, -f.long * 0.55 * sqrt(p));
      f.u.k.value = sin(PI * Math.min(1, p)) * 1.5;
    }
  };
};

export const addHeavens = (scene: THREE.Scene, art: Art, calm: boolean) => {
  const globes = addGlobes(scene, art), belt = addBelt(scene), streaks = addStreaks(scene, calm);
  return (t: number, dt: number, cam: THREE.PerspectiveCamera) => {
    globes(t);
    belt(t);
    streaks(dt, cam);
  };
};
