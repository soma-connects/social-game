import { randomInt } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/server';
import { AVATARS } from '@/lib/gameContent';
import { ALL_MINI_GAMES, DEFAULT_TURN_SECONDS, STARTING_LIVES } from '@/lib/gameRules';
import { DEFAULT_ROOM_VIBE } from '@/lib/roomVibes';
import { Chess } from 'chess.js';
import { flagIfOutOfTime, replay, startingClock } from '@/lib/chess/chessRules';
import { startingVoiceState } from '@/lib/chess/voiceChess';
import type { ChessPieceColor, ChessRoomState } from '@/lib/chess/chessTypes';
import type { Player, RoomState } from '@/lib/types';
import {
  Entrant, Match, StartingClock, Tournament, TournamentError, TournamentView,
  applyDeadlines, arrive, joinTournament, leaveTournament, openTournament, recordGame, restartGame, startTournament, viewTournament,
} from '@/lib/tournament/bracket';
import { RoomConflictError, newToken, pushEvent, readRoom, readSecrets, writeRoom } from './roomServer';
import { readTournamentPlayer } from './tournamentPlayer';

/**
 * Tournaments, stored.
 *
 * A match is an ordinary chess room, made by the server with both players
 * already seated. The room knows nothing of brackets: results are collected by
 * reading finished rooms, so a result cannot be lost by somebody closing the
 * page at the wrong moment, and nobody's browser is ever asked who won.
 */

const tournaments = () => adminDb.collection('tournaments');
/** Finished games, kept for good: rooms are swept after a few hours. */
const games = () => adminDb.collection('tournamentGames');

/** No I, O, 0 or 1: these are read out loud and typed from screenshots. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = (length: number) => Array.from({ length }, () => LETTERS[randomInt(LETTERS.length)]).join('');
export const TOURNAMENT_ID = /^[A-Z2-9]{6}$/;

/** Time to find your seat before White's clock starts. */
const HEAD_START_MS = 10_000;

export async function readTournament(id: string): Promise<Tournament | null> {
  const doc = await tournaments().doc(id).get();
  return doc.exists ? (doc.data() as Tournament) : null;
}

/**
 * Changes a tournament, alone. Two players arriving at the same instant must
 * not each see the other missing. `change` can run more than once, so it must
 * do nothing but change `t`.
 */
async function mutate<T>(id: string, change: (t: Tournament) => T): Promise<{ t: Tournament; out: T }> {
  const ref = tournaments().doc(id);
  return adminDb.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw new TournamentError('There is no tournament with that code');
    const t = doc.data() as Tournament;
    const before = JSON.stringify(t);
    const wasRunning = t.status !== 'finished';
    const out = change(t);
    if (JSON.stringify(t) !== before) {
      tx.set(ref, t);
      // In the same step as finishing, so a trophy is given exactly once.
      if (wasRunning && t.status === 'finished') {
        const champion = t.entrants.find((e) => e.pid === t.winner);
        if (champion) tx.set(adminDb.collection('tournamentPlayers').doc(champion.uid), { trophies: FieldValue.increment(1) }, { merge: true });
      }
    }
    return { t, out };
  });
}

async function entrantFor(uid: string): Promise<Entrant> {
  const player = await readTournamentPlayer(uid);
  if (!player?.name) throw new TournamentError('Choose your tournament name first');
  return { pid: `player_t_${newToken().slice(0, 16)}`, uid, name: player.name };
}

export async function createTournament(uid: string, size: 4 | 8, clock: StartingClock): Promise<string> {
  const organiser = await entrantFor(uid);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = code(6);
    try {
      await tournaments().doc(id).create(openTournament(id, organiser, size, clock, Date.now()));
      return id;
    } catch (error) {
      // 6 is ALREADY_EXISTS: somebody has this code.
      if ((error as { code?: number })?.code !== 6) throw error;
    }
  }
  throw new TournamentError('Could not make a tournament. Please try again.');
}

export async function join(id: string, uid: string): Promise<Tournament> {
  const entrant = await entrantFor(uid);
  return (await mutate(id, (t) => joinTournament(t, entrant))).t;
}

export async function leave(id: string, uid: string): Promise<Tournament> {
  return (await mutate(id, (t) => leaveTournament(t, uid))).t;
}

export async function start(id: string, uid: string): Promise<Tournament> {
  return (
    await mutate(id, (t) => {
      if (t.organiserUid !== uid) throw new TournamentError('Only the organiser can start it');
      startTournament(t, Date.now());
    })
  ).t;
}

/** Says a player is ready. When both are, gives them the key to their room. */
export async function enter(id: string, uid: string): Promise<{ t: Tournament; seat: { roomId: string; playerId: string; token: string } | null }> {
  const { t, out } = await mutate(id, (found) => {
    const me = found.entrants.find((e) => e.uid === uid);
    if (!me) throw new TournamentError('You are not in this tournament');
    applyDeadlines(found, Date.now());
    return { match: arrive(found, me.pid, () => `T-${code(6)}`, Date.now()), pid: me.pid };
  });
  if (!out.match.game) return { t, seat: null };
  const roomId = out.match.game.roomId;
  const token = await openMatchRoom(t, out.match, out.pid);
  return { t, seat: { roomId, playerId: out.pid, token } };
}

/**
 * Makes the room for a match, or finds it, and returns this player's token.
 *
 * Whoever gets here first makes it, in one step with both tokens, so neither
 * player can arrive to half a room.
 */
async function openMatchRoom(t: Tournament, match: Match, pid: string): Promise<string> {
  const game = match.game!;
  const ref = adminDb.collection('rooms').doc(game.roomId);
  const secret = ref.collection('private').doc('state');
  await adminDb.runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return;
    tx.set(ref, matchRoom(t, match, Date.now()));
    tx.set(secret, { tokens: { [game.white]: newToken(), [game.black]: newToken() } });
  });
  const token = (await readSecrets(game.roomId)).tokens[pid];
  if (!token) throw new Error(`no seat for a player of ${game.roomId}`);
  return token;
}

function matchRoom(t: Tournament, match: Match, now: number): RoomState {
  const { roomId, white, black, clock } = match.game!;
  const player = (pid: string, i: number): Player => ({
    id: pid,
    name: t.entrants.find((e) => e.pid === pid)?.name ?? 'Player',
    avatar: AVATARS[i % AVATARS.length],
    score: 0,
    level: 1,
    vibeScore: 0,
    badges: [],
    boardPosition: 0,
    lives: STARTING_LIVES,
    inventory: [],
    // No host: neither player may end, restart or kick.
    isHost: false,
    isReady: true,
    lastSeen: now,
  });
  const players = [player(white, t.entrants.findIndex((e) => e.pid === white)), player(black, t.entrants.findIndex((e) => e.pid === black))];
  const seat = (p: Player, color: ChessPieceColor) => ({ playerId: p.id, name: p.name, avatar: p.avatar?.faceUrl, color, teamSlot: 1 as const });
  const { baseMs, incrementMs } = startingClock(clock);
  const chessState: ChessRoomState = {
    mode: '1v1',
    timeControl: clock,
    fen: new Chess().fen(),
    pgn: '',
    history: [],
    turn: 'w',
    isCheck: false,
    isCheckmate: false,
    isDraw: false,
    isStalemate: false,
    whitePlayers: [seat(players[0], 'w')],
    blackPlayers: [seat(players[1], 'b')],
    spectators: [],
    clocks: {
      whiteTimeMs: baseMs,
      blackTimeMs: baseMs,
      incrementMs,
      lastTickTimestamp: now + HEAD_START_MS,
      activeColor: 'w',
      // Runs from the start, unlike a friendly Voice Chess match: otherwise a
      // White who never moved could never lose.
      isRunning: true,
    },
    proposals: { w: null, b: null },
    drawOffer: null,
    drawOfferedAt: { w: null, b: null },
    moveTimesMs: [],
    startedAt: now,
    lastMove: null,
    voice: startingVoiceState('nigerian'),
  };
  const room: RoomState = {
    roomId,
    hostId: '',
    phase: 'chess_match',
    roomType: 'chess',
    roomVibe: DEFAULT_ROOM_VIBE,
    players,
    activePlayerIndex: 0,
    selectedLanguages: ['english'],
    mathEnabled: false,
    trapWords: [],
    turnTimeLimit: DEFAULT_TURN_SECONDS,
    currentDare: null,
    winner: null,
    theme: 'space',
    events: [],
    enabledMiniGames: ALL_MINI_GAMES,
    turnResult: null,
    socialRound: null,
    roundNumber: 0,
    roundResults: [],
    rollOrder: [],
    rollIndex: 0,
    shopReady: [],
    tournament: { id: t.id, name: t.name, matchId: match.id, game: match.games.length + 1 },
    chessState,
    rev: 1,
    updatedAt: now,
  };
  pushEvent(room, `🏆 ${players[0].name} plays White against ${players[1].name}`, 'system');
  return room;
}

/** When each tournament was last brought up to date by this server. */
const settledAt = new Map<string, number>();
const SETTLE_EVERY_MS = 2_000;

/**
 * Brings a tournament up to date and returns it: results of finished games,
 * clocks nobody was there to report, and players who did not turn up.
 *
 * Runs when anybody looks, so there is no scheduler to pay for or to fail. A
 * whole bracket of people looking at once is held to one check every two seconds.
 */
export async function upToDate(id: string, now = Date.now()): Promise<Tournament | null> {
  let t = await readTournament(id);
  if (!t || t.status !== 'running') return t;
  if (now - (settledAt.get(id) ?? 0) < SETTLE_EVERY_MS) return t;
  settledAt.set(id, now);

  for (const match of t.matches.filter((m) => m.status === 'playing' && m.game)) {
    const roomId = match.game!.roomId;
    const room = await readRoom(roomId);
    if (!room?.chessState) {
      // Made a moment after the match is marked as playing, so allow for that.
      if (now - match.game!.startedAt > 60_000) t = (await mutate(id, (x) => restartGame(x, roomId, now))).t;
      continue;
    }
    const cs = room.chessState;
    if (flagIfOutOfTime(cs, now)) {
      pushEvent(room, `⏰ ${cs.turn === 'w' ? 'White' : 'Black'} ran out of time.`, 'system');
      try {
        await writeRoom(room);
      } catch (error) {
        // Somebody moved, or reported it, in the same instant. Look again next time.
        if (error instanceof RoomConflictError) continue;
        throw error;
      }
    }
    if (!cs.winner) continue;
    await keepGame(t, match, room);
    t = (await mutate(id, (x) => recordGame(x, roomId, cs.winner!, cs.winReason ?? '', now))).t;
  }

  if (t.matches.some((m) => m.status === 'ready' && m.deadline !== null && now >= m.deadline)) {
    t = (await mutate(id, (x) => applyDeadlines(x, now))).t;
  }
  return t;
}

async function keepGame(t: Tournament, match: Match, room: RoomState): Promise<void> {
  const cs = room.chessState!;
  const uidOf = (pid: string) => t.entrants.find((e) => e.pid === pid)?.uid ?? null;
  await games().doc(room.roomId).set({
    tournamentId: t.id,
    matchId: match.id,
    whiteUid: uidOf(match.game!.white),
    blackUid: uidOf(match.game!.black),
    whiteName: cs.whitePlayers[0]?.name ?? '',
    blackName: cs.blackPlayers[0]?.name ?? '',
    timeControl: cs.timeControl,
    winner: cs.winner ?? null,
    reason: cs.winReason ?? '',
    moves: cs.history,
    pgn: replay(cs.history).pgn(),
    moveTimesMs: cs.moveTimesMs ?? [],
    startedAt: cs.startedAt ?? null,
    finishedAt: Date.now(),
  });
}

export async function myTournaments(uid: string): Promise<Pick<TournamentView, 'id' | 'name' | 'status'>[]> {
  // Sorted here: asking the database to do both needs an index set up by hand.
  const found = await tournaments().where('uids', 'array-contains', uid).limit(30).get();
  return found.docs
    .map((d) => d.data() as Tournament)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 6)
    .map(({ id, name, status }) => ({ id, name, status }));
}

export async function champions(): Promise<{ name: string; trophies: number }[]> {
  const found = await adminDb.collection('tournamentPlayers').orderBy('trophies', 'desc').limit(10).get();
  return found.docs.map((d) => ({ name: String(d.data().name ?? 'Player'), trophies: Number(d.data().trophies) }));
}

export { viewTournament };
