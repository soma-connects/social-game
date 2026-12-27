// The floating worlds and the road: shaped and lit beforehand by tools/board-art, so all that is left to do here is show them.
import * as THREE from 'three';

export interface Extra {
  kind: string;
  at: [number, number, number];
  r?: number;
  turn?: number;
  /** Its colour. */
  c?: string | number[];
  gold?: number;
}

export interface WorldFile {
  corners: number;
  index: number;
  box: number[];
  parts: { name: string; from: number; count: number; ball: [number, number, number, number]; ground?: number[] }[];
  /** Where every space is, and the light that falls on it. */
  spots: Record<number, [number, number, number]>;
  /** Which way every space faces: round to the side, and up the hill. */
  ways: Record<number, [number, number]>;
  /** Where the camera stands for every space: how far to the side and how high, on a phone and then on a computer. */
  eyes: Record<number, [number, number, number, number]>;
  /** Places for things that move or let light through. */
  extras: Extra[];
  lit: Record<number, [number, number, number]>;
  /** The small lights along the side of the road, and how far along it they are. */
  bulbs: [number, number, number, number][];
}

/**
 * The number changes whenever `tools/board-art` makes new files, because browsers keep these for a year.
 * Never call one .bin, .zip or the like: download managers take those for themselves, and the page gets nothing.
 */
const where = (name: string) => `/board/${name}?v=1`;
const bring = async (name: string) => {
  const answer = await fetch(where(name));
  if (!answer.ok) throw new Error(`The board needs ${name}`);
  return answer.blob();
};
/** Unzips without holding up the page, where the browser can do that. */
const unzip = async (zipped: Blob) => {
  if (typeof DecompressionStream === 'function') {
    const out = await new Response(zipped.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().catch(() => null);
    if (out) return new Uint8Array(out);
  }
  const { unzlibSync } = await import('three/examples/jsm/libs/fflate.module.js');
  return unzlibSync(new Uint8Array(await zipped.arrayBuffer()));
};
/** Lets the page do something else for a moment. */
const breathe = () => new Promise<void>((go) => setTimeout(go));
/** Turns a small file into dots, on the side as well. Left to the first picture, the four of them would stop a phone for seconds. */
const develop = async (file: Blob): Promise<ImageBitmap | HTMLImageElement> => {
  const dots = typeof createImageBitmap === 'function' ? await createImageBitmap(file).catch(() => null) : null;
  if (dots) return dots;
  const img = new Image(), url = URL.createObjectURL(file);
  img.src = url;
  await img.decode().finally(() => URL.revokeObjectURL(url));
  return img;
};

type Kept = [Awaited<ReturnType<typeof read>>, Blob, Blob, Blob, Blob];
let kept: Promise<Kept> | null = null;
/**
 * Fetches everything that was prepared beforehand, and keeps it: the board
 * closes for every mini-game and opens again after it. Also worth calling early,
 * so that the first board does not have to wait.
 */
export const keepArt = () => {
  kept ??= Promise.all([bring('world.dat').then(unzip).then(read), bring('ground.webp'), bring('galaxy.webp'), bring('milkyway.webp'), bring('planets.webp')]);
  // A bad moment on the line must not spoil every board after it.
  kept.catch(() => (kept = null));
  return kept;
};
export const fetchArt = async () => {
  const [world, ...files] = await keepArt(), pictures = await Promise.all(files.map(develop));
  const maps = pictures.map((dots) => {
    const map = new THREE.Texture(dots as HTMLImageElement);
    // The first line of these is the top one: whoever looks something up in them counts from there.
    map.flipY = false;
    map.colorSpace = THREE.NoColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
  });
  const [ground, galaxy, milky, planets] = maps;
  return {
    world, ground, galaxy, milky, planets, maps,
    /** Once they are on the graphics card, the dots themselves are only in the way: some sixty megabytes. */
    free: () => pictures.forEach((dots) => 'close' in dots && dots.close()),
  };
};
export type Art = Awaited<ReturnType<typeof fetchArt>>;

/** Everything that is painted by hand below ends the same way, so the worlds and the road sit in the same air. */
export const LIGHT = `
const vec3 SUN=vec3(-.4634,.7970,.3893);
// What a shiny thing sees when it looks along r: the sun, violet above, the warm core of the galaxy ahead, magenta below.
vec3 shineOf(vec3 r,float g){
  float s=max(dot(r,SUN),0.);
  vec3 c=mix(vec3(.10,.10,.34),vec3(.30,.36,.95),smoothstep(-.1,.9,r.y));
  c+=vec3(.55,.16,.62)*smoothstep(.1,-.8,r.y)*.8;
  c+=vec3(1.25,.66,.42)*pow(max(-r.z*.95+r.y*.1,0.),5.)*.9;
  c+=vec3(.30,.85,1.)*pow(max(r.x*.9+r.y*.35,0.),6.)*.55;
  // A soft white window above, which is what makes things look polished.
  c+=vec3(1.)*smoothstep(.60,.97,dot(r,normalize(vec3(.25,.95,.35))))*.55*g;
  c+=vec3(1.,.93,.82)*pow(s,mix(12.,420.,g*g))*mix(.35,6.,g*g);
  return c*.62;
}
uniform float clear;uniform vec3 dusk;
vec3 air(vec3 c,float d){return mix(dusk,c,exp(-max(d-clear,0.)*.0115));}
`;

/** How far away things start to fade into the sky, and the colour they fade to. */
export const CLEAR = { value: 26 }, AIR = { value: new THREE.Vector3(0.04, 0.036, 0.135) };

/** Unpacks the worlds: small whole numbers, each kind in a row of its own and written as steps from the last one. */
async function read(raw: Uint8Array) {
  const long = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  const about: WorldFile = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + long)));
  const { corners: n, index: m } = about;
  let at = 4 + long;
  const row = (size: number) => raw.subarray(at, (at += size));
  const place = new Uint16Array(n * 4), way = new Uint8Array(n * 4), tint = new Uint8Array(n * 4), lit = new Uint8Array(n * 4);
  for (let k = 0; k < 3; k += 1) {
    const lo = row(n), hi = row(n);
    for (let i = 0, v = 0; i < n; i += 1) place[i * 4 + k] = v = (v + lo[i] + (hi[i] << 8)) & 65535;
  }
  for (const list of [way, tint, lit]) {
    await breathe();
    for (let k = 0; k < 4; k += 1) {
      const a = row(n);
      for (let i = 0, v = 0; i < n; i += 1) list[i * 4 + k] = v = (v + a[i]) & 255;
    }
  }
  await breathe();
  const index = new Uint32Array(m), b0 = row(m), b1 = row(m), b2 = row(m);
  for (let i = 0, v = 0; i < m; i += 1) index[i] = v = (v + b0[i] + (b1[i] << 8) + (b2[i] << 16)) & 0xffffff;
  return { about, place, way, tint, lit, index };
}

export const openWorlds = (scene: THREE.Scene, art: Art) => {
  const { about, place, way, tint, lit, index } = art.world, { box } = about;
  const low = new THREE.Vector3(box[0], box[1], box[2]), size = new THREE.Vector3(box[3], box[4], box[5]).sub(low), t = { value: 0 };
  const shared = { place: new THREE.BufferAttribute(place, 4, true), way: new THREE.BufferAttribute(way, 4, true), tint: new THREE.BufferAttribute(tint, 4, true), lit: new THREE.BufferAttribute(lit, 4, true) };
  const paint = (rect?: number[]) =>
    new THREE.ShaderMaterial({
      uniforms: { clear: CLEAR, dusk: AIR, low: { value: low }, size: { value: size }, t, ground: { value: art.ground }, rect: { value: new THREE.Vector4(...((rect ?? [0, 0, 0, 0]).slice(0, 4) as [number, number, number, number])) }, dots: { value: new THREE.Vector2(rect?.[4] ?? 0, rect?.[5] ?? 0) } },
      vertexShader: `attribute vec4 place,way,tint,lit;uniform vec3 low,size;varying vec3 p,n,c,l;varying vec3 k;
        void main(){p=low+place.xyz*size;n=way.xyz*2.008-1.004;c=pow(tint.rgb,vec3(2.2));l=lit.rgb*lit.rgb*4.;k=vec3(tint.a,lit.a*5.,way.a);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec3 p,n,c,l;varying vec3 k;uniform sampler2D ground;uniform vec4 rect;uniform vec2 dots;uniform float t;${LIGHT}
        void main(){
          vec3 N=normalize(n),E=cameraPosition-p;float d=length(E);E/=d;
          vec3 light=l,o=c*l;
          ${rect ? 'if(k.z>.01){vec3 g=pow(texture2D(ground,vec2(rect.z+(p.x-rect.x)*dots.x,rect.w+(p.z-rect.y)*dots.y)).rgb,vec3(2.2))*3.;o=mix(o,g,smoothstep(.0,.6,k.z));}' : ''}
          float g=k.x,f=.04+.96*pow(1.-max(dot(N,E),0.),5.);
          float open=clamp(dot(light,vec3(.33))*1.15,0.,1.);
          o+=shineOf(reflect(-E,N),g)*mix(f*.25,f+.05,g)*g*mix(.35,1.,open);
          o+=c*1.25*(1.-exp(-k.y*.9))*${rect ? '(1.-smoothstep(.0,.6,k.z))' : '1.'};
          // Light creeping round the edge, from the galaxy behind.
          o+=vec3(.55,.42,1.)*pow(1.-max(dot(N,E),0.),3.5)*.16*mix(.4,1.,open);
          gl_FragColor=vec4(air(o,d),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  const meshes = about.parts.map((part) => {
    const g = new THREE.BufferGeometry();
    Object.entries(shared).forEach(([name, a]) => g.setAttribute(name, a));
    g.setIndex(new THREE.BufferAttribute(index.subarray(part.from, part.from + part.count), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...(part.ball.slice(0, 3) as [number, number, number])), part.ball[3]);
    const o = new THREE.Mesh(g, paint(part.ground));
    o.name = part.name;
    scene.add(o);
    return o;
  });
  return { about, meshes, t };
};
