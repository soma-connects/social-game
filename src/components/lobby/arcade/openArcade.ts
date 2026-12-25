import * as THREE from 'three';
import { GAMES, frameArcade, onRing } from '../games';
import { M, MAKE, TAU, group, halo, hoop, lettering, lit, melt, mesh, move, paint, shine, turned } from './things';
import { addLife } from './life';
import { addWorlds } from './worlds';

/** Somebody in the room, floating round the chosen game. */
export interface Friend {
  id: string;
  name: string;
  color: string;
  face?: string;
  /** Set while the crews are being arranged: the crews stand on opposite sides. */
  team: 'red' | 'blue' | null;
  away: boolean;
}

export interface ArcadeOptions {
  here: number;
  friends: Friend[];
  /** The typeface for the signs and names. */
  font: string;
  /** Reduced motion: everything holds still. */
  calm: boolean;
  /** Never fall back to pictures for being slow, because the player asked for 3D. */
  insist: boolean;
  onTurn: (pad: number) => void;
  /** This device cannot keep up, or lost its graphics. */
  onGiveUp: (reason: 'slow' | 'lost') => void;
}

export interface Arcade {
  show: (pad: number) => void;
  setFriends: (friends: Friend[]) => void;
  setTalking: (ids: string[]) => void;
  /** Where the header ends and the words begin, in pixels from the top. */
  setSpace: (top: number, floor: number) => void;
  /** Leans in towards the game: 0 is home, 1 is through the door. */
  dive: (amount: number) => void;
  /** Stops drawing while something covers the arcade. */
  pause: (on: boolean) => void;
  dispose: () => void;
}

const { PI, sin, cos, min, max, abs, random, exp, sign, round } = Math;
const RING = 6, STEP = TAU / GAMES.length, PAD = 0.62, AURA_Y = PAD + 1.32;
const CREW_COLOR = { red: '#ff5a5a', blue: '#4dc3ff' };
const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const wrap = (a: number) => ((((a + PI) % TAU) + TAU) % TAU) - PI;
/** Lets the page answer taps between two heavy pieces of building. */
const breathe = () => new Promise<void>((next) => setTimeout(next));

/** What the shiny things reflect: a hidden studio of coloured lamps. */
const bakeStudio = (gl: THREE.WebGLRenderer) => {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color('#4a4468');
  const lamp = (w: number, h: number, x: number, y: number, z: number, color: string, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  lamp(7, 3, 0, 8, 3, '#ffffff', 9);
  lamp(2.4, 8, -8, 2, 3, '#8fe9ff', 7);
  lamp(2.4, 8, 8, 2, 2, '#ff9fd0', 6);
  lamp(9, 1.2, 0, 1, 9, '#ffffff', 2.4);
  lamp(10, 2, 0, -7, 0, '#6a5cff', 2);
  lamp(3, 3, 3, 4, -8, '#ffd9a0', 6);
  const bake = new THREE.PMREMGenerator(gl);
  const target = bake.fromScene(studio, 0.03);
  bake.dispose();
  scrap(studio);
  return target;
};

/** Frees everything a scene holds on the graphics card. */
const scrap = (scene: THREE.Object3D) =>
  scene.traverse((o) => {
    const { geometry, material } = o as THREE.Mesh;
    geometry?.dispose();
    for (const m of material ? [material].flat() : []) {
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.dispose();
      for (const { value } of Object.values((m as THREE.ShaderMaterial).uniforms ?? {})) if (value instanceof THREE.Texture) value.dispose();
      m.dispose();
    }
    (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
  });

/** A cloud of colour. Soft noise that meets itself at the back of the sky, so there is no seam. */
const cloud = (seed: number) => {
  const size = 64, dots = Float32Array.from({ length: size * size }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
  const soft = (x: number, y: number, wide: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const dot = (i: number, j: number) => dots[((j + size) % size) * size + (((i % wide) + wide) % wide)];
    return (dot(xi, yi) * (1 - u) + dot(xi + 1, yi) * u) * (1 - v) + (dot(xi, yi + 1) * (1 - u) + dot(xi + 1, yi + 1) * u) * v;
  };
  return paint(512, 256, (c, w, h) => {
    const img = c.createImageData(w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let n = 0;
        for (let o = 0, k = 4, g = 0.5; o < 4; o += 1, k *= 2, g *= 0.5) n += soft((x / w) * k, (y / h) * k * 0.8 + o * 9, k) * g;
        const ink = min(1, max(0, (n - 0.4) * 3.1)) ** 1.6 * 255, i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = ink;
        img.data[i + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
  });
};

/** A friend's coin: their face, a lit edge and their name. */
const makeCoin = (friend: Friend, redraw: () => void) => {
  const ink = friend.team ? CREW_COLOR[friend.team] : friend.color;
  const draw = (c: CanvasRenderingContext2D, img?: HTMLImageElement) => {
    c.fillStyle = friend.color;
    c.fillRect(0, 0, 160, 160);
    if (img) {
      // Fill the square, keeping the top: that is where the face is.
      const side = min(img.naturalWidth, img.naturalHeight);
      c.drawImage(img, (img.naturalWidth - side) / 2, 0, side, side, 0, 0, 160, 160);
      return;
    }
    c.fillStyle = '#10131f';
    c.font = `800 92px ${lettering.family}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(friend.name.trim().charAt(0).toUpperCase() || '?', 80, 86);
  };
  const face = paint(160, 160, (c) => draw(c));
  if (friend.face) {
    const img = new Image();
    img.onload = () => {
      draw((face.image as HTMLCanvasElement).getContext('2d')!, img);
      face.needsUpdate = true;
      redraw();
    };
    img.src = friend.face;
  }
  const first = friend.name.trim().split(/\s+/)[0];
  const name = friend.name.length <= 11 ? friend.name : first.length <= 11 ? first : `${first.slice(0, 10)}…`;
  const label = paint(320, 72, (c) => {
    c.font = '800 42px system-ui,sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 9;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(8,10,30,.7)';
    c.strokeText(name, 160, 38, 300);
    c.fillStyle = '#fff';
    c.fillText(name, 160, 38, 300);
  });
  const edge = lit(ink, 0.9), glow = shine(ink, 1, 0);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: label, transparent: true, depthWrite: false, fog: false }));
  tag.scale.set(0.92, 0.208, 1);
  tag.position.y = -0.29;
  glow.position.z = -0.06;
  const coin = group(
    new THREE.Mesh(new THREE.CircleGeometry(0.17, 40), new THREE.MeshBasicMaterial({ map: face, fog: false, toneMapped: false, color: friend.away ? '#666' : '#fff' })),
    new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 10, 48), edge),
    glow,
    tag
  );
  const hit = new THREE.Mesh(new THREE.CircleGeometry(0.3, 12), new THREE.MeshBasicMaterial({ visible: false }));
  hit.userData.friend = friend.id;
  coin.add(hit);
  return { coin, glow, edge, hit };
};

/**
 * The arcade: a deck in space with a ring of floating pads, one for each game.
 *
 * Fills `host` with a canvas of its own. Built in pieces, so the page stays
 * responsive; resolves once the first picture is on screen, or with null if
 * `signal` stopped it on the way. Throws if this device has no 3D.
 */
export async function openArcade(host: HTMLElement, options: ArcadeOptions, signal: AbortSignal): Promise<Arcade | null> {
  const { calm } = options;
  lettering.family = options.font;
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', touchAction: 'pan-y', cursor: 'grab' });
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = THREE.NeutralToneMapping;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  // Shadows are redrawn on some of the pictures only, see `draw`.
  gl.shadowMap.autoUpdate = false;
  // Asking after every shader holds the page up for about a second.
  gl.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';
  const scene = new THREE.Scene();
  const start = GAMES[options.here];
  scene.background = new THREE.Color(start.room);
  scene.fog = new THREE.Fog(start.room, 14, 34);
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 140);
  const studio = bakeStudio(gl);
  scene.environment = studio.texture;
  scene.environmentIntensity = 1.05;

  const close = () => {
    scrap(scene);
    studio.dispose();
    gl.dispose();
    // Phones allow only a few of these at once, and the chess board wants one next.
    if (!gl.getContext().isContextLost()) gl.forceContextLoss();
    canvas.remove();
  };
  const stopped = async () => {
    await breathe();
    if (signal.aborted) close();
    return signal.aborted;
  };

  // ---- Space: two clouds drifting past each other, stars, and a world below ----
  // Both clouds in one go: they cover the whole screen, which is what costs time.
  const sky = {
    a: { value: null as THREE.Texture | null },
    b: { value: null as THREE.Texture | null },
    room: { value: new THREE.Color() },
    near: { value: new THREE.Color() },
    far: { value: new THREE.Color() },
    drift: { value: new THREE.Vector2() },
  };
  for (const [layer, seed] of [['a', 77], ['b', 4021]] as const) {
    if (await stopped()) return null;
    const map = cloud(seed);
    map.wrapS = THREE.RepeatWrapping;
    sky[layer].value = map;
  }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(70, 40, 24),
    new THREE.ShaderMaterial({
      uniforms: sky,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 u;uniform sampler2D a,b;uniform vec3 room,near,far;uniform vec2 drift;vec3 seen(vec3 c){return linearToOutputTexel(vec4(c,1.)).rgb;}void main(){gl_FragColor=vec4(seen(room)+seen(texture2D(a,u+vec2(drift.x,0.)).rgb*near)+seen(texture2D(b,u+vec2(drift.y,0.)).rgb*far),1.);}',
    })
  );
  // After everything solid, so the parts nobody sees are never worked out.
  dome.renderOrder = 1;
  scene.add(dome);
  const starry = (n: number, size: number) => {
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      const a = random() * TAU, y = random() * 1.3 - 0.35, r = Math.sqrt(max(0, 1 - y * y));
      p.set([cos(a) * r * 60, y * 60, sin(a) * r * 60], i * 3);
    }
    const o = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)), new THREE.PointsMaterial({ size, map: halo, opacity: 0.92, fog: false, ...add }));
    scene.add(o);
    return o;
  };
  const stars = starry(900, 0.62);
  starry(110, 1.7);
  const air = new THREE.ShaderMaterial({
    ...add,
    uniforms: { c: { value: new THREE.Color('#fff') } },
    vertexShader: 'varying vec3 n,v;void main(){vec4 q=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-q.xyz);gl_Position=projectionMatrix*q;}',
    fragmentShader: 'varying vec3 n,v;uniform vec3 c;void main(){float f=pow(1.-max(0.,dot(n,v)),3.2);gl_FragColor=vec4(c*f*1.5,f);}',
  });
  const land = new THREE.MeshStandardMaterial({
    roughness: 0.9,
    fog: false,
    map: paint(1024, 512, (c, w, h) => {
      c.fillStyle = '#8a92b8';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i += 1) {
        c.fillStyle = random() > 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(10,14,50,.1)';
        c.beginPath();
        c.ellipse(random() * w, random() * h, 20 + random() * 120, 4 + random() * 16, random() * 0.4, 0, TAU);
        c.fill();
      }
    }),
  });
  const world = group(new THREE.Mesh(new THREE.SphereGeometry(26, 72, 48), land), new THREE.Mesh(new THREE.SphereGeometry(26.35, 72, 48), air));
  world.position.set(-5, -25.5, -34);
  scene.add(world);

  // ---- The deck: dark glass, with the front pad mirrored under it ----
  const flat = (m: THREE.Material, r: number, y: number) => {
    const o = new THREE.Mesh(new THREE.CircleGeometry(r, 96), m);
    o.rotation.x = -PI / 2;
    o.position.y = y;
    scene.add(o);
  };
  const glass = new THREE.MeshBasicMaterial({ color: start.room, transparent: true, opacity: 0.86 });
  flat(glass, RING + 2.7, 0);
  const lines = new THREE.MeshBasicMaterial({
    ...add,
    opacity: 0.5,
    map: paint(1024, 1024, (c) => {
      c.fillStyle = '#000';
      c.fillRect(0, 0, 1024, 1024);
      c.translate(512, 512);
      c.strokeStyle = '#fff';
      for (const [r, w, a] of [[505, 5, 1], [488, 2, 0.6], [440, 1.5, 0.35], [270, 1.5, 0.35], [180, 1.5, 0.3]]) {
        c.globalAlpha = a;
        c.lineWidth = w;
        c.beginPath();
        c.arc(0, 0, r, 0, TAU);
        c.stroke();
      }
      c.globalAlpha = 0.16;
      for (let i = 0; i < 56; i += 1) {
        const a = (i / 56) * TAU;
        c.beginPath();
        c.moveTo(cos(a) * 180, sin(a) * 180);
        c.lineTo(cos(a) * 505, sin(a) * 505);
        c.stroke();
      }
    }),
  });
  flat(lines, RING + 2.75, 0.006);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: halo, opacity: 0.4, ...add }));
  pool.rotation.x = -PI / 2;
  pool.position.set(0, 0.012, RING);
  scene.add(pool);

  // ---- The pads ----
  const ring = new THREE.Group();
  scene.add(ring);
  const slab = turned([[0, 0], [0.5, 0], [0.78, 0.05], [1.12, 0.16], [1.2, 0.22], [1.2, 0.27], [1.14, 0.31], [0, 0.31]], 80);
  const makeStand = (game: (typeof GAMES)[number], i: number) => {
    const item = group(MAKE[game.id]()), light = lit(game.glow, 1.7);
    item.position.y = 0.32;
    const pad = group(melt(group(mesh(slab, M.ink), hoop(1.205, 0.022, light, 0.245), hoop(0.98, 0.012, light, 0.315))), item);
    const under = pad.clone(true), flip = group(under), g = group(pad, flip), a = i * STEP;
    flip.scale.y = -1;
    g.position.set(sin(a) * RING, 0, cos(a) * RING);
    g.rotation.y = a;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 3, 10), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 1.7;
    hit.userData.pad = i;
    g.add(hit);
    ring.add(g);
    return { g, pad, under, item, shade: under.children[1], flip, hit, lift: 0, tap: 0, seed: random() * 9 };
  };
  const stands: ReturnType<typeof makeStand>[] = [];
  for (const [i, game] of GAMES.entries()) {
    if (await stopped()) return null;
    stands.push(makeStand(game, i));
  }
  if (await stopped()) return null;
  const life = addLife(scene, stands, GAMES, RING, calm);
  if (await stopped()) return null;
  const worlds = addWorlds(scene, GAMES, calm);
  if (await stopped()) return null;

  // ---- The aura: a ring of light that moves with voices ----
  const BARS = 132, spot = new THREE.Object3D();
  const auraInk = new THREE.MeshBasicMaterial({ opacity: 0.95, fog: false, ...add });
  const aura = new THREE.InstancedMesh(new THREE.BoxGeometry(0.034, 1, 0.02), auraInk, BARS);
  aura.frustumCulled = false;
  const bloom = shine('#fff', 6.4, 0.45);
  bloom.position.set(0, AURA_Y, RING - 1.4);
  scene.add(aura, bloom);

  // ---- Light ----
  const key = new THREE.SpotLight('#ffffff', 150, 30, 0.29, 0.7, 2);
  key.position.set(-3.4, 8.5, RING + 5.5);
  key.target.position.set(0, 1.2, RING);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.03;
  key.shadow.camera.near = 3;
  key.shadow.camera.far = 18;
  const side = new THREE.PointLight('#fff', 34, 12, 2), back = new THREE.PointLight('#fff', 40, 12, 2), sun = new THREE.DirectionalLight('#fff', 1.6);
  side.position.set(2.9, 1.7, RING + 1.5);
  back.position.set(-1.6, 3.2, RING - 2.4);
  sun.position.set(14, 9, -8);
  scene.add(key, key.target, side, back, sun, new THREE.HemisphereLight('#dfe6ff', '#20164a', 0.55));

  // ---- Colours: they glide from one game's to the next ----
  type Paints = Record<'room' | 'glow' | 'also', THREE.Color>;
  const PAINTS = ['room', 'glow', 'also'] as const;
  const paints = () => Object.fromEntries(PAINTS.map((k) => [k, new THREE.Color(start[k])])) as Paints;
  const now = paints(), want = paints();

  // ---- Sparks when a game arrives, and when a friend does ----
  const SPARKS = 150;
  const spark = new THREE.Points(
    new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3))
      .setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3)),
    new THREE.PointsMaterial({ size: 0.15, map: halo, opacity: 0, fog: false, vertexColors: true, ...add })
  );
  spark.frustumCulled = false;
  scene.add(spark);
  let sparks: { t: number; v: number[][] } | null = null;
  const burst = () => {
    life.flash();
    if (calm) return;
    const ink = [want.glow, want.also, new THREE.Color('#fff')], colors = spark.geometry.attributes.color;
    for (let i = 0; i < SPARKS; i += 1) colors.setXYZ(i, ink[i % 3].r, ink[i % 3].g, ink[i % 3].b);
    colors.needsUpdate = true;
    sparks = { t: 0, v: Array.from({ length: SPARKS }, () => { const a = random() * TAU, s = 1 + random() * 2.2; return [cos(a) * s, 0.8 + random() * 2.6, sin(a) * s]; }) };
  };

  // ---- Choosing a game ----
  let here = options.here, turn = -here * STEP;
  let held: { id: number; x: number; from: number; moved: boolean } | null = null;
  let width = 1, height = 1, top = 58, floor = 0, wantTop = 58, wantFloor = 0, px = 0, py = 0, sx = 0, sy = 0, touched = -9e9;
  let launch = 0, wantLaunch = 0;
  const show = (pad: number) => {
    const next = onRing(pad);
    if (next === here) return;
    stands[here].tap = 0;
    // Let it land first, then it greets you.
    stands[next].tap = calm ? 0 : -0.3;
    here = next;
    for (const k of PAINTS) want[k].set(GAMES[next][k]);
    burst();
  };
  const choose = (pad: number) => {
    if (onRing(pad) === here) return;
    show(pad);
    options.onTurn(here);
  };

  // ---- Friends ----
  type Floater = ReturnType<typeof makeCoin> & { friend: Friend; look: string; angle: number; rise: number; voice: number; hop: number; size: number };
  let crew: Floater[] = [], talking = new Set<string>();
  const setFriends = (friends: Friend[]) => {
    const before = new Map(crew.map((f) => [f.friend.id, f]));
    const first = crew.length === 0;
    crew = friends.map((friend) => {
      const look = JSON.stringify([friend.name, friend.color, friend.face, friend.team, friend.away]), old = before.get(friend.id);
      before.delete(friend.id);
      if (old?.look === look) return old;
      const made = makeCoin(friend, () => undefined);
      if (old) {
        scene.remove(old.coin);
        scrap(old.coin);
      } else if (!first) burst();
      scene.add(made.coin);
      // Somebody new pops in, and hops.
      return { ...made, friend, look, angle: old?.angle ?? 0, rise: old?.rise ?? 0, voice: old?.voice ?? 0, hop: old || first ? 0 : 1, size: old?.size ?? (first ? 1 : 0) };
    });
    before.forEach((gone) => {
      scene.remove(gone.coin);
      scrap(gone.coin);
    });
  };
  /** Where each friend floats: spread round the game, or a crew on each side of it. */
  const placeFriends = (t: number, k: number) => {
    crew.forEach((f, i) => {
      const { team } = f.friend;
      let a = (i / crew.length) * TAU + (calm ? 0.35 : t * 0.16);
      if (team) {
        // Like seats in a stand: from the front of the pad round to the side, the back ones higher.
        const mates = crew.filter((m) => m.friend.team === team), seat = mates.length > 1 ? mates.indexOf(f) / (mates.length - 1) : 0.4;
        a = (team === 'red' ? -1 : 1) * (0.5 + seat * min(1.9, 0.4 + mates.length * 0.27)) + (calm ? 0 : sin(t * 0.6 + i) * 0.03);
      }
      const rise = team ? max(0, abs(a) - 1.08) * 1.05 : 0;
      f.rise += (rise - f.rise) * (calm ? 1 : min(1, k * 1.2));
      f.angle += wrap(a - f.angle) * (calm || f.angle === 0 ? 1 : min(1, k * 1.2));
    });
  };
  setFriends(options.friends);

  // ---- Touch ----
  const ray = new THREE.Raycaster(), at = new THREE.Vector2();
  const point = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    px = ((e.clientX - box.left) / width) * 2 - 1;
    py = ((e.clientY - box.top) / height) * 2 - 1;
    touched = performance.now();
  };
  const onDown = (e: PointerEvent) => {
    point(e);
    held = { id: e.pointerId, x: e.clientX, from: turn, moved: false };
  };
  const onMove = (e: PointerEvent) => {
    point(e);
    if (!held || held.id !== e.pointerId) return;
    const dx = e.clientX - held.x;
    if (abs(dx) > 8) held.moved = true;
    if (held.moved) turn = held.from + (dx / min(width, 900)) * 1.7;
  };
  const onUp = (e: PointerEvent) => {
    if (!held || held.id !== e.pointerId) return;
    const { moved } = held;
    held = null;
    if (moved) {
      const gone = wrap(turn + here * STEP), near = round(-turn / STEP);
      if (abs(gone) >= STEP * 0.14) choose(onRing(near) === here ? here - sign(gone) : near);
      return;
    }
    if (e.type !== 'pointerup') return;
    at.set(px, -py);
    ray.setFromCamera(at, cam);
    const friend = ray.intersectObjects(crew.map((f) => f.hit), false)[0]?.object.userData.friend;
    if (friend !== undefined) {
      const hopper = crew.find((f) => f.friend.id === friend);
      if (hopper && !calm) hopper.hop = 1;
      return;
    }
    const pad = ray.intersectObjects(stands.map((s) => s.hit), false)[0]?.object.userData.pad;
    if (pad === here) {
      burst();
      if (!calm && stands[here].tap === 0) stands[here].tap = 0.001;
    } else if (pad !== undefined) choose(pad);
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    options.onGiveUp('lost');
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('webglcontextlost', onLost);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  // ---- Camera ----
  let sharp = min(window.devicePixelRatio || 1, 2);
  const aim = () => {
    const { tall, unit, x, y } = frameArcade(width, height, top, floor), half = Math.tan((cam.fov * PI) / 360);
    cam.aspect = width / height;
    const k = launch * launch * (3 - 2 * launch), z = (height / (2 * half * unit)) * (1 - k * 0.72);
    cam.position.set(sin(sx * 0.13) * z, 1.75 + (tall ? 0.7 : 0.35) - sy * 0.25, RING + cos(sx * 0.13) * z);
    cam.lookAt(0, AURA_Y - 0.18, RING);
    cam.setViewOffset(width, height, (width / 2 - x) * (1 - k), (height / 2 - y) * (1 - k), width, height);
  };
  const size = () => {
    width = max(1, host.clientWidth);
    height = max(1, host.clientHeight);
    if (!wantFloor) wantFloor = floor = height * 0.6;
    gl.setPixelRatio(sharp);
    gl.setSize(width, height, false);
    aim();
  };

  // ---- The heartbeat ----
  let last = 0, level = 0, frame = 0, paused = false, lastBeat = 0, strain = 0, drawn = 0, shadowEvery = 2, beats: number[] = [];
  const touch = window.matchMedia('(pointer: coarse)').matches;

  const drawAura = (t: number) => {
    for (let i = 0; i < BARS; i += 1) {
      const a = (i / BARS) * TAU, m = abs((((i / BARS) * 2) % 1) - 0.5) * 2;
      const wave = calm ? 0.4 : abs(sin(i * 0.61 + t * 3.1) * sin(i * 0.23 - t * 1.9)) * (0.35 + m * 0.65);
      const h = 0.07 + wave * (0.12 + level * 0.62), r = 1.52 + h / 2;
      spot.position.set(cos(a) * r, AURA_Y + sin(a) * r, RING - 1.15);
      spot.rotation.set(0, 0, a - PI / 2);
      spot.scale.set(1, h, 1);
      spot.updateMatrix();
      aura.setMatrixAt(i, spot.matrix);
    }
    aura.instanceMatrix.needsUpdate = true;
    bloom.material.opacity = 0.1 + level * 0.2;
    bloom.scale.setScalar(6 + level * 0.8);
  };

  /** How long one picture really takes to draw, waiting for the graphics chip to finish. */
  const pixel = new Uint8Array(4);
  const costOfDrawing = () => {
    const context = gl.getContext();
    const once = () => {
      const began = performance.now();
      draw(last, 0);
      context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
      return performance.now() - began;
    };
    return min(once(), once());
  };

  /**
   * A slow device gets a softer picture first, then lazier shadows, then the flat pictures.
   *
   * Browsers also slow down a window that is covered up or saving power, which
   * says nothing about the device, so the drawing itself has to be slow too.
   */
  const watchSpeed = (gap: number) => {
    if (gap > 500 || beats.push(gap) < 50) return;
    const mid = beats.sort((a, b) => a - b)[25];
    beats = [];
    const cost = mid > 30 ? costOfDrawing() : 0;
    if (cost < 22) {
      strain = 0;
      return;
    }
    if (sharp > 1) {
      sharp = max(1, sharp - 0.5);
      size();
    } else if (shadowEvery === 2) shadowEvery = 6;
    else if (sharp > 0.8 && window.devicePixelRatio < 1.5) {
      // On a computer screen this is hard to see. On a phone it would be a blur.
      sharp = 0.8;
      size();
    } else if (cost > 50 && !options.insist) {
      strain += 1;
      if (strain === 2) options.onGiveUp('slow');
    } else strain = 0;
  };

  const draw = (ms: number, dt: number) => {
    const t = ms / 1000, k = 1 - exp(-dt * 4.6), c = 1 - exp(-dt * 2.6);
    if (!held) turn += wrap(-here * STEP - turn) * (calm ? 1 : k);
    ring.rotation.y = turn;
    if (!calm) {
      sx += (px + sin(t / 5) * 0.5 - sx) * k * 0.4;
      sy += (py - sy) * k * 0.4;
    }
    launch = calm ? 0 : launch + (wantLaunch - launch) * (1 - exp(-dt * 5));
    top += (wantTop - top) * k;
    floor += (wantFloor - floor) * k;
    aim();

    for (const n of PAINTS) now[n].lerp(want[n], c);
    (scene.background as THREE.Color).copy(now.room).multiplyScalar(0.14);
    scene.fog!.color.copy(scene.background as THREE.Color);
    glass.color.copy(now.room).multiplyScalar(0.1);
    sky.room.value.copy(scene.background as THREE.Color);
    sky.near.value.copy(now.room).lerp(now.glow, 0.12).multiplyScalar(0.5);
    sky.far.value.copy(now.also).multiplyScalar(0.17);
    air.uniforms.c.value.copy(now.glow);
    land.color.copy(now.room).lerp(now.also, 0.12).multiplyScalar(0.7);
    for (const m of [pool.material, lines, auraInk, bloom.material]) m.color.copy(now.glow);
    side.color.copy(now.also);
    back.color.copy(now.glow);
    pool.material.opacity = 0.5 + level * 0.25;
    if (!calm) {
      sky.drift.value.set(t * 0.001, -t * 0.0015);
      stars.rotation.y = t * 0.002;
      world.rotation.y = t * 0.012;
    }

    const loud = !talking.size || calm ? 0.12 : 0.45 + 0.55 * abs(sin(t * 7.3) * sin(t * 3.1 + 1));
    level += (loud - level) * (1 - exp(-dt * 11));
    placeFriends(t, k);
    const orbit = width >= 760 ? 1.68 : 1.44;
    crew.forEach((f, i) => {
      f.voice += ((talking.has(f.friend.id) ? 1 : 0) - f.voice) * k;
      f.size += (1 - f.size) * (calm ? 1 : k);
      f.coin.position.set(sin(f.angle) * orbit, PAD + 0.13 + (calm ? 0 : sin(t * 1.2 + i * 2) * 0.05) + f.voice * 0.07 + f.rise + sin(f.hop * PI) * 0.42, RING + cos(f.angle) * orbit);
      f.hop = max(0, f.hop - dt * 1.7);
      f.coin.quaternion.copy(cam.quaternion);
      f.coin.scale.setScalar(max(0.001, f.size * (1 + f.voice * 0.28) * (1 - launch)));
      f.glow.material.opacity = f.voice * (0.35 + level * 0.5);
      f.edge.emissiveIntensity = (f.friend.away ? 0.2 : 0.7) + f.voice * 2;
    });
    drawAura(t);

    stands.forEach((s, i) => {
      s.lift += ((i === here && !held ? 1 : 0) - s.lift) * k;
      const sway = sin(t * 0.45 + s.seed) * 0.34 * s.lift + (1 - s.lift) * sin(t * 0.2 + s.seed);
      s.pad.position.y = s.under.position.y = PAD - 0.32 + s.lift * 0.05 + (calm ? 0 : sin(t * 0.9 + s.seed) * 0.045);
      for (const o of [s.item, s.shade]) {
        o.rotation.y = calm ? 0 : sway;
        o.scale.setScalar(0.86 + s.lift * 0.14);
      }
      // Only the game in front has a reflection worth drawing.
      s.flip.visible = s.lift > 0.04;
      if (s.tap) {
        s.tap += dt / 1.35;
        if (s.tap >= 1) s.tap = 0;
      }
      if (!calm && s.lift > 0.05) move[GAMES[i].id]?.(t, level, dt, max(0, s.tap));
    });

    worlds.beat({ t, turn, now, aspect: width / height });
    life.beat({ t, dt, now, level, cam, px, py, rest: ms - touched > 2600, launch });

    if (sparks) {
      const s = (sparks.t += dt), p = spark.geometry.attributes.position;
      sparks.v.forEach((v, i) => p.setXYZ(i, v[0] * s, max(0.03, PAD + 0.3 + v[1] * s - 2.2 * s * s), RING + v[2] * s));
      p.needsUpdate = true;
      spark.material.opacity = max(0, 1 - s / 1.3);
      if (s > 1.3) sparks = null;
    }
    gl.shadowMap.needsUpdate = drawn % shadowEvery === 0;
    drawn += 1;
    gl.render(scene, cam);
  };

  const tick = (ms: number) => {
    frame = requestAnimationFrame(tick);
    watchSpeed(ms - lastBeat);
    lastBeat = ms;
    // Left alone on a phone, every other picture is enough, and the battery lasts longer.
    if (touch && !held && ms - touched > 4000 && ms - last < 30) return;
    const dt = min(0.05, (ms - last) / 1000);
    last = ms;
    draw(ms, dt);
  };
  const run = (on: boolean) => {
    cancelAnimationFrame(frame);
    if (!on) return;
    last = lastBeat = performance.now();
    beats = [];
    frame = requestAnimationFrame(tick);
  };

  const dispose = () => {
    run(false);
    watcher.disconnect();
    canvas.removeEventListener('webglcontextlost', onLost);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    close();
  };

  size();
  const watcher = new ResizeObserver(() => {
    size();
    // A paused arcade still has to fit the new shape.
    if (paused) draw(last, 0);
  });
  // Hidden pieces get ready too, or the first turn to each of them would stutter.
  await gl.compileAsync(scene, cam);
  if (signal.aborted) {
    dispose();
    return null;
  }
  host.append(canvas);
  watcher.observe(host);
  draw(performance.now(), 0.05);
  run(true);

  return {
    show,
    setFriends,
    setTalking: (ids) => void (talking = new Set(ids)),
    setSpace: (nextTop, nextFloor) => {
      wantTop = nextTop;
      wantFloor = nextFloor;
    },
    dive: (amount) => void (wantLaunch = amount),
    pause: (on) => {
      if (paused === on) return;
      paused = on;
      run(!on);
    },
    dispose,
  };
}
