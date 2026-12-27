// What every game's world has in common: a sky, light, a camera that keeps clear of the words, and good manners on slow phones.
import * as THREE from 'three';
import { halo, lettering } from '../lobby/arcade/things';
import { bakeStudio, cloud, scrap, warmShaders } from '../lobby/arcade/studio';

const { PI, sin, cos, min, max, random, sqrt, tan } = Math;

export interface WorldOptions {
  /** The typeface for words painted into the scene. */
  font: string;
  /** Reduced motion: only what the game needs to be understood may move. */
  calm: boolean;
  /** Never fall back to the flat version for being slow, because the player asked for 3D. */
  insist: boolean;
  /** The main board: rather a slow picture than another one, unless it cannot be played at all. */
  patient?: boolean;
  /** This device cannot keep up, or lost its graphics. */
  onGiveUp: (reason: 'slow' | 'lost') => void;
}

export interface Set3D {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  calm: boolean;
  /** Values the sky's paint reads. */
  sky: Record<string, THREE.IUniform>;
  /** Stops building if the page has moved on. Also lets the page answer taps between two heavy pieces. */
  stopped: () => Promise<boolean>;
}

export interface Scenery {
  /** Moves everything on, just before a picture is drawn. */
  beat: (t: number, dt: number, view: View) => void;
  /** Somebody tapped the picture: `hit` finds the first of these things under the finger. */
  tap?: (hit: (things: THREE.Object3D[]) => THREE.Object3D | null) => void;
  /** A finger or the mouse pulled the picture this far, as a share of its size. */
  drag?: (x: number, y: number) => void;
  /** Two fingers or the wheel: above 1 is closer. */
  zoom?: (by: number) => void;
}

export interface View {
  width: number;
  height: number;
  /** The clear space the words leave, in pixels from the top. */
  top: number;
  floor: number;
  /** Points the camera so that `focus` sits in the middle of the clear space and `tall` by `wide` of the world fits in it. */
  frame: (focus: THREE.Vector3, from: THREE.Vector3, tall: number, wide: number, shiftX?: number) => void;
}

export interface World {
  /** Draws one picture. Only for games with a heartbeat of their own; the rest call `run`. */
  draw: (ms: number) => void;
  run: (on: boolean) => void;
  setSpace: (top: number, floor: number) => void;
  dispose: () => void;
}

/** A colour as the screen shows it, which is what the skies are painted in. */
export const flat = (color: string) => new THREE.Color(color).convertLinearToSRGB();

const SKY = `varying vec3 d;varying vec2 u;uniform sampler2D a,b;uniform float t;
vec3 mist(float s){return texture2D(a,u+vec2(t*s,0.)).rgb;}
vec3 haze(float s){return texture2D(b,u-vec2(t*s,0.)).rgb;}`;

let open = 0;
/**
 * The page has a sky of its own, painted afresh sixty times a second. Nobody
 * sees that behind a world, and on a cheap phone it took a third of the time,
 * so it stands still until the last world has closed.
 */
const coverPage = (by: 1 | -1) => {
  open += by;
  (window as { pauseStarfield?: boolean }).pauseStarfield = open > 0;
};

/**
 * Opens a world inside `host`, on a canvas of its own.
 *
 * `paint` is the body of the sky: it gets `vec3 v`, the direction being looked
 * in, and must set `vec3 c`. Resolves with null if `signal` stopped it on the
 * way, and throws if this device has no 3D.
 */
export async function openWorld(
  host: HTMLElement,
  options: WorldOptions,
  signal: AbortSignal,
  paint: {
    declare?: string;
    sky: Record<string, THREE.IUniform>;
    body: string;
    stars?: number;
    /** The sky is endless: it stays put when the camera travels, and nothing can be behind it. */
    endless?: boolean;
    /** Fingers turn the picture instead of scrolling the page. */
    grab?: boolean;
    /** Off when nothing in this world is made of three's own shiny stuff, which would reflect them. They take a while to set up. */
    lamps?: boolean;
  },
  build: (set: Set3D) => Promise<Scenery | null>
): Promise<World | null> {
  const { calm } = options;
  lettering.family = options.font;
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', display: 'block', width: '100%', height: '100%', touchAction: paint.grab ? 'none' : 'pan-y' });
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = THREE.NeutralToneMapping;
  // Asking after every shader holds the page up for about a second.
  gl.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 0.1, 200), studio = paint.lamps === false ? null : bakeStudio(gl);
  scene.environment = studio?.texture ?? null;

  const close = () => {
    scrap(scene);
    studio?.dispose();
    gl.dispose();
    // Phones allow only a few of these at once, and the next game wants one.
    if (!gl.getContext().isContextLost()) gl.forceContextLoss();
    canvas.remove();
  };
  const stopped = async () => {
    await new Promise<void>((next) => setTimeout(next));
    return signal.aborted;
  };

  // ---- Sky ----
  const sky: Record<string, THREE.IUniform> = { ...paint.sky, a: { value: null }, b: { value: null }, t: { value: 0 } };
  for (const [layer, seed] of [['a', 77], ['b', 4021]] as const) {
    if (await stopped()) return close(), null;
    const map = cloud(seed);
    map.wrapS = THREE.RepeatWrapping;
    map.colorSpace = THREE.NoColorSpace;
    sky[layer].value = map;
  }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(90, 40, 24),
    new THREE.ShaderMaterial({
      uniforms: sky,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 d;varying vec2 u;void main(){d=position;u=uv;${paint.endless ? 'gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;' : 'gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);'}}`,
      fragmentShader: `${SKY}${paint.declare ?? ''}void main(){vec3 v=normalize(d),c;${paint.body}gl_FragColor=vec4(c,1.);}`,
    })
  );
  // After everything solid, so the parts nobody sees are never worked out.
  dome.renderOrder = 1;
  dome.frustumCulled = !paint.endless;
  scene.add(dome);
  const stars = paint.stars ?? 0;
  if (stars) {
    const p = new Float32Array(stars * 3), ink = new Float32Array(stars * 3);
    for (let i = 0; i < stars; i += 1) {
      const a = random() * PI * 2, y = 0.04 + random() ** 0.8 * 0.94, r = sqrt(1 - y * y), k = 0.25 + random() ** 3 * 0.75;
      p.set([cos(a) * r * 80, y * 80, sin(a) * r * 80], i * 3);
      ink.set([k, k, k], i * 3);
    }
    const dots = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)).setAttribute('color', new THREE.BufferAttribute(ink, 3)),
      new THREE.PointsMaterial({ size: 0.95, map: halo, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
    );
    dots.renderOrder = 2;
    scene.add(dots);
  }

  const scenery = await build({ gl, scene, cam, calm, sky, stopped });
  if (!scenery || signal.aborted) return close(), null;

  // ---- Size and camera ----
  const full = min(window.devicePixelRatio || 1, 2);
  let sharp = full, softer = true, easy = 0, climbs = 3, last = 0, lastBeat = 0, frame = 0, strain = 0, beats: number[] = [];
  const want = { top: 0, floor: 0 };
  const view: View = {
    width: 1,
    height: 1,
    top: 0,
    floor: 0,
    frame: (focus, from, tall, wide, shiftX = 0) => {
      const clear = max(80, view.floor - view.top), half = tan((cam.fov * PI) / 360);
      // Pixels for one step of the world, so both the height and the width fit the clear space.
      const unit = min(clear / tall, view.width / wide);
      const away = view.height / (2 * half * unit);
      cam.position.copy(from).normalize().multiplyScalar(away).add(focus);
      cam.lookAt(focus);
      cam.setViewOffset(view.width, view.height, -shiftX * view.width, view.height / 2 - (view.top + clear / 2), view.width, view.height);
    },
  };
  const size = () => {
    view.width = max(1, host.clientWidth);
    view.height = max(1, host.clientHeight);
    if (!want.floor) view.floor = view.height;
    gl.setPixelRatio(sharp);
    gl.setSize(view.width, view.height, false);
    cam.aspect = view.width / view.height;
    cam.updateProjectionMatrix();
  };

  // ---- Drawing ----
  const picture = (ms: number, dt: number) => {
    const t = ms / 1000, k = calm ? 1 : 1 - Math.exp(-dt * 5);
    sky.t.value = calm ? 0 : t;
    view.top += (want.top - view.top) * k;
    view.floor += ((want.floor || view.height) - view.floor) * k;
    scenery.beat(t, dt, view);
    gl.render(scene, cam);
  };
  /** How long one picture really takes, waiting for the graphics chip to finish. */
  const pixel = new Uint8Array(4), context = gl.getContext();
  const once = () => {
    const began = performance.now();
    gl.render(scene, cam);
    context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
    return performance.now() - began;
  };
  /**
   * A slow device gets a softer picture first, then the flat version.
   *
   * Browsers also slow down a window that is covered up or saving power, which
   * says nothing about the device, so the drawing itself has to be slow too.
   */
  const watchSpeed = (gap: number) => {
    if (gap > 500 || beats.push(gap) < 40) return;
    const mid = beats.sort((a, b) => a - b)[20];
    beats = [];
    const cost = mid > 24 ? min(once(), once()) : 0;
    if (cost < 17) {
      strain = 0;
      easy = mid < 19 ? easy + 1 : 0;
      // It was only busy for a moment, as phones are when something new opens. Back to sharp, but not for ever if that keeps going wrong.
      if (easy < 4 || sharp >= full || !climbs) return;
      easy = 0;
      climbs -= 1;
      sharp = min(full, sharp + 0.5);
      return size();
    }
    easy = 0;
    // Any softer than this is easy to see on a phone, so only to save one that is crawling.
    if (sharp <= 1.5 && window.devicePixelRatio >= 1.5 && cost < 30) return void (strain = 0);
    // On a computer screen a little under 1 is hard to see. On a phone it would be a blur.
    const next = sharp > 1 ? max(1, sharp - 0.5) : window.devicePixelRatio < 1.5 ? min(sharp, 0.8) : sharp;
    if (softer && next < sharp) {
      const was = sharp;
      sharp = next;
      size();
      if (min(once(), once()) < cost * 0.88) return;
      // That was not it: something other than the number of dots takes the time. Then it may as well stay sharp.
      softer = false;
      sharp = was;
      size();
    }
    if (cost > (options.patient ? 160 : 50) && !options.insist) {
      strain += 1;
      if (strain === (options.patient ? 3 : 2)) options.onGiveUp('slow');
    } else strain = 0;
  };
  const draw = (ms: number) => {
    if (lastBeat) watchSpeed(ms - lastBeat);
    lastBeat = ms;
    const dt = min(0.05, max(0, (ms - last) / 1000));
    last = ms;
    picture(ms, dt);
  };
  const tick = (ms: number) => {
    frame = requestAnimationFrame(tick);
    draw(ms);
  };
  const run = (on: boolean) => {
    cancelAnimationFrame(frame);
    lastBeat = 0;
    beats = [];
    if (!on) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  // ---- Touch ----
  const ray = new THREE.Raycaster(), at = new THREE.Vector2();
  /** Fingers on the picture, and how far they have pulled it since they came down. */
  const fingers = new Map<number, { x: number; y: number }>();
  let pulled = 0;
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const onDown = (e: PointerEvent) => {
    if (!fingers.size) pulled = 0;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onMove = (e: PointerEvent) => {
    // The mouse was let go somewhere else.
    if (e.pointerType === 'mouse' && !e.buttons) fingers.clear();
    const from = fingers.get(e.pointerId);
    if (!from) return;
    const x = e.clientX - from.x, y = e.clientY - from.y, wide = spread();
    pulled += Math.abs(x) + Math.abs(y);
    Object.assign(from, { x: e.clientX, y: e.clientY });
    if (fingers.size > 1) {
      if (wide > 10) scenery.zoom?.(spread() / wide);
    } else if (pulled > 8) {
      // Keep the pull even when the finger leaves the picture. A tap must not do this, or it would never become a click.
      if (!canvas.hasPointerCapture(e.pointerId)) canvas.setPointerCapture(e.pointerId);
      scenery.drag?.(x / view.width, y / view.height);
    }
  };
  const onUp = (e: PointerEvent) => void fingers.delete(e.pointerId);
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    scenery.zoom?.(Math.exp(-max(-60, min(60, e.deltaY)) * 0.0022));
  };
  if (scenery.drag) {
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    for (const end of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(end, onUp);
  }
  if (scenery.zoom && paint.grab) canvas.addEventListener('wheel', onWheel, { passive: false });
  const onClick = (e: MouseEvent) => {
    // The end of a pull is not a tap.
    if (pulled > 8) return void (pulled = 0);
    const box = canvas.getBoundingClientRect();
    at.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(at, cam);
    scenery.tap?.((things) => {
      const first = ray.intersectObjects(things, true)[0];
      // For things made of many copies: which of them it was.
      if (first) first.object.userData.instance = first.instanceId;
      return first?.object ?? null;
    });
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    options.onGiveUp('lost');
  };
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('webglcontextlost', onLost);
  const watcher = new ResizeObserver(size);
  let shown = false;
  const dispose = () => {
    if (shown) coverPage(-1);
    shown = false;
    run(false);
    watcher.disconnect();
    canvas.removeEventListener('webglcontextlost', onLost);
    close();
  };

  size();
  view.floor = view.height;
  // Hidden pieces get ready too, or the first time each one shows would stutter.
  await warmShaders(gl, scene, cam, signal);
  if (signal.aborted) return dispose(), null;
  host.prepend(canvas);
  coverPage(1);
  shown = true;
  watcher.observe(host);
  last = performance.now();
  return {
    draw,
    run,
    setSpace: (top, floor) => {
      // The first answer is where it starts, not somewhere to slide to.
      if (!want.floor) Object.assign(view, { top, floor });
      Object.assign(want, { top, floor });
    },
    dispose,
  };
}

// ---- Things more than one world uses ----
/** A cloud of sparks, or of paper when it does not glow. `fire` throws it from a place. */
export const bits = (scene: THREE.Scene, n: number, size: number, glow = true) => {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)).setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const o = new THREE.Points(g, new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false, opacity: 0, fog: false, toneMapped: false, ...(glow ? { map: halo, blending: THREE.AdditiveBlending } : {}) }));
  o.frustumCulled = false;
  o.renderOrder = 6;
  scene.add(o);
  let age = 9, life = 1, fall = 3, fly: number[][] = [];
  const from = new THREE.Vector3(), ink = new THREE.Color();
  return {
    fire: (at: THREE.Vector3, colors: string[], push: number, opt: { up?: number; fall?: number; life?: number; along?: number } = {}) => {
      from.copy(at);
      age = 0;
      life = opt.life ?? 1.3;
      fall = opt.fall ?? 3;
      fly = Array.from({ length: n }, (_, i) => {
        ink.set(colors[i % colors.length]);
        g.attributes.color.setXYZ(i, ink.r, ink.g, ink.b);
        const a = random() * PI * 2, y = random() * 2 - 1, r = sqrt(1 - y * y), s = push * (0.3 + random() * 0.7);
        return [cos(a) * r * s + (opt.along ?? 0), y * s + (opt.up ?? 0), sin(a) * r * s];
      });
      g.attributes.color.needsUpdate = true;
    },
    beat: (dt: number) => {
      if (age > life) {
        o.material.opacity = 0;
        return;
      }
      age += dt;
      fly.forEach((v, i) => g.attributes.position.setXYZ(i, from.x + v[0] * age, from.y + v[1] * age - fall * age * age, from.z + v[2] * age));
      g.attributes.position.needsUpdate = true;
      o.material.opacity = max(0, 1 - (age / life) ** 2);
    },
  };
};
