import { randomBytes } from 'node:crypto';
import { EventLog, RoomState } from '../types';
import type { StoredTruthOrDareIdea } from '../truthOrDareIdeas';

// Rooms and their private state, in Firestore. Browsers subscribe to the room
// document directly, which is what makes the game live.
//
// Nothing here may be kept in process memory: the site runs on many server
// instances at once and any request can land on any of them. Voice call
// signalling and other short-lived shared state is in ./callState.
import { adminDb } from '../firebase/server';
import { isOpenRoom, updateListing } from './publicRooms';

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
/** Rooms that were on the public list when they were read, so writeRoom knows to take them off. */
const wereOpen = new WeakSet<RoomState>();

export async function readRoom(roomId: string): Promise<RoomState | null> {
  const doc = await adminDb.collection('rooms').doc(roomId).get();
  if (!doc.exists) return null;

  const room = doc.data() as RoomState;
  // Tracked off to the side rather than on RoomState, so the revision never
  // reaches the client or shows up in a room diff.
  revisionsRead.set(room, room.rev ?? 0);
  if (isOpenRoom(room)) wereOpen.add(room);

  return room;
}

/**
 * Persists a room, failing if anyone else wrote to it since it was read.
 *
 * The document is replaced wholesale, so without this check two overlapping
 * requests would each write their own copy of the room and whichever landed
 * second would erase the other's changes entirely.
 */
export async function writeRoom(room: RoomState, table?: TableSecrets): Promise<RoomState> {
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
    // Liveness, for the public room browser: a room that everybody walked away
    // from must stop being advertised.
    room.updatedAt = Date.now();
    tx.set(ref, room);
    // In the same step: a move that reached the table but not the hands would lose a card.
    if (table) tx.set(tableRef(room.roomId), table);
  });

  revisionsRead.set(room, room.rev ?? 0);
  await updateListing(room, wereOpen.has(room));
  if (isOpenRoom(room)) wereOpen.add(room);
  else wereOpen.delete(room);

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
 * The hands, pack and bag of the card and word games.
 *
 * A document of its own, because the one above is read and written back whole whenever somebody
 * joins. A join that overlapped a move would have put the cards back as they were before it.
 */
export type TableSecrets = {
  whot?: import('../whot/whotRules').WhotSecret;
  words?: import('../words/wordsRules').WordsSecret;
};

function tableRef(roomId: string) {
  return adminDb.collection('rooms').doc(roomId).collection('private').doc('table');
}

export async function readTable(roomId: string): Promise<TableSecrets> {
  const doc = await tableRef(roomId).get();
  return doc.exists ? (doc.data() as TableSecrets) : {};
}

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
  return String(value ?? '').trim().slice(0, max);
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
