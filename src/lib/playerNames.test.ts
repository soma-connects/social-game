import { describe, expect, it } from 'vitest';
import { generatePlayerName, MAX_PLAYER_NAME } from './playerNames';

describe('generatePlayerName', () => {
  it('always fits the name box', () => {
    for (let i = 0; i < 1; i += 0.001) {
      const name = generatePlayerName([], () => i);
      expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
      expect(name.length).toBeLessThanOrEqual(MAX_PLAYER_NAME);
    }
  });

  it('avoids names already in the room, whatever their case', () => {
    const first = generatePlayerName([], () => 0);
    expect(generatePlayerName([` ${first.toUpperCase()} `], () => 0)).not.toBe(first);
  });
});
