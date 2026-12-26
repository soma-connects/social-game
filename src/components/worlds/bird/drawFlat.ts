// Pitch Bird without 3D: the same sunrise and the same gates, seen from the side.
import { BIRD, FIELD, GATE_W } from './flight';
import type { Pilot, SkyState } from './openSky';

const INK = { high: '#ff4d4d', low: '#1fb4ff', steady: '#ffb612' };
const { sin, min, PI } = Math;

export const drawFlat = (c: CanvasRenderingContext2D, w: number, h: number, top: number, floor: number, s: SkyState, pilot: Pilot, face: HTMLImageElement | null, ms: number) => {
  const t = ms / 1000, u = min((floor - top) / FIELD.h, w / 560), x0 = w * 0.2 - BIRD.x * u, y0 = (top + floor) / 2 - (FIELD.h / 2) * u;
  const px = (x: number) => x0 + x * u, py = (y: number) => y0 + y * u;
  const sky = c.createLinearGradient(0, 0, 0, h);
  [[0, '#06203f'], [0.35, '#12587a'], [0.62, '#ffb274'], [0.72, '#f0776a'], [1, '#6d2450']].forEach(([at, ink]) => sky.addColorStop(at as number, ink as string));
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  const sun = c.createRadialGradient(w * 0.72, h * 0.6, 0, w * 0.72, h * 0.6, h * 0.34);
  sun.addColorStop(0, '#fff6d8');
  sun.addColorStop(0.16, '#ffe3a0');
  sun.addColorStop(1, 'rgba(255,200,120,0)');
  c.fillStyle = sun;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#ffffffa0';
  for (let i = 0; i < 30; i += 1) c.fillRect((i * 97.3) % w, (i * 53.7) % (h * 0.32), 1.6, 1.6);
  for (let layer = 0; layer < 3; layer += 1) {
    c.fillStyle = ['#ffcfae', '#f59a86', '#a03f66'][layer];
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w + 12; x += 12) c.lineTo(x, h * (0.8 + layer * 0.055) + sin((x + s.distance * u * (0.2 + layer * 0.3)) / (46 - layer * 7)) * 9 + sin((x + s.distance * u * (0.2 + layer * 0.3)) / 19) * 4);
    c.lineTo(w, h);
    c.fill();
  }
  for (const g of s.gates) {
    if (g.done && !s.down) continue;
    const x = px(g.x), wide = GATE_W * u, ink = INK[g.kind];
    const pipe = (from: number, to: number, mouth: number) => {
      const shade = c.createLinearGradient(x, 0, x + wide, 0);
      shade.addColorStop(0, ink);
      shade.addColorStop(0.3, '#ffffffd0');
      shade.addColorStop(0.45, ink);
      shade.addColorStop(1, '#3a1030');
      c.fillStyle = shade;
      c.fillRect(x, from, wide, to - from);
      c.fillStyle = '#fff4d6';
      c.fillRect(x - 4 * u, mouth, wide + 8 * u, 12 * u);
    };
    if (g.top > 0) pipe(-10, py(g.top), py(g.top) - 12 * u);
    if (g.floor < FIELD.h) pipe(py(g.floor), h + 10, py(g.floor));
    c.strokeStyle = s.advice === 'hold' ? '#9dffc4' : ink;
    c.lineWidth = 5 * u;
    c.beginPath();
    c.ellipse(x + wide / 2, py((g.top + g.floor) / 2), 20 * u, 62 * u, 0, 0, PI * 2);
    c.stroke();
  }
  const x = px(BIRD.x), y = py(s.y) + (s.down ? 30 * u : 0), r = BIRD.r * u * 1.15;
  c.fillStyle = `rgba(255,226,160,${0.15 + s.voice * 0.4})`;
  c.beginPath();
  c.arc(x, y, r * (1.5 + s.voice), 0, PI * 2);
  c.fill();
  c.fillStyle = '#ffb02e';
  c.beginPath();
  c.moveTo(x + r * 0.8, y - r * 0.35);
  c.lineTo(x + r * 1.7, y - s.voice * r * 0.4);
  c.lineTo(x + r * 0.8, y + r * 0.35);
  c.fill();
  c.save();
  c.beginPath();
  c.arc(x, y, r, 0, PI * 2);
  c.fillStyle = pilot.color;
  c.fill();
  c.clip();
  if (face?.complete && face.naturalWidth) c.drawImage(face, x - r, y - r, r * 2, r * 2);
  c.restore();
  c.strokeStyle = s.hot ? '#ff3d1c' : pilot.color;
  c.lineWidth = 4 * u;
  c.beginPath();
  c.arc(x, y, r, 0, PI * 2);
  c.stroke();
  c.fillStyle = pilot.color;
  c.beginPath();
  c.ellipse(x - r * 0.7, y + r * 0.2, r * 0.8, r * 0.36, sin(t * 16) * 0.7, 0, PI * 2);
  c.fill();
};
