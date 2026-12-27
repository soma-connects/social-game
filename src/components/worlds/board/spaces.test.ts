import { describe, expect, it } from 'vitest';
import { BOARD_GRAPH } from '@/lib/gameRules';
import { SPACES } from './spaces';

describe('the pictures of the whole road', () => {
  it('know where every space is, inside the picture', () => {
    for (const id of Object.keys(BOARD_GRAPH).map(Number)) {
      expect(SPACES[id], `space ${id}`).toHaveLength(4);
      for (const at of SPACES[id]) expect(at > 3 && at < 97, `space ${id} at ${at}`).toBe(true);
    }
    expect(SPACES).toHaveLength(Object.keys(BOARD_GRAPH).length);
  });

  it('keep neighbours close together, so that a face never jumps across', () => {
    for (const { id, next } of Object.values(BOARD_GRAPH))
      for (const to of next) {
        const [ax, ay, bx, by] = SPACES[id], [cx, cy, dx, dy] = SPACES[to];
        expect(Math.hypot(ax - cx, ay - cy), `tall ${id} to ${to}`).toBeLessThan(12);
        expect(Math.hypot(bx - dx, by - dy), `wide ${id} to ${to}`).toBeLessThan(16);
      }
  });
});
