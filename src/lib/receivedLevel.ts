/** Loud enough to be a voice rather than a room, on the connection's own 0 to 1 scale. */
export const TALKING_LEVEL = 0.02;

/** People pause between words. Shorter gaps than this still count as talking. */
export const TALKING_GAP_MS = 400;

/**
 * How loud the sound arriving on a connection is, from 0 to 1.
 *
 * Read from the connection rather than from the sound, so it can never change
 * what the player hears. Nothing to read counts as silence.
 */
export function receivedLevel(connection: Pick<RTCPeerConnection, 'getReceivers'>): number {
  try {
    const receiver = connection.getReceivers().find((r) => r.track?.kind === 'audio');
    return receiver?.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
  } catch {
    return 0;
  }
}
