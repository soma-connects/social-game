import { describe, expect, it } from 'vitest';
import { TALKING_LEVEL, receivedLevel } from './receivedLevel';

const connection = (receivers: unknown[]) => ({ getReceivers: () => receivers }) as unknown as RTCPeerConnection;
const voice = (audioLevel?: number) => ({ track: { kind: 'audio' }, getSynchronizationSources: () => [{ audioLevel }] });

describe('receivedLevel', () => {
  it('reads how loud the incoming voice is', () => {
    expect(receivedLevel(connection([{ track: { kind: 'video' } }, voice(0.3)]))).toBe(0.3);
    expect(receivedLevel(connection([voice(0.3)]))).toBeGreaterThan(TALKING_LEVEL);
  });

  it('counts anything it cannot read as silence, and never throws into the call', () => {
    const nothing = [
      connection([]),
      connection([voice(undefined)]),
      connection([{ track: { kind: 'audio' } }]),
      connection([{ track: { kind: 'audio' }, getSynchronizationSources: () => [] }]),
      { getReceivers: () => { throw new Error('closed'); } } as unknown as RTCPeerConnection,
    ];
    for (const quiet of nothing) expect(receivedLevel(quiet)).toBe(0);
  });
});
