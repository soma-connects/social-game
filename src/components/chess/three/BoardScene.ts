import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PieceSymbol, Square } from 'chess.js';
import type { ChessPieceColor } from '@/lib/chess/chessTypes';
import { BoardPiece, changeBoard, missingPieces, squareAt, squarePosition, tappedSquare } from '@/lib/chess/boardMotion';
import { buildPieceShapes, PieceShape } from './pieceShapes';

export interface BoardView {
  fen: string;
  flipped: boolean;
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
}

export interface BoardEvents {
  onSquare: (square: Square) => void;
  onLand: (tookPiece: boolean) => void;
  /** The player has turned the board away from its starting angle, or back. */
  onTurned: (turned: boolean) => void;
  /** This device cannot keep up, or lost its graphics. */
  onGiveUp: (reason: 'slow' | 'lost') => void;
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

interface Tween {
  start: number;
  duration: number;
  step: (t: number) => void;
  done?: () => void;
}

const LIGHT = '#C6CFDD';
const DARK = '#4E5B71';
const EDGE = 4.4;
const TRAY_Z = 4.86;
/** Lower shows the pieces off; with names on them it is higher, so no name covers a head. */
const TILT = { plain: 0.9, named: 1.08 };
const MIN_TILT = 0.62;
const MAX_TILT = 1.5;
const MAX_TURN = 1.25;
const LIFT = 0.5;

const smooth = (t: number) => t * t * (3 - 2 * t);
const outBack = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

export class BoardScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(22, 1, 0.5, 80);
  private sun = new THREE.DirectionalLight('#fff4e2', 1.75);
  private shapes: Record<PieceSymbol, PieceShape> = buildPieceShapes();
  private skins: Record<ChessPieceColor, { body: THREE.Material; trim: THREE.Material }>;
  private boardTexture: THREE.CanvasTexture;
  private environment: THREE.Texture;
  private flatSquare = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private marks = new THREE.Group();
  private labels = new THREE.Group();
  private textures = new Map<string, { map: THREE.Texture; ratio: number }>();
  private owned: { dispose: () => void }[] = [];

  private pieces: BoardPiece[] = [];
  private actors = new Map<number, Actor>();
  private tray: Record<ChessPieceColor, Actor[]> = { w: [], b: [] };
  private view: BoardView | null = null;
  private lastId = 0;

  private tweens: Tween[] = [];
  private frame = 0;
  private lastFrameAt = 0;
  private frameTimes: number[] = [];
  private quality = 2;
  private disposed = false;

  private turn = 0;
  private tilt = TILT.plain;
  private push = { amount: 0, x: 0, z: 0 };
  private drag: { id: number; x: number; y: number; turn: number; tilt: number; moved: boolean; mouse: boolean } | null = null;

  constructor(private canvas: HTMLCanvasElement, private events: BoardEvents, private calm: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const baker = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = baker.fromScene(room, 0.04).texture;
    room.dispose();
    baker.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.42;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 4;
    Object.assign(this.sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 24 });
    this.scene.add(this.sun, this.sun.target);

    const material = (color: string, roughness: number, metalness: number, glow?: string, power = 0) =>
      this.own(new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive: glow ?? '#000000', emissiveIntensity: power }));
    // The trim matches the dots beside the clocks: amber for White, cyan for Black.
    this.skins = {
      w: { body: material('#ddd3bf', 0.42, 0), trim: material('#f59e0b', 0.35, 0.3, '#f97316', 0.45) },
      b: { body: material('#26325a', 0.34, 0.3), trim: material('#22d3ee', 0.3, 0.3, '#06b6d4', 1.1) },
    };

    this.boardTexture = this.own(new THREE.CanvasTexture(document.createElement('canvas')));
    this.boardTexture.colorSpace = THREE.SRGBColorSpace;
    this.boardTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const top = new THREE.Mesh(
      this.own(new THREE.PlaneGeometry(EDGE * 2, EDGE * 2).rotateX(-Math.PI / 2)),
      this.own(new THREE.MeshStandardMaterial({ map: this.boardTexture, roughness: 0.62, metalness: 0.05 }))
    );
    top.receiveShadow = true;
    const base = new THREE.Mesh(this.own(new THREE.BoxGeometry(EDGE * 2 + 0.1, 0.34, EDGE * 2 + 0.1)), material('#0b1326', 0.45, 0.5));
    base.position.y = -0.175;
    const glow = new THREE.Mesh(this.own(new THREE.BoxGeometry(EDGE * 2 + 0.14, 0.035, EDGE * 2 + 0.14)), material('#0891b2', 0.4, 0, '#06b6d4', 0.9));
    glow.position.y = -0.14;
    this.scene.add(top, base, glow, this.marks, this.labels);

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('webglcontextlost', this.onLost);
  }

  // ── What the game tells the board ─────────────────────────────────────────

  update(view: BoardView): void {
    const before = this.view;
    this.view = view;
    if (!before || before.flipped !== view.flipped) {
      this.paintBoard(view.flipped);
      // The light comes over the player's shoulder, whichever side they sit.
      const side = view.flipped ? -1 : 1;
      this.sun.position.set(-4.5 * side, 9, 5 * side);
      this.turn = 0;
      this.tilt = this.homeTilt;
      this.events.onTurned(false);
    }
    if (!before) this.lay(view.fen);
    else if (before.fallen && !view.fallen) {
      // Looking back at the game, or a new one: the king gets up.
      this.finish();
      this.lay(view.fen);
    } else if (before.fen !== view.fen) this.play(view);

    if (view.fallen && before?.fallen !== view.fallen) this.topple(view.fallen, !!before);
    if (view.selected !== before?.selected || before?.fen !== view.fen) this.raiseSelected();
    this.drawMarks();
    this.drawLabels();
    this.render();
  }

  resize(width: number, height: number): void {
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, [1, 1.25, 2][this.quality]));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.render();
  }

  resetView(): void {
    const { turn, tilt } = this;
    this.animate(this.calm ? 0 : 350, (t) => {
      this.turn = turn * (1 - smooth(t));
      this.tilt = tilt + (this.homeTilt - tilt) * smooth(t);
    });
    this.events.onTurned(false);
  }

  /** Where a square is on the canvas, in CSS pixels. */
  locate(square: string): { x: number; y: number } {
    this.placeCamera();
    const { x, z } = squarePosition(square);
    const point = new THREE.Vector3(x, 0, z).project(this.camera);
    return { x: ((point.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - point.y) / 2) * this.canvas.clientHeight };
  }

  private get homeTilt(): number {
    return this.view && Object.keys(this.view.names).length ? TILT.named : TILT.plain;
  }

  get moving(): boolean {
    return this.tweens.length > 0;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.clear(this.marks);
    this.clear(this.labels);
    this.textures.forEach(({ map }) => map.dispose());
    Object.values(this.shapes).forEach((s) => (s.body.dispose(), s.trim.dispose()));
    this.owned.forEach((o) => o.dispose());
    this.flatSquare.dispose();
    this.environment.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
  }

  private own<T extends { dispose: () => void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  // ── Pieces ────────────────────────────────────────────────────────────────

  private nextId = () => (this.lastId += 1);

  private makeActor(type: PieceSymbol, color: ChessPieceColor): Actor {
    const root = new THREE.Group();
    const pose = new THREE.Group();
    const body = new THREE.Mesh(this.shapes[type].body, this.skins[color].body);
    const trim = new THREE.Mesh(this.shapes[type].trim, this.skins[color].trim);
    body.castShadow = true;
    body.receiveShadow = true;
    // Turned part-way sideways: seen from behind, a knight is only a thin slab.
    // Everything else faces front, so the king shows his cross.
    this.face(pose, type, color);
    pose.add(body, trim);
    root.add(pose);
    this.scene.add(root);
    return { root, pose, body, trim, type, color };
  }

  private face(pose: THREE.Group, type: PieceSymbol, color: ChessPieceColor): void {
    pose.rotation.y = type === 'n' ? (color === 'w' ? 0.5 : Math.PI + 0.5) : 0;
  }

  private setType(actor: Actor, type: PieceSymbol): void {
    actor.type = type;
    actor.body.geometry = this.shapes[type].body;
    actor.trim.geometry = this.shapes[type].trim;
    this.face(actor.pose, type, actor.color);
  }

  /** Sets the whole board out at once, with nothing moving. */
  private lay(fen: string): void {
    this.actors.forEach((a) => this.scene.remove(a.root));
    [...this.tray.w, ...this.tray.b].forEach((a) => this.scene.remove(a.root));
    this.actors.clear();
    this.tray = { w: [], b: [] };
    this.pieces = changeBoard([], fen, null, this.nextId).pieces;
    for (const piece of this.pieces) {
      const actor = this.makeActor(piece.type, piece.color);
      const { x, z } = squarePosition(piece.square);
      actor.root.position.set(x, 0, z);
      this.actors.set(piece.id, actor);
    }
    for (const gone of missingPieces(fen)) {
      const actor = this.makeActor(gone.type, gone.color);
      const spot = this.trayPlace(actor);
      actor.root.position.copy(spot);
      actor.pose.scale.setScalar(0.48);
    }
  }

  /** The next free place beside the board, on the side of whoever took it. */
  private trayPlace(actor: Actor): THREE.Vector3 {
    const row = this.tray[actor.color];
    const side = actor.color === 'b' ? 1 : -1;
    row.push(actor);
    return new THREE.Vector3(side * (-3.75 + (row.length - 1) * 0.5), -0.3, side * TRAY_Z);
  }

  private play(view: BoardView): void {
    this.finish();
    const change = changeBoard(this.pieces, view.fen, view.lastMove, this.nextId);
    if (change.jump) {
      this.lay(view.fen);
      return;
    }
    this.pieces = change.pieces;
    const speed = this.calm ? 130 : view.fast ? 170 : 360;
    const took = change.captured.length > 0;

    change.moved.forEach((move, index) => {
      const actor = this.actors.get(move.id)!;
      const from = squarePosition(move.from);
      const to = squarePosition(move.to);
      const hop = this.calm ? 0 : move.type === 'n' ? 1.25 : change.moved.length === 2 && move.type === 'r' ? 1.1 : 0.16;
      this.animate(
        speed + (hop > 1 && !view.fast ? 90 : 0),
        (t) => {
          const k = smooth(t);
          actor.root.position.set(from.x + (to.x - from.x) * k, Math.sin(Math.PI * t) * hop, from.z + (to.z - from.z) * k);
        },
        () => {
          actor.root.position.set(to.x, 0, to.z);
          if (move.promotedTo) {
            this.setType(actor, move.promotedTo);
            this.animate(this.calm ? 0 : 320, (t) => actor.pose.scale.setScalar(0.4 + 0.6 * outBack(t)));
          }
          if (index === 0) {
            this.events.onLand(took);
            if (!this.calm) this.ripple(to.x, to.z, took);
          }
        }
      );
    });

    for (const piece of change.captured) {
      const actor = this.actors.get(piece.id)!;
      this.actors.delete(piece.id);
      const start = actor.root.position.clone();
      const end = this.trayPlace(actor);
      const spin = actor.pose.rotation.y;
      this.animate(
        this.calm ? 130 : view.fast ? 220 : 480,
        (t) => {
          const k = smooth(t);
          actor.root.position.lerpVectors(start, end, k);
          actor.root.position.y += this.calm ? 0 : Math.sin(Math.PI * t) * 1.7;
          actor.pose.scale.setScalar(1 - 0.52 * k);
          if (!this.calm) {
            actor.root.rotation.x = Math.sin(Math.PI * t) * 0.9 * Math.sign(end.z);
            actor.pose.rotation.y = spin + k * Math.PI * 2;
          }
        },
        () => {
          actor.root.rotation.x = 0;
          actor.pose.rotation.y = spin;
        },
        // Hit just as the other piece arrives.
        speed * 0.7
      );
    }
  }

  private raiseSelected(): void {
    const selected = this.view?.selected;
    for (const piece of this.pieces) {
      const actor = this.actors.get(piece.id)!;
      const goal = piece.square === selected ? 1 : 0;
      const now = actor.pose.position.y / LIFT;
      if (Math.abs(goal - now) < 0.001) continue;
      this.animate(this.calm ? 0 : 220, (t) => {
        const k = now + (goal - now) * (goal ? outBack(t) : smooth(t));
        actor.pose.position.y = LIFT * k;
        actor.pose.scale.setScalar(1 + 0.1 * k);
      });
    }
  }

  private topple(color: ChessPieceColor, watched: boolean): void {
    const king = this.pieces.find((p) => p.type === 'k' && p.color === color);
    if (!king) return;
    const actor = this.actors.get(king.id)!;
    const { x, z } = squarePosition(king.square);
    // Away from the nearest edge, so it does not end up hanging over the side.
    const way = x > 0 ? 1 : -1;
    const wait = this.tweens.reduce((longest, t) => Math.max(longest, t.start + t.duration - performance.now()), 0);
    this.animate(
      this.calm || !watched ? 0 : 900,
      (t) => {
        const fall = t < 0.75 ? (t / 0.75) ** 2 : 1 - Math.sin(((t - 0.75) / 0.25) * Math.PI) * 0.06;
        actor.root.rotation.z = way * fall * (Math.PI / 2);
        actor.root.position.set(x + way * 0.45 * fall, 0.3 * fall, z);
      },
      undefined,
      wait
    );
    if (this.calm || !watched) return;
    // Lean in, hold, and lean back so the final position can be read.
    this.push = { amount: 0, x, z };
    this.animate(3200, (t) => (this.push.amount = smooth(Math.min(1, t / 0.35, (1 - t) / 0.3))), undefined, wait);
  }

  // ── Marks and labels ──────────────────────────────────────────────────────

  private clear(group: THREE.Group): void {
    group.children.slice().forEach((child) => {
      group.remove(child);
      const held = child as THREE.Mesh;
      if (held.geometry && held.geometry !== this.flatSquare && held.type !== 'Sprite') held.geometry.dispose();
      (held.material as THREE.Material)?.dispose();
    });
  }

  private mark(square: string, shape: THREE.BufferGeometry, color: string, opacity: number, y = 0.012): THREE.Mesh {
    const { x, z } = squarePosition(square);
    const mesh = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, toneMapped: false }));
    mesh.position.set(x, y, z);
    this.marks.add(mesh);
    return mesh;
  }

  private hoop(inner: number, outer: number): THREE.BufferGeometry {
    return new THREE.RingGeometry(inner, outer, 40).rotateX(-Math.PI / 2);
  }

  private drawMarks(): void {
    this.clear(this.marks);
    const v = this.view!;
    if (v.lastMove) [v.lastMove.from, v.lastMove.to].forEach((s) => this.mark(s, this.flatSquare, '#facc15', 0.34, 0.006));
    const occupied = new Set<string>(this.pieces.map((p) => p.square));
    if (v.selected && occupied.has(v.selected)) this.mark(v.selected, this.flatSquare, '#fbbf24', 0.6, 0.009);
    if (v.checked) {
      this.mark(v.checked, this.flatSquare, '#ef4444', 0.72, 0.01);
      const ring = this.mark(v.checked, this.hoop(0.4, 0.49), '#ff2d2d', 1, 0.02);
      if (!this.calm) {
        // Three pulses and then still: a mark that never rests drains the battery.
        this.animate(1500, (t) => ring.scale.setScalar(1 + 0.22 * Math.sin(t * Math.PI * 6) * (1 - t)));
      }
    }
    if (v.proposal) {
      this.mark(v.proposal.from, this.hoop(0.38, 0.47), '#c084fc', 1);
      this.mark(v.proposal.to, this.hoop(0.3, 0.47), '#34d399', 1);
    }
    for (const square of v.destinations) {
      if (occupied.has(square)) this.mark(square, this.hoop(0.38, 0.48), '#ff3b3b', 1, 0.02);
      else if (!v.numbers[square]) this.mark(square, new THREE.CircleGeometry(0.17, 28).rotateX(-Math.PI / 2), '#10b981', 0.95, 0.02);
    }
  }

  private ripple(x: number, z: number, strong: boolean): void {
    const material = new THREE.MeshBasicMaterial({ color: strong ? '#ffb938' : '#7dd3fc', transparent: true, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(this.hoop(0.36, 0.42), material);
    mesh.position.set(x, 0.03, z);
    this.scene.add(mesh);
    this.animate(
      strong ? 420 : 280,
      (t) => {
        mesh.scale.setScalar(1 + t * (strong ? 1.5 : 0.6));
        material.opacity = 0.85 * (1 - t);
      },
      () => {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        material.dispose();
      }
    );
  }

  private texture(key: string, width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
    let made = this.textures.get(key);
    if (!made) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const c = canvas.getContext('2d')!;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      draw(c);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      made = { map, ratio: height / width };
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
    sprite.renderOrder = 10 + (this.view!.flipped ? -z : z);
    this.labels.add(sprite);
  }

  private drawLabels(): void {
    this.clear(this.labels);
    const v = this.view!;
    const tones = { own: ['rgba(8,13,28,0.88)', '#ffffff'], target: ['#b91c1c', '#ffffff'], called: ['#fcd34d', '#0b1020'] } as const;
    for (const [square, { text, tone }] of Object.entries(v.names)) {
      const made = this.texture(`name:${tone}:${text}`, 256, 76, (c) => {
        c.fillStyle = tones[tone][0];
        c.beginPath();
        c.roundRect(2, 2, 252, 72, 20);
        c.fill();
        c.fillStyle = tones[tone][1];
        let size = 56;
        do c.font = `800 ${(size -= 2)}px system-ui, sans-serif`;
        while (size > 26 && c.measureText(text).width > 236);
        c.fillText(text, 128, 40, 240);
      });
      this.label(made, 0.96, square, 0, 1.28);
    }
    const occupied = new Map(this.pieces.map((p) => [p.square as string, p]));
    for (const [square, { number, called }] of Object.entries(v.numbers)) {
      const piece = occupied.get(square);
      const back = called ? '#34d399' : '#fcd34d';
      const made = this.texture(`number:${number}:${square}:${called}:${!!piece}`, piece ? 200 : 160, piece ? 96 : 168, (c) => {
        c.fillStyle = back;
        c.beginPath();
        c.roundRect(3, 3, c.canvas.width - 6, c.canvas.height - 6, 30);
        c.fill();
        if (called) {
          c.lineWidth = 6;
          c.strokeStyle = '#ffffff';
          c.stroke();
        }
        c.fillStyle = '#0b1020';
        c.font = `900 ${piece ? 76 : 96}px system-ui, sans-serif`;
        c.fillText(String(number), piece ? 56 : 80, piece ? 52 : 64);
        c.font = `800 ${piece ? 50 : 50}px system-ui, sans-serif`;
        c.fillText(square.toUpperCase(), piece ? 138 : 80, piece ? 52 : 134);
      });
      if (piece) this.label(made, 0.78, square, this.shapes[piece.type].height, 0);
      else this.label(made, 0.66, square, 0, 0.5);
    }
  }

  private paintBoard(flipped: boolean): void {
    const canvas = this.boardTexture.image as HTMLCanvasElement;
    const size = (canvas.width = canvas.height = 1024);
    const c = canvas.getContext('2d')!;
    const unit = size / (EDGE * 2);
    const rim = (EDGE - 4) * unit;
    c.fillStyle = '#111a30';
    c.fillRect(0, 0, size, size);
    // Drawn as the seated player sees it, then turned to face them.
    c.save();
    if (flipped) {
      c.translate(size, size);
      c.rotate(Math.PI);
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `800 ${unit * 0.3}px system-ui, sans-serif`;
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        c.fillStyle = (row + col) % 2 === 0 ? LIGHT : DARK;
        c.fillRect(rim + col * unit, rim + row * unit, unit + 0.5, unit + 0.5);
      }
      c.fillStyle = '#a5f3fc';
      const file = 'ABCDEFGH'[flipped ? 7 - row : row];
      c.fillText(file, rim + (row + 0.5) * unit, size - rim / 2 + 1);
      c.fillText(String(flipped ? row + 1 : 8 - row), rim / 2, rim + (row + 0.5) * unit);
    }
    c.restore();
    this.boardTexture.needsUpdate = true;
  }

  // ── Camera ────────────────────────────────────────────────────────────────

  private placeCamera(): void {
    const { camera } = this;
    const angle = this.turn + (this.view?.flipped ? Math.PI : 0);
    const way = new THREE.Vector3(Math.sin(angle) * Math.cos(this.tilt), Math.sin(this.tilt), Math.cos(angle) * Math.cos(this.tilt));
    const corners: THREE.Vector3[] = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) corners.push(new THREE.Vector3(x * EDGE, 0, z * EDGE), new THREE.Vector3(x * 3.8, 1.05, z * 3.7), new THREE.Vector3(x * 3.9, 0, z * (TRAY_Z + 0.2)));

    camera.clearViewOffset();
    const span = (distance: number) => {
      camera.position.copy(way).multiplyScalar(distance);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      const seen = corners.map((corner) => corner.clone().project(camera));
      const ys = seen.map((p) => p.y);
      return { x: Math.max(...seen.map((p) => Math.abs(p.x))), low: Math.min(...ys), high: Math.max(...ys) };
    };
    let near = 12;
    let far = 65;
    for (let i = 0; i < 15; i += 1) {
      const mid = (near + far) / 2;
      const s = span(mid);
      if (s.x < 0.985 && (s.high - s.low) / 2 < 0.985) far = mid;
      else near = mid;
    }
    const fit = span(far);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (w && h) camera.setViewOffset(w, h, 0, (-(fit.high + fit.low) / 2) * (h / 2) * (1 - this.push.amount), w, h);
    if (this.push.amount) {
      const k = this.push.amount;
      camera.position.multiplyScalar(1 - 0.42 * k);
      const shift = new THREE.Vector3(this.push.x * 0.75 * k, 0, this.push.z * 0.75 * k);
      camera.position.add(shift);
      camera.lookAt(shift);
      camera.updateMatrixWorld();
    }
  }

  // ── Drawing, only while something moves ───────────────────────────────────

  private animate(duration: number, step: (t: number) => void, done?: () => void, delay = 0): void {
    if (duration <= 0 && delay <= 0) {
      step(1);
      done?.();
      this.render();
      return;
    }
    this.tweens.push({ start: performance.now() + delay, duration: Math.max(1, duration), step, done });
    this.render();
  }

  /** Jumps every motion to its end. */
  private finish(): void {
    // Ending one can begin another (a new queen growing), so go round until none are left.
    for (let i = 0; i < 5 && this.tweens.length; i += 1) {
      const running = this.tweens;
      this.tweens = [];
      running.forEach((t) => {
        t.step(1);
        t.done?.();
      });
    }
  }

  private render(): void {
    if (this.frame || this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (): void => {
    this.frame = 0;
    if (this.disposed) return;
    const now = performance.now();
    const running = this.tweens;
    this.tweens = [];
    for (const tween of running) {
      const t = (now - tween.start) / tween.duration;
      if (t < 0) this.tweens.push(tween);
      else if (t < 1) {
        tween.step(t);
        this.tweens.push(tween);
      } else {
        tween.step(1);
        tween.done?.();
      }
    }
    this.placeCamera();
    this.renderer.render(this.scene, this.camera);
    if (this.tweens.length) {
      if (this.lastFrameAt) this.watchSpeed(now - this.lastFrameAt);
      this.lastFrameAt = now;
      this.render();
    } else {
      this.lastFrameAt = 0;
    }
  };

  /** Drops shadows and sharpness, and in the end the 3D board, for a phone that struggles. */
  private watchSpeed(ms: number): void {
    // A gap this long is the phone doing something else, not drawing slowly.
    if (ms > 1000) return;
    this.frameTimes.push(ms);
    if (this.frameTimes.length < 16) return;
    const typical = this.frameTimes.sort((a, b) => a - b)[8];
    this.frameTimes = [];
    if (this.quality > 0 && typical > 40) {
      this.quality -= 1;
      this.renderer.shadowMap.enabled = false;
      this.sun.castShadow = false;
      this.resize(this.canvas.clientWidth, this.canvas.clientHeight);
    } else if (this.quality === 0 && typical > 140) {
      this.events.onGiveUp('slow');
    }
  }

  // ── Touch ─────────────────────────────────────────────────────────────────

  private onDown = (e: PointerEvent): void => {
    if (this.drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: this.turn, tilt: this.tilt, moved: false, mouse: e.pointerType === 'mouse' };
  };

  private onMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 10) return;
      d.moved = true;
      this.canvas.setPointerCapture(e.pointerId);
    }
    this.turn = THREE.MathUtils.clamp(d.turn - dx * 0.007, -MAX_TURN, MAX_TURN);
    // On a touch screen, up and down scrolls the page.
    if (d.mouse) this.tilt = THREE.MathUtils.clamp(d.tilt + dy * 0.006, MIN_TILT, MAX_TILT);
    this.events.onTurned(Math.abs(this.turn) > 0.02 || Math.abs(this.tilt - this.homeTilt) > 0.02);
    this.render();
  };

  private onUp = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    if (d.moved) return;
    // A tap during a move means the player is ready: do not make them wait.
    this.finish();
    const square = this.pick(e);
    if (square) this.events.onSquare(square);
    this.render();
  };

  private onCancel = (e: PointerEvent): void => {
    if (this.drag?.id === e.pointerId) this.drag = null;
  };

  private onLost = (e: Event): void => {
    e.preventDefault();
    this.events.onGiveUp('lost');
  };

  private pick(e: PointerEvent): Square | null {
    this.placeCamera();
    const area = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - area.left) / area.width) * 2 - 1, 1 - ((e.clientY - area.top) / area.height) * 2), this.camera);
    // The exact shapes, not boxes round them: a king's box covers most of the
    // pawn in front of him, and tapping that pawn would pick up the king.
    const owner = new Map<THREE.Object3D, Square>();
    for (const p of this.pieces) {
      const { body, trim } = this.actors.get(p.id)!;
      owner.set(body, p.square).set(trim, p.square);
    }
    const [touched] = ray.intersectObjects(Array.from(owner.keys()), false);
    const piece = touched ? owner.get(touched.object)! : null;
    const hit = new THREE.Vector3();
    const floor = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit) ? squareAt(hit.x, hit.z) : null;
    return tappedSquare(piece, floor, this.view?.destinations ?? []);
  }
}
