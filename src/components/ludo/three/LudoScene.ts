import * as THREE from 'three';
import type { LudoColor } from '@/lib/ludo/ludoTypes';
import { LUDO_COLOR_ORDER } from '@/lib/ludo/ludoRules';
import { HOME, ROLL_MS, SENT_HOME_MS, runMs, stepOf } from '@/lib/ludo/ludoSteps';
import { Court, CourtEvents, STEP } from '../../court/Court';
import type { Person } from '../../court/people';
import { ease, painted } from '../../court/shapes';
import { SIDE, Stand, TURNS, layout, paintBoard, spot } from '../table';
import { Horse, HorseShape, fetchHorse } from './horse';

export interface LudoView {
  /** Where every piece is, by its number. */
  positions: Record<LudoColor, number[]>;
  /** Whose yard is towards us. */
  seat: LudoColor;
  turn: LudoColor;
  /** We may roll now. */
  canRoll: boolean;
  /** We pressed, and the answer is on its way. */
  shaking: boolean;
  /** The pieces we may move, and the step each would land on. */
  choices: { id: number; to: number }[];
  /** The number on the die, who rolled it, and which roll it was. */
  face: number;
  roller: LudoColor;
  roll: number;
  winner: LudoColor | null;
  people: Person[];
}

export interface LudoEvents extends CourtEvents {
  onDie: () => void;
  onPiece: (id: number) => void;
  onSound: (what: 'roll' | 'die' | 'hoof' | 'hit' | 'home') => void;
}

interface Actor {
  color: LudoColor;
  id: number;
  root: THREE.Group;
  hit: THREE.Mesh;
  horse?: Horse;
}

const { PI, sin, cos, min, max, abs, random, atan2, floor } = Math;
/** One square of the board. */
const U = 0.57;
const HALF_BOARD = (SIDE / 2) * U;
/** Nose and tail just reach over the edges of a square, which reads better on a phone than a smaller horse. */
const FIT = 0.56;
const DIE = 0.37;
/** Where the die lands: on the stone step before the yard of whoever rolls. */
const TRAY = 5.3;
const FACES = [2, 5, 1, 6, 3, 4];
const UP = new THREE.Vector3(0, 1, 0);
const X = (c: number) => (c - 7) * U;
const wrap = (a: number) => atan2(sin(a), cos(a));

export class LudoScene extends Court {
  protected corners = [-1, 1].flatMap((x) => [new THREE.Vector3(x * HALF_BOARD, 0, HALF_BOARD), new THREE.Vector3(x * HALF_BOARD, 0, -HALF_BOARD), new THREE.Vector3(x * 3.4, STEP, TRAY + DIE)]);
  protected lean = 0.72;

  private actors: Actor[] = [];
  private view: LudoView | null = null;
  private die: THREE.Mesh;
  private shake = 0;
  private halos: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private goals: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private ask: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private shape: HorseShape | null = null;

  constructor(canvas: HTMLCanvasElement, private events: LudoEvents, calm: boolean) {
    super(canvas, events, calm);
    this.buildBoard();
    this.die = this.buildDie();
    this.scene.add(this.die);

    const pillar = this.own(new THREE.CylinderGeometry(0.24, 0.3, 0.6, 10));
    const none = this.own(new THREE.MeshBasicMaterial());
    for (const color of LUDO_COLOR_ORDER) {
      for (let id = 0; id < 4; id += 1) {
        const root = new THREE.Group();
        const hit = new THREE.Mesh(pillar, none);
        hit.position.y = 0.3;
        hit.visible = false;
        root.add(hit);
        this.arena.add(root);
        this.actors.push({ color, id, root, hit });
      }
    }
    fetchHorse().then(
      (shape) => {
        if (this.disposed) return Object.values(shape).forEach((g) => g.dispose());
        this.shape = shape;
        this.saddle(shape);
      },
      () => this.disposed || events.onGiveUp('lost')
    );

    const flat = (g: THREE.BufferGeometry, parent: THREE.Object3D) => {
      const m = new THREE.Mesh(this.own(g.rotateX(-PI / 2)), this.own(new THREE.MeshBasicMaterial({ color: '#fff0c4', transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })));
      m.visible = false;
      parent.add(m);
      return m;
    };
    for (let i = 0; i < 4; i += 1) {
      this.halos.push(flat(new THREE.RingGeometry(0.29, 0.37, 40), this.arena));
      this.goals.push(flat(new THREE.CircleGeometry(0.16, 28), this.arena));
    }
    this.ask = flat(new THREE.RingGeometry(0.66, 0.75, 60), this.scene);
  }

  private saddle(shape: HorseShape): void {
    const metal = (color: string, metalness: number, roughness: number) => this.own(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
    const skins: Record<LudoColor, THREE.Material> = { red: metal('#c4142b', 0.72, 0.24), green: metal('#0c8f57', 0.72, 0.24), yellow: this.M.gold, blue: metal('#2456d8', 0.72, 0.24) };
    for (const actor of this.actors) {
      const horse = new Horse(shape, skins[actor.color], actor.color === 'yellow' ? this.M.onyx : this.M.gold);
      horse.root.scale.setScalar(FIT);
      horse.root.position.x = -0.05 * FIT;
      actor.root.add(horse.root);
      actor.horse = horse;
    }
    this.shadows();
  }

  // ── What the game tells the board ─────────────────────────────────────────

  update(view: LudoView): void {
    const before = this.view;
    this.view = view;
    const resat = !before || before.seat !== view.seat;
    if (resat) this.arena.rotation.y = (TURNS[view.seat] * PI) / 2;
    const rolled = !!before && before.roll !== view.roll;
    const moved = !!before && LUDO_COLOR_ORDER.some((c) => view.positions[c].some((p, i) => p !== before.positions[c][i]));

    if (resat) {
      this.finish();
      this.place();
      this.settle(view.face, view.roller);
    } else {
      if (rolled || moved) this.finish();
      let wait = 0;
      if (rolled) {
        this.tumble(view.face, view.roller);
        wait = ROLL_MS;
      }
      if (moved) wait = this.play(before!, wait);
      // The die is handed to whoever is next, once everybody has seen what it showed.
      if (before!.turn !== view.turn || (view.canRoll && !before!.canRoll)) {
        const next = this.trayAt(view.turn);
        const { roll } = view;
        this.run(1, () => {}, () => this.view!.roll === roll && !this.view!.shaking && this.glide(this.die, next, 300, 0.5), wait + 420);
      }
    }
    if (view.shaking && !before?.shaking) this.shake = performance.now();
    if (!view.shaking) {
      if (this.shake && !rolled) this.settle(view.face, view.turn);
      this.shake = 0;
    }

    if (view.winner && before && !before.winner) {
      this.crowd.cheer(6000);
      this.cosmos.stir(7000);
    }
    const walked = (c: LudoColor) => view.positions[c].reduce((sum, p) => sum + max(0, stepOf(c, p)), 0);
    const best = max(...LUDO_COLOR_ORDER.filter((c) => c !== view.seat).map(walked));
    this.cosmos.lean(Math.tanh((walked(view.seat) - best) / 60) * 0.85, !before);
    this.people(view.people);
    this.drawMarks();
    this.shadows();
  }

  private stands(): Map<string, Stand> {
    return new Map(layout(this.view!.positions).map((s) => [`${s.color}${s.id}`, s]));
  }

  private place(): void {
    const stands = this.stands();
    for (const a of this.actors) {
      const s = stands.get(`${a.color}${a.id}`)!;
      a.root.position.set(X(s.spot[0]), 0, X(s.spot[1]));
      a.root.scale.setScalar(s.size);
      a.root.rotation.y = this.rest(a.color, s.step, a.id);
    }
  }

  /** A horse that stands looks along the track, but turned a little, so you see all of it from your seat. */
  private rest(color: LudoColor, step: number, id: number): number {
    const seat = this.arena.rotation.y;
    // At home and in the yard they face the middle of the board.
    if (step < 0 || step >= HOME) return (this.trayAt(color).x < 0 ? 0 : PI) - 0.3 + (id & 1) * 0.35 - seat;
    const [a, b] = [spot(color, step, id), spot(color, step + 1, id)];
    // Which way that is on our side of the board.
    const way = wrap(atan2(b[1] - a[1], a[0] - b[0]) + PI + seat);
    const [across, up] = [cos(way), sin(way)];
    const turn = abs(across) > abs(up) ? (across > 0 ? -0.3 : PI + 0.3) : up > 0 ? PI / 2 - 0.6 : -PI / 2 - 0.5;
    return turn - seat;
  }

  /** Shows every piece that is somewhere else now. Returns when the last of them has arrived. */
  private play(before: LudoView, start: number): number {
    const stands = this.stands();
    let end = start;
    const sent: Actor[] = [];
    const rest: Actor[] = [];
    for (const a of this.actors) {
      const [from, to] = [before.positions[a.color][a.id], this.view!.positions[a.color][a.id]].map((p) => stepOf(a.color, p));
      const s = stands.get(`${a.color}${a.id}`)!;
      if (from === to) rest.push(a);
      else if (to < from) sent.push(a);
      else {
        const out = from < 0;
        const ms = runMs(from, to);
        const places = Array.from({ length: out ? 0 : to - from - 1 }, (_, k) => spot(a.color, from + k + 1, a.id));
        this.gallop(a, [...places, s.spot], s, ms, out ? 0.3 : 0, start, () => {
          if (to !== HOME) return;
          this.events.onSound('home');
          this.burst(this.arena, X(s.spot[0]), X(s.spot[1]), 0.8);
          this.rear(a, 1500);
          if (this.view!.winner === a.color) this.actors.filter((o) => o !== a && o.color === a.color).forEach((o, i) => this.rear(o, 1500, 300 + i * 220));
        });
        end = max(end, start + ms);
        this.arena.localToWorld(this.focus.set(X(s.spot[0]), 0.3, X(s.spot[1])));
        if (to === HOME) {
          this.crowd.cheer(ms + 1600);
          this.cosmos.stir(ms + 2200);
        }
      }
    }
    if (sent.length) {
      // Whoever was landed on gallops back to the yard.
      this.run(1, () => {}, () => this.events.onSound('hit'), end);
      this.crowd.cheer(end + 1200);
      this.cosmos.stir(end + 1500);
      for (const a of sent) this.gallop(a, [stands.get(`${a.color}${a.id}`)!.spot], stands.get(`${a.color}${a.id}`)!, SENT_HOME_MS, 0.5, end);
    }
    // The rest make room, or close up again.
    for (const a of rest) {
      const s = stands.get(`${a.color}${a.id}`)!;
      const to = new THREE.Vector3(X(s.spot[0]), 0, X(s.spot[1]));
      if (a.root.position.distanceTo(to) < 0.01 && abs(a.root.scale.x - s.size) < 0.01) continue;
      const size = a.root.scale.x;
      this.glide(a.root, to, 200, 0, undefined, max(0, end - 200));
      this.run(200, (t) => a.root.scale.setScalar(size + (s.size - size) * t), undefined, max(0, end - 200));
    }
    return end + (sent.length ? SENT_HOME_MS : 0);
  }

  /** Gallops through a list of squares. The legs keep time with the ground covered: one stride for two squares. */
  private gallop(a: Actor, places: [number, number][], s: Stand, ms: number, leap: number, wait: number, done?: () => void): void {
    const { root } = a;
    const gait = a.horse?.gait ?? { run: 0, stride: 0, rear: 0 };
    let path: THREE.CatmullRomCurve3 | null = null;
    let [size, first, long, beat] = [1, 0, 0, 0];
    this.run(
      ms,
      (t) => {
        if (!path) {
          path = new THREE.CatmullRomCurve3([root.position.clone().setY(0), ...places.map((p) => new THREE.Vector3(X(p[0]), 0, X(p[1])))], false, 'centripetal');
          [size, first, long] = [root.scale.x, gait.stride, path.getLength()];
        }
        const e = t * 0.55 + t * t * (3 - 2 * t) * 0.45;
        const p = path.getPoint(e);
        const d = path.getTangent(min(0.999, max(0.001, e)));
        root.position.set(p.x, sin(t * PI) * leap, p.z);
        root.rotation.y += wrap(atan2(-d.z, d.x) - root.rotation.y) * min(1, t * 6 + 0.18);
        root.scale.setScalar(size + (s.size - size) * e);
        gait.run = min(1, t * 6, (1 - t) * 5);
        gait.stride = first + (e * long) / (U * 2);
        const k = floor(((e * long) / U) * 1.5);
        if (k > beat && t < 0.97) {
          beat = k;
          this.events.onSound('hoof');
        }
      },
      () => {
        gait.run = 0;
        root.position.y = 0;
        const from = root.rotation.y;
        const turn = wrap(this.rest(a.color, s.step, a.id) - from);
        if (abs(turn) > 0.01) this.run(240, (t) => (root.rotation.y = from + turn * ease(t)));
        done?.();
      },
      wait
    );
  }

  /** Up on its back legs. */
  private rear(a: Actor, ms: number, wait = 0): void {
    const gait = a.horse?.gait;
    if (gait) this.run(ms, (t) => (gait.rear = min(1, sin(t * PI) * 1.7)), () => (gait.rear = 0), wait);
  }

  // ── The die ───────────────────────────────────────────────────────────────

  /** In front of a player, as seen from our seat: ours is near and to the left, and it goes round from there. */
  private trayAt(color: LudoColor): THREE.Vector3 {
    const k = (TURNS[color] - TURNS[this.view!.seat] + 4) % 4;
    return new THREE.Vector3(k < 2 ? -2.7 : 2.7, STEP + DIE, k === 0 || k === 3 ? TRAY : -TRAY);
  }

  private showing(face: number): THREE.Quaternion {
    const i = FACES.indexOf(face);
    const n = new THREE.Vector3().setComponent(i >> 1, i % 2 ? -1 : 1);
    return new THREE.Quaternion().setFromAxisAngle(UP, 0.35 + face * 0.2).multiply(new THREE.Quaternion().setFromUnitVectors(n, UP));
  }

  private settle(face: number, color: LudoColor): void {
    this.die.position.copy(this.trayAt(color));
    this.die.quaternion.copy(this.showing(face));
  }

  private tumble(face: number, color: LudoColor): void {
    this.shake = 0;
    const [to, end, spin] = [this.trayAt(color), this.showing(face), new THREE.Quaternion()];
    const axis = new THREE.Vector3(random() - 0.5, random() * 0.4, random() - 0.5).normalize();
    // It comes in along the step, from the middle of the table.
    const from = 1.7 * -Math.sign(to.x);
    this.focus.copy(to);
    this.events.onSound('roll');
    this.run(
      ROLL_MS,
      (t) => {
        const e = 1 - (1 - t) ** 2.4;
        this.die.position.set(to.x + from * (1 - e), to.y + abs(sin(t * PI * 2.5)) * 1.5 * (1 - t) ** 1.6, to.z);
        this.die.quaternion.copy(end).premultiply(spin.setFromAxisAngle(axis, (1 - e) * 16));
      },
      () => {
        this.settle(face, color);
        this.events.onSound('die');
      }
    );
  }

  private buildDie(): THREE.Mesh {
    const g = this.own(new THREE.BoxGeometry(DIE * 2, DIE * 2, DIE * 2, 10, 10, 10));
    const [p, n] = [g.attributes.position, g.attributes.normal];
    const round = 0.11;
    const [v, c, k] = [new THREE.Vector3(), new THREE.Vector3(), DIE - round];
    for (let i = 0; i < p.count; i += 1) {
      v.fromBufferAttribute(p, i);
      c.copy(v).clampScalar(-k, k);
      v.sub(c).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
      v.multiplyScalar(round).add(c);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    const [L, C, R] = [70, 128, 186];
    const pips: Record<number, number[][]> = { 1: [[C, C]], 2: [[L, L], [R, R]], 3: [[L, L], [C, C], [R, R]], 4: [[L, L], [R, L], [L, R], [R, R]], 5: [[L, L], [R, L], [C, C], [L, R], [R, R]], 6: [[L, L], [R, L], [L, C], [R, C], [L, R], [R, R]] };
    const face = (f: number) => {
      const map = this.own(
        painted(256, 256, (x) => {
          x.fillStyle = '#f6e7c3';
          x.fillRect(0, 0, 256, 256);
          x.fillStyle = f === 1 ? '#a3122c' : '#1a1206';
          for (const [a, b] of pips[f]) {
            x.beginPath();
            x.arc(a, b, f === 1 ? 36 : 25, 0, 7);
            x.fill();
          }
        })
      );
      return this.own(new THREE.MeshStandardMaterial({ map, metalness: 0, roughness: 0.24 }));
    };
    return this.mesh(g, FACES.map(face));
  }

  // ── The board ─────────────────────────────────────────────────────────────

  private buildBoard(): void {
    const { M, mesh } = this;
    const N = 2048;
    let surf!: CanvasRenderingContext2D;
    const rough = this.own(painted(N, N, (c) => (surf = c), false));
    const map = this.own(painted(N, N, (c) => paintBoard(c, surf, N)));
    rough.needsUpdate = true;
    const top = this.own(new THREE.MeshStandardMaterial({ map, roughnessMap: rough, metalnessMap: rough, metalness: 1, roughness: 1 }));
    const side = HALF_BOARD * 2;
    this.arena.add(
      mesh(this.own(new THREE.BoxGeometry(side, 0.3, side)), [M.black, M.black, top, M.black, M.black, M.black], 0, -0.15, 0),
      mesh(this.own(new THREE.BoxGeometry(side + 0.1, 0.05, side + 0.1)), M.brass, 0, -0.3, 0)
    );
  }

  private drawMarks(): void {
    const v = this.view!;
    const stands = this.stands();
    [...this.halos, ...this.goals].forEach((m) => (m.visible = false));
    v.choices.forEach(({ id, to }, n) => {
      const s = stands.get(`${v.turn}${id}`)!;
      const [c, r] = spot(v.turn, to, id);
      this.halos[n].visible = this.goals[n].visible = true;
      this.halos[n].position.set(X(s.spot[0]), 0.012, X(s.spot[1]));
      this.halos[n].scale.setScalar(s.size);
      this.goals[n].position.set(X(c), 0.012, X(r));
    });
    this.ask.visible = v.canRoll && !v.shaking;
    if (v.canRoll) this.ask.position.copy(this.trayAt(v.turn)).setY(STEP + 0.012);
  }

  protected each(now: number, dt: number): void {
    for (const { horse } of this.actors) horse?.pose(this.calm ? 0 : now / 1000);
    if (this.shake && !this.calm) {
      const at = this.trayAt(this.view!.turn);
      const t = (performance.now() - this.shake) / 1000;
      this.die.position.lerp(at.setY(at.y + 0.75 + sin(t * 23) * 0.12).setX(at.x + sin(t * 31) * 0.14), min(1, dt * 14));
      this.die.rotateX(dt * 13).rotateY(dt * 9);
      this.shadows();
    }
    if (this.calm) return;
    const beat = sin(now / 260);
    this.ask.scale.setScalar(1 + beat * 0.05);
    this.halos.forEach((h) => (h.material.opacity = 0.75 + beat * 0.25));
  }

  // ── Touch: tap the die, a horse that glows, or the square it would land on ─

  private pick(ray: THREE.Raycaster): 'die' | number | null {
    const v = this.view;
    if (!v) return null;
    const meet = (y: number) => ray.ray.intersectPlane(new THREE.Plane(UP, -y), new THREE.Vector3());
    if (v.canRoll) {
      const [p, t] = [meet(STEP), this.trayAt(v.turn)];
      return ray.intersectObject(this.die).length || (p && Math.hypot(p.x - t.x, p.z - t.z) < 1.2) ? 'die' : null;
    }
    if (!v.choices.length) return null;
    // Any horse on the square will do: they are the same choice.
    const mine = this.actors.filter((a) => a.color === v.turn);
    const steps = mine.map((a) => stepOf(a.color, v.positions[a.color][a.id]));
    const [touched] = ray.intersectObjects(mine.map((a) => a.hit), false);
    const id = touched ? mine.findIndex((a) => a.hit === touched.object) : -1;
    const same = v.choices.find((m) => m.id === id || (id >= 0 && steps[m.id] === steps[id] && steps[id] >= 0));
    if (same) return same.id;
    const p = meet(0);
    if (!p) return null;
    this.arena.worldToLocal(p);
    // The nearest horse or landing square, because a square is small under a thumb.
    const near = v.choices
      .flatMap(({ id: n, to }) => [spot(v.turn, to, n), spot(v.turn, steps[n], n)].map(([c, r]) => ({ n, far: Math.hypot(p.x - X(c), p.z - X(r)) })))
      .sort((a, b) => a.far - b.far)[0];
    return near.far < 0.62 ? near.n : null;
  }

  protected press(): boolean {
    return false;
  }

  protected tap(ray: THREE.Raycaster): void {
    const hit = this.pick(ray);
    if (hit === 'die') this.events.onDie();
    else if (hit !== null) this.events.onPiece(hit);
  }

  protected over(ray: THREE.Raycaster): boolean {
    return this.pick(ray) !== null;
  }

  /** Where a piece or the die is on the canvas, in CSS pixels. */
  locate(color?: LudoColor, id = 0): { x: number; y: number } {
    if (!color) return this.where(this.die.position);
    const a = this.actors.find((o) => o.color === color && o.id === id)!;
    return this.where(this.arena.localToWorld(a.root.position.clone().setY(0.25)));
  }

  dispose(): void {
    super.dispose();
    this.shape?.skin.dispose();
    this.shape?.trim.dispose();
  }
}
