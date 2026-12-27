// The picture on every special space: one sheet of white signs, drawn here so that they stay sharp and need no download.
import * as THREE from 'three';
import { lettering } from '../../lobby/arcade/things';
import type { Kind } from './road';

const { PI, sin, cos } = Math, TAU = PI * 2, CELL = 256;
type Pen = CanvasRenderingContext2D;
const path = (c: Pen, points: number[][]) => {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
};
const round = (c: Pen, x: number, y: number, r: number) => {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
};
const star = (c: Pen, x: number, y: number, r: number, k = 0.48) => path(c, Array.from({ length: 10 }, (_, i) => [x + sin((i / 10) * TAU) * r * (i % 2 ? k : 1), y - cos((i / 10) * TAU) * r * (i % 2 ? k : 1)]));
const say = (c: Pen, text: string, size: number, y: number) => {
  c.font = `800 ${size}px ${lettering.family}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 0, y);
};
/** Cuts something out of what is there already. */
const cut = (c: Pen, draw: () => void) => {
  c.globalCompositeOperation = 'destination-out';
  draw();
  c.globalCompositeOperation = 'source-over';
};

/** Every sign is about 200 across, with the middle at 0,0. */
const DRAW: Partial<Record<Kind, (c: Pen) => void>> = {
  start: (c) => {
    // A rocket.
    c.beginPath();
    c.moveTo(0, -98);
    c.bezierCurveTo(44, -56, 44, 8, 30, 48);
    c.lineTo(-30, 48);
    c.bezierCurveTo(-44, 8, -44, -56, 0, -98);
    c.fill();
    path(c, [[38, 6], [74, 52], [66, 74], [33, 50]]);
    c.fill();
    path(c, [[-38, 6], [-74, 52], [-66, 74], [-33, 50]]);
    c.fill();
    path(c, [[-20, 58], [20, 58], [0, 100]]);
    c.fill();
    cut(c, () => { round(c, 0, -22, 16); c.fill(); });
  },
  safe: (c) => {
    // A quiet planet with a ring.
    round(c, 0, 0, 56);
    c.fill();
    c.save();
    c.rotate(-0.42);
    cut(c, () => { c.beginPath(); c.ellipse(0, 0, 100, 27, 0, 0, PI); c.lineWidth = 36; c.stroke(); });
    c.beginPath();
    c.ellipse(0, 0, 98, 26, 0, -0.62, PI + 0.62);
    c.lineWidth = 15;
    c.stroke();
    c.restore();
  },
  wormhole: (c) => {
    // Two arms of a whirl, and what it does.
    c.lineWidth = 17;
    for (const turn of [0, PI]) {
      c.beginPath();
      for (let i = 0; i <= 40; i += 1) {
        const a = turn + (i / 40) * TAU * 0.86 - 0.7, r = 60 + (i / 40) * 36;
        c[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r);
      }
      c.stroke();
    }
    say(c, '+5', 82, 4);
  },
  station: (c) => {
    // A shield.
    c.beginPath();
    c.moveTo(0, -94);
    c.bezierCurveTo(30, -72, 56, -66, 78, -64);
    c.bezierCurveTo(82, 10, 56, 66, 0, 96);
    c.bezierCurveTo(-56, 66, -82, 10, -78, -64);
    c.bezierCurveTo(-56, -66, -30, -72, 0, -94);
    c.fill();
    cut(c, () => { c.lineWidth = 19; c.beginPath(); c.moveTo(-34, 0); c.lineTo(-8, 28); c.lineTo(38, -28); c.stroke(); });
  },
  asteroids: (c) => {
    // A rock with a tail, and what it does.
    c.lineWidth = 15;
    [[-88, -78, -30, -34], [-34, -92, 4, -58], [-92, -22, -56, 6]].forEach(([a, b, d, e]) => { c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); });
    path(c, [[14, -44], [56, -34], [82, 4], [76, 50], [40, 82], [-10, 80], [-44, 50], [-48, 8], [-24, -28]]);
    c.lineWidth = 16;
    c.fill();
    c.stroke();
    cut(c, () => say(c, '-3', 78, 24));
  },
  trap: (c) => {
    // A mine with a burning fuse.
    round(c, -8, 22, 66);
    c.fill();
    c.save();
    c.translate(-8, 22);
    c.rotate(0.62);
    c.fillRect(-21, -86, 42, 30);
    c.restore();
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(42, -46);
    c.bezierCurveTo(54, -70, 60, -74, 74, -66);
    c.stroke();
    star(c, 82, -72, 27, 0.42);
    c.fill();
    cut(c, () => say(c, '-3', 76, 28));
  },
  supply: (c) => {
    // A coin.
    round(c, 0, 0, 92);
    c.fill();
    cut(c, () => { round(c, 0, 0, 76); c.lineWidth = 8; c.stroke(); say(c, '+75', 70, 5); });
  },
  dare: (c) => {
    // A microphone.
    c.save();
    c.rotate(0.5);
    c.beginPath();
    c.arc(0, -52, 40, 0, TAU);
    c.fill();
    path(c, [[-28, -2], [28, -2], [15, 96], [-15, 96]]);
    c.lineWidth = 8;
    c.fill();
    c.stroke();
    cut(c, () => { c.lineWidth = 6; for (const y of [-70, -52, -34]) { c.beginPath(); c.moveTo(-44, y); c.lineTo(44, y); c.stroke(); } });
    c.restore();
    c.lineWidth = 12;
    for (const r of [32, 58]) { c.beginPath(); c.arc(-52, -8, r, PI * 0.9, PI * 1.42); c.stroke(); }
  },
  duel: (c) => {
    // Two who disagree.
    say(c, 'VS', 118, 6);
    c.lineWidth = 12;
    for (const s of [-1, 1]) { c.beginPath(); c.arc(0, 0, 96, s < 0 ? PI * 0.62 : -PI * 0.38, s < 0 ? PI * 1.38 : PI * 0.38); c.stroke(); }
  },
  finish: (c) => {
    // A crown.
    path(c, [[-86, -46], [-46, -6], [0, -78], [46, -6], [86, -46], [68, 52], [-68, 52]]);
    c.lineWidth = 12;
    c.fill();
    c.stroke();
    for (const [x, y] of [[-88, -56], [0, -88], [88, -56]]) { round(c, x, y, 13); c.fill(); }
    c.fillRect(-72, 66, 144, 20);
  },
};
const LIST = Object.keys(DRAW) as Kind[], WIDE = 4, HIGH = 3;

/** Which cell of the sheet a kind has. */
export const markOf = (kind: Kind) => LIST.indexOf(kind);
export const MARKS = { WIDE, HIGH };
export const drawMarks = () => {
  const c = document.createElement('canvas');
  c.width = CELL * WIDE;
  c.height = CELL * HIGH;
  const x = c.getContext('2d')!;
  x.fillStyle = x.strokeStyle = '#fff';
  x.lineCap = x.lineJoin = 'round';
  LIST.forEach((kind, i) => {
    x.save();
    x.beginPath();
    x.rect((i % WIDE) * CELL, Math.floor(i / WIDE) * CELL, CELL, CELL);
    x.clip();
    x.translate(((i % WIDE) + 0.5) * CELL, (Math.floor(i / WIDE) + 0.5) * CELL);
    DRAW[kind]!(x);
    x.restore();
  });
  const map = new THREE.CanvasTexture(c);
  map.anisotropy = 8;
  return map;
};
