import { describe, expect, it } from 'vitest';
import { isLightDevice } from './lobbyLook';

describe('isLightDevice', () => {
  it('starts small phones and data savers with the pictures', () => {
    expect(isLightDevice({ deviceMemory: 2 })).toBe(true);
    expect(isLightDevice({ deviceMemory: 8, connection: { saveData: true } })).toBe(true);
  });

  it('gives everybody else 3D, including browsers that say nothing about themselves', () => {
    expect(isLightDevice({})).toBe(false);
    expect(isLightDevice({ deviceMemory: 4, connection: { saveData: false } })).toBe(false);
  });
});
