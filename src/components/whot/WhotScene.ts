import * as THREE from 'three';
import type { CourtEvents, Space } from '../court/Court';
import { FLAT, Home, RoundTable, backing, plate, pose, rounded } from '../court/RoundTable';
import type { Person } from '../court/people';
import { ease, painted } from '../court/shapes';
import { CARD_H, CARD_W, POINTS, paintBack, paintCard, stamp, whenInked } from './art';

export interface WhotView {
  /** The others round the table, from left to right. `cards` once they have to show them. */
  rivals: { seat: number; count: number; cards: number[] | null }[];
  /** Our own cards in the order we hold them, or null when we are only watching. */
  hand: number[] | null;
  /** The cards that may be played now. */
  can: number[];
  canMarket: boolean;
  /** Nothing fits, so the market is the only way on. */
  mustMarket: boolean;
  /** The top of the pile, oldest first. */
  pile: number[];
  market: number;
  call: number | null;
  /** Who played last, and which hand this is. */
  from: number;
  deal: number;
  /** The first cards are still to be dealt. */
  fresh: boolean;
  /** Somebody has just won: us, or one of the others. */
  won: 'us' | 'them' | null;
  people: Person[];
}

export interface WhotEvents extends CourtEvents {
  onCard: (id: number) => void;
  onMarket: () => void;
  onSound: (what: 'card' | 'draw') => void;
}

const { PI, sin, cos, min, max } = Math;
const [W, H] = [1.16, 1.74];
const THICK = 0.016;
const MARKET = new THREE.Vector3(-0.98, 0, -0.45);
const PILE = new THREE.Vector3(0.98, 0, -0.45);
const LAYER = 0.0135;
/** The same small twist every time for the same card, so a pile looks thrown and not stacked. */
const spin = (id: number) => (((id * 7919) % 100) / 100 - 0.5) * 0.5;

export class WhotScene extends RoundTable {
  protected pace = { ms: 520, high: 1.15, gap: 120 };
  protected share = 0.8;
  private view: WhotView | null = null;
  private hover: string | null = null;
  private skins = new Map<string, { material: THREE.MeshStandardMaterial; repaint: () => void }>();
  private stock = new THREE.Group();
  private stockSide: THREE.Mesh;
  private stockTop: THREE.Mesh;
  private calls: THREE.Mesh[];
  private ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  constructor(canvas: HTMLCanvasElement, private events: WhotEvents, calm: boolean) {
    super(canvas, events, calm);
    this.buildTable(5.35, '#3c0216', (c) => {
      c.strokeStyle = c.fillStyle = '#c8973f';
      for (const [r, w] of [[2.62, 0.028], [2.72, 0.012], [4.7, 0.014]]) {
        c.lineWidth = w;
        c.beginPath();
        c.arc(0, 0, r, 0, 7);
        c.stroke();
      }
      // The five shapes run round the middle, inlaid in gold.
      for (let i = 0; i < 25; i += 1) {
        c.save();
        c.rotate((i / 25) * PI * 2);
        stamp(c, i % 5, 0, -3.02, 0.115, '#c8973f');
        c.restore();
      }
    });

    const cut = plate(rounded(W, H, 0.09), THICK, 0, W, H);
    const back = () => backing(CARD_W, CARD_H, '#d9c391', paintBack);
    const cover = new THREE.MeshStandardMaterial({ map: this.own(back()), roughness: 0.78, metalness: 0, envMapIntensity: 0.5 });
    this.cutPieces(cut, cover);

    const top = new THREE.BoxGeometry(W - 0.02, 1, H - 0.02).translate(0, 0.5, 0);
    this.stockSide = this.mesh(this.own(top), this.own(new THREE.MeshStandardMaterial({ color: '#b89a5e', roughness: 0.6, metalness: 0.15 })));
    this.stockTop = this.mesh(cut.body, cover);
    this.stockTop.quaternion.copy(pose(FLAT, 0, true));
    this.stock.add(this.stockSide, this.stockTop);
    this.stock.position.copy(MARKET);
    this.scene.add(this.stock);

    const frame = rounded(W + 0.34, H + 0.34, 0.2);
    frame.holes.push(new THREE.Path(rounded(W + 0.2, H + 0.2, 0.15).getPoints(6)));
    this.ring = new THREE.Mesh(this.own(new THREE.ShapeGeometry(frame, 8)), this.own(new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, depthWrite: false, toneMapped: false })));
    this.ring.rotation.x = FLAT;
    this.ring.position.copy(MARKET).setY(0.012);
    this.scene.add(this.ring);

    // The shape a Whot card asked for floats over the pile in solid gold.
    const gold = this.own(new THREE.MeshStandardMaterial({ color: '#f0c05a', metalness: 0.85, roughness: 0.28, emissive: '#9a6414', emissiveIntensity: 0.55 }));
    this.calls = POINTS.map((p) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x * 0.46, y * 0.46))), { depth: 0.12, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 3 }).translate(0, 0, -0.06);
      const o = this.mesh(this.own(g), gold);
      o.visible = false;
      this.scene.add(o);
      return o;
    });

    void whenInked().then((late) => {
      if (!late || this.disposed) return;
      cover.map = this.own(back());
      this.skins.forEach((s) => s.repaint());
      this.wake();
    });
  }

  protected skin(face: string): THREE.Material {
    let s = this.skins.get(face);
    if (!s) {
      const paint = () => this.own(painted(CARD_W, CARD_H, (c) => paintCard(c, Number(face))));
      const material = this.own(new THREE.MeshStandardMaterial({ map: paint(), roughness: 0.75, metalness: 0, envMapIntensity: 0.55 }));
      s = { material, repaint: () => (material.map = paint()) };
      this.skins.set(face, s);
    }
    return s.material;
  }

  // ── Where everything belongs ──────────────────────────────────────────────

  protected get corners(): THREE.Vector3[] {
    const [x, near] = this.narrow ? [2.82, 4.35] : [4.3, 4.35];
    return [-1, 1].flatMap((s) => [new THREE.Vector3(x * s, 0, near), new THREE.Vector3(2.4 * s, 1.3, -3.5)]);
  }

  resize(space: Space): void {
    const phone = space.right - space.left < Math.min(500, (space.bottom - space.top) * 1.15);
    this.lean = phone ? 0.8 : 0.86;
    this.share = phone ? 0.8 : 0.67;
    super.resize(space);
  }

  /** Our own cards, in a fan towards us. A long hand on a phone goes in two rows, so every number can be read. */
  private ours(i: number, n: number, up: boolean, hidden: boolean): Home {
    const rows = this.narrow && n > 7 ? 2 : 1;
    const first = rows === 2 ? Math.ceil(n / 2) : n;
    const back = rows === 2 && i < first;
    const [k, many] = i < first ? [i, first] : [i - first, n - first];
    const gap = min(0.98, (this.narrow ? 4.35 : 7) / max(1, many - 1));
    const x = (k - (many - 1) / 2) * gap;
    const tilt = 0.92;
    // It slides along its own face, and every card lies on the one before it.
    const slide = (up ? 0.26 : 0) - x * x * 0.012 + (back ? 0.72 : 0);
    const layer = i * (THICK + 0.006);
    return {
      spot: 'ours',
      at: new THREE.Vector3(x, 0.82 + slide * cos(tilt) + layer * sin(tilt), 3.25 - slide * sin(tilt) + layer * cos(tilt)),
      turn: pose(-tilt, -x * 0.035, hidden),
      size: 1,
      face: null,
    };
  }

  /** A rival's cards, held up on the far side with their backs to us. */
  private theirs(place: number, of: number, i: number, n: number, open: boolean): Home {
    const size = of === 1 ? 0.84 : of <= 3 ? 0.62 : 0.5;
    const width = of === 1 ? 3.1 : (4.9 / of) * 0.82;
    const across = of === 1 ? 0 : (place - (of - 1) / 2) * (4.9 / of);
    const swing = -across * 0.09;
    const k = i - (n - 1) / 2;
    const x = k * min((open ? 0.8 : 0.5) * size, max(0.1, width - W * size) / max(1, n - 1));
    const tilt = 0.45;
    const slide = -x * x * 0.03;
    const layer = i * (THICK + 0.006) * size;
    const at = new THREE.Vector3(x, 0.82 * size + slide * cos(tilt) + layer * sin(tilt), -slide * sin(tilt) + layer * cos(tilt)).applyAxisAngle(new THREE.Vector3(0, 1, 0), swing);
    return { spot: `seat${place}${open ? 'open' : ''}`, at: at.add(new THREE.Vector3(across, 0, -3.05 + across * across * 0.05)), turn: pose(-tilt, x * (open ? -0.05 : 0.09), !open, swing), size, face: null };
  }

  private homes(v: WhotView): Map<string, Home> {
    const out = new Map<string, Home>();
    v.pile.forEach((id, i) => {
      out.set(`c${id}`, {
        spot: 'pile',
        at: new THREE.Vector3(PILE.x + spin(id + 3) * 0.3, 0.012 + i * (THICK + 0.004), PILE.z + spin(id + 11) * 0.3),
        turn: pose(FLAT, spin(id)),
        size: 1,
        face: String(id),
      });
    });
    // Dealt round the table, one card each at a time.
    const most = max(v.hand?.length ?? 0, ...v.rivals.map((r) => r.count));
    for (let i = 0; i < most; i += 1) {
      const id = v.hand?.[i];
      if (id !== undefined) out.set(`c${id}`, { ...this.ours(i, v.hand!.length, v.can.includes(id) || this.hover === `c${id}`, false), face: String(id) });
      v.rivals.forEach((r, place) => {
        if (i >= r.count) return;
        const open = r.cards?.[i];
        const home = this.theirs(place, v.rivals.length, i, r.count, open !== undefined);
        out.set(open !== undefined ? `c${open}` : `b${r.seat}:${i}`, { ...home, face: open !== undefined ? String(open) : null });
      });
    }
    return out;
  }

  /** The top of the market, face down. */
  private get marketTop(): Home {
    return { spot: 'market', at: MARKET.clone().setY((this.view?.market ?? 0) * LAYER + 0.02), turn: pose(FLAT, 0, true), size: 1, face: null };
  }

  protected source(key: string, to: Home): Home {
    const v = this.view!;
    const place = v.rivals.findIndex((r) => (to.spot === 'pile' ? r.seat === v.from : to.spot.startsWith('seat') && r.cards?.includes(Number(key.slice(1)))));
    // A rival's card has no face until it is played, or until everybody turns theirs over.
    if (place >= 0 && key[0] === 'c' && !v.fresh) {
      const r = v.rivals[place];
      const i = to.spot === 'pile' ? r.count : r.cards!.indexOf(Number(key.slice(1)));
      return this.theirs(place, v.rivals.length, i, r.count + (to.spot === 'pile' ? 1 : 0), false);
    }
    return this.marketTop;
  }

  protected landed(_key: string, home: Home): void {
    this.events.onSound(home.spot === 'pile' ? 'card' : 'draw');
  }

  protected arrange(): void {
    if (this.view) this.settle(this.homes(this.view), true);
  }

  update(view: WhotView): void {
    const before = this.view;
    this.view = view;
    const dealt = before ? before.deal !== view.deal : view.fresh;
    if (dealt) this.clear();
    this.pace.gap = dealt ? 70 : 140;
    if (view.hand && this.hover && !view.hand.includes(Number(this.hover.slice(1)))) this.hover = null;
    this.settle(this.homes(view), !before && !dealt);

    const high = max(0.001, view.market * LAYER);
    this.stock.visible = view.market > 0;
    this.stockSide.scale.y = high;
    this.stockTop.position.y = high + THICK / 2;
    this.calls.forEach((o, i) => {
      const on = view.call === i;
      if (on && !o.visible) this.run(420, (t) => o.scale.setScalar(max(0.01, ease(t))));
      o.visible = on;
    });
    this.ring.visible = view.canMarket;
    this.ring.material.opacity = view.mustMarket ? 1 : 0.55;
    this.focus.copy(before && before.pile[before.pile.length - 1] !== view.pile[view.pile.length - 1] ? PILE : MARKET);

    // The great beings lean towards whoever has the fewest cards left.
    const least = min(...view.rivals.map((r) => r.count));
    this.cosmos.lean(view.hand ? Math.tanh((least - view.hand.length) / 3) * 0.8 : 0, !before);
    if (view.call !== null && before?.call === null) this.cosmos.stir(2600);
    if (view.won && !before?.won) {
      this.crowd.cheer(5200);
      this.cosmos.stir(6000);
      this.burst(this.scene, 0, view.won === 'us' ? 3 : -3);
    }
    this.people(view.people);
  }

  protected each(now: number): void {
    const call = this.calls.find((o) => o.visible);
    if (call) {
      call.position.set(PILE.x, 1.3 + (this.calm ? 0 : sin(now / 600) * 0.07), PILE.z);
      call.rotation.set(-0.35, this.calm ? 0 : sin(now / 900) * 0.45, 0);
    }
    if (this.ring.visible && this.view?.mustMarket && !this.calm) this.ring.material.opacity = 0.7 + sin(now / 260) * 0.3;
  }

  // ── Touch: tap a card, or carry it to the pile ────────────────────────────

  private under(ray: THREE.Raycaster): string | null {
    const mine = this.touched(ray, (this.view?.hand ?? []).map((id) => `c${id}`));
    if (mine) return mine;
    return this.view?.canMarket && ray.intersectObjects([this.stockSide, this.stockTop], false).length ? 'market' : null;
  }

  protected press(ray: THREE.Raycaster): boolean {
    const hit = this.under(ray);
    if (!hit || hit === 'market') return false;
    this.held = hit;
    return true;
  }

  protected drag(ray: THREE.Raycaster): void {
    this.carry(ray, -0.75, 1, 0.7);
  }

  protected drop(ray: THREE.Raycaster, moved: boolean): void {
    const { held } = this;
    this.held = null;
    if (!held || !this.view) return;
    const at = this.meet(ray, 0.9);
    const thrown = moved && !!at && at.z < 2.1;
    if (!moved || thrown) this.events.onCard(Number(held.slice(1)));
    // Back to the hand for now. If the card is played, the pile calls it from there.
    this.settle(this.homes(this.view), false);
  }

  protected tap(ray: THREE.Raycaster): void {
    if (this.under(ray) === 'market') this.events.onMarket();
  }

  protected over(ray: THREE.Raycaster): boolean {
    const hit = this.under(ray);
    const next = hit === 'market' ? null : hit;
    if (next !== this.hover) {
      this.hover = next;
      if (!this.moving && this.view) this.settle(this.homes(this.view), false);
    }
    return hit !== null;
  }

  refuse(id: number): void {
    this.shake([`c${id}`]);
  }

  /** The market on the canvas, in CSS pixels. */
  get marketAt(): { x: number; y: number } {
    return this.where(MARKET.clone().setY(this.stockTop.position.y));
  }

  /** How many of the cards have a face for us, for checks that nothing leaks. */
  get faces(): number[] {
    return [...this.skins.keys()].map(Number);
  }
}
