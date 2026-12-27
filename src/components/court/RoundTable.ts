import * as THREE from 'three';
import { Court, CourtEvents, Space } from './Court';
import { ease, painted } from './shapes';

/**
 * A round table with a baize top, for games played with cards or tiles.
 *
 * A game says where every piece belongs and which face it shows, and the pieces fly there. Pieces
 * have names, because nobody is told which cards the others hold: a rival's card is only "the third
 * card of seat two" until it is played, and then a card with a face comes out of that same place.
 */

export interface Home {
  /** Names the place. A piece that stays in one only slides, and one that changes place flies. */
  spot: string;
  at: THREE.Vector3;
  turn: THREE.Quaternion;
  size: number;
  /** Which face is painted on it, or null while nobody here may see it. */
  face: string | null;
  /** Covered by others: it goes there, and then need not be drawn. */
  buried?: boolean;
}

interface Piece {
  root: THREE.Group;
  body: THREE.Mesh;
  front: THREE.Mesh;
  home: Home;
  /** The journey it is on. A newer one takes over. */
  trip: object;
}

export interface Pace {
  /** How long a flight takes, how high it goes, and how long the next one waits. */
  ms: number;
  high: number;
  gap: number;
}

const [X, Y, Z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
/** Leans a piece back, twists it, and turns it round its own middle to hide its face. */
export const pose = (tilt: number, twist = 0, hidden = false, swing = 0): THREE.Quaternion => {
  const q = new THREE.Quaternion().setFromAxisAngle(Y, swing).multiply(new THREE.Quaternion().setFromAxisAngle(X, tilt)).multiply(new THREE.Quaternion().setFromAxisAngle(Z, twist));
  return hidden ? q.multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI)) : q;
};
export const FLAT = -Math.PI / 2;

/** The share of a back's picture that holds the colour of the sides. */
const STRIP = 0.04;

/** A plate with its picture on the back and one plain colour everywhere else, so it is drawn in one go. */
export function plate(shape: THREE.Shape, depth: number, bevel: number, width: number, height: number): { body: THREE.BufferGeometry; front: THREE.BufferGeometry; half: number } {
  const half = depth / 2;
  const solid = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -half + bevel);
  const flat = new THREE.ShapeGeometry(shape, 5);
  const [p, uv] = [flat.attributes.position, flat.attributes.uv];
  for (let i = 0; i < p.count; i += 1) uv.setXY(i, p.getX(i) / width + 0.5, p.getY(i) / height + 0.5);
  const rear = flat.clone().rotateY(Math.PI).translate(0, 0, -half - 0.001).toNonIndexed();
  const front = flat.translate(0, 0, half + 0.001);
  const uvs = new Float32Array((solid.attributes.position.count + rear.attributes.position.count) * 2);
  for (let i = 0; i < solid.attributes.position.count; i += 1) uvs.set([0.5, STRIP / 2], i * 2);
  for (let i = 0, at = solid.attributes.position.count; i < rear.attributes.position.count; i += 1) uvs.set([rear.attributes.uv.getX(i), STRIP + (1 - STRIP) * rear.attributes.uv.getY(i)], (at + i) * 2);
  const body = new THREE.BufferGeometry();
  for (const name of ['position', 'normal'] as const) {
    const all = new Float32Array(uvs.length * 1.5);
    all.set(solid.attributes[name].array as Float32Array);
    all.set(rear.attributes[name].array as Float32Array, solid.attributes[name].array.length);
    body.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  body.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  solid.dispose();
  rear.dispose();
  return { body, front, half };
}

/** The back of a piece, with the colour of its sides in a strip along the bottom. */
export const backing = (w: number, h: number, side: string, paint: (c: CanvasRenderingContext2D) => void) =>
  painted(w, Math.round(h / (1 - STRIP)), (c) => {
    c.fillStyle = side;
    c.fillRect(0, 0, w, h * 2);
    paint(c);
  });

/** A rectangle with round corners, about its own middle. */
export function rounded(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const [x, y] = [w / 2, h / 2];
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

export abstract class RoundTable extends Court {
  /** A phone held upright: there is room for depth, and not for width. */
  protected narrow = true;
  protected held: string | null = null;
  protected abstract pace: Pace;
  private pieces = new Map<string, Piece>();
  private cut!: { body: THREE.BufferGeometry; front: THREE.BufferGeometry };
  private cover!: THREE.Material;

  protected abstract skin(face: string): THREE.Material;
  /** Where a piece comes from when it was not on the table before. */
  protected abstract source(key: string, to: Home): Home;
  /** Where a piece goes when it leaves the table, or null to take it away at once. */
  protected leaving(_key: string): Home | null {
    return null;
  }
  protected landed(_key: string, _home: Home): void {}
  /** The screen was turned, so everything belongs somewhere else. */
  protected abstract arrange(): void;

  /** What every piece is made of. */
  protected cutPieces(cut: { body: THREE.BufferGeometry; front: THREE.BufferGeometry }, cover: THREE.Material): void {
    this.cut = { body: this.own(cut.body), front: this.own(cut.front) };
    this.cover = this.own(cover);
  }

  /** The table stands on the stone. `paint` draws on the baize, with the middle at nought and one unit as long as in the world. */
  protected buildTable(R: number, cloth: string, paint: (c: CanvasRenderingContext2D) => void): void {
    const { M, mesh } = this;
    const N = 1024;
    const map = this.own(
      painted(N, N, (c) => {
        c.fillStyle = cloth;
        c.fillRect(0, 0, N, N);
        // The nap of the cloth.
        for (let i = 0; i < 9000; i += 1) {
          c.fillStyle = i % 2 ? '#ffffff0a' : '#0000000f';
          c.fillRect(Math.random() * N, Math.random() * N, 2, 2);
        }
        c.translate(N / 2, N / 2);
        c.scale(N / 2 / R, N / 2 / R);
        paint(c);
      })
    );
    const felt = mesh(this.own(new THREE.CircleGeometry(R - 0.22, 96)), this.own(new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, envMapIntensity: 0.35 })), 0, 0.001, 0, false);
    felt.rotation.x = FLAT;
    // The picture covers the whole table, and the cloth is a little smaller.
    const uv = felt.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * ((R - 0.22) / R), 0.5 + (uv.getY(i) - 0.5) * ((R - 0.22) / R));
    const rail = mesh(this.own(new THREE.TorusGeometry(R - 0.12, 0.17, 20, 140)), M.black, 0, -0.03, 0);
    const trim = mesh(this.own(new THREE.TorusGeometry(R - 0.29, 0.028, 8, 140)), M.gold, 0, 0.02, 0, false);
    rail.rotation.x = trim.rotation.x = Math.PI / 2;
    this.scene.add(felt, rail, trim, mesh(this.own(new THREE.CylinderGeometry(R - 0.1, R - 0.5, 0.29, 96)), M.black, 0, -0.155, 0));
  }

  resize(space: Space): void {
    const narrow = space.right - space.left < (space.bottom - space.top) * 1.15;
    if (space.width && narrow !== this.narrow) {
      this.narrow = narrow;
      this.arrange();
    }
    super.resize(space);
  }

  // ── Pieces ────────────────────────────────────────────────────────────────

  private make(): Piece {
    const root = new THREE.Group();
    const body = this.mesh(this.cut.body, this.cover);
    const front = this.mesh(this.cut.front, this.cover, 0, 0, 0, false);
    root.add(body, front);
    this.scene.add(root);
    return { root, body, front, home: null!, trip: {} };
  }

  private wear(piece: Piece, face: string | null): void {
    piece.front.visible = face !== null;
    if (face !== null) piece.front.material = this.skin(face);
  }

  private put(piece: Piece, home: Home): void {
    piece.home = home;
    piece.root.position.copy(home.at);
    piece.root.quaternion.copy(home.turn);
    piece.root.scale.setScalar(home.size);
  }

  /** Sends every piece to where it belongs. Returns how long it takes until the last one is there. */
  protected settle(homes: Map<string, Home>, jump: boolean): number {
    const { ms, high, gap } = this.pace;
    let order = 0;
    let end = 0;
    if (jump) this.finish();
    this.pieces.forEach((piece, key) => {
      if (homes.has(key)) return;
      const to = jump ? null : this.leaving(key);
      this.pieces.delete(key);
      const drop = () => this.scene.remove(piece.root);
      if (!to) return drop();
      this.wear(piece, null);
      this.travel(piece, to, ms, high, order++ * gap, drop);
    });
    homes.forEach((home, key) => {
      let piece = this.pieces.get(key);
      if (!piece) {
        piece = this.make();
        this.pieces.set(key, piece);
        this.put(piece, jump ? home : this.source(key, home));
      }
      this.wear(piece, home.face);
      piece.root.visible = true;
      if (jump) {
        piece.trip = {};
        this.put(piece, home);
        piece.root.visible = !home.buried;
        return;
      }
      if (key === this.held) return;
      const was = piece.home;
      const flies = was.spot !== home.spot;
      if (!flies && was.at.distanceTo(home.at) < 0.001 && was.turn.angleTo(home.turn) < 0.001 && was.size === home.size) {
        piece.home = home;
        if (home.buried && !this.moving) piece.root.visible = false;
        return;
      }
      const wait = flies ? order++ * gap : 0;
      this.travel(piece, home, flies ? ms : 220, flies ? high : 0, wait, () => {
        if (home.buried) piece!.root.visible = false;
        if (flies) this.landed(key, home);
      });
      if (flies) end = Math.max(end, wait + ms);
    });
    this.shadows();
    return end;
  }

  private travel(piece: Piece, home: Home, ms: number, high: number, wait: number, done: () => void): void {
    const { root } = piece;
    const [at, turn, size] = [root.position.clone(), root.quaternion.clone(), root.scale.x];
    const trip = (piece.trip = {});
    piece.home = home;
    this.run(
      ms,
      (t) => {
        if (piece.trip !== trip) return;
        const e = ease(t);
        root.position.lerpVectors(at, home.at, e);
        root.position.y += Math.sin(t * Math.PI) * high;
        root.quaternion.slerpQuaternions(turn, home.turn, e);
        root.scale.setScalar(size + (home.size - size) * e);
      },
      () => piece.trip === trip && done(),
      wait
    );
  }

  /** Takes everything off the table at once. */
  protected clear(): void {
    this.finish();
    this.pieces.forEach((p) => this.scene.remove(p.root));
    this.pieces.clear();
    this.held = null;
  }

  /** "Not that one." */
  protected shake(keys: string[]): void {
    for (const key of keys) {
      const piece = this.pieces.get(key);
      if (!piece) continue;
      const { x } = piece.home.at;
      this.run(320, (t) => (piece.root.position.x = x + Math.sin(t * Math.PI * 5) * 0.08 * (1 - t)));
    }
  }

  /** The first of these pieces under the finger. */
  protected touched(ray: THREE.Raycaster, keys: string[]): string | null {
    const bodies = keys.flatMap((k) => this.pieces.get(k)?.body ?? []);
    const [hit] = ray.intersectObjects(bodies, false);
    return hit ? keys.find((k) => this.pieces.get(k)?.body === hit.object) ?? null : null;
  }

  protected meet(ray: THREE.Raycaster, height: number): THREE.Vector3 | null {
    return ray.ray.intersectPlane(new THREE.Plane(Y, -height), new THREE.Vector3());
  }

  /** Lifts a piece off the table and keeps it above the finger, where it can be seen. */
  protected carry(ray: THREE.Raycaster, tilt: number, size: number, ahead: number): THREE.Vector3 | null {
    const piece = this.held && this.pieces.get(this.held);
    const at = this.meet(ray, 0.9);
    if (!piece || !at) return null;
    piece.trip = {};
    at.z -= ahead;
    piece.root.position.lerp(at, 0.55);
    piece.root.quaternion.slerp(pose(tilt), 0.35);
    piece.root.scale.setScalar(piece.root.scale.x + (size - piece.root.scale.x) * 0.35);
    piece.home = { ...piece.home, spot: 'air', at: piece.root.position.clone(), turn: piece.root.quaternion.clone(), size: piece.root.scale.x };
    return at;
  }

  /** Where a piece is on the canvas, in CSS pixels. */
  locate(key: string): { x: number; y: number } | null {
    const piece = this.pieces.get(key);
    return piece ? this.where(piece.root.position) : null;
  }
}
