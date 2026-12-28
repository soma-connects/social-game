import { describe, expect, it } from 'vitest';
import { IDLE_AFTER_MS, IDLE_LOOK_MS, LOOK_MS, nextLook } from './roomListTiming';

describe('how often the home page asks for rooms', () => {
  it('asks often while somebody is there, seldom once they stop, and never when hidden', () => {
    expect(nextLook(false, 0)).toBe(LOOK_MS);
    expect(nextLook(false, IDLE_AFTER_MS - 1)).toBe(LOOK_MS);
    expect(nextLook(false, IDLE_AFTER_MS)).toBe(IDLE_LOOK_MS);
    expect(nextLook(true, 0)).toBeNull();
  });
});
