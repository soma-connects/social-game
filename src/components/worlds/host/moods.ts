// How the game master carries himself. Every mood is a little performance: numbers over time, and nothing of 3D in here.
import type { HostBeing } from '@/lib/hostBeing';
import type { Sign } from './face';

const { sin, abs, min, max, floor, exp, PI } = Math;
const clamp = (x: number, low = 0, high = 1) => min(high, max(low, x));
const soft = (x: number) => { const k = clamp(x); return k * k * (3 - 2 * k); };
/** Up and down again once, between two moments. */
const bump = (t: number, from: number, to: number) => (t <= from || t >= to ? 0 : sin(((t - from) / (to - from)) * PI));
/** From 0 to 1 between two moments, and it stays there. */
const by = (t: number, from: number, to: number) => soft((t - from) / (to - from));

export interface Hand {
  /** Where it is. x is how far out from the middle, so both hands use the same numbers. */
  x: number; y: number; z: number;
  /** rx tips the fingers from up (0) to forward (1.57). ry turns the palm in (below 0) or out. rz leans the fingers in (above 0) or out. */
  rx: number; ry: number; rz: number;
  /** How far the thumb and the three fingers are bent. */
  f0: number; f1: number; f2: number; f3: number;
  wide: number;
  /** How much this hand points at whoever it is about. */
  aim: number;
}

export interface Rig {
  // The body, and the head on it.
  bx: number; by: number; bz: number; lean: number; byaw: number; broll: number;
  hx: number; hy: number; hz: number; pitch: number; yaw: number; roll: number; squash: number;
  /** The crown jumps when he does. */
  hop: number;
  // The eyes: how open, the upper lid and its slant (above 0 is angry), the cheek below.
  openL: number; openR: number; lidL: number; lidR: number; slL: number; slR: number; lowL: number; lowR: number;
  gx: number; gy: number; eye: number;
  browL: number; browR: number; slantL: number; slantR: number;
  // The mouth: width, open, smile, crooked.
  mw: number; mo: number; ms: number; mk: number; teeth: number; blush: number;
  sign: Sign; signed: number; turn: number;
  red: number; green: number; blue: number; glow: number;
  /** How much he looks at whoever it is about rather than at everybody. */
  look: number;
  /** How freely he waves his hands about while he talks. */
  free: number;
  steam: number; shake: number;
  L: Hand; R: Hand;
}

export const MOODS = ['calm', 'hello', 'calling', 'hunting', 'teasing', 'listening', 'judging', 'waiting', 'impressed', 'delighted', 'grudging', 'gloating', 'farewell', 'sulking', 'furious', 'bored', 'greedy', 'offended', 'plotting'] as const;
export type Mood = (typeof MOODS)[number];

/** What the moods may know. */
export interface Cue {
  /** Seconds since this mood began, and since the page opened. */
  t: number;
  T: number;
  /** Whether he is speaking, and how loud right now, both from 0 to 1. */
  talk: number;
  loud: number;
  /** 0 while there is plenty of time, 1 when it has run out. */
  hurry: number;
}

type Ink = [number, number, number];
export const INKS = {
  cyan: [0.3, 0.91, 1], red: [1, 0.16, 0.14], pink: [1, 0.42, 0.8], gold: [1, 0.74, 0.16], green: [0.3, 1, 0.62], violet: [0.68, 0.56, 1], blue: [0.36, 0.56, 1], orange: [1, 0.5, 0.14],
} satisfies Record<string, Ink>;

/** Who he is right now. Both play the same moods. */
export type Being = HostBeing;
/** The dark one burns: every colour of the showman's has one of fire, or of cold starlight. */
const DARK: [Ink, Ink][] = [
  [INKS.cyan, [1, 0.45, 0.12]], [INKS.red, [1, 0.09, 0.05]], [INKS.pink, [1, 0.2, 0.42]], [INKS.gold, [1, 0.7, 0.2]], [INKS.green, [0.42, 1, 0.5]], [INKS.violet, [0.62, 0.34, 1]], [INKS.blue, [0.42, 0.62, 1]], [INKS.orange, [1, 0.3, 0.04]],
];
/** The same feeling in the dark one's colours. In between two of them it is in between here as well. */
export const darkInk = (ink: Ink): Ink => {
  let sum = 0;
  const out: Ink = [0, 0, 0];
  for (const [from, to] of DARK) {
    const near = 1 / (0.0004 + (ink[0] - from[0]) ** 2 + (ink[1] - from[1]) ** 2 + (ink[2] - from[2]) ** 2) ** 1.5;
    sum += near;
    to.forEach((x, i) => (out[i] += x * near));
  }
  return out.map((x) => x / sum) as Ink;
};

const hand = (over: Partial<Hand> = {}): Hand => ({ x: 1.42, y: -0.42, z: 0.95, rx: 1.12, ry: 0.32, rz: 0.12, f0: 0.35, f1: 0.32, f2: 0.38, f3: 0.45, wide: 0.3, aim: 0, ...over });
const FIST = { f0: 0.95, f1: 1, f2: 1, f3: 1, wide: 0 }, OPEN = { f0: 0.05, f1: 0.06, f2: 0.05, f3: 0.08, wide: 0.85 }, POINT = { f0: 0.85, f1: 0, f2: 1, f3: 1, wide: 0 }, THUMB = { f0: -0.15, f1: 1, f2: 1, f3: 1, wide: 0.6 };

export const rest = (): Rig => ({
  bx: 0, by: 0, bz: 0, lean: 0, byaw: 0, broll: 0, hx: 0, hy: 0, hz: 0, pitch: 0, yaw: 0, roll: 0, squash: 0, hop: 0,
  openL: 1, openR: 1, lidL: 0, lidR: 0, slL: 0, slR: 0, lowL: 0, lowR: 0, gx: 0, gy: 0, eye: 1,
  browL: 0.1, browR: 0.1, slantL: 0, slantR: 0,
  mw: 0.2, mo: 0, ms: 0.45, mk: 0, teeth: 0, blush: 0, sign: 'none', signed: 0, turn: 0,
  red: 0.3, green: 0.91, blue: 1, glow: 0.4, look: 0, free: 1, steam: 0, shake: 0,
  L: hand(), R: hand(),
});

const ink = (r: Rig, [red, green, blue]: Ink, glow = 0.6) => void Object.assign(r, { red, green, blue, glow });
const eyes = (r: Rig, o: { open?: number; lid?: number; slant?: number; low?: number }) => {
  if (o.open !== undefined) r.openL = r.openR = o.open;
  if (o.lid !== undefined) r.lidL = r.lidR = o.lid;
  if (o.slant !== undefined) r.slL = r.slR = o.slant;
  if (o.low !== undefined) r.lowL = r.lowR = o.low;
};
const brows = (r: Rig, up: number, slant: number) => void Object.assign(r, { browL: up, browR: up, slantL: slant, slantR: slant });
const mouth = (r: Rig, mw: number, mo: number, ms: number, mk = 0) => void Object.assign(r, { mw, mo, ms, mk });
/** Fingers tapping one after another. */
const drum = (h: Hand, T: number, speed: number) => {
  (['f1', 'f2', 'f3'] as const).forEach((f, i) => (h[f] = 0.25 + 0.4 * max(0, sin(T * speed - i * 0.9))));
};

const PLAY: Record<Mood, (r: Rig, c: Cue) => void> = {
  // Looks round his room, and at whoever is watching.
  calm: (r, { T }) => {
    const roam = sin(T * 0.31) + sin(T * 0.73 + 2);
    r.yaw = roam * 0.15;
    r.gx = roam * 0.42;
    r.gy = sin(T * 0.47) * 0.25;
    r.roll = sin(T * 0.4) * 0.05;
    r.lowL = r.lowR = 0.06;
    r.ms = 0.55;
  },
  hello: (r, { t, T }) => {
    r.roll = 0.12 + sin(T * 2.4) * 0.05;
    r.hop = bump(t, 0.1, 0.6) * 0.16;
    eyes(r, { low: 0.42 });
    brows(r, 0.7, -0.1);
    mouth(r, 0.27, 0.62, 0.95);
    r.R = hand({ x: 1.42, y: 1.0, z: 0.7, rx: -0.05, ry: -0.1, rz: -0.12 + sin(T * 8.5) * 0.36, ...OPEN });
    r.blush = 0.35;
  },
  // Somebody has been picked. He leans over the desk and points at them.
  calling: (r, { t }) => {
    const jab = bump(t, 0.28, 0.62);
    r.look = 1;
    r.lean = 0.16;
    r.bz = 0.16 + jab * 0.12;
    r.pitch = 0.06;
    r.roll = -0.09;
    eyes(r, { lid: 0.24, slant: 0.1, low: 0.1 });
    r.browL = 0.75;
    r.slantL = -0.12;
    r.browR = -0.12;
    r.slantR = 0.3;
    mouth(r, 0.24, 0.1, 0.75, 0.75);
    r.R = hand({ x: 1.16, y: 0.36 - jab * 0.2, z: 1.3 + jab * 0.3, aim: by(t, 0.05, 0.3), ...POINT });
    r.L = hand({ x: 1.5, y: -0.36, z: 0.95 });
    r.sign = 'aim';
    r.signed = bump(t, 0.2, 1.25) > 0.25 ? 1 : 0;
    r.turn = t * 2.2;
    r.free = 0.3;
  },
  // The same, but he has it in for them.
  hunting: (r, { t, T }) => {
    const slam = t < 0.42 ? by(t, 0, 0.26) * (1 - by(t, 0.3, 0.42)) : 0, jab = bump(t % 2.6, 0.75, 1.05);
    ink(r, INKS.red, 1);
    r.look = 1;
    r.lean = 0.26;
    r.bz = 0.26 + jab * 0.12;
    r.by = -0.05;
    r.pitch = 0.2;
    r.roll = sin(T * 23) * 0.008;
    eyes(r, { open: 0.95, lid: 0.2, slant: 0.62, low: 0.06 });
    brows(r, -0.42, 0.52);
    mouth(r, 0.27, 0.42 + 0.1 * sin(T * 3), -0.55);
    r.teeth = 1;
    r.L = hand({ x: 1.32, y: -0.5 + slam * 1.35, z: 1.15, rx: 0.5, ry: -0.1, rz: 0.2, ...FIST });
    r.R = hand({ x: 1.12, y: 0.42 + slam * 0.6 - jab * 0.16, z: 1.36 + jab * 0.3, aim: by(t, 0.4, 0.65), ...POINT });
    r.shake = bump(t, 0.4, 0.95) + 0.1;
    r.steam = t % 2.6 < 1.3 ? 1 : 0.25;
    r.free = 0.12;
  },
  // His pet is up. A wink, and a wag of the finger.
  teasing: (r, { t, T }) => {
    const wink = bump(t % 3.4, 0.55, 1.35) > 0.2;
    ink(r, INKS.pink, 0.8);
    r.look = 0.75;
    r.roll = 0.2 + sin(T * 2.2) * 0.06;
    r.pitch = 0.05;
    r.byaw = 0.12;
    eyes(r, { low: 0.3 });
    if (wink) (r.openR = 0.16), (r.lowR = 0.55);
    r.browL = 0.85;
    r.browR = wink ? -0.1 : 0.6;
    r.slantL = -0.18;
    mouth(r, 0.25, 0.28, 0.95, -0.6);
    r.blush = 1;
    r.R = hand({ x: 1.16, y: 0.42, z: 1.12, rx: 0.1, ry: -0.2, rz: 0.1 + sin(T * 7) * 0.3, ...POINT });
    r.L = hand({ x: 1.5, y: -0.3, z: 0.95 });
    r.free = 0.35;
  },
  // Somebody is trying to answer. A hand behind his ear, and he nods along.
  listening: (r, { T, hurry }) => {
    const nod = max(0, sin(T * 1.25)) ** 6;
    r.look = 0.85;
    r.lean = 0.2;
    r.bz = 0.2;
    r.yaw = -0.3;
    r.roll = -0.2;
    r.pitch = 0.06 + nod * 0.15;
    eyes(r, { open: 1.06, lid: hurry * 0.18, slant: hurry * 0.24 });
    r.browL = 0.35 - hurry * 0.4;
    r.browR = 0.85 - hurry * 0.7;
    r.slantR = -0.08 + hurry * 0.3;
    mouth(r, 0.12, 0.08, 0.15);
    r.R = hand({ x: 1.72, y: 1.52 + sin(T * 2) * 0.02, z: 0.42, rx: 0, ry: -0.75, rz: 0.2, f0: 0.1, f1: 0.26, f2: 0.24, f3: 0.28, wide: 0.1 });
    r.L = hand({ x: 1.12, y: -0.44, z: 1.2, rx: 1.3, ry: 0.15 });
    r.free = 0.1;
    if (hurry < 0.05) return;
    // Time is running out: he taps on the desk and lets them know.
    drum(r.L, T, 13 + hurry * 8);
    ink(r, [0.3 + 0.7 * hurry, 0.91 - 0.36 * hurry, 1 - 0.8 * hurry], 0.7);
    r.pitch += abs(sin(T * 6)) * 0.03 * hurry;
  },
  // Chin in hand, eyes up, and the wheels go round.
  judging: (r, { t, T }) => {
    ink(r, INKS.violet, 0.75);
    r.roll = 0.15 + sin(T * 0.9) * 0.05;
    r.pitch = -0.13;
    r.yaw = 0.14;
    r.gy = 0.5;
    r.gx = sin(T * 0.8) * 0.4;
    r.sign = 'think';
    r.signed = by(t, 0.35, 0.8);
    r.turn = T * 3.1;
    r.browL = 0.7;
    r.browR = 0.15;
    r.slantR = 0.22;
    mouth(r, 0.12, 0, -0.2, 0.9 * sin(T * 1.4));
    r.R = hand({ x: 0.42, y: 0.5 + sin(T * 2.6) * 0.03, z: 1.16, rx: -0.1, ry: -2.5, rz: -0.5, f0: 0.25, f1: 0.15 + 0.2 * abs(sin(T * 2.6)), f2: 0.95, f3: 1, wide: 0 });
    r.L = hand({ x: 0.66, y: -0.22, z: 1.0, rx: 0.95, ry: 0.95, rz: 0.2, f1: 0.5, f2: 0.55, f3: 0.6 });
    r.free = 0;
  },
  // He knows, and he is not telling. The room is voting.
  waiting: (r, { T }) => {
    const side = sin(T * 0.85), sway = clamp(side * 2.2, -1, 1);
    r.yaw = sway * 0.24;
    r.gx = sway * 0.75;
    r.gy = -0.25;
    r.roll = sway * 0.07;
    eyes(r, { lid: 0.26, slant: 0.12, low: 0.26 });
    r.browL = 0.3 + max(0, -sway) * 0.6;
    r.browR = 0.3 + max(0, sway) * 0.6;
    mouth(r, 0.25, 0, 0.8, sway * 0.6);
    // Fingertips together, one after another.
    const tap = 0.5 + 0.5 * sin(T * 4.2);
    r.L = r.R = hand({ x: 0.33 + tap * 0.05, y: 0.02, z: 1.18, rx: 0.12, ry: -1.32, rz: 0.24, f0: 0.15, f1: 0.14 + tap * 0.12, f2: 0.14, f3: 0.2, wide: 0.5 });
    r.free = 0.3;
  },
  // A nod, eyebrows up, and slow claps. Not bad.
  impressed: (r, { t, T }) => {
    const beat = sin(T * 8.4), shut = clamp(0.5 + beat * 0.9);
    ink(r, INKS.green, 0.85);
    r.look = 0.45;
    r.pitch = 0.05 + max(0, sin(T * 4.2)) * 0.13;
    r.roll = 0.05;
    r.hop = bump(t, 0.05, 0.6) * 0.2;
    eyes(r, { low: 0.34 });
    brows(r, 0.85, -0.12);
    mouth(r, 0.27, 0.5, 0.95);
    r.L = r.R = hand({ x: 0.27 + (1 - shut) * 0.36, y: 0.24, z: 1.22, rx: 0.32, ry: -1.42, rz: 0.12, f0: 0.05, f1: 0.05, f2: 0.05, f3: 0.08, wide: 0.45 });
    r.sign = 'star';
    r.signed = by(t, 0.1, 0.35) * (1 - by(t, 1.7, 2.1));
    r.turn = T * 1.6;
    r.free = 0;
  },
  // His favourite did it, or it was the best thing he ever heard. Both arms in the air.
  delighted: (r, { T }) => {
    const jump = abs(sin(T * 4.4));
    ink(r, INKS.pink, 1);
    r.by = jump * 0.13;
    r.hop = max(0, sin(T * 4.4 + 0.7)) * 0.12;
    r.squash = (jump - 0.5) * 0.06;
    r.look = 0.3;
    r.roll = sin(T * 4.4) * 0.12;
    eyes(r, { open: 0.92, low: 0.5 });
    brows(r, 1, -0.16);
    mouth(r, 0.29, 0.95, 1);
    r.blush = 1;
    r.sign = 'heart';
    r.signed = 1;
    r.L = r.R = hand({ x: 1.42 + sin(T * 8.8) * 0.06, y: 1.2 + jump * 0.2, z: 0.65, rx: -0.1, ry: 0.12, rz: -0.18 + sin(T * 8.8) * 0.2, ...OPEN });
    r.free = 0;
  },
  // They got through, and he hates it. One thumb, and not a glance.
  grudging: (r, { t, T }) => {
    ink(r, INKS.orange, 0.5);
    r.yaw = 0.42;
    r.gx = -0.7;
    r.gy = -0.15;
    r.pitch = -0.04;
    r.roll = -0.06;
    eyes(r, { lid: 0.42, slant: 0.18 });
    brows(r, -0.2, 0.26);
    r.browL = 0.25;
    mouth(r, 0.19, 0, -0.7, 0.7);
    r.L = hand({ x: 1.12, y: 0.12 + bump(t, 0.2, 0.7) * 0.2, z: 1.15, rx: 0.1, ry: -0.4, rz: -1.45 + sin(T * 1.5) * 0.04, ...THUMB });
    r.R = hand({ x: 1.32, y: -0.44, z: 1.1, rx: 1.3 });
    drum(r.R, T, 9);
    r.free = 0.15;
  },
  // Got them. He throws his head back and laughs, and points.
  gloating: (r, { t, T }) => {
    const ha = 0.5 + 0.5 * sin(T * 15), roar = by(t, 0.1, 0.4);
    ink(r, INKS.orange, 0.95);
    r.pitch = -0.24 * roar + ha * 0.055;
    r.roll = sin(T * 1.7) * 0.13;
    r.by = ha * 0.035;
    r.squash = (ha - 0.5) * 0.03;
    r.lean = -0.06;
    r.look = 0.25;
    r.hop = ha * 0.05;
    eyes(r, { open: 0.86, low: 0.62 });
    brows(r, 0.6, -0.26);
    mouth(r, 0.31, 0.78 + ha * 0.3, 1);
    r.R = hand({ x: 1.12, y: 0.32 + ha * 0.06, z: 1.35, aim: by(t, 0.2, 0.5), ...POINT });
    r.L = hand({ x: 0.52, y: -0.12 + ha * 0.04, z: 1.06, rx: 0.5, ry: -2.6, rz: 0.75, ...OPEN, wide: 0.4 });
    r.free = 0;
  },
  // Their last heart is gone. Bye-bye.
  farewell: (r, { t, T }) => {
    ink(r, INKS.red, 0.9);
    r.roll = 0.24;
    r.look = 0.85;
    r.pitch = -0.05;
    eyes(r, { lid: 0.34, slant: -0.12, low: 0.24 });
    r.browL = 0.95;
    r.browR = 0.1;
    r.slantR = 0.28;
    mouth(r, 0.29, 0.22, 1, 0.6);
    r.sign = 'cross';
    r.signed = by(t, 0.15, 0.4) * (1 - by(t, 1.5, 1.9));
    // Only the fingers wave.
    const wave = 0.4 + 0.42 * sin(T * 7.5);
    r.R = hand({ x: 1.32, y: 0.95, z: 0.9, rx: 0.15, ry: -0.12, rz: 0.05, f0: 0.2, f1: wave, f2: wave + 0.05, f3: wave + 0.1, wide: 0.2 });
    r.L = hand({ x: 1.36, y: -0.4, z: 1.05 });
    r.free = 0.2;
  },
  // His pet let him down.
  sulking: (r, { T }) => {
    ink(r, INKS.blue, 0.35);
    r.pitch = 0.3;
    r.hy = -0.07;
    r.by = -0.07;
    r.roll = 0.14 + sin(T * 0.8) * 0.03;
    r.gy = -0.5;
    r.look = 0.4;
    eyes(r, { open: 0.92, lid: 0.3, slant: -0.42 });
    brows(r, 0.35, -0.5);
    mouth(r, 0.15, 0.05 + 0.04 * abs(sin(T * 9)), -0.95);
    r.L = r.R = hand({ x: 1.3, y: -0.5, z: 1.1, rx: 1.45, ry: 0.2, f1: 0.5, f2: 0.55, f3: 0.6 });
    r.free = 0.3;
  },
  // They would not answer, or ran for it. Both fists, and steam out of his ears.
  furious: (r, { t, T }) => {
    const pound = t % 0.62 < 0.62 && t < 2.6 ? abs(sin((t / 0.62) * PI)) : 0;
    ink(r, INKS.red, 1.1);
    r.look = 0.6;
    r.pitch = 0.14 + pound * 0.07;
    r.lean = 0.16;
    r.bz = 0.16;
    r.roll = sin(T * 31) * 0.016;
    r.squash = -0.03 + pound * 0.05;
    eyes(r, { open: 0.92, lid: 0.22, slant: 0.72, low: 0.1 });
    brows(r, -0.5, 0.6);
    mouth(r, 0.3, 0.68, -0.75);
    r.teeth = 1;
    r.steam = 1;
    r.shake = t < 2.6 ? 0.3 + (1 - pound) * 0.5 : 0.12;
    r.hop = pound * 0.08;
    r.L = r.R = hand({ x: 1.22, y: -0.48 + pound * 0.72, z: 1.22, rx: 0.35, ry: -0.2, rz: 0.12, ...FIST });
    r.free = 0;
  },
  // Head on his fist. Is that all?
  bored: (r, { T }) => {
    const nod = max(0, sin(T * 0.7)) ** 3;
    r.roll = -0.27;
    r.pitch = 0.08 + nod * 0.1;
    r.hx = -0.05;
    r.hy = -0.05;
    r.look = 0.3;
    eyes(r, { lid: 0.52 + nod * 0.2, low: 0.05 });
    brows(r, 0.05, -0.06);
    mouth(r, 0.17, 0, -0.35, 0.3);
    r.R = hand({ x: 0.92, y: 0.52, z: 0.72, rx: 0.1, ry: -0.5, rz: 0.45, ...FIST });
    r.L = hand({ x: 1.2, y: -0.46, z: 1.2, rx: 1.35, ry: 0.2 });
    drum(r.L, T, 6);
    r.glow = 0.2;
    r.free = 0.15;
  },
  // Points on the table. Coins in his eyes, and he rubs his hands.
  greedy: (r, { t, T }) => {
    const rub = sin(T * 10);
    ink(r, INKS.gold, 1);
    r.look = 0.45;
    r.lean = 0.13;
    r.bz = 0.14;
    r.roll = sin(T * 2) * 0.07;
    r.pitch = 0.07;
    eyes(r, { low: 0.2 });
    brows(r, 0.7, 0.2);
    mouth(r, 0.31, 0.3, 1, 0.25);
    r.sign = 'coin';
    r.signed = by(t, 0.05, 0.3);
    r.turn = 0.7 * sin(T * 3.4);
    r.L = hand({ x: 0.2, y: 0.1 + rub * 0.07, z: 1.24, rx: 0.42, ry: -1.45, rz: 0.12, f0: 0.1, f1: 0.1, f2: 0.12, f3: 0.16, wide: 0.1 });
    r.R = hand({ x: 0.2, y: 0.1 - rub * 0.07, z: 1.24, rx: 0.42, ry: -1.45, rz: 0.12, f0: 0.1, f1: 0.1, f2: 0.12, f3: 0.16, wide: 0.1 });
    r.free = 0;
  },
  // Do they think he can be bought for that?
  offended: (r, { t, T }) => {
    const no = sin(T * 6.4) * exp(-max(0, t - 1.6) * 0.9);
    ink(r, INKS.orange, 0.8);
    r.yaw = no * 0.3;
    r.pitch = -0.12;
    r.lean = -0.07;
    r.look = 0.2;
    eyes(r, { lid: 0.34, slant: 0.34 });
    r.browL = 0.65;
    r.browR = -0.25;
    r.slantR = 0.42;
    r.slantL = 0.05;
    mouth(r, 0.17, 0.12, -0.85, -0.5);
    r.R = hand({ x: 0.98, y: 0.5, z: 1.25, rx: 0.12, ry: -0.05, rz: -0.02, ...OPEN, wide: 0.3 });
    r.L = hand({ x: 1.32, y: -0.38, z: 1.05 });
    r.free = 0.1;
  },
  // Somebody paid to have somebody else picked. He likes that.
  plotting: (r, { T }) => {
    ink(r, INKS.violet, 0.9);
    r.look = 0.7;
    r.lean = 0.14;
    r.bz = 0.12;
    r.pitch = 0.18;
    r.roll = -0.12 + sin(T * 1.4) * 0.03;
    eyes(r, { lid: 0.36, slant: 0.34, low: 0.26 });
    brows(r, 0.06, 0.34);
    r.browL = 0.62;
    r.slantL = 0;
    mouth(r, 0.31, 0.16, 1, 0.55);
    const tap = 0.5 + 0.5 * sin(T * 5);
    r.L = r.R = hand({ x: 0.3 + tap * 0.05, y: 0.12, z: 1.2, rx: 0.15, ry: -1.3, rz: 0.26, f0: 0.15, f1: 0.12 + tap * 0.2, f2: 0.12 + (1 - tap) * 0.2, f3: 0.18, wide: 0.55 });
    r.free = 0.1;
  },
};

/** What he does with his hands and head because he is talking, whatever his mood. */
const chat = (r: Rig, { T, talk, loud }: Cue) => {
  if (talk < 0.01) return;
  const k = r.free * talk, beat = sin(T * 3.1) + 0.6 * sin(T * 5.3 + 1), other = sin(T * 2.7 + 2) + 0.6 * sin(T * 4.7);
  r.pitch += (sin(T * 5.9) * 0.035 + loud * -0.05) * talk;
  r.roll += sin(T * 2.3) * 0.045 * talk;
  r.yaw += sin(T * 1.7) * 0.06 * talk;
  r.browL += loud * 0.32 * talk;
  r.browR += loud * 0.32 * talk;
  r.hop += loud * 0.02 * talk;
  const show = (h: Hand, wave: number) => {
    const to = hand({ x: 1.32 + wave * 0.07, y: 0.12 + wave * 0.17, z: 1.05 + wave * 0.1, rx: 0.62 + wave * 0.22, ry: 0.42, rz: -0.28 + wave * 0.12, f0: 0.05, f1: 0.14, f2: 0.22, f3: 0.32, wide: 0.6 });
    (Object.keys(h) as (keyof Hand)[]).forEach((n) => (h[n] += (to[n] - h[n]) * k));
  };
  // The moods may use one hand for both sides.
  if (r.L === r.R) r.L = { ...r.R };
  show(r.L, other);
  show(r.R, beat);
};

/** Where every part of him wants to be at this moment. */
export const perform = (mood: Mood, cue: Cue): Rig => {
  const r = rest(), { T } = cue;
  PLAY[mood](r, cue);
  // He floats, he breathes, and he blinks.
  r.by += sin(T * 1.5) * 0.022;
  r.hy += sin(T * 1.5 - 0.5) * 0.016;
  if (r.L === r.R) r.L = { ...r.R };
  r.L.y += sin(T * 1.7 + 1) * 0.018;
  r.R.y += sin(T * 1.6 + 2.4) * 0.018;
  chat(r, cue);
  const n = floor(T / 3.3), at = T - n * 3.3 - ((n * 7) % 5) * 0.3;
  if (at > 0 && at < 0.13 && r.signed < 0.5) r.openL = r.openR = 0.06;
  return r;
};

/** Every number in a pose, by name, so that they can be moved one by one. */
const KEYS = (Object.keys(rest()) as (keyof Rig)[]).filter((k) => k !== 'sign' && k !== 'L' && k !== 'R'), HAND_KEYS = Object.keys(hand()) as (keyof Hand)[];
/** Eyes and mouth are quick. Colours and the body take their time. */
const PACE: Partial<Record<keyof Rig, number>> = { openL: 34, openR: 34, lidL: 20, lidR: 20, slL: 20, slR: 20, lowL: 20, lowR: 20, mo: 26, mw: 20, signed: 16, red: 8, green: 8, blue: 8, glow: 8, bz: 8, lean: 8, blush: 6, steam: 10, shake: 24, hop: 26, by: 16, teeth: 14 };

/**
 * Moves him from where he is towards where he wants to be, on springs: he
 * gathers way, overshoots a little and settles, as things with weight do.
 */
export const makeSprings = () => {
  const now = rest(), speed = rest();
  for (const k of KEYS) (speed[k] as number) = 0;
  for (const h of [speed.L, speed.R]) for (const k of HAND_KEYS) h[k] = 0;
  const pull = (x: number, v: number, to: number, w: number, dt: number, bounce: number): [number, number] => {
    const force = (to - x) * w * w - v * 2 * w * bounce, next = v + force * dt;
    return [x + next * dt, next];
  };
  let first = true;
  return {
    now,
    follow: (to: Rig, dt: number) => {
      now.sign = to.signed > 0.02 ? to.sign : now.sign;
      // Turning is not something to spring back from.
      now.turn = to.turn;
      if (first) {
        first = false;
        for (const k of KEYS) (now[k] as number) = to[k] as number;
        Object.assign(now.L, to.L);
        Object.assign(now.R, to.R);
        return now;
      }
      const steps = max(1, Math.ceil(dt / 0.011)), d = dt / steps;
      for (let i = 0; i < steps; i += 1) {
        for (const k of KEYS) {
          if (k === 'turn') continue;
          const w = PACE[k] ?? 12;
          [(now[k] as number), (speed[k] as number)] = pull(now[k] as number, speed[k] as number, to[k] as number, w, d, w > 18 || w < 9 ? 1 : 0.72);
        }
        for (const s of ['L', 'R'] as const)
          for (const k of HAND_KEYS) [now[s][k], speed[s][k]] = pull(now[s][k], speed[s][k], to[s][k], k[0] === 'f' ? 22 : 13, d, k === 'aim' ? 1 : 0.7);
      }
      return now;
    },
  };
};

/** The colour of a mood, for everything on the screen that is not him. */
export const toneOf = (mood: Mood, being: Being = 'showman'): Ink => {
  const { red, green, blue } = perform(mood, { t: 2, T: 2, talk: 0, loud: 0, hurry: 0 });
  return being === 'overlord' ? darkInk([red, green, blue]) : [red, green, blue];
};
