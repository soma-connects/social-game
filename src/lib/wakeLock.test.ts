import { describe, expect, it, vi } from 'vitest';
import { keepScreenAwake } from './wakeLock';

const settle = () => new Promise((r) => setTimeout(r, 0));

function setup(request?: () => Promise<any>) {
  const doc: any = new EventTarget();
  doc.visibilityState = 'visible';
  const locks: any[] = [];
  const ask = vi.fn(request ?? (async () => {
    const lock = { released: false, release: vi.fn(async () => { lock.released = true; }) };
    locks.push(lock);
    return lock;
  }));
  return { doc, locks, ask, nav: { wakeLock: { request: ask } } as any };
}

describe('keepScreenAwake', () => {
  it('does nothing where the browser has no wake lock', () => {
    expect(() => keepScreenAwake({}, setup().doc)()).not.toThrow();
  });

  it('holds one lock however often the screen is tapped, and lets go at the end', async () => {
    const { doc, nav, ask, locks } = setup();
    const stop = keepScreenAwake(nav, doc);
    await settle();
    doc.dispatchEvent(new Event('pointerdown'));
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    stop();
    expect(locks[0].released).toBe(true);
    doc.dispatchEvent(new Event('pointerdown'));
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks again after the player leaves the page and comes back', async () => {
    const { doc, nav, ask, locks } = setup();
    keepScreenAwake(nav, doc);
    await settle();
    locks[0].released = true;
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('tries again on the next tap after a refusal', async () => {
    const { doc, nav, ask } = setup(async () => { throw new Error('low battery'); });
    keepScreenAwake(nav, doc);
    await settle();
    doc.dispatchEvent(new Event('pointerdown'));
    await settle();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('gives back a lock that arrives after the match has ended', async () => {
    const { doc, nav, locks } = setup();
    keepScreenAwake(nav, doc)();
    await settle();
    expect(locks[0].released).toBe(true);
  });
});
