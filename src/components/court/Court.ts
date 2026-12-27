import * as THREE from 'three';
import { Cosmos } from './cosmos';
import { Crowd, Person } from './people';
import { ease, painted } from './shapes';

/**
 * The room every table game is played in: a round stone platform in orbit, the light, the camera,
 * the touch, and everybody who watches. A game builds its own board on top and says what a tap means.
 *
 * It decides nothing about the game. The game tells it what is true and it shows that.
 */

/** The size of the canvas, and the part of it that nothing else covers, in pixels. */
export interface Space {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface CourtEvents {
  /** The player has walked round the board, or is back in their seat. */
  onTurned: (turned: boolean) => void;
  /** This device cannot keep up, or lost its graphics. */
  onGiveUp: (reason: 'slow' | 'lost') => void;
}

const std = (color: string, metalness: number, roughness: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });

export const makeMaterials = () => ({
  gold: std('#e9b64f', 1, 0.2),
  black: new THREE.MeshPhysicalMaterial({ color: '#0c0b10', roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }),
  onyx: std('#1b130a', 0.5, 0.35),
  brass: std('#c08f3a', 1, 0.3),
  stone: std('#10101a', 0.1, 0.62),
  cloth: std('#1a1826', 0, 0.8),
  velvet: std('#231a30', 0, 0.95),
  skin: ['#6b4326', '#8a5a34', '#4e2f1b', '#9c6a40'].map((c) => std(c, 0.1, 0.55)),
});
export type Materials = ReturnType<typeof makeMaterials>;

interface Tween {
  start: number;
  duration: number;
  step: (t: number) => void;
  done?: () => void;
}

/** How high the platform stands, below the board at nought. */
export const STEP = -0.31;
export const FLOOR = -0.78;
const EDGE_OF_STONE = 7.75;
const FAR = 23;
const MAX_TURN = 1.15;

export abstract class Court {
  protected gl: THREE.WebGLRenderer;
  protected scene = new THREE.Scene();
  protected camera = new THREE.PerspectiveCamera(36, 1, 1, 700);
  protected M = makeMaterials();
  /** What the player looks at, from their own side. Turn it round to seat them opposite. */
  protected arena = new THREE.Group();
  protected cosmos: Cosmos;
  protected crowd: Crowd;
  /** What everybody watches, in the world. */
  protected focus = new THREE.Vector3();
  protected disposed = false;

  /** These have to stay in view. */
  protected abstract corners: THREE.Vector3[];
  /** How far the player leans over the board: 0 is straight above it. */
  protected lean = 0.82;
  /** How much of the free height the board may take, from 0 to 1. Left out, the beings get a good part of the sky. */
  protected share?: number;

  private owned: { dispose: () => void }[] = [];
  private key = new THREE.SpotLight('#fff0d2', 1150, 40, 0.52, 0.55, 2);
  private tweens: Tween[] = [];
  private space: Space | null = null;
  private shift = { x: 0, y: 0 };
  private eye = { a: 0, p: 0.82, d: FAR, x: 0, y: 0, z: 0 };
  private goal = { ...this.eye };
  private turned = false;
  private framed = false;
  private dust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;

  private frame = 0;
  private before = 0;
  private slow = 0;
  private grade = 0;
  private dpr = Math.min(2, window.devicePixelRatio || 1);
  private fingers = new Map<number, { x: number; y: number }>();
  private hand: { x: number; y: number; a: number; p: number; moved: boolean; holds: boolean; pinch?: number; d: number; mouse: boolean } | null = null;
  private ray = new THREE.Raycaster();

  constructor(protected canvas: HTMLCanvasElement, private happens: CourtEvents, protected calm: boolean) {
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.12;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.shadowMap.autoUpdate = false;
    this.scene.background = new THREE.Color('#04050c');

    // Polished gold only looks like gold when it has something to reflect, so there is a hidden room
    // of glowing panes for every surface to mirror: warm ones above, and the cold of space behind.
    const room = new THREE.Scene();
    room.background = new THREE.Color('#171322');
    const pane = (w: number, h: number, x: number, y: number, z: number, power: number, color = '#ffe9c4') => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    pane(7, 3, 0, 9, 2, 8);
    pane(16, 16, 0, 11, 0, 1.1, '#ffdca0');
    pane(18, 3, 0, 2.2, 11, 1.4, '#ffd9a0');
    pane(3, 14, 11, 2, 5, 1, '#ffd9a0');
    pane(2, 8, -9, 3, 3, 6);
    pane(1.4, 8, 9, 3, -2, 4.6, '#b9cdff');
    pane(8, 1, 0, 3, -10, 5, '#ffb070');
    pane(3, 1.2, 4, 5, 9, 4);
    pane(9, 2, 0, -8, 5, 1.3, '#5f86ff');
    const baker = new THREE.PMREMGenerator(gl);
    this.scene.environment = this.own(baker.fromScene(room, 0.025)).texture;
    baker.dispose();
    room.traverse((o) => {
      const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      m.geometry?.dispose();
      m.material?.dispose();
    });

    const { key } = this;
    key.position.set(-5.5, 14, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 6;
    key.shadow.camera.far = 26;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    const rim = new THREE.SpotLight('#8fb0ff', 80, 40, 0.65, 0.9, 2);
    rim.position.set(8, 5, -11);
    this.scene.add(key, key.target, rim, rim.target, new THREE.HemisphereLight('#c9d3ff', '#0c0a1c', 0.6), this.arena);

    this.buildPlatform();
    this.crowd = new Crowd(this.M, this.mesh, FLOOR);
    this.cosmos = new Cosmos(calm, () => this.wake());
    this.scene.add(this.crowd.root, this.cosmos.root);

    const n = 110;
    const at = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) at.set([Math.random() * 16 - 8, Math.random() * 6, Math.random() * 16 - 9], i * 3);
    const motes = this.own(new THREE.BufferGeometry());
    motes.setAttribute('position', new THREE.BufferAttribute(at, 3));
    this.dust = new THREE.Points(motes, this.own(new THREE.PointsMaterial({ color: '#ffd98c', size: 0.035, transparent: true, opacity: 0.5, depthWrite: false })));
    this.scene.add(this.dust);

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('touchstart', this.onTouch, { passive: false });
    canvas.addEventListener('touchmove', this.onTouch, { passive: false });
    canvas.addEventListener('webglcontextlost', this.onLost);
    document.addEventListener('visibilitychange', this.wake);
  }

  // ── For the games ─────────────────────────────────────────────────────────

  protected own<T extends { dispose: () => void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  protected mesh = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, cast = true): THREE.Mesh => {
    const o = new THREE.Mesh(g, m as THREE.Material);
    o.position.set(x, y, z);
    o.castShadow = cast;
    o.receiveShadow = true;
    return o;
  };

  /** Moves something over time. */
  protected run(ms: number, step: (t: number) => void, done?: () => void, wait = 0): void {
    this.tweens.push({ start: performance.now() + (this.calm ? 0 : wait), duration: this.calm ? 1 : Math.max(1, ms), step, done });
    this.wake();
  }

  /** Slides something from where it is, over a hill as high as `high`. */
  protected glide(thing: THREE.Object3D, to: THREE.Vector3, ms: number, high: number, done?: () => void, wait = 0): void {
    let from: THREE.Vector3 | null = null;
    this.run(
      ms,
      (t) => {
        from ??= thing.position.clone();
        thing.position.lerpVectors(from, to, ease(t));
        thing.position.y += Math.sin(t * Math.PI) * high;
      },
      done,
      wait
    );
  }

  /** Jumps every movement to its end. Ending one can begin another, so it goes round until none are left. */
  protected finish(): void {
    for (let i = 0; i < 9 && this.tweens.length; i += 1) {
      const running = this.tweens;
      this.tweens = [];
      running.forEach((t) => {
        t.step(1);
        t.done?.();
      });
    }
  }

  get moving(): boolean {
    return this.tweens.length > 0;
  }

  /** Gold dust thrown up from a spot on the board. */
  protected burst(parent: THREE.Object3D, x: number, z: number, power = 1): void {
    if (this.calm) return;
    const n = Math.round(170 * power);
    const p = new Float32Array(n * 3);
    const speed = Array.from({ length: n }, () => {
      const [a, s] = [Math.random() * 7, (0.8 + Math.random() * 2.6) * power];
      return [Math.cos(a) * s, (2.4 + Math.random() * 4.6) * power ** 0.6, Math.sin(a) * s];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.PointsMaterial({ color: '#ffcf6a', size: 0.085, transparent: true, depthWrite: false });
    const o = new THREE.Points(g, m);
    parent.add(o);
    this.run(
      2300,
      (t) => {
        const s = t * 2.3;
        speed.forEach((q, i) => p.set([x + q[0] * s, Math.max(0.03, 0.6 + q[1] * s - 4.2 * s * s), z + q[2] * s], i * 3));
        g.attributes.position.needsUpdate = true;
        m.opacity = 1 - t * t;
      },
      () => {
        parent.remove(o);
        g.dispose();
        m.dispose();
      }
    );
  }

  protected people(list: Person[]): void {
    this.crowd.sync(list, this.camera.aspect < 0.8);
    this.shadows();
  }

  /** Leans in on a spot, holds, and leans back. */
  protected closeUp(x: number, z: number, ms: number, wait = 0): void {
    if (this.calm) return;
    this.run(ms, (t) => Object.assign(this.goal, t > 0 && t < 0.72 ? { x: x * 0.7, z: z * 0.7, d: FAR * 0.6 } : { x: 0, z: 0, d: FAR }), () => Object.assign(this.goal, { x: 0, y: 0, z: 0, d: FAR }), wait);
  }

  protected shadows(): void {
    this.gl.shadowMap.needsUpdate = true;
    this.wake();
  }

  /** Called with what is under the finger. Return true to pick something up. */
  protected abstract press(ray: THREE.Raycaster): boolean;
  protected drag(_ray: THREE.Raycaster): void {}
  /** `moved` is false for a tap. */
  protected drop(_ray: THREE.Raycaster, _moved: boolean): void {}
  protected abstract tap(ray: THREE.Raycaster): void;
  /** Whether the mouse is over something that can be used. */
  protected over(_ray: THREE.Raycaster): boolean {
    return false;
  }
  protected each(_now: number, _dt: number): void {}

  // ── The platform ──────────────────────────────────────────────────────────

  private buildPlatform(): void {
    const { M, mesh } = this;
    const hoop = (r: number, t: number, y: number, m = M.brass) => {
      const e = mesh(this.own(new THREE.TorusGeometry(r, t, 8, 140)), m, 0, y, 0, false);
      e.rotation.x = Math.PI / 2;
      this.scene.add(e);
    };
    const inlay = this.own(
      painted(1024, 1024, (c) => {
        c.fillStyle = '#12121d';
        c.fillRect(0, 0, 1024, 1024);
        c.translate(512, 512);
        const unit = 512 / EDGE_OF_STONE;
        c.strokeStyle = c.fillStyle = '#b98a37';
        for (const [r, w] of [[7.2, 2], [7.6, 4]]) {
          c.lineWidth = w;
          c.beginPath();
          c.arc(0, 0, r * unit, 0, 7);
          c.stroke();
        }
        // The phases of the moon run round the stone.
        for (let i = 0; i < 32; i += 1) {
          c.save();
          c.rotate((i / 32) * Math.PI * 2);
          c.translate(7.4 * unit, 0);
          const k = Math.cos((i / 16) * Math.PI);
          c.beginPath();
          c.arc(0, 0, 8, -Math.PI / 2, Math.PI / 2);
          c.ellipse(0, 0, Math.abs(k) * 8, 8, 0, Math.PI / 2, -Math.PI / 2, k > 0);
          c.fill();
          c.restore();
        }
      })
    );
    const top = mesh(this.own(new THREE.CircleGeometry(EDGE_OF_STONE, 96)), this.own(std('#ffffff', 0.2, 0.62, { map: inlay })), 0, FLOOR, 0, false);
    top.rotation.x = -Math.PI / 2;
    const step = mesh(this.own(new THREE.CylinderGeometry(6.95, 6.95, 0.47, 96)), M.stone, 0, FLOOR + 0.235, 0);
    // Seen from outside it is a rock with its top cut flat.
    const under = this.own(new THREE.CylinderGeometry(EDGE_OF_STONE, 1.2, 7, 40, 9, true).translate(0, -3.5, 0));
    const p = under.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const a = Math.atan2(x, z);
      const rough = y > -0.4 ? 1 : 1 + 0.12 * Math.sin(a * 5 + y * 2) + 0.09 * Math.sin(a * 11 - y * 3.3) + 0.05 * Math.sin(a * 23 + y * 7);
      p.setXYZ(i, x * rough, y, z * rough);
    }
    under.computeVertexNormals();
    this.scene.add(top, step, mesh(under, M.stone, 0, FLOOR, 0, false));
    hoop(6.95, 0.035, STEP);
    hoop(EDGE_OF_STONE, 0.05, FLOOR, M.gold);
  }

  // ── Camera ────────────────────────────────────────────────────────────────

  /** Fits the board into the free part of the screen and arranges the sky round it. */
  resize(space: Space): void {
    if (!space.width || !space.height) return;
    const same = this.space && space.width === this.space.width && space.height === this.space.height;
    this.space = space;
    if (!same) {
      this.gl.setPixelRatio(this.dpr);
      this.gl.setSize(space.width, space.height, false);
    }
    this.fit();
  }

  /** Changes how far the player leans over the board. */
  protected leanTo(lean: number): void {
    if (lean === this.lean) return;
    this.lean = lean;
    this.goal.p = lean;
    this.fit();
  }

  private fit(): void {
    const s = this.space;
    if (!s) return;
    const { camera } = this;
    const [w, h] = [s.width, s.height];
    const home = { a: 0, p: this.lean, d: FAR, x: 0, y: 0, z: 0 };
    // The picture is framed for this lean, so the player has to be standing there too.
    if (!this.turned) this.goal.p = this.lean;
    if (!this.framed) this.eye.p = this.lean;
    this.framed = true;
    camera.aspect = w / h;
    camera.clearViewOffset();
    const seen = (tan: number) => {
      camera.fov = (Math.atan(tan) * 360) / Math.PI;
      camera.updateProjectionMatrix();
      this.stand(home);
      const all = this.corners.map((c) => c.clone().project(camera)).map((p) => ({ x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h }));
      return { left: Math.min(...all.map((p) => p.x)), right: Math.max(...all.map((p) => p.x)), top: Math.min(...all.map((p) => p.y)), bottom: Math.max(...all.map((p) => p.y)) };
    };
    const [wide, high] = [s.right - s.left - 8, s.bottom - s.top - 4];
    // The beings need some sky, but a small screen gives it to the board first.
    const share = this.share ?? (high < 325 ? 0.9 : high < 440 ? 0.66 : 0.6);
    let [small, big] = [0.05, 3];
    for (let i = 0; i < 18; i += 1) {
      const mid = (small + big) / 2;
      const b = seen(mid);
      if (b.right - b.left > wide || b.bottom - b.top > high * share) small = mid;
      else big = mid;
    }
    const b = seen(big);
    this.shift = { x: (s.left + s.right) / 2 - (b.left + b.right) / 2, y: s.bottom - 4 - b.bottom };
    camera.setViewOffset(w, h, -this.shift.x, -this.shift.y, w, h);
    this.stand(home);
    const back = ((1 - new THREE.Vector3(0, FLOOR, -EDGE_OF_STONE).project(camera).y) / 2) * h;
    this.cosmos.place(camera, { w, h, horizon: back - Math.max(16, h * 0.035), top: Math.min(s.top, h * 0.1) * 0.5, left: s.left, right: s.right });
    this.shadows();
  }

  private stand(e: typeof this.eye): void {
    const { camera } = this;
    camera.position.set(e.x + Math.sin(e.a) * Math.sin(e.p) * e.d, e.y + Math.cos(e.p) * e.d, e.z + Math.cos(e.a) * Math.sin(e.p) * e.d);
    camera.lookAt(e.x, e.y, e.z);
    camera.updateMatrixWorld();
  }

  resetView(): void {
    Object.assign(this.goal, { a: 0, p: this.lean, d: FAR, x: 0, y: 0, z: 0 });
    this.tellTurned();
    this.wake();
  }

  private tellTurned(): void {
    const now = Math.abs(this.goal.a) > 0.03 || Math.abs(this.goal.p - this.lean) > 0.03 || Math.abs(this.goal.d - FAR) > 0.5;
    if (now === this.turned) return;
    this.turned = now;
    this.happens.onTurned(now);
  }

  /** Where a point in the world is on the canvas, in CSS pixels. */
  protected where(point: THREE.Vector3): { x: number; y: number } {
    this.stand(this.eye);
    const p = point.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - p.y) / 2) * this.canvas.clientHeight };
  }

  // ── Drawing: smooth when something moves, gentle when nothing does ────────

  protected wake = (): void => {
    if (this.frame || this.disposed || document.hidden) return;
    this.frame = requestAnimationFrame(this.tick);
  };

  private tick = (now: number): void => {
    this.frame = 0;
    if (this.disposed) return;
    const { eye, goal, calm } = this;
    const away = Math.abs(goal.a - eye.a) + Math.abs(goal.p - eye.p) + Math.abs(goal.d - eye.d) * 0.1 + Math.abs(goal.x - eye.x) + Math.abs(goal.z - eye.z);
    const busy = this.tweens.length > 0 || !!this.hand || away > 0.004;
    // With nothing going on, half as many pictures a second is enough for people breathing.
    if (!busy && !calm && now - this.before < 31) return this.wake();
    const dt = Math.min(0.1, (now - this.before) / 1000);
    this.before = now;

    if (this.tweens.length) {
      const running = this.tweens;
      this.tweens = [];
      const time = performance.now();
      for (const tween of running) {
        const t = (time - tween.start) / tween.duration;
        if (t < 0) this.tweens.push(tween);
        else if (t < 1) {
          tween.step(t);
          this.tweens.push(tween);
        } else {
          tween.step(1);
          tween.done?.();
        }
      }
      this.gl.shadowMap.needsUpdate = true;
    }
    if (this.hand?.holds) this.gl.shadowMap.needsUpdate = true;

    const k = calm ? 1 : 1 - Math.exp(-dt * (this.hand ? 18 : 3.6));
    for (const n of Object.keys(eye) as (keyof typeof eye)[]) eye[n] += (goal[n] - eye[n]) * k;
    this.stand(eye);
    this.each(now, dt);
    this.cosmos.tick(now, dt, this.camera, this.focus, eye.a, this.dpr);
    if (!calm) {
      this.crowd.tick(now, this.focus);
      const p = this.dust.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 1) {
        const y = p.getY(i) - dt * 0.06;
        p.setY(i, y < 0 ? 6 : y);
        p.setX(i, p.getX(i) + Math.sin(now / 3000 + i) * 0.0015);
      }
      p.needsUpdate = true;
    }
    this.gl.render(this.scene, this.camera);

    // A gap this long is the phone doing something else, not drawing slowly.
    const took = now - this.lastDrawn;
    this.lastDrawn = now;
    if (took > 55 && took < 1000) {
      this.slow += took > 140 ? 2 : 1;
      if (this.slow > 20) this.easeOff();
    } else this.slow = Math.max(0, this.slow - 1);
    if (!calm || this.tweens.length || this.hand) this.wake();
  };
  private lastDrawn = 0;

  /** On a slower phone it steps down: fewer dots, then no shadows, then no idle movement, and in the end no 3D. */
  private easeOff(): void {
    this.slow = 0;
    this.grade += 1;
    if (this.grade === 1) this.dpr = Math.min(this.dpr, 1.25);
    if (this.grade === 2) {
      this.dpr = Math.min(this.dpr, 0.9);
      this.key.castShadow = false;
    }
    if (this.grade === 3) this.calm = true;
    if (this.grade > 3) return this.happens.onGiveUp('slow');
    const s = this.space!;
    this.gl.setPixelRatio(this.dpr);
    this.gl.setSize(s.width, s.height, false);
  }

  // ── Touch: tap or drag a piece to play, drag anywhere else to look round ──

  private aim(e: PointerEvent): THREE.Raycaster {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    return this.ray;
  }

  private spread(): number {
    const [a, b] = [...this.fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const { goal } = this;
    const from = { x: e.clientX, y: e.clientY, a: goal.a, p: goal.p, d: goal.d, moved: false, mouse: e.pointerType === 'mouse' };
    if (this.fingers.size === 2) {
      if (this.hand?.holds) this.drop(this.aim(e), false);
      this.hand = { ...from, holds: false, moved: true, pinch: this.spread() };
      return;
    }
    if (this.fingers.size > 2) return;
    // A tap during a move means the player is ready: do not make them wait.
    if (this.tweens.length) this.finish();
    const holds = this.press(this.aim(e));
    if (holds) this.canvas.setPointerCapture(e.pointerId);
    this.hand = { ...from, holds };
    this.wake();
  };

  private onMove = (e: PointerEvent): void => {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const { hand, goal } = this;
    if (!hand) {
      if (e.pointerType === 'mouse') this.canvas.style.cursor = this.over(this.aim(e)) ? 'pointer' : 'grab';
      return;
    }
    if (hand.pinch) {
      if (this.fingers.size === 2) goal.d = THREE.MathUtils.clamp((hand.d * hand.pinch) / this.spread(), FAR * 0.45, FAR * 1.25);
      this.tellTurned();
      return this.wake();
    }
    if (!hand.moved) {
      if (Math.hypot(e.clientX - hand.x, e.clientY - hand.y) < (hand.mouse ? 5 : 9)) return;
      hand.moved = true;
      this.canvas.setPointerCapture(e.pointerId);
    }
    if (hand.holds) this.drag(this.aim(e));
    else {
      goal.a = THREE.MathUtils.clamp(hand.a - (e.clientX - hand.x) * 0.007, -MAX_TURN, MAX_TURN);
      // On a touch screen, up and down scrolls the page.
      if (hand.mouse) goal.p = THREE.MathUtils.clamp(hand.p - (e.clientY - hand.y) * 0.006, 0.06, 1.3);
      this.tellTurned();
    }
    this.wake();
  };

  private onUp = (e: PointerEvent): void => {
    this.fingers.delete(e.pointerId);
    const { hand } = this;
    if (!hand) return;
    if (hand.pinch && this.fingers.size) return;
    this.hand = null;
    const off = e.type === 'pointercancel';
    if (hand.holds) this.drop(this.aim(e), hand.moved && !off);
    else if (!hand.moved && !off) this.tap(this.aim(e));
    this.shadows();
  };

  /** Holding a piece must not scroll the page under it. */
  private onTouch = (e: TouchEvent): void => {
    if (e.cancelable && (this.hand?.holds || e.touches.length > 1)) e.preventDefault();
  };

  private onLost = (e: Event): void => {
    e.preventDefault();
    this.happens.onGiveUp('lost');
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    const { canvas } = this;
    canvas.removeEventListener('pointerdown', this.onDown);
    canvas.removeEventListener('pointermove', this.onMove);
    canvas.removeEventListener('pointerup', this.onUp);
    canvas.removeEventListener('pointercancel', this.onUp);
    canvas.removeEventListener('touchstart', this.onTouch);
    canvas.removeEventListener('touchmove', this.onTouch);
    canvas.removeEventListener('webglcontextlost', this.onLost);
    document.removeEventListener('visibilitychange', this.wake);
    this.finish();
    this.crowd.dispose();
    this.cosmos.dispose();
    this.owned.forEach((o) => o.dispose());
    Object.values(this.M).flat().forEach((m) => m.dispose());
    this.key.shadow.map?.dispose();
    this.gl.dispose();
  }
}
