import { describe, expect, it } from 'vitest';
import { isLightDevice, whyFlat } from './lobbyLook';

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

describe('whyFlat', () => {
  it('gives 3D unless there is a reason not to', () => {
    expect(whyFlat('auto', false, false)).toBeNull();
    expect(whyFlat('auto', true, false)).toBe('slow');
    expect(whyFlat('auto', false, true)).toBe('light');
  });

  it('does what the player asked for, whatever the device', () => {
    expect(whyFlat('pictures', false, false)).toBe('chosen');
    expect(whyFlat('3d', true, true)).toBeNull();
  });
});
