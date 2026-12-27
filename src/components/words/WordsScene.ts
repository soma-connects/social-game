import * as THREE from 'three';
import { TILES } from '@/lib/words/wordsRules';
import type { CourtEvents, Space } from '../court/Court';
import { FLAT, Home, RoundTable, backing, plate, pose, rounded } from '../court/RoundTable';
import type { Person } from '../court/people';
import { painted } from '../court/shapes';
import { whenInked } from '../whot/art';
import { EDGE, TILE, paintBoard, paintTile, paintTileBack } from './art';

export interface WordsView {
  /** What lies on the board, as one string of 225. */
  board: string;
  /** Our tiles that are on the board but not played yet. */
  trying: { square: number; tile: number; letter?: string }[];
  /** Our other tiles in the order they stand, or null when we are only watching. */
  rack: number[] | null;
  /** The others round the table, from left to right. */
  rivals: { seat: number; count: number; tiles: number[] | null }[];
  mine: boolean;
  picked: number | null;
  swapping: number[];
  /** Where the next tile goes, and which way the word runs. */
  cursor: { square: number; across: boolean } | null;
  /** The squares of the last word. */
  last: number[];
  from: number;
  fresh: boolean;
  won: 'us' | 'them' | null;
  /** How far we are ahead, from -1 to 1. */
  ahead: number;
  people: Person[];
}

export interface WordsEvents extends CourtEvents {
  onTile: (id: number) => void;
  onSquare: (square: number) => void;
  /** A tile was carried to a square, or back to the rack. */
  onCarried: (id: number, square: number | null) => void;
  onSound: (what: 'tile' | 'rack') => void;
}

const { sin, cos, abs } = Math;
/** One square of the board. */
const U = 0.45;
const THICK = 0.2;
const TOP = 0.12;
const SIDE = (15 + EDGE * 2) * U;
const place = (square: number): [number, number] => [((square % 15) - 7) * U, (Math.floor(square / 15) - 7) * U];

export class WordsScene extends RoundTable {
  protected pace = { ms: 380, high: 0.7, gap: 80 };
  protected share = 0.86;
  private view: WordsView | null = null;
  private hover: string | null = null;
  private skins = new Map<string, { material: THREE.MeshStandardMaterial; repaint: () => void }>();
  private bag = new THREE.Group();
  private racks: THREE.Group[] = [];
  private cursor = new THREE.Group();
  private arrow: THREE.Mesh;
  private target: THREE.Mesh;
  private marks: THREE.Mesh[];
  private light: THREE.MeshBasicMaterial;

  constructor(canvas: HTMLCanvasElement, private events: WordsEvents, calm: boolean) {
    super(canvas, events, calm);
    const { M } = this;
    this.buildTable(5.6, '#0a2a33', (c) => {
      c.strokeStyle = '#c8973f';
      for (const [r, w] of [[5.05, 0.016], [5.15, 0.008]]) {
        c.lineWidth = w;
        c.beginPath();
        c.arc(0, 0, r, 0, 7);
        c.stroke();
      }
    });

    const board = () => this.own(painted(2048, 2048, (c) => paintBoard(c, 2048)));
    const top = this.own(new THREE.MeshStandardMaterial({ map: board(), metalness: 0.1, roughness: 0.55, envMapIntensity: 0.45 }));
    this.scene.add(
      this.mesh(this.own(new THREE.BoxGeometry(SIDE, TOP, SIDE)), [M.black, M.black, top, M.black, M.black, M.black], 0, TOP / 2, 0),
      this.mesh(this.own(new THREE.BoxGeometry(SIDE + 0.07, 0.03, SIDE + 0.07)), M.brass, 0, 0.016, 0)
    );
    this.racks = [0, 1, 2, 3, 4].map(() => this.buildRack());
    this.buildBag();

    const back = () => backing(TILE, TILE, '#b98a35', paintTileBack);
    const cover = new THREE.MeshStandardMaterial({ map: this.own(back()), metalness: 0.25, roughness: 0.45, envMapIntensity: 0.7 });
    this.cutPieces(plate(rounded(0.9, 0.9, 0.07), THICK, 0.025, 0.95, 0.95), cover);

    this.light = this.own(new THREE.MeshBasicMaterial({ color: '#fff0c4', transparent: true, depthWrite: false, toneMapped: false }));
    const frame = (x: number, t: number) => {
      const s = rounded(x * 2, x * 2, 0.09);
      s.holes.push(new THREE.Path(rounded((x - t) * 2, (x - t) * 2, 0.05).getPoints(5)));
      const m = new THREE.Mesh(this.own(new THREE.ShapeGeometry(s, 5)), this.light);
      m.rotation.x = FLAT;
      return m;
    };
    this.arrow = new THREE.Mesh(this.own(new THREE.ShapeGeometry(new THREE.Shape([[-0.22, -0.18], [0.24, 0], [-0.22, 0.18]].map(([x, y]) => new THREE.Vector2(x, y))))), this.light);
    this.arrow.rotation.x = FLAT;
    this.cursor.add(frame(0.5, 0.09), this.arrow);
    this.target = frame(0.56, 0.13);
    this.marks = Array.from({ length: 7 }, () => frame(0.55, 0.08));
    [this.cursor, this.target, ...this.marks].forEach((m) => {
      m.scale.setScalar(U);
      m.visible = false;
      this.scene.add(m);
    });

    void whenInked().then((late) => {
      if (!late || this.disposed) return;
      cover.map = this.own(back());
      top.map = board();
      this.skins.forEach((s) => s.repaint());
      this.wake();
    });
  }

  private buildRack(): THREE.Group {
    const s = new THREE.Shape([[-0.3, 0], [0.3, 0], [0.3, 0.1], [0.2, 0.1], [0.14, 0.06], [-0.16, 0.34], [-0.3, 0.34]].map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(-Math.PI / 2);
    const o = new THREE.Group();
    const bar = this.mesh(this.own(g), this.M.black);
    const post = this.own(new THREE.BoxGeometry(0.05, 0.38, 0.66));
    o.add(bar, this.mesh(post, this.M.gold, -1, 0.18, 0), this.mesh(post, this.M.gold, 1, 0.18, 0));
    o.visible = false;
    this.scene.add(o);
    return o;
  }

  private setRack(o: THREE.Group, x: number, z: number, wide: number, size: number, swing: number): void {
    o.visible = true;
    o.position.set(x, 0, z);
    o.rotation.y = swing;
    o.scale.setScalar(size);
    const [bar, a, b] = o.children;
    bar.scale.x = wide / size;
    a.position.x = -(wide / size) / 2 - 0.03;
    b.position.x = wide / size / 2 + 0.03;
  }

  private buildBag(): void {
    const g = this.own(new THREE.LatheGeometry([[0, 0], [0.42, 0.02], [0.55, 0.2], [0.5, 0.5], [0.24, 0.78], [0.17, 0.86], [0.3, 1.04], [0.27, 1.05], [0.13, 0.9]].map(([x, y]) => new THREE.Vector2(x, y)), 28));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const k = 1 + sin(Math.atan2(p.getZ(i), p.getX(i)) * 9) * 0.035 * (p.getY(i) > 0.5 ? 2 : 1);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    const cloth = this.own(new THREE.MeshStandardMaterial({ color: '#5a1734', roughness: 0.9, side: THREE.DoubleSide }));
    const cord = this.mesh(this.own(new THREE.TorusGeometry(0.185, 0.03, 8, 30).rotateX(Math.PI / 2)), this.M.gold, 0, 0.85, 0);
    this.bag.add(this.mesh(g, cloth), cord);
    this.scene.add(this.bag);
  }

  protected skin(face: string): THREE.Material {
    let s = this.skins.get(face);
    if (!s) {
      const paint = () => this.own(painted(TILE, TILE, (c) => paintTile(c, face)));
      const material = this.own(new THREE.MeshStandardMaterial({ map: paint(), metalness: 0.2, roughness: 0.5, envMapIntensity: 0.5 }));
      s = { material, repaint: () => (material.map = paint()) };
      this.skins.set(face, s);
    }
    return s.material;
  }

  // ── Where everything belongs ──────────────────────────────────────────────

  protected get corners(): THREE.Vector3[] {
    const x = this.narrow ? SIDE / 2 + 0.05 : 4.6;
    return [-1, 1].flatMap((s) => [new THREE.Vector3(x * s, 0, 5.15), new THREE.Vector3(3.2 * s, 0.3, -4.7)]);
  }

  resize(space: Space): void {
    const phone = space.right - space.left < Math.min(500, (space.bottom - space.top) * 1.15);
    this.lean = phone ? 0.5 : 0.84;
    this.share = phone ? 0.86 : 0.68;
    super.resize(space);
  }

  private get tile(): number {
    return this.narrow ? 0.98 : 0.74;
  }

  /** One tile on our own rack. On a phone they are as big as a thumb. */
  private ours(i: number, n: number, up: number): Home {
    const s = this.tile;
    const tilt = 0.82;
    return { spot: 'rack', at: new THREE.Vector3((i - (n - 1) / 2) * s * 1.02, 0.36 * s + 0.1 + up * cos(tilt), 4.55 - up * sin(tilt)), turn: pose(-tilt), size: s, face: null };
  }

  private seatOf(at: number, of: number): { x: number; z: number; size: number; swing: number } {
    const step = of === 1 ? 0 : of === 2 ? 2.7 : 1.95;
    const x = (at - (of - 1) / 2) * step - 0.35;
    return { x, z: -4.45 + x * x * 0.05, size: of === 1 ? 0.44 : of === 2 ? 0.34 : 0.25, swing: -x * 0.05 };
  }

  private theirs(at: number, of: number, i: number, n: number, open: boolean): Home {
    const { x, z, size, swing } = this.seatOf(at, of);
    const p = new THREE.Vector3((i - (n - 1) / 2) * size * 1.06, 0.44 * size + 0.1, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), swing);
    return { spot: `seat${at}${open ? 'open' : ''}`, at: p.add(new THREE.Vector3(x, 0, z)), turn: pose(-0.75, 0, !open, swing), size, face: null };
  }

  private onBoard(square: number, face: string): Home {
    const [x, z] = place(square);
    return { spot: `s${square}`, at: new THREE.Vector3(x, TOP + (THICK * U) / 2 + 0.002, z), turn: pose(FLAT), size: U * 0.98, face };
  }

  private homes(v: WordsView): Map<string, Home> {
    const out = new Map<string, Home>();
    [...v.board].forEach((l, square) => l !== '.' && out.set(`s${square}`, this.onBoard(square, l === l.toLowerCase() ? l : `${l.toLowerCase()}*`)));
    for (const { square, tile, letter } of v.trying) out.set(`t${tile}`, this.onBoard(square, letter ? `${letter}*` : TILES[tile]));
    const most = Math.max(v.rack?.length ?? 0, ...v.rivals.map((r) => r.count));
    for (let i = 0; i < most; i += 1) {
      const id = v.rack?.[i];
      if (id !== undefined) out.set(`t${id}`, { ...this.ours(i, v.rack!.length, v.picked === id || v.swapping.includes(id) ? 0.3 : this.hover === `t${id}` ? 0.1 : 0), face: TILES[id] });
      v.rivals.forEach((r, at) => {
        if (i >= r.count) return;
        const open = r.tiles?.[i];
        const home = this.theirs(at, v.rivals.length, i, r.count, open !== undefined);
        out.set(open !== undefined ? `t${open}` : `b${r.seat}:${i}`, { ...home, face: open !== undefined ? TILES[open] : null });
      });
    }
    return out;
  }

  private get mouth(): Home {
    return { spot: 'bag', at: this.bag.position.clone().setY(0.9), turn: pose(FLAT, 0, true), size: 0.28, face: null };
  }

  /** The same view, but before the move that is being shown. */
  private prior: WordsView | null = null;

  protected source(key: string, to: Home): Home {
    const v = this.view!;
    const at = v.rivals.findIndex((r) => (to.spot[0] === 's' && !to.spot.startsWith('seat') ? r.seat === v.from : to.spot === `seat${v.rivals.indexOf(r)}open`));
    if (key[0] === 's') {
      // Our own word is there already, tile by tile: the board only takes it over.
      if (this.prior?.trying.some((t) => `s${t.square}` === key)) return to;
      if (at >= 0) return this.theirs(at, v.rivals.length, v.last.indexOf(Number(key.slice(1))), v.last.length, false);
    }
    if (at >= 0 && key[0] === 't') return this.theirs(at, v.rivals.length, v.rivals[at].tiles!.indexOf(Number(key.slice(1))), v.rivals[at].count, false);
    return this.mouth;
  }

  protected leaving(key: string): Home | null {
    const played = this.prior?.trying.some((t) => `t${t.tile}` === key);
    return key[0] === 't' && !played ? this.mouth : null;
  }

  protected landed(_key: string, home: Home): void {
    this.events.onSound(home.spot[0] === 's' && !home.spot.startsWith('seat') ? 'tile' : 'rack');
  }

  protected arrange(): void {
    if (!this.view) return;
    this.furnish(this.view);
    this.settle(this.homes(this.view), true);
  }

  /** Racks as wide as what stands on them, and the bag where there is room. */
  private furnish(v: WordsView): void {
    this.racks.forEach((r) => (r.visible = false));
    if (v.rack) this.setRack(this.racks[4], 0, 4.57, 7 * this.tile * 1.02 + 0.12, this.narrow ? 1.25 : 1.05, 0);
    v.rivals.forEach((r, at) => {
      const s = this.seatOf(at, v.rivals.length);
      this.setRack(this.racks[at], s.x, s.z, 7 * s.size * 1.06 + 0.1, s.size * 1.35, s.swing);
    });
    const [x, z] = this.narrow ? [3.1, -4.3] : [4.55, -1.5];
    this.bag.position.set(x, 0, z);
    this.bag.scale.setScalar(this.narrow ? 0.8 : 1);
  }

  update(view: WordsView): void {
    const { view: before } = this;
    this.prior = before;
    this.view = view;
    const fresh = view.fresh && (!before || !before.fresh || before.rivals.length !== view.rivals.length);
    if (fresh) this.clear();
    this.furnish(view);
    this.pace.gap = view.board !== before?.board || fresh ? 80 : 30;
    this.settle(this.homes(view), !before && !fresh);

    this.cursor.visible = !!view.cursor;
    if (view.cursor) {
      const [x, z] = place(view.cursor.square);
      this.cursor.position.set(x, TOP + 0.012, z);
      this.arrow.rotation.z = view.cursor.across ? 0 : -Math.PI / 2;
    }
    this.marks.forEach((m, i) => {
      const square = view.last[i];
      m.visible = square !== undefined && !view.trying.length;
      if (!m.visible) return;
      const [x, z] = place(square);
      m.position.set(x, TOP + THICK * U + 0.012, z);
    });
    const spot = view.trying[view.trying.length - 1]?.square ?? view.last[view.last.length - 1];
    if (spot !== undefined) this.focus.set(place(spot)[0], TOP, place(spot)[1]);

    // The great beings lean towards whoever has the most points.
    this.cosmos.lean(view.ahead * 0.85, !before);
    if (before && view.last.length >= 5 && view.last.join() !== before.last.join()) {
      this.cosmos.stir(2800);
      this.crowd.cheer(2200);
    }
    if (view.won && !before?.won) {
      this.crowd.cheer(5200);
      this.cosmos.stir(6000);
      this.burst(this.scene, 0, view.won === 'us' ? 3.4 : -3.6);
    }
    this.people(view.people);
  }

  protected each(now: number): void {
    if (!this.calm) this.light.opacity = 0.8 + sin(now / 280) * 0.2;
  }

  // ── Touch: tap tiles and squares, or carry a tile to where it goes ────────

  private squareAt(point: THREE.Vector3 | null): number | null {
    if (!point) return null;
    const [c, r] = [Math.round(point.x / U) + 7, Math.round(point.z / U) + 7];
    return c >= 0 && c < 15 && r >= 0 && r < 15 ? r * 15 + c : null;
  }

  private under(ray: THREE.Raycaster): string | null {
    const v = this.view;
    if (!v?.rack) return null;
    const keys = [...v.rack, ...(v.mine ? v.trying.map((t) => t.tile) : [])].map((id) => `t${id}`);
    return this.touched(ray, keys);
  }

  protected press(ray: THREE.Raycaster): boolean {
    this.held = this.under(ray);
    return !!this.held;
  }

  /** On a phone the tile rides above the finger, or the hand would hide where it is going. */
  private get ahead(): number {
    return this.narrow ? 0.95 : 0.1;
  }

  private landing(ray: THREE.Raycaster): number | null {
    const at = this.meet(ray, 0.9);
    if (at) at.z -= this.ahead;
    // The square that the tile covers as the player sees it, not the one straight below it.
    const eye = this.camera.position;
    const square = this.squareAt(at && at.sub(eye).multiplyScalar((eye.y - TOP) / (eye.y - 0.9)).add(eye));
    const v = this.view!;
    const taken = square !== null && (v.board[square] !== '.' || v.trying.some((t) => t.square === square && `t${t.tile}` !== this.held));
    return !v.mine || taken || v.swapping.length ? null : square;
  }

  protected drag(ray: THREE.Raycaster): void {
    this.carry(ray, -1.15, this.narrow ? 0.7 : 0.55, this.ahead);
    const square = this.landing(ray);
    this.target.visible = square !== null;
    if (square !== null) this.target.position.set(place(square)[0], TOP + 0.014, place(square)[1]);
  }

  protected drop(ray: THREE.Raycaster, moved: boolean): void {
    const { held } = this;
    const square = moved ? this.landing(ray) : null;
    this.held = null;
    this.target.visible = false;
    if (!held || !this.view) return;
    const id = Number(held.slice(1));
    if (moved) this.events.onCarried(id, square);
    else {
      const there = this.view.trying.find((t) => t.tile === id);
      if (there) this.events.onSquare(there.square);
      else this.events.onTile(id);
    }
    // Where it belongs for now. If the move was good, the next picture calls it from there.
    this.settle(this.homes(this.view), false);
  }

  protected tap(ray: THREE.Raycaster): void {
    const square = this.squareAt(this.meet(ray, TOP + 0.05));
    if (square !== null && this.view?.mine) this.events.onSquare(square);
  }

  protected over(ray: THREE.Raycaster): boolean {
    const next = this.under(ray);
    if (next !== this.hover) {
      this.hover = next;
      if (!this.moving && this.view) this.settle(this.homes(this.view), false);
    }
    return next !== null || (!!this.view?.mine && this.squareAt(this.meet(ray, TOP)) !== null);
  }

  refuse(ids: number[]): void {
    this.shake(ids.map((id) => `t${id}`));
  }

  /** Where a square is on the canvas, in CSS pixels. */
  squareOnScreen(square: number): { x: number; y: number } {
    const [x, z] = place(square);
    return this.where(new THREE.Vector3(x, TOP + abs(THICK * U) / 2, z));
  }
}
