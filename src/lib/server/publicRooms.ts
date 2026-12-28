import { MAX_PLAYERS, isPresent } from '../gameRules';
import type { RoomState } from '../types';
import { logCallStateFailure } from './callState';
import { redisConfigured, redisPipeline } from './redis';

// The list of rooms anyone can join, kept in Redis beside the call state.
//
// It used to be a query over the rooms collection, asked every few seconds by
// every open home page. This database has no indexes and bills by what it
// reads, so each of those read every room ever saved, and on 2026-12-27 that
// used up the day's free reads: nobody could start a game until the next day.
// Listing rooms must never touch Firestore again.
//
// writeRoom keeps this up to date, because it is the one way a room is saved.
// An entry carries when each player was last heard from, so one that missed an
// update stops being offered by itself within PRESENCE_TIMEOUT_MS.

export type PublicRoomSummary = {
  roomId: string;
  hostName: string;
  mode: NonNullable<RoomState['roomType']>;
  vibe: string | null;
  playerCount: number;
  maxPlayers: number;
  createdAt: number;
};

type Seat = { connected?: boolean; lastSeen?: number; isLocal?: boolean };
/** What is stored: nothing a stranger may not see, and no names but the host's. */
type Listing = Omit<PublicRoomSummary, 'playerCount' | 'maxPlayers'> & { updatedAt: number; seats: Seat[] };

/** A room with nobody home for this long stops being advertised. */
const STALE_AFTER_MS = 3 * 60 * 1000;
/** Ceiling on rooms sent to a browser. */
const MAX_ROOMS = 60;

const KEY = 'vp:open-rooms';

interface ListStore {
  put(roomId: string, listing: string): Promise<unknown>;
  drop(roomIds: string[]): Promise<unknown>;
  all(): Promise<string[]>;
}

const redisStore: ListStore = {
  put: (roomId, listing) => redisPipeline([['HSET', KEY, roomId, listing]]),
  drop: (roomIds) => redisPipeline([['HDEL', KEY, ...roomIds]]),
  all: async () => ((await redisPipeline([['HVALS', KEY]]))[0] as string[] | null) ?? [],
};

// Right for a single process only: local development and tests. On globalThis
// because Next.js gives each route its own copy of this module.
const memory = () =>
  ((globalThis as unknown as { __voicePartyOpenRooms?: Map<string, string> }).__voicePartyOpenRooms ??= new Map());

const memoryStore: ListStore = {
  put: async (roomId, listing) => memory().set(roomId, listing),
  drop: async (roomIds) => roomIds.forEach((id) => memory().delete(id)),
  all: async () => [...memory().values()],
};

const store = () => (redisConfigured() ? redisStore : memoryStore);

/**
 * Whether a stranger could walk into this room now.
 *
 * Only lobbies: the round loop assumes a fixed roster, so listing a match that
 * is under way produces a join that immediately fails.
 */
export const isOpenRoom = (room: RoomState): boolean => room.isPublic === true && room.phase === 'lobby';

/**
 * Brings the list in line with a room that has just been saved.
 *
 * Private rooms and matches under way cost nothing here. Never throws: the room
 * is already saved, and a list that is down must not fail somebody's move.
 */
export async function updateListing(room: RoomState, wasOpen: boolean): Promise<void> {
  const open = isOpenRoom(room);
  if (!open && !wasOpen) return;
  try {
    if (!open) return void (await store().drop([room.roomId]));
    const updatedAt = room.updatedAt ?? Date.now();
    const listing: Listing = {
      roomId: room.roomId,
      // Player-chosen text going to strangers. Trimmed and length-capped here
      // so the browser cannot be used as a billboard; React escapes it on the
      // way out, so this is about abuse, not injection.
      hostName: (room.players?.find((player) => player.id === room.hostId)?.name ?? 'Someone').slice(0, 24),
      mode: room.roomType ?? 'board_game',
      vibe: room.roomVibe ?? null,
      createdAt: room.matchStartedAt ?? updatedAt,
      updatedAt,
      // Somebody who has only just arrived has no heartbeat yet: count them from now, not for ever.
      seats: (room.players ?? []).map(({ connected, lastSeen = updatedAt, isLocal }) => ({ connected, lastSeen, isLocal })),
    };
    await store().put(room.roomId, JSON.stringify(listing));
  } catch (error) {
    logCallStateFailure('public room list update', error);
  }
}

/** The rooms to offer, fullest first. */
export async function listPublicRooms(now = Date.now()): Promise<PublicRoomSummary[]> {
  const listings = (await store().all()).map((entry) => JSON.parse(entry) as Listing);

  // A room everybody walked away from is never saved again, so nothing else takes it off.
  const stale = (listing: Listing) => now - listing.updatedAt > STALE_AFTER_MS;
  const gone = listings.filter(stale).map((listing) => listing.roomId);
  if (gone.length > 0) await store().drop(gone).catch((error) => logCallStateFailure('public room list tidy-up', error));

  return (
    listings
      .filter((listing) => !stale(listing))
      // Presence, not headcount: a room whose players all closed the tab still
      // has them in the array until the next prune.
      .map(({ seats, updatedAt, ...room }) => ({
        ...room,
        playerCount: seats.filter((seat) => isPresent(seat, now)).length,
        maxPlayers: MAX_PLAYERS,
      }))
      .filter((room) => room.playerCount > 0 && room.playerCount < MAX_PLAYERS)
      // Fullest first: a room with four people waiting starts sooner than an
      // empty one, and a browser that lists dead-looking lobbies first feels
      // empty even when it is not.
      .sort((a, b) => b.playerCount - a.playerCount)
      .slice(0, MAX_ROOMS)
  );
}
