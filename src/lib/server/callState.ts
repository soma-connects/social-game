import { ROOM_TTL_MS } from '../gameRules';
import { RedisCommand, redisConfigured, redisPipeline } from './redis';

// The short-lived state of a room that is too chatty, or too private, for the
// Firestore room document: WebRTC signalling mailboxes, who is on the voice
// call, and the current Guess the Voice recording.
//
// It lives in Redis because the live site runs on many server instances at
// once. Two players' requests can land on different ones, so an offer
// kept in one process's memory is invisible to the player it was meant for and
// the call never connects, with nothing in any log to say why.
//
// With no Redis configured (local development, tests) it falls back to memory,
// which is correct for exactly one process. When Redis IS configured but fails,
// these functions throw RedisError instead of quietly using memory: a
// half-shared call is the silent failure this module exists to remove.

/** A WebRTC signalling message, relayed verbatim between two players. */
export type SignalMessage =
  | { kind: 'offer'; from: string; to: string; sdp: unknown; session?: string; offerId?: string }
  | { kind: 'answer'; from: string; to: string; sdp: unknown; session?: string; offerId?: string }
  | { kind: 'ice'; from: string; to: string; candidate: unknown; session?: string }
  | { kind: 'bye'; from: string; to: string }
  /** "Start our connection over" — sent by the answering side, which cannot offer itself. */
  | { kind: 'reset'; from: string; to: string };

type Envelope = { message: SignalMessage; at: number };

export type CallPoll = { messages: SignalMessage[]; present: string[] };

/** Undelivered signals are worthless once stale — an offer that old is dead anyway. */
export const SIGNAL_TTL_MS = 30 * 1000;
/** Oldest dropped first, so one dead tab cannot grow its mailbox without bound. */
export const MAX_MAILBOX = 60;
/**
 * How recently somebody must have polled to count as on the call.
 *
 * Has to outlast several of the slowest client polls (SETTLED_POLL_MS in
 * lib/voicePoll.ts), or a healthy player flickers off the roster.
 */
export const PRESENCE_WINDOW_MS = 14 * 1000;
/** How recently an audience member must have checked in to be counted. Outlasts two of their check-ins. */
export const AUDIENCE_WINDOW_MS = 110 * 1000;
/** Backstop for an abandoned round; normally the clip goes when the round does. */
const CLIP_TTL_MS = 10 * 60 * 1000;

interface CallStore {
  push(roomId: string, byRecipient: Map<string, Envelope[]>): Promise<void>;
  poll(roomId: string, playerId: string, now: number): Promise<{ items: Envelope[]; present: string[] }>;
  removePresence(roomId: string, playerId: string): Promise<void>;
  /** Counts the audience, after noting that `viewerId` is in it. Null only counts. */
  audience(roomId: string, viewerId: string | null, now: number): Promise<number>;
  setClip(roomId: string, clip: string): Promise<void>;
  getClip(roomId: string): Promise<string | null>;
  clearClip(roomId: string): Promise<void>;
}

// ----------------------------------------------------------------- Redis

const mailboxKey = (roomId: string, playerId: string) => `vp:mail:${roomId}:${playerId}`;
const presenceKey = (roomId: string) => `vp:call:${roomId}`;
const clipKey = (roomId: string) => `vp:clip:${roomId}`;
const audienceKey = (roomId: string) => `vp:audience:${roomId}`;

const redisStore: CallStore = {
  async push(roomId, byRecipient) {
    const boxes = [...byRecipient.entries()];
    const results = await redisPipeline(
      boxes.flatMap(([to, items]): RedisCommand[] => [
        ['RPUSH', mailboxKey(roomId, to), ...items.map((item) => JSON.stringify(item))],
        ['PEXPIRE', mailboxKey(roomId, to), SIGNAL_TTL_MS],
      ])
    );
    // RPUSH reports the new length, so the trim is only paid for when needed.
    const trims = boxes
      .filter((_, i) => Number(results[i * 2]) > MAX_MAILBOX)
      .map(([to]): RedisCommand => ['LTRIM', mailboxKey(roomId, to), -MAX_MAILBOX, -1]);
    if (trims.length > 0) await redisPipeline(trims);
  },

  async poll(roomId, playerId, now) {
    const call = presenceKey(roomId);
    // LPOP with a count takes the messages and removes them in one atomic
    // command, so nothing arriving meanwhile is deleted unread or read twice.
    // It goes last: if an earlier command is refused, the mail is likelier to
    // still be there for the next poll.
    const [added, present, items] = await redisPipeline([
      ['ZADD', call, now, playerId],
      ['ZRANGEBYSCORE', call, now - PRESENCE_WINDOW_MS, '+inf'],
      ['LPOP', mailboxKey(roomId, playerId), MAX_MAILBOX],
    ]);

    // Housekeeping only when somebody new appears, not on every poll. Never
    // allowed to fail the poll, which has already taken the messages.
    if (Number(added) > 0) {
      await redisPipeline([
        ['ZREMRANGEBYSCORE', call, '-inf', `(${now - PRESENCE_WINDOW_MS}`],
        ['PEXPIRE', call, ROOM_TTL_MS],
      ]).catch((error) => logCallStateFailure('presence housekeeping', error));
    }

    return {
      items: ((items as string[] | null) ?? []).map((item) => JSON.parse(item) as Envelope),
      present: (present as string[] | null) ?? [],
    };
  },

  async removePresence(roomId, playerId) {
    await redisPipeline([['ZREM', presenceKey(roomId), playerId]]);
  },

  async audience(roomId, viewerId, now) {
    const key = audienceKey(roomId);
    const count: RedisCommand = ['ZCOUNT', key, now - AUDIENCE_WINDOW_MS, '+inf'];
    if (!viewerId) return Number((await redisPipeline([count]))[0]) || 0;
    const [added, total] = await redisPipeline([['ZADD', key, now, viewerId], count]);
    if (Number(added) > 0) {
      await redisPipeline([
        ['ZREMRANGEBYSCORE', key, '-inf', `(${now - AUDIENCE_WINDOW_MS}`],
        ['PEXPIRE', key, ROOM_TTL_MS],
      ]).catch((error) => logCallStateFailure('audience housekeeping', error));
    }
    return Number(total) || 0;
  },

  async setClip(roomId, clip) {
    await redisPipeline([['SET', clipKey(roomId), clip, 'PX', CLIP_TTL_MS]]);
  },

  async getClip(roomId) {
    const [clip] = await redisPipeline([['GET', clipKey(roomId)]]);
    return typeof clip === 'string' ? clip : null;
  },

  async clearClip(roomId) {
    await redisPipeline([['DEL', clipKey(roomId)]]);
  },
};

// ---------------------------------------------------------------- memory

type MemoryRoom = {
  touchedAt: number;
  /** playerId -> messages waiting to be collected by that player. */
  mailboxes: Map<string, Envelope[]>;
  /** playerId -> last time they polled. */
  presence: Map<string, number>;
  /** viewerId -> last time they checked in. */
  audience: Map<string, number>;
};
type Memory = { rooms: Map<string, MemoryRoom>; clips: Map<string, { clip: string; at: number }> };

// On globalThis rather than module-level: Next.js bundles each route segment
// separately, so the room route and the signal route each get their own copy of
// this module, and a dev hot reload would wipe it.
function memory(): Memory {
  return ((globalThis as unknown as { __voicePartyCallState?: Memory }).__voicePartyCallState ??= {
    rooms: new Map(),
    clips: new Map(),
  });
}

function memoryRoom(roomId: string): MemoryRoom {
  const { rooms } = memory();
  const cutoff = Date.now() - ROOM_TTL_MS;
  rooms.forEach((entry, id) => {
    if (entry.touchedAt < cutoff) rooms.delete(id);
  });
  let room = rooms.get(roomId);
  if (!room) {
    room = { touchedAt: 0, mailboxes: new Map(), presence: new Map(), audience: new Map() };
    rooms.set(roomId, room);
  }
  room.touchedAt = Date.now();
  return room;
}

function sweepClips(): Memory['clips'] {
  const { clips } = memory();
  const cutoff = Date.now() - CLIP_TTL_MS;
  clips.forEach((entry, roomId) => {
    if (entry.at < cutoff) clips.delete(roomId);
  });
  return clips;
}

const memoryStore: CallStore = {
  async push(roomId, byRecipient) {
    const { mailboxes } = memoryRoom(roomId);
    byRecipient.forEach((items, to) => {
      mailboxes.set(to, [...(mailboxes.get(to) ?? []), ...items].slice(-MAX_MAILBOX));
    });
  },

  async poll(roomId, playerId, now) {
    const { mailboxes, presence } = memoryRoom(roomId);
    presence.set(playerId, now);
    const items = mailboxes.get(playerId) ?? [];
    mailboxes.delete(playerId);
    const present = [...presence.entries()]
      .filter(([, at]) => at >= now - PRESENCE_WINDOW_MS)
      .map(([id]) => id);
    return { items, present };
  },

  async removePresence(roomId, playerId) {
    memoryRoom(roomId).presence.delete(playerId);
  },

  async audience(roomId, viewerId, now) {
    const { audience } = memoryRoom(roomId);
    if (viewerId) audience.set(viewerId, now);
    audience.forEach((at, id) => at < now - AUDIENCE_WINDOW_MS && audience.delete(id));
    return audience.size;
  },

  async setClip(roomId, clip) {
    sweepClips().set(roomId, { clip, at: Date.now() });
  },

  async getClip(roomId) {
    return sweepClips().get(roomId)?.clip ?? null;
  },

  async clearClip(roomId) {
    memory().clips.delete(roomId);
  },
};

// ------------------------------------------------------------- public API

let warnedMemoryOnVercel = false;

function store(): CallStore {
  if (redisConfigured()) return redisStore;
  if (process.env.VERCEL && !warnedMemoryOnVercel) {
    warnedMemoryOnVercel = true;
    console.error(
      '[call-state] KV_REST_API_URL / KV_REST_API_TOKEN are not set. Voice calls will fail whenever two players reach different server instances.'
    );
  }
  return memoryStore;
}

/** 'memory' is only right for a single server process. */
export function callStateBackend(): 'redis' | 'memory' {
  return redisConfigured() ? 'redis' : 'memory';
}

const LOG_EVERY_MS = 30_000;
const lastLogged = new Map<string, number>();

/** Every player polls every few seconds, so an outage must not log once per request. */
export function logCallStateFailure(what: string, error: unknown): void {
  const now = Date.now();
  if (now - (lastLogged.get(what) ?? -Infinity) < LOG_EVERY_MS) return;
  lastLogged.set(what, now);
  console.error(`[call-state] ${what} failed:`, error instanceof Error ? error.message : 'unknown error');
}

/** Queues messages for their recipients, keeping the order given. */
export async function enqueueSignals(roomId: string, messages: SignalMessage[]): Promise<void> {
  if (messages.length === 0) return;
  const at = Date.now();
  const byRecipient = new Map<string, Envelope[]>();
  for (const message of messages) {
    byRecipient.set(message.to, [...(byRecipient.get(message.to) ?? []), { message, at }]);
  }
  await store().push(roomId, byRecipient);
}

/**
 * Collects everything waiting for this player, and who is on the call.
 *
 * Doubles as the presence heartbeat, so one request per tick covers both
 * "anything for me?" and "I am still here".
 */
export async function pollCall(roomId: string, playerId: string): Promise<CallPoll> {
  const now = Date.now();
  const { items, present } = await store().poll(roomId, playerId, now);
  return {
    messages: items.filter((item) => item.at >= now - SIGNAL_TTL_MS).map((item) => item.message),
    present,
  };
}

/** Takes a player off the call and tells the others straight away. */
export async function leaveCall(roomId: string, playerId: string, otherIds: string[]): Promise<void> {
  // Off the roster first: somebody who reads the goodbye while the roster still
  // lists this player would start calling them back.
  await store().removePresence(roomId, playerId);
  await enqueueSignals(roomId, otherIds.map((to) => ({ kind: 'bye', from: playerId, to })));
}

// Guess the Voice clips.
//
// A player's recorded voice, kept only for the length of one round and never
// written to Firestore, where any holder of the room code could read it. The
// player was promised it is deleted when the round ends: the room route does
// that, and the expiry covers a round that is abandoned.

/** Stores this round's clip, replacing any earlier take. Returns its timestamp. */
export async function setRoomClip(roomId: string, clip: string): Promise<number> {
  await store().setClip(roomId, clip);
  return Date.now();
}

export async function getRoomClip(roomId: string): Promise<string | null> {
  return store().getClip(roomId);
}

export async function clearRoomClip(roomId: string): Promise<void> {
  await store().clearClip(roomId);
}

/** How many people are watching a room, after noting that `viewerId` is one of them. */
export async function countAudience(roomId: string, viewerId: string | null = null): Promise<number> {
  return store().audience(roomId, viewerId, Date.now());
}
