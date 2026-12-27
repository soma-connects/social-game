import * as THREE from 'three';
import { box, lathe, merge, painted, pill } from './shapes';
import type { Materials } from './Court';

/** The people in the room, as small figures. Next to them you can see how big the board and the beings are. */

export interface Person {
  id: string;
  name: string;
  /** Standing at the far side of the board, or in one of the seats. */
  plays?: boolean;
}

interface Figure {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  sit: THREE.Mesh;
  stand: THREE.Mesh;
  tag: THREE.Sprite;
  chair?: THREE.Group;
  base: number;
  seed: number;
  spot: string;
}

const { PI, sin, cos } = Math;
/** Everybody keeps the same clothes and hair for the whole evening. */
const looks = (id: string) => [...id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7);

export class Crowd {
  readonly root = new THREE.Group();
  private figures = new Map<string, Figure>();
  private cheerUntil = 0;
  private torso = lathe([[[0, 0], [0.27, 0.02], [0.27, 0.25], [0.36, 0.62], [0.3, 0.8], [0.12, 0.88], [0, 0.9]]], 24).scale(1, 1, 0.62) as THREE.BufferGeometry;
  private chairSoft: THREE.BufferGeometry;
  private chairGold: THREE.BufferGeometry;
  private tier: THREE.Group;

  constructor(private M: Materials, private mesh: (g: THREE.BufferGeometry, m: THREE.Material, x?: number, y?: number, z?: number, cast?: boolean) => THREE.Mesh, private floor: number) {
    const back = new THREE.Shape();
    back.moveTo(-0.5, 0);
    back.lineTo(-0.5, 0.95);
    back.absarc(0, 0.95, 0.5, PI, 0, true);
    back.lineTo(0.5, 0);
    const edge = new THREE.CatmullRomCurve3([[-0.52, 0.5], [-0.52, 1.5], ...Array.from({ length: 9 }, (_, i) => [-cos((i / 8) * PI) * 0.52, 1.5 + sin((i / 8) * PI) * 0.52]), [0.52, 1.5], [0.52, 0.5]].map((q) => new THREE.Vector3(q[0], q[1], -0.45)));
    this.chairSoft = merge([new THREE.ExtrudeGeometry(back, { depth: 0.1, bevelEnabled: false, curveSegments: 20 }).translate(0, 0.55, -0.5), box(1, 0.16, 0.85, 0, 0.52, -0.02)]);
    this.chairGold = merge([new THREE.TubeGeometry(edge, 60, 0.04, 8), ...[[-0.46, -0.4], [0.46, -0.4], [-0.46, 0.36], [0.46, 0.36]].map(([x, z]) => box(0.06, 0.5, 0.06, x, 0.25, z)), box(1.04, 0.04, 0.88, 0, 0.43, -0.02)]);
    this.tier = new THREE.Group();
    this.tier.visible = false;
    /** A balcony that floats beside the far end of the platform. `side` is -1 for the left. */
    const balcony = (side: number, r0: number, r1: number, top: number) => {
      const [from, to] = side < 0 ? [PI / 2 + 0.5, PI / 2 + 1.16] : [PI / 2 - 1.16, PI / 2 - 0.5];
      const s = new THREE.Shape();
      s.absarc(0, 0, r1, from, to, false);
      s.absarc(0, 0, r0, to, from, true);
      this.tier.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false, curveSegments: 60 }).rotateX(-PI / 2), M.stone, 0, top - 0.5, 0));
      const rim = mesh(new THREE.TorusGeometry(r0, 0.035, 8, 40, to - from), M.brass, 0, top, 0, false);
      rim.rotation.set(-PI / 2, 0, from);
      this.tier.add(rim);
    };
    for (const side of [-1, 1]) balcony(side, 8.1, 9.9, floor + 0.1);
    this.root.add(this.tier);
  }

  private make(p: Person): Figure {
    const { M, mesh } = this;
    const i = looks(p.id);
    const [suit, skin, hat] = [i % 3 === 1 ? M.onyx : M.cloth, M.skin[(i >>> 3) % 4], (i >>> 5) % 4];
    const [root, body, head] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
    const sit = mesh(merge([pill(0.12, 0.4, -0.17, 0.7, 0.22, PI / 2), pill(0.12, 0.4, 0.17, 0.7, 0.22, PI / 2), pill(0.1, 0.42, -0.17, 0.36, 0.46), pill(0.1, 0.42, 0.17, 0.36, 0.46)]), suit);
    const stand = mesh(merge([pill(0.125, 0.8, -0.15, 0.5, 0), pill(0.125, 0.8, 0.15, 0.5, 0)]), suit);
    const arms = mesh(merge([pill(0.09, 0.36, -0.38, 0.5, 0.04, -0.15, -0.12), pill(0.09, 0.36, 0.38, 0.5, 0.04, -0.15, 0.12), pill(0.075, 0.3, -0.33, 0.24, 0.22, 1.25, 0), pill(0.075, 0.3, 0.33, 0.24, 0.22, 1.25, 0)]), suit);
    const lapel = mesh(new THREE.TorusGeometry(0.15, 0.028, 8, 24), M.gold, 0, 0.83, 0.03, false);
    lapel.rotation.x = PI / 2 - 0.35;
    body.add(mesh(this.torso, suit), arms, lapel);
    head.add(mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.2, 14), skin, 0, -0.2, 0), mesh(new THREE.SphereGeometry(0.21, 24, 18).scale(0.9, 1.12, 0.98), skin));
    // Different hair, caps and head-ties, so people are told apart.
    if (hat === 0) head.add(mesh(new THREE.SphereGeometry(0.222, 20, 12, 0, 7, 0, 1.45).scale(0.92, 1.1, 1).rotateX(-0.35), M.black));
    if (hat === 1) head.add(mesh(new THREE.CylinderGeometry(0.185, 0.2, 0.2, 24).rotateZ(0.12).translate(0.02, 0.2, -0.02), M.gold));
    if (hat === 2) head.add(mesh(new THREE.SphereGeometry(0.29, 20, 14).scale(1, 1, 0.95).translate(0, 0.1, -0.1), M.black));
    if (hat === 3) head.add(mesh(merge([0, 1, 2].map((k) => new THREE.TorusGeometry(0.2 + k * 0.025, 0.065, 8, 24).rotateX(PI / 2 + 0.45 - k * 0.12).translate(0, 0.13 + k * 0.075, -0.04 - k * 0.04))), M.gold));
    head.position.y = 1.16;
    body.add(head);
    const map = painted(512, 128, (c) => {
      c.font = '800 64px Figtree, system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.shadowColor = '#000';
      c.shadowBlur = 14;
      c.fillStyle = '#fff3d1';
      c.fillText(p.name, 256, 66, 490);
    });
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false }));
    tag.scale.set(3.1, 0.775, 1);
    root.add(body, sit, stand, tag);
    return { root, body, head, sit, stand, tag, base: 0, seed: Math.random() * 9, spot: '' };
  }

  /** Players stand across the board, everybody else takes a seat behind them. */
  sync(people: Person[], narrow: boolean): void {
    const here = new Set(people.map((p) => p.id));
    this.figures.forEach((f, id) => {
      if (here.has(id)) return;
      this.root.remove(f.root);
      this.forget(f);
      this.figures.delete(id);
    });
    const players = people.filter((p) => p.plays);
    const seated = people.filter((p) => !p.plays).slice(0, 8);
    this.tier.visible = seated.length > 0;
    people.forEach((p) => {
      const f = this.figures.get(p.id) ?? this.make(p);
      if (!this.figures.has(p.id)) {
        this.figures.set(p.id, f);
        this.root.add(f.root);
      }
      const i = players.indexOf(p);
      const j = seated.indexOf(p);
      f.root.visible = i >= 0 || j >= 0;
      // Seats fill on both sides in turn, the best ones first.
      const a = j < 0 ? 0 : (j % 2 ? 1 : -1) * (0.6 + Math.floor(j / 2) * 0.155);
      const spot = `${i}/${players.length}/${a}/${narrow}`;
      if (spot === f.spot) return;
      f.spot = spot;
      f.sit.visible = j >= 0;
      f.stand.visible = j < 0;
      f.base = j < 0 ? 0.95 : 0.62;
      f.tag.position.y = f.base + 1.86;
      // On a phone the names would lie across the faces of the beings.
      f.tag.visible = j >= 0 && !narrow;
      if (j >= 0 && !f.chair) {
        f.chair = new THREE.Group();
        f.chair.add(this.mesh(this.chairSoft, this.M.velvet), this.mesh(this.chairGold, this.M.brass));
        f.root.add(f.chair);
      }
      if (f.chair) f.chair.visible = j >= 0;
      if (j < 0) f.root.position.set((i - (players.length - 1) / 2) * 1.7, this.floor, -7.2);
      else f.root.position.set(sin(a) * 9.05, this.floor + 0.1, -cos(a) * 9.05);
      f.root.rotation.y = -a;
    });
  }

  cheer(ms: number): void {
    this.cheerUntil = Math.max(this.cheerUntil, performance.now() + ms);
  }

  /** They breathe, follow the play with their eyes, and bounce when something good happens. */
  tick(now: number, at: THREE.Vector3): void {
    this.figures.forEach((f) => {
      const s = now / 1000 + f.seed;
      f.body.position.y = f.base + sin(s * 1.4) * 0.012 + (this.cheerUntil > now ? Math.abs(sin(s * 7)) * 0.13 : 0);
      const a = Math.atan2(at.x - f.root.position.x, at.z - f.root.position.z) - f.root.rotation.y;
      f.head.rotation.y += (THREE.MathUtils.clamp(Math.atan2(sin(a), cos(a)), -0.9, 0.9) - f.head.rotation.y) * 0.06;
      f.head.rotation.x = 0.22 + sin(s * 0.7) * 0.03;
    });
  }

  private forget(f: Figure): void {
    const shared = [this.torso, this.chairSoft, this.chairGold];
    f.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !shared.includes((o as THREE.Mesh).geometry)) (o as THREE.Mesh).geometry.dispose();
    });
    f.tag.material.map?.dispose();
    f.tag.material.dispose();
  }

  dispose(): void {
    this.figures.forEach((f) => this.forget(f));
    this.tier.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    [this.torso, this.chairSoft, this.chairGold].forEach((g) => g.dispose());
  }
}
