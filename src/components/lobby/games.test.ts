import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAMES, firstPad, frameArcade, onRing } from './games';

describe('the ring of games', () => {
  it('has a picture for every game, for phones without 3D', () => {
    for (const game of GAMES) expect(existsSync(`public/arcade/${game.id}.webp`), game.id).toBe(true);
  });

  it('comes back round at both ends', () => {
    expect(onRing(-1)).toBe(GAMES.length - 1);
    expect(onRing(GAMES.length)).toBe(0);
    expect(onRing(3)).toBe(3);
  });

  it('opens on what the room played last, and on the Board Game otherwise', () => {
    expect(GAMES[firstPad('chess')].id).toBe('chess');
    expect(GAMES[firstPad('team_battle')].id).toBe('team');
    expect(GAMES[firstPad('board_game')].id).toBe('board');
    expect(GAMES[firstPad(undefined)].id).toBe('board');
  });
});

describe('frameArcade', () => {
  const screens: [string, number, number, number][] = [
    ['a small phone', 320, 568, 260],
    ['a phone', 390, 844, 540],
    ['a tablet', 768, 1024, 700],
  ];
  it.each(screens)('keeps the game between the header and the words on %s', (_, width, height, floor) => {
    const { tall, unit, x, y } = frameArcade(width, height, 66, floor);
    expect(tall).toBe(true);
    expect(x).toBe(width / 2);
    // The game with its ring of light is about 3.35 steps wide and 3.75 tall.
    expect(unit * 3.35).toBeLessThanOrEqual(width + 0.01);
    expect(y - (unit * 3.75) / 2).toBeGreaterThanOrEqual(66);
    expect(y + (unit * 3.75) / 2).toBeLessThanOrEqual(floor + 4);
  });

  it('puts the words beside the game on wide screens and on a phone lying down', () => {
    for (const [width, height] of [[1440, 860], [740, 360]]) {
      const { tall, x } = frameArcade(width, height, 66, height);
      expect(tall).toBe(false);
      expect(x).toBeGreaterThan(width * 0.6);
    }
  });

  it('never shrinks to nothing when the words leave no room', () => {
    expect(frameArcade(320, 500, 66, 80).unit).toBeGreaterThan(0);
  });
});
