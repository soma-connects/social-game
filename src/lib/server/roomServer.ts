import { randomBytes } from 'node:crypto';
import { EventLog, RoomState } from '../types';
import { ROOM_TTL_MS } from '../gameRules';
import type { StoredTruthOrDareIdea } from '../truthOrDareIdeas';

// Shared in-process state for the room API and the WebRTC signalling API.
//
// IMPORTANT for the Cloud Run deployment: this only holds together while every
// request lands on the same container. The service must run with
// `--min-instances=1 --max-instances=1`, or players get split across instances
// and see different rooms. Moving to Firestore or Redis is the fix if the game
// ever needs more than one instance.

/** A WebRTC signalling message, relayed verbatim between two players. */
export type SignalMessage =
  | { kind: 'offer'; from: string; to: string; sdp: unknown; session?: string; offerId?: string }
  | { kind: 'answer'; from: string; to: string; sdp: unknown; session?: string; offerId?: string }
  | { kind: 'ice'; from: string; to: string; candidate: unknown; session?: string }
  | { kind: 'bye'; from: string; to: string }
  /** "Start our connection over" — sent by the answering side, which cannot offer itself. */
  | { kind: 'reset'; from: string; to: string };

/** Undelivered signals are worthless once stale — an offer that old is dead anyway. */
const SIGNAL_TTL_MS = 30 * 1000;
const MAX_MAILBOX = 60;

type StoredRoom = {
  room: RoomState;
  touchedAt: number;
  /** playerId -> messages waiting to be collected by that player. */
  mailboxes: Map<string, { message: SignalMessage; at: number }[]>;
  /** playerId -> last time they polled, used to show who is actually on the call. */
  voicePresence: Map<string, number>;
};

// Anchored to globalThis rather than a plain module-level const, for two reasons
// that both bite in practice:
//
//   1. Next.js bundles each route segment separately, so /api/room/[roomId] and
//      /api/room/[roomId]/signal each get their OWN instance of this module. A
//      module-level Map means the signalling route cannot see any room.
//   2. In dev, editing a file reloads the module and would wipe every open room.
//
// globalThis is per-process, so both routes share one store and it survives
// hot reloads.
const globalStore = globalThis as unknown as { __voicePartyRooms?: Map<string, StoredRoom> };
const rooms: Map<string, StoredRoom> = (globalStore.__voicePartyRooms ??= new Map());

function sweep(): void {
  const cutoff = Date.now() - ROOM_TTL_MS;
  rooms.forEach((entry, id) => {
    if (entry.touchedAt < cutoff) rooms.delete(id);
  });
}

import { adminDb } from '../firebase/server';

/**
 * Raised when a room was written by somebody else between our read and our
 * write. The API route catches it and replays the action against fresh state.
 */
export class RoomConflictError extends Error {
  constructor(roomId: string) {
    super(`Room ${roomId} changed during the update`);
    this.name = 'RoomConflictError';
  }
}

/** Remembers the revision each request read, so writeRoom can detect a clash. */
const revisionsRead = new WeakMap<RoomState, number>();

function cacheLocally(room: RoomState): void {
  const existing = rooms.get(room.roomId);
  rooms.set(room.roomId, {
    room,
    touchedAt: Date.now(),
    mailboxes: existing?.mailboxes ?? new Map(),
    voicePresence: existing?.voicePresence ?? new Map(),
  });
}

export async function readRoom(roomId: string): Promise<RoomState | null> {
  sweep();
  const doc = await adminDb.collection('rooms').doc(roomId).get();
  if (!doc.exists) return null;

  const room = doc.data() as RoomState;
  // Tracked off to the side rather than on RoomState, so the revision never
  // reaches the client or shows up in a room diff.
  revisionsRead.set(room, room.rev ?? 0);

  // The mailboxes stay in memory — WebRTC signalling is far too chatty for a
  // database round trip — so the signalling route needs the room cached here.
  cacheLocally(room);

  return room;
}

/**
 * Persists a room, failing if anyone else wrote to it since it was read.
 *
 * The document is replaced wholesale, so without this check two overlapping
 * requests would each write their own copy of the room and whichever landed
 * second would erase the other's changes entirely.
 */
export async function writeRoom(room: RoomState): Promise<RoomState> {
  const ref = adminDb.collection('rooms').doc(room.roomId);
  const expectedRev = revisionsRead.get(room);

  await adminDb.runTransaction(async (tx) => {
    const current = await tx.get(ref);
    if (expectedRev === undefined) {
      // No prior read means this is a brand new room, so it must not already
      // exist — otherwise creating a room on a code someone else is using would
      // wipe their game.
      if (current.exists) throw new RoomConflictError(room.roomId);
    } else {
      const currentRev = current.exists ? ((current.data() as RoomState).rev ?? 0) : undefined;
      if (currentRev !== expectedRev) throw new RoomConflictError(room.roomId);
    }
    room.rev = (expectedRev ?? 0) + 1;
    // Liveness, for the public room browser. Without it a room that everybody
    // walked away from keeps advertising itself until the six-hour sweep, and
    // the browser's top result is a lobby nobody is sitting in.
    room.updatedAt = Date.now();
    tx.set(ref, room);
  });

  revisionsRead.set(room, room.rev ?? 0);
  cacheLocally(room);

  return room;
}

// ─── private room state ─────────────────────────────────────────────────────
//
// Everything clients must not see. It lives in a subcollection rather than in
// the room document because clients subscribe to that document directly — a
// field is not hidden just because the UI does not render it, and the trivia
// answer sitting in a devtools panel is the whole cheat.
//
// firestore.rules denies browsers any access to rooms/{id}/private.

/** Path of the single private document belonging to a room. */
function privateRef(roomId: string) {
  return adminDb.collection('rooms').doc(roomId).collection('private').doc('state');
}

export type RoomSecrets = {
  /** playerId -> the bearer token that proves a request really is that player. */
  tokens: Record<string, string>;
  /** The trivia answer, kept back so the room cannot read it off the wire. */
  triviaAnswer?: string;
  /**
   * Every spoken form that counts, lowercased.
   *
   * Grading compared against a single string, so a question answered "1960"
   * was marked wrong for anyone whose phone transcribed "nineteen sixty".
   */
  triviaAccepted?: string[];
  triviaFunFact?: string;
  /** Which Truth or Bluff claim was the lie, until the reveal. */
  lieIndex?: number | null;
  /**
   * Mines waiting on the board, hidden until somebody stands on one.
   *
   * Kept here rather than on the room document precisely because the room is
   * public: a mine everyone can see on the board is just a tile to walk around.
   */
  mines?: { nodeId: number; ownerId: string; ownerName: string }[];
  /**
   * The truths and dares the room wrote for Truth or Dare, with who wrote each.
   *
   * Private for two reasons that are the same reason: an idea nobody can read
   * ahead of time is a surprise when it is drawn, and an idea nobody can trace
   * to its author is one somebody is willing to write. The room document only
   * carries how many there are.
   */
  truthOrDareIdeas?: StoredTruthOrDareIdea[];
  /**
   * The AI Master's ruling on the answer just given, kept back until the reveal.
   *
   * Private for the same reason as the trivia answer: the room subscribes to the
   * room document, and a ruling sitting in it would make the vote a reaction to
   * a verdict everybody could already read.
   */
  aiMasterJudgement?: { round: number; pass: boolean; line: string };
};

const EMPTY_SECRETS: RoomSecrets = { tokens: {} };

/**
 * Always read from Firestore, never from an in-process cache.
 *
 * This used to be cached per instance, which held on Cloud Run pinned to one
 * container and broke on Vercel, where every request can land on a different
 * function instance. An instance that cached the token map before a player
 * joined elsewhere kept answering that player's heartbeat with `no_session`,
 * the client cleared its credentials and showed the join screen, and each
 * rejoin created another player — six seats for one laptop.
 */
export async function readSecrets(roomId: string): Promise<RoomSecrets> {
  const doc = await privateRef(roomId).get();
  return doc.exists ? ({ ...EMPTY_SECRETS, ...(doc.data() as RoomSecrets) }) : { ...EMPTY_SECRETS };
}

/**
 * Replaces the private document, except that tokens are only ever added.
 *
 * Callers read, change and write the whole document, so two requests that
 * overlap — two people joining at once, or a trivia question being set while
 * somebody joins — each write back the token map they read. A plain `set`
 * let the later one erase the earlier one's new token, and that player was
 * logged out on their next request. Tokens are never revoked, so merging the
 * stored map under ours inside a transaction cannot resurrect anything.
 */
export async function writeSecrets(roomId: string, secrets: RoomSecrets): Promise<void> {
  const ref = privateRef(roomId);
  await adminDb.runTransaction(async (tx) => {
    const current = await tx.get(ref);
    const stored = current.exists ? ((current.data() as RoomSecrets).tokens ?? {}) : {};
    tx.set(ref, { ...secrets, tokens: { ...stored, ...secrets.tokens } });
  });
}

// ─── Guess the Voice clips ──────────────────────────────────────────────────
//
// A player's recorded voice, held in memory for the length of one round and
// never written to Firestore. It used to ride inside the room document, which
// any holder of the room code can read and which nothing ever deleted — a
// permanent, publicly readable store of people's voices, recorded without
// asking. Here it lives only as long as the round (or CLIP_TTL_MS, if a round
// is abandoned), and a server restart drops it too. The service is pinned to
// one instance (see the note at the top), which is what makes memory enough.

const CLIP_TTL_MS = 10 * 60 * 1000;
const clips: Map<string, { clip: string; at: number }> = ((
  globalThis as unknown as { __voicePartyClips?: Map<string, { clip: string; at: number }> }
).__voicePartyClips ??= new Map());

function sweepClips(): void {
  const cutoff = Date.now() - CLIP_TTL_MS;
  clips.forEach((entry, roomId) => {
    if (entry.at < cutoff) clips.delete(roomId);
  });
}

/** Stores this round's clip, replacing any earlier take. Returns its timestamp. */
export function setRoomClip(roomId: string, clip: string): number {
  sweepClips();
  const at = Date.now();
  clips.set(roomId, { clip, at });
  return at;
}

export function getRoomClip(roomId: string): string | null {
  sweepClips();
  return clips.get(roomId)?.clip ?? null;
}

export function clearRoomClip(roomId: string): void {
  clips.delete(roomId);
}

/** Unguessable, unlike the old timestamp-based player ids. */
export function newToken(): string {
  return randomBytes(24).toString('base64url');
}

/**
 * Trims and caps a piece of player-authored text.
 *
 * A room is stored as a single Firestore document, and Firestore rejects any
 * document over 1 MiB. Nothing about a party game needs a long string, so
 * without a cap one pasted essay in a story round makes every later write to
 * that room fail — which does not inconvenience whoever sent it, it ends the
 * match for all six players. The entry point is the only place this can be
 * enforced once, since every one of these strings is stored verbatim.
 */
export function playerText(value: unknown, max: number): string {
  // Invisible characters out first: a name made of zero-width spaces passed
  // the trim and put a player on screen with no name at all.
  const visible = String(value ?? '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF\u115F\u1160\u2800\u3164\uFFA0]/g, '')
    .trim();
  // Cut by character, not by UTF-16 unit, so an emoji is never split in half.
  return Array.from(visible).slice(0, max).join('').trim();
}

export function pushEvent(room: RoomState, text: string, type: EventLog['type']): void {
  const event: EventLog = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    text,
    timestamp: new Date().toISOString(),
    type,
  };
  room.events = [event, ...(room.events ?? [])].slice(0, 30);
}

// --------------------------------------------------------------- signalling

export function enqueueSignal(roomId: string, message: SignalMessage): boolean {
  const entry = rooms.get(roomId);
  if (!entry) return false;

  const box = entry.mailboxes.get(message.to) ?? [];
  box.push({ message, at: Date.now() });
  // Drop the oldest if a player stops collecting, so one dead tab cannot grow
  // the mailbox without bound.
  entry.mailboxes.set(message.to, box.slice(-MAX_MAILBOX));
  entry.touchedAt = Date.now();
  return true;
}

/** Drains and returns everything waiting for this player. */
export function drainSignals(roomId: string, playerId: string): SignalMessage[] {
  const entry = rooms.get(roomId);
  if (!entry) return [];

  entry.touchedAt = Date.now();
  entry.voicePresence.set(playerId, Date.now());

  const box = entry.mailboxes.get(playerId) ?? [];
  entry.mailboxes.set(playerId, []);

  const fresh = Date.now() - SIGNAL_TTL_MS;
  return box.filter((item) => item.at >= fresh).map((item) => item.message);
}

/** Players who have polled recently, i.e. who are actually on the call. */
export function getVoicePresence(roomId: string, withinMs = 6000): string[] {
  const entry = rooms.get(roomId);
  if (!entry) return [];
  const cutoff = Date.now() - withinMs;
  return [...entry.voicePresence.entries()].filter(([, at]) => at >= cutoff).map(([id]) => id);
}

export function clearVoicePresence(roomId: string, playerId: string): void {
  rooms.get(roomId)?.voicePresence.delete(playerId);
}
