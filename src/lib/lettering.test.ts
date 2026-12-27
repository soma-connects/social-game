import { describe, expect, it, vi } from 'vitest';
import { lettering } from './lettering';

const NEXT_FONT = "'__Unbounded_7f4e7c', '__Unbounded_Fallback_7f4e7c'";
/** Android: the typeface arrives, but its stand-in is made of a font the phone does not have. */
const android = (ready = false) => ({
  check: vi.fn((font: string) => ready && !font.includes('Fallback')),
  load: vi.fn(async (font: string) => {
    if (font.includes('Fallback')) throw new DOMException('A network error occurred.', 'NetworkError');
    return [] as FontFace[];
  }),
});

describe('lettering', () => {
  it('does not ask for the stand-in, which Android does not have', async () => {
    const fonts = android();
    await expect(lettering([NEXT_FONT], undefined, fonts)).resolves.toBe(true);
    expect(fonts.load.mock.calls.flat()).toEqual(["800 60px '__Unbounded_7f4e7c'"]);
  });

  it('has nothing to wait for once the typeface is there', async () => {
    const fonts = android(true);
    await expect(lettering([NEXT_FONT, NEXT_FONT], undefined, fonts)).resolves.toBe(false);
    expect(fonts.load).not.toHaveBeenCalled();
  });

  it('goes on when a typeface cannot be fetched', async () => {
    const fonts = { check: () => false, load: () => Promise.reject(new Error('offline')) };
    await expect(lettering([NEXT_FONT], undefined, fonts)).resolves.toBe(true);
  });

  it('does not wait for ever', async () => {
    const fonts = { check: () => false, load: () => new Promise<FontFace[]>(() => {}) };
    await expect(lettering([NEXT_FONT], 20, fonts)).resolves.toBe(true);
  });

  it('does without in a browser that cannot say', async () => {
    await expect(lettering([NEXT_FONT], undefined, null as never)).resolves.toBe(false);
  });
});
