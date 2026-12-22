import { describe, expect, it } from 'vitest';
import { homePreview, roomPreview } from './sharePreview';

describe('roomPreview', () => {
  it('names the room', () => {
    expect(roomPreview('nja-b6w6').openGraph?.title).toBe('Join my Voice Party room NJA-B6W6');
  });

  it('never repeats text that is not shaped like a room code', () => {
    expect(roomPreview('You won! Click here')).toBe(homePreview);
    expect(roomPreview('<script>')).toBe(homePreview);
  });
});
