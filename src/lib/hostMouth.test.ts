import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostMouth, mouthAt } from './hostMouth';

describe('the mouth, letter by letter', () => {
  it('opens for vowels, shuts for m, b and p, and rounds for oo', () => {
    expect(mouthAt('a', 0).loud).toBeGreaterThan(0.8);
    for (const c of 'mbp') expect(mouthAt(c, 0).loud).toBe(0);
    expect(mouthAt('u', 0).round).toBeGreaterThan(0.9);
    expect(mouthAt('e', 0).round).toBeLessThan(0.1);
  });

  it('glides from one letter to the next', () => {
    const half = mouthAt('ma', 0.5).loud;
    expect(half).toBeGreaterThan(mouthAt('ma', 0).loud);
    expect(half).toBeLessThan(mouthAt('ma', 1).loud);
  });

  it('is shut before the line and after it', () => {
    expect(mouthAt('hello', -1).talk).toBe(0);
    expect(mouthAt('hello', 5).talk).toBe(0);
    expect(mouthAt('', 0).talk).toBe(0);
  });

  it('copes with anything somebody might be called', () => {
    for (const text of ['Zoë!?', '李雷 😀', '12:30…'])
      for (let i = 0; i < text.length; i += 0.25) for (const x of Object.values(mouthAt(text, i))) expect(x).toBeGreaterThanOrEqual(0);
  });
});

describe('a line nobody can listen to', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['performance', 'Date'] }));
  afterEach(() => void vi.useRealTimers());

  it('keeps him talking for about as long as the line is, and the dark side for longer', () => {
    const long = (slow: boolean) => {
      const mouth = new HostMouth();
      mouth.mime('x'.repeat(60), slow);
      let ms = 0;
      while (mouth.busy() && ms < 20000) (vi.advanceTimersByTime(50), (ms += 50));
      expect(mouth.now().talk).toBe(0);
      return ms;
    };
    const quick = long(false), slow = long(true);
    expect(quick).toBeGreaterThan(3000);
    expect(quick).toBeLessThan(6000);
    expect(slow).toBeGreaterThan(quick * 1.2);
  });

  it('waits for a voice that was asked for, but not for ever', () => {
    const mouth = new HostMouth();
    mouth.expect(2000);
    expect(mouth.busy()).toBe(true);
    vi.advanceTimersByTime(2100);
    expect(mouth.busy()).toBe(false);
  });

  it('stops at once when told to', () => {
    const mouth = new HostMouth();
    mouth.mime('a long line that is cut off');
    mouth.hush();
    expect(mouth.busy()).toBe(false);
    expect(mouth.now().talk).toBe(0);
  });
});
