import * as THREE from 'three';
import type { PieceSymbol } from 'chess.js';
import { box, lathe, merge, orb, ring, soften } from '../../court/shapes';

/**
 * The chess set, drawn in code: half an outline for each piece, spun round the middle like wood on a
 * lathe, and a knight cut from a sheet and thickened. A downloaded set would be several megabytes.
 *
 * One unit is one square. Each piece is a body and a trim in the other colour, so it costs two draws.
 */

export interface PieceShape {
  body: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  height: number;
}

type Point = [number, number];

const foot = (b: number): Point[][] => [
  [[0, 0], [b, 0]],
  [[b, 0], [b * 1.05, 0.045], [b * 1.02, 0.1]],
  [[b * 1.02, 0.1], [b * 0.9, 0.13]],
  [[b * 0.9, 0.13], [b * 0.92, 0.17], [b * 0.8, 0.22], [b * 0.66, 0.25]],
];
const ball = (r: number, y: number, from = -1.2, to = Math.PI / 2): Point[] =>
  Array.from({ length: 9 }, (_, i) => {
    const a = from + ((to - from) * i) / 8;
    return [Math.max(0, Math.cos(a) * r), y + Math.sin(a) * r];
  });
const collar = (r: number, y: number, h = 0.06): Point[] => [[r * 0.6, y], [r, y + h * 0.35], [r, y + h * 0.65], [r * 0.6, y + h]];
const around = (n: number, f: (a: number) => THREE.BufferGeometry) => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2));

function tooth(a: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, 0.25, a - 0.34, a + 0.34, false);
  s.absarc(0, 0, 0.17, a + 0.34, a - 0.34, true);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.11, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const k = 1 - p.getY(i) * 0.8;
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  return soften(g).translate(0, 0.92, 0);
}

function knight(): { body: THREE.BufferGeometry[]; trim: THREE.BufferGeometry[]; height: number } {
  const s = new THREE.Shape();
  s.moveTo(-0.25, 0.22);
  s.bezierCurveTo(-0.34, 0.5, -0.3, 0.86, -0.1, 1.06);
  s.lineTo(-0.075, 1.2);
  s.lineTo(0.02, 1.09);
  s.bezierCurveTo(0.12, 1.05, 0.16, 0.98, 0.22, 0.9);
  s.bezierCurveTo(0.28, 0.83, 0.36, 0.8, 0.385, 0.73);
  s.bezierCurveTo(0.4, 0.66, 0.35, 0.6, 0.29, 0.605);
  s.bezierCurveTo(0.22, 0.62, 0.17, 0.67, 0.08, 0.665);
  s.bezierCurveTo(0, 0.64, 0.05, 0.56, 0.12, 0.48);
  s.bezierCurveTo(0.2, 0.4, 0.25, 0.32, 0.25, 0.22);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.075, bevelSize: 0.035, bevelSegments: 5, steps: 4, curveSegments: 14 }).translate(0, 0, -0.1);
  // Thick at the chest, fine at the nose and ears.
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const [x, y] = [p.getX(i), p.getY(i)];
    p.setZ(i, p.getZ(i) * (y > 1.08 ? 0.5 : y < 0.5 ? 1.25 - y * 0.3 : 1.08 - Math.max(0, x) * 1.35));
  }
  soften(g);
  const mane = new THREE.CatmullRomCurve3([[-0.285, 0.3], [-0.335, 0.52], [-0.3, 0.78], [-0.2, 0.97], [-0.1, 1.09]].map((q) => new THREE.Vector3(q[0], q[1], 0)));
  return {
    body: [lathe([...foot(0.34), [[0.225, 0.25], [0, 0.25]]]), g],
    trim: [ring(0.345, 0.115), new THREE.TubeGeometry(mane, 20, 0.034, 8), orb(0.032, 0.13, 0.92, 0.105), orb(0.032, 0.13, 0.92, -0.105)],
    height: 1.2,
  };
}

export function buildPieceShapes(): Record<PieceSymbol, PieceShape> {
  const make = ({ body, trim, height }: { body: THREE.BufferGeometry[]; trim: THREE.BufferGeometry[]; height: number }): PieceShape => ({ body: merge(body), trim: merge(trim), height });
  return {
    p: make({ body: [lathe([...foot(0.3), [[0.198, 0.25], [0.13, 0.34], [0.095, 0.52]], collar(0.185, 0.52), ball(0.165, 0.72)])], trim: [ring(0.305, 0.115), ring(0.186, 0.55, 0.014)], height: 0.9 }),
    n: make(knight()),
    b: make({
      body: [lathe([...foot(0.33), [[0.218, 0.25], [0.13, 0.4], [0.1, 0.74]], collar(0.2, 0.74), collar(0.15, 0.8, 0.05), [[0.1, 0.85], [0.19, 0.95], [0.185, 1.05], [0.09, 1.22], [0.03, 1.27]], ball(0.05, 1.31)])],
      trim: [ring(0.335, 0.115), ring(0.2, 0.77, 0.015), new THREE.BoxGeometry(0.026, 0.17, 0.22).rotateZ(-0.6).translate(0.115, 1.09, 0)],
      height: 1.36,
    }),
    r: make({
      body: [lathe([...foot(0.35), [[0.231, 0.25], [0.185, 0.36], [0.165, 0.7]], collar(0.235, 0.7), [[0.165, 0.76], [0.25, 0.84]], [[0.25, 0.84], [0.25, 0.92]], [[0.25, 0.92], [0.17, 0.92]], [[0.17, 0.92], [0.17, 0.87]], [[0.17, 0.87], [0, 0.87]]]), ...around(6, tooth)],
      trim: [ring(0.355, 0.115), ring(0.236, 0.73, 0.015)],
      height: 1.03,
    }),
    q: make({
      body: [lathe([...foot(0.36), [[0.238, 0.25], [0.15, 0.44], [0.115, 0.98]], collar(0.225, 0.98), collar(0.165, 1.04, 0.05), [[0.115, 1.09], [0.14, 1.22], [0.235, 1.4]], [[0.235, 1.4], [0.19, 1.39], [0, 1.45]]])],
      trim: [ring(0.366, 0.115), ring(0.225, 1.01, 0.016), ...around(9, (a) => orb(0.038, Math.cos(a) * 0.22, 1.42, Math.sin(a) * 0.22)), orb(0.065, 0, 1.49)],
      height: 1.55,
    }),
    k: make({
      body: [lathe([...foot(0.37), [[0.244, 0.25], [0.16, 0.46], [0.125, 1.08]], collar(0.235, 1.08), collar(0.175, 1.14, 0.05), [[0.125, 1.19], [0.15, 1.32], [0.215, 1.47]], [[0.215, 1.47], [0.12, 1.53], [0, 1.55]]])],
      trim: [ring(0.376, 0.115), ring(0.235, 1.11, 0.016), ring(0.213, 1.46, 0.015), box(0.065, 0.26, 0.05, 0, 1.67, 0), box(0.19, 0.062, 0.05, 0, 1.695, 0)],
      height: 1.8,
    }),
  };
}
