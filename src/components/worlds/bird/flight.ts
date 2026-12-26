/**
 * The rules of Pitch Bird, apart from how it looks.
 *
 * Everything is measured on a field 800 wide and 500 high, whatever size the
 * screen is, and moves in steps of a sixtieth of a second. The old loop took
 * one step for every picture the screen drew, so a phone with a 120 Hz screen
 * played the game at twice the speed of everybody else's.
 */
import { stepBird } from '@/lib/pitchBirdPhysics';

export const FIELD = { w: 800, h: 500 };
export const BIRD = { x: 100, r: 22 };
export const GATE_W = 50;
/** The highest and lowest the voice can send the bird, kept in from the edges so both are comfortable. */
export const HIGH_Y = 82;
export const LOW_Y = 418;

const START_SPEED = 4;
const TOP_SPEED = 8;
const SPEED_UP = 0.004;
/** Steps between gates: about four seconds at first, two and a half later on. */
const SPACING = 240;
const LEAST_SPACING = 150;
const FIRST_GATE = 75;
const STEP_MS = 1000 / 60;
/** After a hiccup this long, the time is let go rather than played through in one jump. */
const LONGEST_MS = 250;
const TOO_LOUD = 88;

export type GateKind = 'high' | 'low' | 'steady';

export interface Gate {
  id: number;
  x: number;
  kind: GateKind;
  /** The opening, from its top edge to its bottom edge. */
  top: number;
  floor: number;
  done: boolean;
}

export interface Flight {
  y: number;
  vy: number;
  /** Where the bird was one step ago, and how far the picture is between the two: 0 to 1. */
  wasY: number;
  part: number;
  score: number;
  distance: number;
  speed: number;
  steps: number;
  gates: Gate[];
  nextGate: number;
  made: number;
  /** Steps left of the warning for shouting. */
  hot: number;
  scrape: number;
  over: boolean;
  spare: number;
}

export type FlightEvent = { type: 'gate'; points: number; gate: Gate } | { type: 'scrape' } | { type: 'crash'; gate: Gate };

export const newFlight = (): Flight => ({
  y: FIELD.h / 2,
  vy: 0,
  wasY: FIELD.h / 2,
  part: 0,
  score: 0,
  distance: 0,
  speed: START_SPEED,
  steps: 0,
  gates: [],
  nextGate: FIRST_GATE,
  made: 0,
  hot: 0,
  scrape: 0,
  over: false,
  spare: 0,
});

/** Moves only the bird: for trying out your voice before the flight starts. */
export const hover = (f: Flight, lift: number) => {
  f.wasY = f.y;
  const { body, onFloor } = stepBird({ y: f.y, vy: f.vy }, lift, { lowY: LOW_Y, highY: HIGH_Y, minY: BIRD.r, maxY: FIELD.h - BIRD.r });
  f.y = body.y;
  f.vy = body.vy;
  return onFloor;
};

/**
 * The next gate. The first is in the middle, where the bird floats when nobody
 * is singing; then one of each, so both directions have been tried before they
 * come at random.
 */
const makeGate = (f: Flight, random: () => number): Gate => {
  f.made += 1;
  const kind: GateKind = f.made === 1 ? 'steady' : f.made === 2 ? 'high' : f.made === 3 ? 'low' : (['high', 'low', 'steady'] as const)[Math.floor(random() * 3)];
  const nudge = (random() - 0.5) * 40;
  const [top, floor] = kind === 'high' ? [0, 210 + nudge] : kind === 'low' ? [280 + nudge, FIELD.h] : [155 + nudge, 345 + nudge];
  return { id: f.made, x: FIELD.w + GATE_W, kind, top, floor, done: false };
};

const inside = (y: number, gate: Gate, room = 0) =>
  (gate.top === 0 || y - BIRD.r - room >= gate.top) && (gate.floor === FIELD.h || y + BIRD.r + room <= gate.floor);

/** One sixtieth of a second. */
export const stepFlight = (f: Flight, lift: number, volume: number, random: () => number = Math.random): FlightEvent[] => {
  const news: FlightEvent[] = [];
  if (f.over) return news;
  f.steps += 1;
  f.distance += f.speed;
  f.speed = Math.min(TOP_SPEED, START_SPEED + f.steps * SPEED_UP);

  if (hover(f, lift) && f.scrape <= 0) {
    f.scrape = 15;
    news.push({ type: 'scrape' });
  }
  if (f.scrape > 0) f.scrape -= 1;
  f.hot = volume > TOO_LOUD ? 60 : Math.max(0, f.hot - 1);

  f.nextGate -= 1;
  if (f.nextGate <= 0) {
    f.gates.push(makeGate(f, random));
    f.nextGate = Math.max(LEAST_SPACING, SPACING - f.steps * 0.12);
  }

  for (const gate of f.gates) {
    gate.x -= f.speed;
    if (gate.done) continue;
    if (BIRD.x + BIRD.r > gate.x && BIRD.x - BIRD.r < gate.x + GATE_W && !inside(f.y, gate)) {
      gate.done = f.over = true;
      news.push({ type: 'crash', gate });
      return news;
    }
    if (gate.x + GATE_W < BIRD.x - BIRD.r) {
      gate.done = true;
      f.score += 100;
      news.push({ type: 'gate', points: 100, gate });
    }
  }
  f.gates = f.gates.filter((gate) => gate.x + GATE_W > -20);
  if (f.steps % 60 === 0) f.score += 10;
  return news;
};

/** Plays however much time has really passed, in whole steps. `step` is what one step does. */
export const playFor = <T>(f: Flight, ms: number, step: () => T[]): T[] => {
  const news: T[] = [];
  f.spare = Math.min(LONGEST_MS, f.spare + ms);
  while (f.spare >= STEP_MS && !f.over) {
    f.spare -= STEP_MS;
    news.push(...step());
  }
  f.part = f.over ? 1 : f.spare / STEP_MS;
  return news;
};

/** The gate the bird has to get through next. */
export const nextGate = (gates: Gate[]) => gates.find((gate) => !gate.done && gate.x + GATE_W > BIRD.x - BIRD.r) ?? null;

export type Advice = 'free' | 'hold' | 'higher' | 'lower';

/** What to do with your voice right now. A little stricter than the gate itself, so there is room to spare. */
export const adviceFor = (y: number, gate: Gate | null): Advice =>
  !gate ? 'free' : inside(y, gate, 10) ? 'hold' : y > (gate.top + gate.floor) / 2 ? 'higher' : 'lower';
