import { BONUS, MIDDLE, POINTS } from '@/lib/words/wordsRules';
import { title, words } from '../worlds/fonts';

/** The tiles and the board of Words, painted once for the 3D table and the flat one. */

type Pen = CanvasRenderingContext2D;
export const TILE = 160;
/** The width of the frame round the squares, in squares. */
export const EDGE = 0.55;
export const LABEL: Record<string, string> = { d: '2L', t: '3L', D: '2W', T: '3W' };
const FILL: Record<string, string> = { '.': '#07143a', d: '#12525e', t: '#1f6fd0', D: '#9c2450', T: '#e0a83a' };
const INK: Record<string, string> = { d: '#9fe9ee', t: '#ffffff', D: '#ffd3e0', T: '#1a1002' };
const GOLD = '#e3b04c';

const diamond = (c: Pen, x: number, y: number, r: number) => {
  c.beginPath();
  c.moveTo(x, y - r);
  c.lineTo(x + r, y);
  c.lineTo(x, y + r);
  c.lineTo(x - r, y);
  c.closePath();
};

export function paintTileBack(c: Pen): void {
  c.fillStyle = '#140d26';
  c.fillRect(0, 0, TILE, TILE);
  c.strokeStyle = GOLD;
  c.lineWidth = 5;
  c.strokeRect(15, 15, TILE - 30, TILE - 30);
  c.lineWidth = 4;
  for (const r of [44, 28]) {
    diamond(c, TILE / 2, TILE / 2, r);
    c.stroke();
  }
  diamond(c, TILE / 2, TILE / 2, 12);
  c.fillStyle = GOLD;
  c.fill();
}

/** One tile. "a" is a letter, "a*" a blank that stands for it, and "?" a blank nobody has used yet. */
export function paintTile(c: Pen, face: string): void {
  c.fillStyle = '#efc572';
  c.fillRect(0, 0, TILE, TILE);
  // The grain of the metal.
  for (let i = 0; i < 90; i += 1) {
    c.fillStyle = `rgba(${i % 2 ? '255,240,196' : '90,56,10'},${((i * 37) % 100) / 1400})`;
    c.fillRect(0, (i * 71) % TILE, TILE, 1 + (i % 3));
  }
  c.strokeStyle = '#a9803d';
  c.lineWidth = 3;
  c.strokeRect(7, 7, TILE - 14, TILE - 14);
  if (face === '?') {
    c.strokeStyle = '#8d6829';
    c.lineWidth = 5;
    diamond(c, TILE / 2, TILE / 2, 30);
    return c.stroke();
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#1a1002';
  c.font = `800 ${'mw'.includes(face[0]) ? 78 : 92}px ${title.style.fontFamily}, sans-serif`;
  c.fillText(face[0].toUpperCase(), TILE / 2 - 5, TILE / 2);
  if (face[1]) {
    c.fillStyle = '#8d6829';
    diamond(c, TILE - 24, TILE - 24, 11);
    return c.fill();
  }
  c.font = `800 32px ${words.style.fontFamily}, sans-serif`;
  c.textAlign = 'right';
  c.fillText(String(POINTS[face[0]]), TILE - 14, TILE - 24);
}

export function paintBoard(c: Pen, N: number): void {
  const u = N / (15 + EDGE * 2);
  const o = EDGE * u;
  c.fillStyle = '#0a0a18';
  c.fillRect(0, 0, N, N);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  BONUS.forEach((b, i) => {
    const [x, y, g] = [o + (i % 15) * u, o + Math.floor(i / 15) * u, u * 0.03];
    c.fillStyle = FILL[b];
    c.beginPath();
    c.roundRect(x + g, y + g, u - g * 2, u - g * 2, u * 0.09);
    c.fill();
    if (!LABEL[b] || i === MIDDLE) return;
    c.fillStyle = INK[b];
    c.font = `800 ${u * 0.4}px ${words.style.fontFamily}, sans-serif`;
    c.fillText(LABEL[b], x + u / 2, y + u * 0.53);
  });
  // The star that the first word has to cover.
  c.fillStyle = GOLD;
  c.beginPath();
  for (let i = 0; i < 16; i += 1) {
    const [q, d] = [(i * Math.PI) / 8, (i % 2 ? 0.17 : 0.4) * u];
    c.lineTo(N / 2 + Math.sin(q) * d, N / 2 - Math.cos(q) * d);
  }
  c.closePath();
  c.fill();
  c.strokeStyle = GOLD;
  c.lineWidth = u * 0.07;
  c.strokeRect(o - u * 0.09, o - u * 0.09, u * 15.18, u * 15.18);
  c.lineWidth = u * 0.025;
  c.strokeRect(u * 0.16, u * 0.16, N - u * 0.32, N - u * 0.32);
}

const pictures = new Map<string, string>();
/** A tile or the whole board as a picture, for the flat table. */
export function picture(what: string): string {
  if (!pictures.has(what)) {
    const canvas = document.createElement('canvas');
    const N = (canvas.width = canvas.height = what === 'board' ? 1100 : TILE);
    const c = canvas.getContext('2d')!;
    if (what === 'board') paintBoard(c, N);
    else paintTile(c, what);
    pictures.set(what, canvas.toDataURL());
  }
  return pictures.get(what)!;
}
