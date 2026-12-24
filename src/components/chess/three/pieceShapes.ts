import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PieceSymbol } from 'chess.js';

/**
 * The chess set, drawn in code.
 *
 * A downloaded set would be several megabytes for people on mobile data. These
 * are a few turned profiles and one cut-out, made on the phone in a moment.
 * Each piece is a body and a glowing trim, so it costs two draws.
 *
 * One unit is one square. Heights are kept well apart, and the king and queen
 * differ in outline (cross against points), because telling them apart is what
 * people find hardest about 3D sets.
 */

export interface PieceShape {
  body: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  height: number;
}

const SIDES = 28;

function turned(points: [number, number][], sides = SIDES): THREE.BufferGeometry {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides).toNonIndexed();
}

function at(geometry: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.translate(x, y, z);
  return flat;
}

const ball = (r: number, y: number, x = 0, z = 0) => at(new THREE.SphereGeometry(r, 18, 12), x, y, z);
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => at(new THREE.BoxGeometry(w, h, d), x, y, z);

function ring(r: number, y: number, thick = 0.022): THREE.BufferGeometry {
  const torus = new THREE.TorusGeometry(r, thick, 8, SIDES);
  torus.rotateX(Math.PI / 2);
  return at(torus, 0, y, 0);
}

/** Foot shared by every piece, `r` wide. */
function foot(r: number): [number, number][] {
  return [[0, 0], [r, 0], [r, 0.06], [r * 0.94, 0.1], [r * 0.8, 0.13], [r * 0.74, 0.18]];
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function knightHead(): THREE.BufferGeometry {
  // Side view, facing +x: chest, muzzle, brow, ear, mane.
  const s = new THREE.Shape();
  s.moveTo(-0.2, 0.18);
  s.lineTo(0.19, 0.18);
  s.quadraticCurveTo(0.2, 0.36, 0.08, 0.47);
  s.lineTo(0.13, 0.49);
  s.lineTo(0.29, 0.45);
  s.quadraticCurveTo(0.35, 0.5, 0.31, 0.58);
  s.lineTo(0.13, 0.75);
  s.lineTo(0.09, 0.88);
  s.lineTo(0.01, 0.79);
  s.quadraticCurveTo(-0.27, 0.72, -0.25, 0.42);
  s.quadraticCurveTo(-0.24, 0.28, -0.2, 0.18);
  const head = new THREE.ExtrudeGeometry(s, {
    depth: 0.13,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.03,
    bevelSegments: 3,
    curveSegments: 8,
  });
  return at(head, 0, 0, -0.065);
}

function build(type: PieceSymbol): PieceShape {
  switch (type) {
    case 'p':
      return {
        body: join([turned([...foot(0.27), [0.12, 0.26], [0.095, 0.4], [0.17, 0.43], [0.17, 0.46], [0.08, 0.48], [0, 0.48]]), ball(0.145, 0.58)]),
        trim: ring(0.262, 0.08),
        height: 0.72,
      };
    case 'r':
      return {
        body: join([
          turned([...foot(0.31), [0.19, 0.28], [0.17, 0.55], [0.25, 0.62], [0.25, 0.72], [0, 0.72]]),
          ...[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i / 6) * Math.PI * 2;
            const block = new THREE.BoxGeometry(0.13, 0.12, 0.08);
            block.rotateY(-a + Math.PI / 2);
            return at(block, Math.cos(a) * 0.205, 0.77, Math.sin(a) * 0.205);
          }),
        ]),
        trim: join([ring(0.302, 0.08), ring(0.252, 0.67)]),
        height: 0.83,
      };
    case 'n':
      return {
        body: join([turned([...foot(0.31), [0.22, 0.22], [0, 0.22]]), knightHead()]),
        trim: join([ring(0.302, 0.08), ball(0.028, 0.63, 0.12, 0.105), ball(0.028, 0.63, 0.12, -0.105)]),
        height: 0.9,
      };
    case 'b':
      return {
        body: join([
          turned([...foot(0.3), [0.14, 0.32], [0.1, 0.58], [0.19, 0.62], [0.19, 0.65], [0.1, 0.67], [0.16, 0.75], [0.165, 0.83], [0.11, 0.95], [0.03, 1.04], [0, 1.04]]),
          ball(0.05, 1.07),
        ]),
        trim: join([ring(0.292, 0.08), ring(0.19, 0.635)]),
        height: 1.12,
      };
    case 'q':
      return {
        body: join([
          turned([...foot(0.34), [0.18, 0.34], [0.12, 0.72], [0.22, 0.77], [0.22, 0.8], [0.12, 0.83], [0.17, 0.98], [0.25, 1.1], [0.19, 1.1], [0, 1.04]]),
          ball(0.075, 1.12),
        ]),
        trim: join([
          ring(0.332, 0.08),
          ring(0.22, 0.785),
          ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = (i / 8) * Math.PI * 2;
            return ball(0.042, 1.14, Math.cos(a) * 0.225, Math.sin(a) * 0.225);
          }),
        ]),
        height: 1.2,
      };
    case 'k':
      return {
        body: join([
          turned([...foot(0.35), [0.2, 0.36], [0.14, 0.8], [0.24, 0.85], [0.24, 0.88], [0.14, 0.91], [0.16, 1.0], [0.2, 1.1], [0.1, 1.15], [0, 1.16]]),
        ]),
        trim: join([ring(0.342, 0.08), ring(0.24, 0.865), box(0.11, 0.4, 0.1, 0, 1.33, 0), box(0.33, 0.12, 0.1, 0, 1.37, 0)]),
        height: 1.53,
      };
  }
}

export function buildPieceShapes(): Record<PieceSymbol, PieceShape> {
  // Tall pieces are shortened: at full height they hide the names on the rank behind.
  const squash = (type: PieceSymbol, by: number): PieceShape => {
    const shape = build(type);
    shape.body.scale(1, by, 1);
    shape.trim.scale(1, by, 1);
    return { ...shape, height: shape.height * by };
  };
  return { p: build('p'), n: build('n'), b: squash('b', 0.86), r: build('r'), q: squash('q', 0.88), k: squash('k', 0.84) };
}
