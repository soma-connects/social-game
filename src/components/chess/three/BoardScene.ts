import * as THREE from 'three';
import type { PieceSymbol, Square } from 'chess.js';
import type { ChessPieceColor } from '@/lib/chess/chessTypes';
import { BoardPiece, changeBoard, missingPieces, placedPieces, squareAt, squarePosition, tappedSquare } from '@/lib/chess/boardMotion';
import { Court, CourtEvents, STEP } from '../../court/Court';
import type { Person } from '../../court/people';
import { ease, painted } from '../../court/shapes';
import { buildPieceShapes, PieceShape } from './pieceShapes';

export interface BoardView {
  fen: string;
  flipped: boolean;
  /** Whose pieces this player can pick up now. */
  mine: ChessPieceColor | null;
  lastMove: { from: string; to: string } | null;
  selected: Square | null;
  destinations: Square[];
  /** The king standing in check. */
  checked: Square | null;
  /** The side whose king falls: mated, or resigned. */
  fallen: ChessPieceColor | null;
  /** Voice Chess: what to write under a piece, by square. */
  names: Record<string, { text: string; tone: 'own' | 'target' | 'called' }>;
  /** Voice Chess: the number to call for a square. */
  numbers: Record<string, { number: number; called: boolean }>;
  proposal: { from: string; to: string } | null;
  /** Shorter motion, for the one and three minute clocks. */
  fast: boolean;
  /** Who stands across the board, and who watches. */
  people: Person[];
}

export interface BoardEvents extends CourtEvents {
  onSquare: (square: Square) => void;
  onLand: (tookPiece: boolean) => void;
}

interface Actor {
  /** Where the piece stands. */
  root: THREE.Group;
  /** Lift, lean and size, so those never fight with where it stands. */
  pose: THREE.Group;
  body: THREE.Mesh;
  trim: THREE.Mesh;
  type: PieceSymbol;
  color: ChessPieceColor;
}

/** The slab is eight squares and a border all round. */
const BORDER = 0.62;
const EDGE = 4 + BORDER;
/** With names on the pieces the player leans over further, so no name covers a head. */
const LEAN = { plain: 0.84, named: 0.62 };
const LIFT = 0.22;
const TRAY = 5.28;
const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const flat = (g: THREE.BufferGeometry) => g.rotateX(-Math.PI / 2);

export class BoardScene extends Court {
  protected corners = [-1, 1].flatMap((x) => [new THREE.Vector3(x * EDGE, 0, EDGE), new THREE.Vector3(x * EDGE, 0, -EDGE), new THREE.Vector3(x * 3.4, STEP, TRAY + 0.25)]);

  private shapes: Record<PieceSymbol, PieceShape> = buildPieceShapes();
  private marks = new THREE.Group();
  private labels = new THREE.Group();
  private textures = new Map<string, { map: THREE.Texture; ratio: number }>();
  private square = this.own(flat(new THREE.PlaneGeometry(0.94, 0.94)));
  private hoop = this.own(flat(new THREE.RingGeometry(0.39, 0.47, 40)));
  private dot = this.own(flat(new THREE.CircleGeometry(0.15, 28)));
  private outline: THREE.BufferGeometry;

  private pieces: BoardPiece[] = [];
  private actors = new Map<number, Actor>();
  private tray: Record<ChessPieceColor, Actor[]> = { w: [], b: [] };
  private view: BoardView | null = null;
  private lastId = 0;
  private held: { actor: Actor; square: Square } | null = null;

  constructor(canvas: HTMLCanvasElement, private events: BoardEvents, calm: boolean) {
    super(canvas, events, calm);
    const s = new THREE.Shape([[-0.47, -0.47], [0.47, -0.47], [0.47, 0.47], [-0.47, 0.47]].map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(new THREE.Path([[-0.4, -0.4], [-0.4, 0.4], [0.4, 0.4], [0.4, -0.4]].map(([x, y]) => new THREE.Vector2(x, y))));
    this.outline = this.own(flat(new THREE.ShapeGeometry(s)));
    this.buildBoard();
    this.arena.add(this.marks, this.labels);
  }

  // ── What the game tells the board ─────────────────────────────────────────

  update(view: BoardView): void {
    const before = this.view;
    this.view = view;
    if (!before || before.flipped !== view.flipped) this.arena.rotation.y = view.flipped ? Math.PI : 0;
    this.leanTo(Object.keys(view.names).length ? LEAN.named : LEAN.plain);

    if (!before) this.lay(view.fen);
    else if (before.fallen && !view.fallen) {
      // Looking back at the game, or a new one: the king gets up.
      this.finish();
      this.lay(view.fen);
    } else if (before.fen !== view.fen) this.play(view);

    if (view.fallen && before?.fallen !== view.fallen) this.topple(view.fallen, !!before);
    if (view.checked && before && before.checked !== view.checked) this.cosmos.stir(1600);
    if (view.selected !== before?.selected || before?.fen !== view.fen) this.raiseSelected();
    if (before?.fen !== view.fen || before?.fallen !== view.fallen) {
      const diff = placedPieces(view.fen).reduce((sum, p) => sum + WORTH[p.type] * (p.color === 'w' ? 1 : -1), 0);
      this.cosmos.lean(view.fallen ? (view.fallen === 'b' ? 1 : -1) : Math.tanh(diff / 8) * 0.85, !before);
    }
    this.people(view.people);
    this.drawMarks();
    this.drawLabels();
    this.shadows();
  }

  /** Where a square is on the canvas, in CSS pixels. */
  locate(square: string): { x: number; y: number } {
    const { x, z } = squarePosition(square);
    return this.where(this.arena.localToWorld(new THREE.Vector3(x, 0, z)));
  }

  dispose(): void {
    this.clear(this.marks);
    this.clear(this.labels);
    this.textures.forEach(({ map }) => map.dispose());
    Object.values(this.shapes).forEach((s) => (s.body.dispose(), s.trim.dispose()));
    super.dispose();
  }

  // ── The board: one slab whose colour, shine and metal are painted by code ─

  private buildBoard(): void {
    const N = 2048;
    const T = N / (EDGE * 2);
    const o = BORDER * T;
    const { M, mesh } = this;
    let surf!: CanvasRenderingContext2D;
    const rough = this.own(painted(N, N, (c) => (surf = c), false));
    const map = this.own(
      painted(N, N, (c) => {
        const both = (color: string, shine: number, metal: number, draw: (g: CanvasRenderingContext2D) => void) => {
          c.fillStyle = c.strokeStyle = color;
          surf.fillStyle = surf.strokeStyle = `rgb(0,${Math.round(shine * 255)},${Math.round(metal * 255)})`;
          draw(c);
          draw(surf);
        };
        both('#0b0a10', 0.3, 0, (g) => g.fillRect(0, 0, N, N));
        for (let row = 0; row < 8; row += 1) {
          for (let col = 0; col < 8; col += 1) {
            const [x, y, light] = [o + col * T, o + row * T, (row + col) % 2 === 0];
            both(light ? '#94702f' : '#0c0b12', light ? 0.5 : 0.2, light ? 0.72 : 0, (g) => g.fillRect(x, y, T, T));
            c.save();
            c.beginPath();
            c.rect(x, y, T, T);
            c.clip();
            if (light) {
              // Brushed metal
              for (let i = 0; i < 120; i += 1) {
                c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,226,160' : '50,30,6'},${Math.random() * 0.07})`;
                c.fillRect(x, y + Math.random() * T, T, 1 + Math.random() * 2);
              }
            } else {
              // Gold veins in black marble, and a few stars
              for (let i = 0; i < 3; i += 1) {
                let [px, py] = [x + Math.random() * T, y];
                const slant = Math.random() * 1.6 - 0.8;
                c.strokeStyle = `rgba(214,164,82,${0.1 + Math.random() * 0.3})`;
                c.lineWidth = 0.6 + Math.random() * 1.5;
                c.beginPath();
                c.moveTo(px, py);
                while (py < y + T) {
                  px += (Math.random() - 0.5 + slant) * 16;
                  py += 6 + Math.random() * 14;
                  c.lineTo(px, py);
                }
                c.stroke();
              }
              for (let i = 0; i < 9; i += 1) {
                c.fillStyle = `rgba(200,214,255,${0.15 + Math.random() * 0.5})`;
                c.beginPath();
                c.arc(x + Math.random() * T, y + Math.random() * T, 0.7 + Math.random() * 1.5, 0, 7);
                c.fill();
              }
            }
            c.restore();
          }
        }
        both('#e3b04c', 0.25, 1, (g) => {
          g.lineWidth = 3;
          for (let i = 0; i <= 8; i += 1) {
            g.beginPath();
            g.moveTo(o + i * T, o);
            g.lineTo(o + i * T, N - o);
            g.moveTo(o, o + i * T);
            g.lineTo(N - o, o + i * T);
            g.stroke();
          }
          g.lineWidth = 9;
          g.strokeRect(o - 6, o - 6, 8 * T + 12, 8 * T + 12);
          g.lineWidth = 4;
          g.strokeRect(18, 18, N - 36, N - 36);
          g.font = `800 ${T * 0.29}px Figtree, system-ui, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          // Written once for each side of the board.
          for (const back of [false, true]) {
            g.save();
            g.translate(N / 2, N / 2);
            if (back) g.rotate(Math.PI);
            for (let i = 0; i < 8; i += 1) {
              g.fillText('ABCDEFGH'[back ? 7 - i : i], (i - 3.5) * T, N / 2 - o * 0.47);
              g.fillText(String(back ? i + 1 : 8 - i), o * 0.47 - N / 2, (i - 3.5) * T);
            }
            g.restore();
          }
        });
      })
    );
    rough.needsUpdate = true;
    const top = this.own(new THREE.MeshStandardMaterial({ map, roughnessMap: rough, metalnessMap: rough, metalness: 1, roughness: 1 }));
    this.arena.add(
      mesh(this.own(new THREE.BoxGeometry(EDGE * 2, 0.3, EDGE * 2)), [M.black, M.black, top, M.black, M.black, M.black], 0, -0.15, 0),
      mesh(this.own(new THREE.BoxGeometry(EDGE * 2 + 0.1, 0.05, EDGE * 2 + 0.1)), M.brass, 0, -0.3, 0)
    );
  }

  // ── Pieces ────────────────────────────────────────────────────────────────

  private nextId = () => (this.lastId += 1);

  private makeActor(type: PieceSymbol, color: ChessPieceColor): Actor {
    const { M, mesh, shapes } = this;
    const [root, pose] = [new THREE.Group(), new THREE.Group()];
    const body = mesh(shapes[type].body, color === 'w' ? M.gold : M.black);
    const trim = mesh(shapes[type].trim, color === 'w' ? M.onyx : M.gold);
    pose.add(body, trim);
    root.add(pose);
    this.arena.add(root);
    const actor = { root, pose, body, trim, type, color };
    this.setType(actor, type);
    return actor;
  }

  private setType(actor: Actor, type: PieceSymbol): void {
    actor.type = type;
    actor.body.geometry = this.shapes[type].body;
    actor.trim.geometry = this.shapes[type].trim;
    // Turned part-way sideways: seen from behind, a knight is only a thin slab.
    actor.pose.rotation.y = type === 'n' ? (actor.color === 'w' ? Math.PI / 2 : -Math.PI / 2) - 1 : 0;
  }

  /** Sets the whole board out at once, with nothing moving. */
  private lay(fen: string): void {
    [...this.actors.values(), ...this.tray.w, ...this.tray.b].forEach((a) => this.arena.remove(a.root));
    this.actors.clear();
    this.tray = { w: [], b: [] };
    this.held = null;
    this.pieces = changeBoard([], fen, null, this.nextId).pieces;
    for (const piece of this.pieces) {
      const actor = this.makeActor(piece.type, piece.color);
      const { x, z } = squarePosition(piece.square);
      actor.root.position.set(x, 0, z);
      this.actors.set(piece.id, actor);
    }
    for (const gone of missingPieces(fen)) {
      const actor = this.makeActor(gone.type, gone.color);
      actor.root.position.copy(this.trayPlace(actor));
      actor.pose.scale.setScalar(0.5);
    }
  }

  /** The next free place on the step beside the board, on the side of whoever took it. */
  private trayPlace(actor: Actor): THREE.Vector3 {
    const row = this.tray[actor.color];
    const side = actor.color === 'b' ? 1 : -1;
    row.push(actor);
    return new THREE.Vector3(side * (-3.7 + (row.length - 1) * 0.53), STEP, side * TRAY);
  }

  private play(view: BoardView): void {
    this.finish();
    const change = changeBoard(this.pieces, view.fen, view.lastMove, this.nextId);
    if (change.jump) return this.lay(view.fen);
    this.pieces = change.pieces;
    this.held = null;
    const pace = view.fast ? 0.5 : 1;
    const ms = 620 * pace;
    const took = change.captured.length > 0;

    change.moved.forEach((move, index) => {
      const actor = this.actors.get(move.id)!;
      const { x, z } = squarePosition(move.to);
      const castle = change.moved.length === 2 && move.type === 'r';
      const high = move.type === 'n' ? 1.5 : castle ? 1.1 : took ? 0.75 : 0.32;
      this.glide(
        actor.root,
        new THREE.Vector3(x, 0, z),
        ms,
        high,
        () => {
          if (move.promotedTo) {
            this.setType(actor, move.promotedTo);
            this.burst(this.arena, x, z);
            this.cosmos.stir(2600);
          }
          if (index === 0 || castle) this.events.onLand(took);
        },
        castle ? 260 * pace : 0
      );
      if (index === 0) this.arena.localToWorld(this.focus.set(x, 0.4, z));
    });

    for (const piece of change.captured) {
      const actor = this.actors.get(piece.id)!;
      this.actors.delete(piece.id);
      const wait = ms * 0.62;
      this.glide(actor.root, this.trayPlace(actor), 800 * pace, 2.1, undefined, wait);
      this.run(
        800 * pace,
        (t) => {
          actor.root.rotation.x = Math.sin(t * Math.PI) * 0.7;
          actor.pose.scale.setScalar(1 - 0.5 * ease(t));
        },
        undefined,
        wait
      );
    }
    if (took) {
      this.crowd.cheer(1300);
      this.cosmos.stir(1500);
    }
  }

  private raiseSelected(): void {
    const selected = this.view?.selected;
    for (const piece of this.pieces) {
      const actor = this.actors.get(piece.id)!;
      const goal = piece.square === selected ? LIFT : 0;
      const from = actor.pose.position.y;
      if (Math.abs(goal - from) < 0.001) continue;
      this.run(160, (t) => (actor.pose.position.y = from + (goal - from) * t));
    }
  }

  private topple(color: ChessPieceColor, watched: boolean): void {
    const king = this.pieces.find((p) => p.type === 'k' && p.color === color);
    if (!king) return;
    const actor = this.actors.get(king.id)!;
    const { x, z } = squarePosition(king.square);
    // Away from the nearest edge, so it does not end up hanging over the side.
    const way = x > 0 ? 1 : -1;
    const lie = (t: number) => {
      const fall = t < 0.7 ? (t / 0.7) ** 2 : 1 - Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.05;
      actor.root.rotation.z = way * fall * (Math.PI / 2);
      actor.root.position.set(x + way * 0.4 * fall, 0.3 * Math.min(1, t / 0.7), z);
    };
    if (!watched) return lie(1);
    this.run(900, lie, () => this.burst(this.arena, x, z), 700);
    const spot = this.arena.localToWorld(new THREE.Vector3(x, 0, z));
    this.closeUp(spot.x, spot.z, 3600, 500);
    this.focus.copy(spot);
    this.crowd.cheer(5200);
    this.cosmos.stir(6500);
  }

  // ── Marks and labels ──────────────────────────────────────────────────────

  private clear(group: THREE.Group): void {
    group.children.slice().forEach((child) => {
      group.remove(child);
      ((child as THREE.Mesh).material as THREE.Material)?.dispose();
    });
  }

  private mark(square: string, shape: THREE.BufferGeometry, color: string, opacity: number, y = 0.012): THREE.Mesh {
    const { x, z } = squarePosition(square);
    const mesh = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, toneMapped: false }));
    mesh.position.set(x, y, z);
    this.marks.add(mesh);
    return mesh;
  }

  private drawMarks(): void {
    this.clear(this.marks);
    const v = this.view!;
    if (v.lastMove) [v.lastMove.from, v.lastMove.to].forEach((s) => this.mark(s, this.outline, '#ffe3a0', 0.85, 0.008));
    const occupied = new Set<string>(this.pieces.map((p) => p.square));
    if (v.selected && occupied.has(v.selected)) this.mark(v.selected, this.square, '#ffdc8a', 0.5, 0.006);
    if (v.checked) {
      const mark = this.mark(v.checked, this.square, '#ff3d1f', 0.75, 0.005);
      const ink = mark.material as THREE.MeshBasicMaterial;
      // Three pulses and then still.
      this.run(1500, (t) => (ink.opacity = 0.75 + 0.25 * Math.sin(t * Math.PI * 6) * (1 - t)));
    }
    if (v.proposal) {
      this.mark(v.proposal.from, this.hoop, '#c9a4ff', 1);
      this.mark(v.proposal.to, this.hoop, '#4be3a4', 1);
    }
    for (const square of v.destinations) {
      if (occupied.has(square)) this.mark(square, this.hoop, '#ff6a4a', 1, 0.014);
      else if (!v.numbers[square]) this.mark(square, this.dot, '#fff0c4', 0.95, 0.014);
    }
  }

  private texture(key: string, width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
    let made = this.textures.get(key);
    if (!made) {
      made = {
        map: painted(width, height, (c) => {
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          draw(c);
        }),
        ratio: height / width,
      };
      this.textures.set(key, made);
    }
    return made;
  }

  private label(made: { map: THREE.Texture; ratio: number }, width: number, square: string, y: number, centerY: number): void {
    const { x, z } = squarePosition(square);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: made.map, depthTest: false, toneMapped: false }));
    sprite.scale.set(width, width * made.ratio, 1);
    sprite.center.set(0.5, centerY);
    sprite.position.set(x, y, z);
    sprite.renderOrder = 20 + (this.view!.flipped ? -z : z);
    this.labels.add(sprite);
  }

  private drawLabels(): void {
    this.clear(this.labels);
    const v = this.view!;
    const tones = { own: ['rgba(8,9,20,0.9)', '#ffffff'], target: ['#b4261c', '#ffffff'], called: ['#ffd97a', '#10131f'] } as const;
    for (const [square, { text, tone }] of Object.entries(v.names)) {
      const made = this.texture(`name:${tone}:${text}`, 256, 76, (c) => {
        c.fillStyle = tones[tone][0];
        c.beginPath();
        c.roundRect(2, 2, 252, 72, 36);
        c.fill();
        c.fillStyle = tones[tone][1];
        let size = 56;
        do c.font = `800 ${(size -= 2)}px Figtree, system-ui, sans-serif`;
        while (size > 26 && c.measureText(text).width > 226);
        c.fillText(text, 128, 40, 232);
      });
      this.label(made, 0.98, square, 0, 1.28);
    }
    const occupied = new Map(this.pieces.map((p) => [p.square as string, p]));
    for (const [square, { number, called }] of Object.entries(v.numbers)) {
      const piece = occupied.get(square);
      const made = this.texture(`number:${number}:${square}:${called}:${!!piece}`, piece ? 200 : 160, piece ? 96 : 168, (c) => {
        c.fillStyle = called ? '#4be3a4' : '#ffd97a';
        c.beginPath();
        c.roundRect(3, 3, c.canvas.width - 6, c.canvas.height - 6, 40);
        c.fill();
        if (called) {
          c.lineWidth = 6;
          c.strokeStyle = '#ffffff';
          c.stroke();
        }
        c.fillStyle = '#10131f';
        c.font = `800 ${piece ? 76 : 96}px Figtree, system-ui, sans-serif`;
        c.fillText(String(number), piece ? 56 : 80, piece ? 52 : 64);
        c.font = '800 50px Figtree, system-ui, sans-serif';
        c.fillText(square.toUpperCase(), piece ? 138 : 80, piece ? 52 : 134);
      });
      if (piece) this.label(made, 0.78, square, this.shapes[piece.type].height, 0);
      else this.label(made, 0.66, square, 0, 0.5);
    }
  }

  // ── Touch ─────────────────────────────────────────────────────────────────

  /** Where the finger meets a level so high above the board. */
  private spot(ray: THREE.Raycaster, y = 0): THREE.Vector3 | null {
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
    return hit && this.arena.worldToLocal(hit);
  }

  private pick(ray: THREE.Raycaster): Square | null {
    // The exact shapes, not boxes round them: a king's box covers most of the
    // pawn in front of him, and tapping that pawn would pick up the king.
    const owner = new Map<THREE.Object3D, Square>();
    for (const p of this.pieces) {
      const { body, trim } = this.actors.get(p.id)!;
      owner.set(body, p.square).set(trim, p.square);
    }
    const [touched] = ray.intersectObjects([...owner.keys()], false);
    const hit = this.spot(ray);
    return tappedSquare(touched ? owner.get(touched.object)! : null, hit ? squareAt(hit.x, hit.z) : null, this.view?.destinations ?? []);
  }

  protected press(ray: THREE.Raycaster): boolean {
    const square = this.pick(ray);
    const piece = this.pieces.find((p) => p.square === square);
    if (!square || !piece || !this.view?.mine || piece.color !== this.view.mine) return false;
    this.held = { actor: this.actors.get(piece.id)!, square };
    this.events.onSquare(square);
    return true;
  }

  protected drag(ray: THREE.Raycaster): void {
    const to = this.spot(ray, 0.5);
    if (!this.held || !to) return;
    const far = EDGE + 0.5;
    this.held.actor.root.position.set(THREE.MathUtils.clamp(to.x, -far, far), 0.42, THREE.MathUtils.clamp(to.z, -far, far));
  }

  protected drop(ray: THREE.Raycaster, moved: boolean): void {
    const { held } = this;
    this.held = null;
    if (!held || !moved) return;
    const hit = this.spot(ray, 0.25);
    const square = hit ? squareAt(hit.x, hit.z) : null;
    const home = () => {
      // Still not played: refused, or waiting to be told what the pawn becomes.
      if (this.disposed || !this.pieces.some((p) => p.square === held.square && this.actors.get(p.id) === held.actor)) return;
      const { x, z } = squarePosition(held.square);
      this.glide(held.actor.root, new THREE.Vector3(x, 0, z), 240, 0);
    };
    if (square && this.view?.destinations.includes(square)) {
      const { x, z } = squarePosition(square);
      this.glide(held.actor.root, new THREE.Vector3(x, 0.1, z), 140, 0);
      this.events.onSquare(square);
      window.setTimeout(home, 1800);
    } else home();
  }

  protected tap(ray: THREE.Raycaster): void {
    const square = this.pick(ray);
    if (square) this.events.onSquare(square);
  }

  protected over(ray: THREE.Raycaster): boolean {
    const v = this.view;
    if (!v?.mine) return false;
    const square = this.pick(ray);
    return !!square && (v.destinations.includes(square) || this.pieces.some((p) => p.square === square && p.color === v.mine));
  }
}
