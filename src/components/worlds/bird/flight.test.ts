import { describe, expect, it } from 'vitest';
import { BIRD, FIELD, GATE_W, HIGH_Y, LOW_Y, adviceFor, hover, newFlight, nextGate, playFor, stepFlight, type Flight, type Gate } from './flight';

/** The voice that holds the bird at a height. */
const voiceFor = (y: number) => Math.max(0.02, Math.min(1, (LOW_Y - y) / (LOW_Y - HIGH_Y)));
const middle = (gate: Gate | null) => (gate ? Math.max(HIGH_Y, Math.min(LOW_Y, (gate.top + gate.floor) / 2)) : FIELD.h / 2);
const flyWell = (f: Flight, steps: number, random = Math.random) => {
  const news = [];
  for (let i = 0; i < steps && !f.over; i += 1) news.push(...stepFlight(f, voiceFor(middle(nextGate(f.gates))), 40, random));
  return news;
};

describe('a flight', () => {
  it('can be flown for two minutes by singing at the middle of every opening', () => {
    for (const roll of [0, 0.34, 0.5, 0.67, 0.999]) {
      const f = newFlight(), news = flyWell(f, 7200, () => roll);
      expect(f.over).toBe(false);
      expect(news.filter((n) => n.type === 'gate').length).toBeGreaterThan(30);
    }
  });

  it('starts in the middle, then asks for high, then low', () => {
    const f = newFlight(), kinds = new Map<number, string>();
    for (let i = 0; i < 900; i += 1) {
      stepFlight(f, voiceFor(middle(nextGate(f.gates))), 40);
      f.gates.forEach((g) => kinds.set(g.id, g.kind));
    }
    expect([1, 2, 3].map((id) => kinds.get(id))).toEqual(['steady', 'high', 'low']);
  });

  it('gives the same flight on a fast screen, an ordinary one and a slow one', () => {
    const ends = [1000 / 144, 1000 / 60, 1000 / 24].map((gap) => {
      const f = newFlight();
      for (let ms = 0; ms < 10_000 - 1e-6; ms += gap) playFor(f, gap, () => stepFlight(f, voiceFor(middle(nextGate(f.gates))), 40, () => 0.5));
      return f;
    });
    for (const f of ends) {
      expect(f.steps).toBeGreaterThanOrEqual(598);
      expect(f.steps).toBeLessThanOrEqual(602);
      expect(f.over).toBe(false);
    }
  });

  it('does not play through a long pause in one jump', () => {
    const f = newFlight();
    playFor(f, 60_000, () => stepFlight(f, 0.5, 40));
    expect(f.steps).toBeLessThanOrEqual(15);
  });

  it('crashes when nobody sings, and stays crashed', () => {
    const f = newFlight(), news = [];
    for (let i = 0; i < 600; i += 1) news.push(...stepFlight(f, 0, 0));
    expect(news.filter((n) => n.type === 'crash')).toHaveLength(1);
    expect(f.over).toBe(true);
    const { steps } = f;
    stepFlight(f, 1, 50);
    expect(f.steps).toBe(steps);
  });

  it('scores 100 a gate and 10 a second', () => {
    const f = newFlight(), gates = flyWell(f, 1200, () => 0.5).filter((n) => n.type === 'gate').length;
    expect(gates).toBeGreaterThan(2);
    expect(f.score).toBe(gates * 100 + 20 * 10);
  });

  it('warns about shouting for a second after it stops', () => {
    const f = newFlight();
    stepFlight(f, 0.5, 95);
    expect(f.hot).toBe(60);
    for (let i = 0; i < 60; i += 1) stepFlight(f, 0.5, 40);
    expect(f.hot).toBe(0);
  });
});

describe('what the player is told', () => {
  const gate = (top: number, floor: number): Gate => ({ id: 1, x: 300, kind: 'steady', top, floor, done: false });

  it('points towards the opening', () => {
    expect(adviceFor(400, gate(0, 210))).toBe('higher');
    expect(adviceFor(100, gate(280, 500))).toBe('lower');
    expect(adviceFor(250, gate(155, 345))).toBe('hold');
    expect(adviceFor(250, null)).toBe('free');
  });

  it('counts the very top and the very bottom of the sky as inside an open one', () => {
    expect(adviceFor(BIRD.r, gate(0, 210))).toBe('hold');
    expect(adviceFor(FIELD.h - BIRD.r, gate(280, 500))).toBe('hold');
  });

  it('never says hold to a bird that is about to hit something', () => {
    for (let y = BIRD.r; y <= FIELD.h - BIRD.r; y += 1) {
      for (const [top, floor] of [[0, 190], [0, 230], [260, 500], [300, 500], [135, 325], [175, 365]]) {
        if (adviceFor(y, gate(top, floor)) !== 'hold') continue;
        expect(y - BIRD.r).toBeGreaterThanOrEqual(top);
        expect(y + BIRD.r).toBeLessThanOrEqual(floor);
      }
    }
  });

  it('looks at the next gate, not one already behind', () => {
    const behind = { ...gate(0, 210), x: BIRD.x - BIRD.r - GATE_W - 1 }, ahead = { ...gate(280, 500), id: 2 };
    expect(nextGate([behind, ahead])?.id).toBe(2);
  });
});

it('hovering lets a voice be tried without anything to hit', () => {
  const f = newFlight();
  for (let i = 0; i < 120; i += 1) hover(f, 1);
  expect(Math.abs(f.y - HIGH_Y)).toBeLessThan(4);
  expect(f.steps).toBe(0);
});
