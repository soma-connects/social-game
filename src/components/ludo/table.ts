import type { LudoColor } from '@/lib/ludo/ludoTypes';
import { LUDO_COLOR_ORDER, SAFE_POSITIONS, TRACK_GRID_COORDS } from '@/lib/ludo/ludoRules';
import { HOME, LANE, START, stepOf } from '@/lib/ludo/ludoSteps';

/**
 * Where everything stands on the Ludo board, and the picture painted on it. The 3D table and the
 * flat board both use this, so they always agree. The board is 15 squares by 15.
 */

export type Spot = [col: number, row: number];

/** Quarter turns from blue, whose yard is at the bottom left. Everybody sits with their own yard there. */
export const TURNS: Record<LudoColor, number> = { blue: 0, red: 1, green: 2, yellow: 3 };

/** Turns a spot round the middle of the board, a quarter at a time, clockwise. */
export function turned([c, r]: Spot, quarters: number): Spot {
  let [x, y] = [c - 7, r - 7];
  for (let i = 0; i < ((quarters % 4) + 4) % 4; i += 1) [x, y] = [-y, x];
  return [7 + x, 7 + y];
}

export function spot(color: LudoColor, step: number, id: number): Spot {
  if (step >= 0 && step < LANE) {
    const { col, row } = TRACK_GRID_COORDS[(START[color] + step) % 52];
    return [col, row];
  }
  return turned(step < 0 ? [1.5 + (id & 1) * 2, 10.5 + (id >> 1) * 2] : step >= HOME ? [7 + (id - 1.5) * 0.52, 8.12] : [7, 13 - (step - LANE)], TURNS[color]);
}

export interface Stand {
  color: LudoColor;
  id: number;
  step: number;
  spot: Spot;
  size: number;
}

/** Where all sixteen pieces stand. Pieces that share a square huddle together. */
export function layout(positions: Record<LudoColor, number[]>): Stand[] {
  const cells = new Map<string, Stand[]>();
  for (const color of LUDO_COLOR_ORDER) {
    positions[color].forEach((position, id) => {
      const step = stepOf(color, position);
      const at = spot(color, step, id);
      const key = at.join();
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push({ color, id, step, spot: at, size: step === HOME ? 0.8 : step < 0 ? 1.4 : 1 });
    });
  }
  return [...cells.values()].flatMap((all) =>
    all.map((s, n) => {
      if (all.length === 1) return s;
      const a = (n / all.length) * Math.PI * 2 + Math.PI / 4;
      const d = [0, 0, 0.22, 0.25, 0.27][all.length] ?? 0.3;
      return { ...s, spot: [s.spot[0] + Math.cos(a) * d, s.spot[1] + Math.sin(a) * d] as Spot, size: [0, 0, 0.74, 0.62, 0.58][all.length] ?? 0.48 };
    })
  );
}

/** What each colour looks like away from the board: on names, buttons and the flat pieces. */
export const PAINT: Record<LudoColor, { solid: string; deep: string; on: string }> = {
  red: { solid: '#cc2b3d', deep: '#4d0b18', on: '#ffffff' },
  green: { solid: '#25ad77', deep: '#073626', on: '#04130c' },
  yellow: { solid: '#f2b94b', deep: '#5c3d0f', on: '#1a1003' },
  blue: { solid: '#3a68dc', deep: '#0f2056', on: '#ffffff' },
};

/** The border, measured in squares. */
export const EDGE = 0.6;
export const SIDE = 15 + EDGE * 2;

/** A colour, how rough it is, and how much of a metal. */
type Metal = [string, number, number];
const GOLD: Metal = ['#e3b04c', 0.25, 1];
const BRONZE: Metal = ['#8a6a34', 0.5, 0.72];
const DARK: Metal = ['#0c0b12', 0.24, 0];
const YARD: Record<LudoColor, Metal> = { red: ['#6d1022', 0.34, 0.25], green: ['#0a4a34', 0.34, 0.25], yellow: ['#7a5518', 0.4, 0.6], blue: ['#142d78', 0.34, 0.25] };
const LANES: Record<LudoColor, Metal> = { red: ['#c02436', 0.3, 0.35], green: ['#138a5b', 0.3, 0.35], yellow: ['#f0b840', 0.34, 0.45], blue: ['#2d5cd2', 0.3, 0.35] };

/** Paints the board on one canvas, and on the other how shiny and metallic each part of it is. */
export function paintBoard(a: CanvasRenderingContext2D, b: CanvasRenderingContext2D | null, N: number): void {
  const U = N / SIDE;
  const P = (v: number) => (v + EDGE) * U;
  const both = ([c, rough, metal]: Metal, draw: (g: CanvasRenderingContext2D) => void) => {
    a.fillStyle = a.strokeStyle = c;
    draw(a);
    if (!b) return;
    b.fillStyle = b.strokeStyle = `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`;
    draw(b);
  };
  const box = (c: number, r: number, w: number, h: number, fill: Metal, gap = 0.03) => {
    const [x, y, W, H] = [P(c + gap), P(r + gap), (w - gap * 2) * U, (h - gap * 2) * U];
    both(fill, (g) => g.fillRect(x, y, W, H));
    if (fill === DARK) return;
    // Brushed, like the squares of the chess board.
    for (let i = 0; i < 90 * h; i += 1) {
      a.fillStyle = `rgba(${Math.random() < 0.5 ? '255,226,190' : '20,10,16'},${Math.random() * 0.08})`;
      a.fillRect(x, y + Math.random() * (H - 2), W, 1 + (Math.random() * N) / 1024);
    }
  };
  const frame = (c: number, r: number, w: number, h: number, width: number, gap: number) =>
    both(GOLD, (g) => {
      g.lineWidth = U * width;
      g.strokeRect(P(c + gap), P(r + gap), (w - gap * 2) * U, (h - gap * 2) * U);
    });
  const round = (c: number, r: number, size: number, fill: Metal, width = 0) =>
    both(fill, (g) => {
      g.beginPath();
      g.arc(P(c + 0.5), P(r + 0.5), size * U, 0, 7);
      if (!width) return g.fill();
      g.lineWidth = U * width;
      g.stroke();
    });
  const star = (c: number, r: number, fill: Metal) =>
    both(fill, (g) => {
      g.beginPath();
      for (let i = 0; i < 16; i += 1) {
        const [q, d] = [(i * Math.PI) / 8, (i % 2 ? 0.17 : 0.36) * U];
        g.lineTo(P(c + 0.5) + Math.sin(q) * d, P(r + 0.5) - Math.cos(q) * d);
      }
      g.closePath();
      g.fill();
    });

  both(DARK, (g) => g.fillRect(0, 0, N, N));
  // Gold veins in black marble, and a few stars.
  for (let i = 0; i < 60; i += 1) {
    let [x, y] = [Math.random() * N, Math.random() * N];
    const slant = Math.random() * 2 - 1;
    a.strokeStyle = `rgba(214,164,82,${0.06 + Math.random() * 0.2})`;
    a.lineWidth = (N / 2048) * (0.6 + Math.random() * 1.6);
    a.beginPath();
    a.moveTo(x, y);
    for (let k = 0; k < 14; k += 1) a.lineTo((x += (Math.random() - 0.5 + slant) * U * 0.3), (y += Math.random() * U * 0.32));
    a.stroke();
  }

  for (const color of LUDO_COLOR_ORDER) {
    const middle = turned([2.5, 11.5], TURNS[color]);
    const [c, r] = [middle[0] - 2.5, middle[1] - 2.5];
    box(c, r, 6, 6, YARD[color], 0.12);
    frame(c, r, 6, 6, 0.07, 0.12);
    frame(c, r, 6, 6, 0.025, 0.4);
    for (let id = 0; id < 4; id += 1) {
      const at = spot(color, -1, id);
      round(at[0], at[1], 0.8, DARK);
      round(at[0], at[1], 0.8, GOLD, 0.05);
    }
    for (let step = LANE; step < HOME; step += 1) {
      const at = spot(color, step, 0);
      box(at[0], at[1], 1, 1, LANES[color]);
    }
  }
  const owner = new Map(LUDO_COLOR_ORDER.map((color) => [START[color], color]));
  TRACK_GRID_COORDS.forEach(({ col, row }, i) => {
    const color = owner.get(i);
    const safe = SAFE_POSITIONS.has(i);
    box(col, row, 1, 1, color ? LANES[color] : safe ? DARK : BRONZE);
    if (!safe) return;
    frame(col, row, 1, 1, 0.035, 0.07);
    star(col, row, color ? DARK : GOLD);
  });

  // The middle: every colour comes home from its own side.
  for (const color of LUDO_COLOR_ORDER) {
    const [p, q] = [turned([5.5, 8.5], TURNS[color]), turned([8.5, 8.5], TURNS[color])];
    both(LANES[color], (g) => {
      g.beginPath();
      g.moveTo(P(p[0] + 0.5), P(p[1] + 0.5));
      g.lineTo(P(q[0] + 0.5), P(q[1] + 0.5));
      g.lineTo(P(7.5), P(7.5));
      g.closePath();
      g.fill();
    });
  }
  both(GOLD, (g) => {
    g.lineWidth = U * 0.05;
    g.strokeRect(P(6), P(6), U * 3, U * 3);
    g.beginPath();
    g.moveTo(P(6), P(6));
    g.lineTo(P(9), P(9));
    g.moveTo(P(9), P(6));
    g.lineTo(P(6), P(9));
    g.stroke();
    g.lineWidth = U * 0.09;
    g.strokeRect(P(0) - U * 0.1, P(0) - U * 0.1, U * 15.2, U * 15.2);
    g.lineWidth = U * 0.03;
    g.strokeRect(U * 0.18, U * 0.18, N - U * 0.36, N - U * 0.36);
  });
}
