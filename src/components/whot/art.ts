import { CARDS, SHAPES, WILD } from '@/lib/whot/whotRules';
import { title, words } from '../worlds/fonts';

/** The Whot pack, painted once for the 3D table, the flat table and the buttons. */

export const [CARD_W, CARD_H] = [256, 384];
const { PI, sin, cos } = Math;
const INK = '#6b0820';
const PAPER = '#f8efd9';
const GOLD = '#e3b04c';
const DARK = '#17100a';

const round = (n: number, r: number | [number, number], off = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * PI + off;
    const d = typeof r === 'number' ? r : r[i % 2];
    return [cos(a) * d, sin(a) * d];
  });
/** The corners of each shape, about one unit from the middle, with y pointing up. */
export const POINTS: [number, number][][] = [
  round(48, 0.92),
  round(3, 1.12, PI / 2).map(([x, y]) => [x, y - 0.2]),
  [[-0.34, 1], [0.34, 1], [0.34, 0.34], [1, 0.34], [1, -0.34], [0.34, -0.34], [0.34, -1], [-0.34, -1], [-0.34, -0.34], [-1, -0.34], [-1, 0.34], [-0.34, 0.34]],
  [[-0.84, 0.84], [0.84, 0.84], [0.84, -0.84], [-0.84, -0.84]],
  round(10, [1.12, 0.47], PI / 2).map(([x, y]) => [x, y - 0.08]),
];
/** For an svg with a viewBox of -1.2 -1.2 2.4 2.4. */
export const outline = (shape: number) => `M${POINTS[shape].map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join('L')}Z`;

type Pen = CanvasRenderingContext2D;
export function stamp(c: Pen, shape: number, x: number, y: number, r: number, fill: string): void {
  c.beginPath();
  for (const [a, b] of POINTS[shape]) c.lineTo(x + a * r, y - b * r);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}
const type = (c: Pen, text: string, x: number, y: number, px: number, fill: string, loud = false) => {
  c.font = `800 ${px}px ${(loud ? title : words).style.fontFamily}, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = fill;
  c.fillText(text, x, y);
};
const line = (c: Pen, inset: number, r: number, colour: string, w: number) => {
  c.strokeStyle = colour;
  c.lineWidth = w;
  c.beginPath();
  c.roundRect(inset, inset, CARD_W - inset * 2, CARD_H - inset * 2, r);
  c.stroke();
};

export function paintBack(c: Pen): void {
  const [w, h] = [CARD_W, CARD_H];
  c.fillStyle = '#140d26';
  c.fillRect(0, 0, w, h);
  c.save();
  c.beginPath();
  c.roundRect(24, 24, w - 48, h - 48, 10);
  c.clip();
  c.strokeStyle = '#7a5c2a';
  c.lineWidth = 2.5;
  for (let k = -h; k < w + h; k += 26) {
    c.beginPath();
    c.moveTo(k, 0);
    c.lineTo(k + h, h);
    c.moveTo(k, 0);
    c.lineTo(k - h, h);
    c.stroke();
  }
  c.restore();
  line(c, 24, 10, GOLD, 4);
  c.beginPath();
  c.roundRect(34, h / 2 - 38, w - 68, 76, 38);
  c.fillStyle = '#140d26';
  c.fill();
  c.strokeStyle = GOLD;
  c.lineWidth = 4;
  c.stroke();
  type(c, 'Whot', w / 2, h / 2 + 16, 46, '#f3cb74', true);
}

export function paintCard(c: Pen, id: number): void {
  const [w, h] = [CARD_W, CARD_H];
  const { shape, n } = CARDS[id];
  const wild = shape === WILD;
  if (wild) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#f8d98c');
    g.addColorStop(0.45, '#e2b04b');
    g.addColorStop(1, '#b98631');
    c.fillStyle = g;
  } else c.fillStyle = PAPER;
  c.fillRect(0, 0, w, h);
  const ink = wild ? DARK : INK;
  line(c, 13, 14, wild ? '#4a3210' : '#cfa14a', 3);
  const corner = () => {
    type(c, String(n), 51, 76, 62, ink);
    if (wild) type(c, 'W', 51, 112, 26, ink, true);
    else stamp(c, shape, 51, 106, 20, ink);
  };
  corner();
  c.save();
  c.translate(w, h);
  c.rotate(PI);
  corner();
  c.restore();
  if (wild) {
    type(c, 'Whot', w / 2, h / 2 + 18, 62, ink, true);
    SHAPES.forEach((_, i) => stamp(c, i, w / 2 + (i - 2) * 36, h / 2 + 54, 12, ink));
    return;
  }
  stamp(c, shape, w / 2, h / 2 + (shape === 1 ? 6 : 0), 76, ink);
  // A star carries its number inside, and counts double.
  if (shape === 4) type(c, String(n), w / 2, h / 2 + 18, 58, PAPER);
}

/** Resolves once the letters can be painted in the right type, if they were not ready yet. */
export async function whenInked(): Promise<boolean> {
  const fonts = [title, words].map((f) => `800 60px ${f.style.fontFamily}`);
  if (fonts.every((f) => document.fonts.check(f))) return false;
  await Promise.all(fonts.map((f) => document.fonts.load(f)));
  return true;
}

const pictures = new Map<number, string>();
/** A card as a picture for the flat table. -1 is the back. */
export function cardPicture(id: number): string {
  if (!pictures.has(id)) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [CARD_W, CARD_H];
    const c = canvas.getContext('2d')!;
    if (id < 0) paintBack(c);
    else paintCard(c, id);
    pictures.set(id, canvas.toDataURL());
  }
  return pictures.get(id)!;
}
