// How often a player on the voice call asks the server for signalling messages.
//
// Each poll costs three Redis commands (see lib/server/callState.ts) and the
// free tier allows about 500,000 a month, so polling every second for a whole
// party is what would use it up. Speed only matters while a connection is being
// made; once everybody is connected the audio flows directly between phones and
// the poll is just there to notice somebody new.

/** While connecting: a handshake takes several polls, so this is what a joiner waits on. */
export const CONNECTING_POLL_MS = 1000;
/** Somebody has not connected for a while. Keep trying, but stop paying full price. */
export const STRUGGLING_POLL_MS = 2000;
/**
 * Everybody is connected, or nobody else is here.
 *
 * Kept under the 6s a joiner waits for an offer before asking for a restart
 * (RESET_AFTER_MS in voiceChat.ts), and well under PRESENCE_WINDOW_MS on the
 * server, or people would drop off the call roster between polls.
 */
export const SETTLED_POLL_MS = 4000;

/** Friends tend to press join together, so stay quick for a moment after joining. */
export const JOIN_BURST_MS = 15_000;
const STRUGGLING_AFTER_MS = 60_000;
const MAX_BACKOFF_MS = 8000;

export function nextPollDelay(input: {
  now: number;
  joinedAt: number;
  /** When a peer was first seen without a working connection; null when all are connected. */
  unsettledSince: number | null;
  /** Polls in a row the server could not answer. */
  failures: number;
}): number {
  const { now, joinedAt, unsettledSince, failures } = input;
  if (failures > 0) return Math.min(MAX_BACKOFF_MS, CONNECTING_POLL_MS * 2 ** (failures - 1));
  if (unsettledSince !== null) {
    return now - unsettledSince > STRUGGLING_AFTER_MS ? STRUGGLING_POLL_MS : CONNECTING_POLL_MS;
  }
  return now - joinedAt < JOIN_BURST_MS ? CONNECTING_POLL_MS : SETTLED_POLL_MS;
}
