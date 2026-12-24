import type { ChessTimeControl } from '../chess/chessTypes';

/**
 * A knockout, as pure rules.
 *
 * Nothing here waits for a person to unblock it: every state a match can be in
 * either has a deadline or ends by a chess clock, because one player who closes
 * their phone must not hold up seven others. Deadlines are worked out from
 * stored times whenever somebody looks, so no timer has to be running.
 */

export type StartingClock = Extract<ChessTimeControl, 'blitz_5m' | 'rapid_10m'>;

export interface Entrant {
  /** Public. The sign-in uid never leaves the server. */
  pid: string;
  uid: string;
  name: string;
}

export interface PlayedGame {
  roomId: string;
  white: string;
  black: string;
  /** The winner's pid, or a draw. */
  result: string;
  reason: string;
}

export interface Match {
  id: string;
  round: number;
  slot: number;
  a: string | null;
  b: string | null;
  /** waiting for its players, ready for them to arrive, playing, or done. */
  status: 'waiting' | 'ready' | 'playing' | 'done';
  /** When both have to have arrived by. */
  deadline: number | null;
  arrived: string[];
  game: { roomId: string; white: string; black: string; clock: ChessTimeControl; startedAt: number } | null;
  games: PlayedGame[];
  winner: string | null;
  /** How it was decided, when not simply by winning. */
  note: string | null;
}

export interface Tournament {
  id: string;
  name: string;
  organiserUid: string;
  createdAt: number;
  status: 'open' | 'running' | 'finished';
  size: 4 | 8;
  clock: StartingClock;
  entrants: Entrant[];
  /** For finding somebody's tournaments. */
  uids: string[];
  matches: Match[];
  winner: string | null;
  startedAt: number | null;
  finishedAt: number | null;
}

/** Long enough to find a phone, short enough that the others stay. */
export const ARRIVE_MS = 5 * 60_000;
/** For the replay after a draw, when both were just here. */
export const REPLAY_ARRIVE_MS = 3 * 60_000;
/** The third game settles it: a draw sends Black through. */
export const MAX_GAMES = 3;

export class TournamentError extends Error {}

const fail = (message: string): never => {
  throw new TournamentError(message);
};

export function openTournament(id: string, organiser: Entrant, size: 4 | 8, clock: StartingClock, now: number): Tournament {
  return {
    id,
    name: `${organiser.name}'s Tournament`,
    organiserUid: organiser.uid,
    createdAt: now,
    status: 'open',
    size,
    clock,
    entrants: [organiser],
    uids: [organiser.uid],
    matches: [],
    winner: null,
    startedAt: null,
    finishedAt: null,
  };
}

export function joinTournament(t: Tournament, entrant: Entrant): void {
  if (t.uids.includes(entrant.uid)) return;
  if (t.status !== 'open') fail('This tournament has already started');
  if (t.entrants.length >= t.size) fail('This tournament is full');
  // Two Adas on one bracket cannot be told apart.
  const taken = new Set(t.entrants.map((e) => e.name.toLowerCase()));
  let name = entrant.name;
  for (let i = 2; taken.has(name.toLowerCase()); i += 1) name = `${entrant.name} ${i}`;
  t.entrants.push({ ...entrant, name });
  t.uids.push(entrant.uid);
}

export function leaveTournament(t: Tournament, uid: string): void {
  if (t.status !== 'open') fail('It has started. If you do not turn up, your opponent goes through.');
  if (uid === t.organiserUid) fail('You are running this tournament');
  t.entrants = t.entrants.filter((e) => e.uid !== uid);
  t.uids = t.uids.filter((u) => u !== uid);
}

/** The order seeds stand in down the bracket, so free passes are spread out. */
function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) order = order.flatMap((seed) => [seed, order.length * 2 + 1 - seed]);
  return order;
}

export function startTournament(t: Tournament, now: number, chance: () => number = Math.random): void {
  if (t.status !== 'open') fail('This tournament has already started');
  if (t.entrants.length < 2) fail('You need at least 2 players');

  const drawn = [...t.entrants];
  for (let i = drawn.length - 1; i > 0; i -= 1) {
    const j = Math.floor(chance() * (i + 1));
    [drawn[i], drawn[j]] = [drawn[j], drawn[i]];
  }
  t.entrants = drawn;

  let size = 2;
  while (size < drawn.length) size *= 2;
  const seats = seedOrder(size).map((seed) => drawn[seed - 1]?.pid ?? null);

  t.matches = [];
  for (let round = 1, count = size / 2; count >= 1; round += 1, count /= 2) {
    for (let slot = 0; slot < count; slot += 1) {
      t.matches.push({
        id: `r${round}m${slot + 1}`,
        round,
        slot,
        a: round === 1 ? seats[slot * 2] : null,
        b: round === 1 ? seats[slot * 2 + 1] : null,
        status: 'waiting',
        deadline: null,
        arrived: [],
        game: null,
        games: [],
        winner: null,
        note: null,
      });
    }
  }
  t.status = 'running';
  t.startedAt = now;
  for (const match of t.matches.filter((m) => m.round === 1)) {
    if (match.a && match.b) callPlayers(match, now, ARRIVE_MS);
    else decide(t, match, (match.a ?? match.b)!, now, 'Free pass');
  }
}

function callPlayers(match: Match, now: number, wait: number): void {
  match.status = 'ready';
  match.deadline = now + wait;
  match.arrived = [];
  match.game = null;
}

function decide(t: Tournament, match: Match, winner: string, now: number, note: string | null): void {
  match.status = 'done';
  match.winner = winner;
  match.note = note;
  match.deadline = null;
  match.game = null;

  const next = t.matches.find((m) => m.round === match.round + 1 && m.slot === Math.floor(match.slot / 2));
  if (!next) {
    t.status = 'finished';
    t.winner = winner;
    t.finishedAt = now;
    return;
  }
  if (match.slot % 2 === 0) next.a = winner;
  else next.b = winner;
  if (next.a && next.b) callPlayers(next, now, ARRIVE_MS);
}

/** The match somebody is in now, or waiting to be in. */
export function currentMatch(t: Tournament, pid: string): Match | null {
  return t.matches.find((m) => m.status !== 'done' && (m.a === pid || m.b === pid)) ?? null;
}

/** Each replay is quicker than the game before, so a match cannot take all night. */
export function clockFor(t: Pick<Tournament, 'clock'>, gamesPlayed: number): ChessTimeControl {
  return ([t.clock, 'blitz_3m', 'bullet_1m'] as const)[Math.min(gamesPlayed, MAX_GAMES - 1)];
}

/**
 * Says a player is here for their match. The second to arrive starts the game.
 *
 * Safe to repeat: a player who reloads is told about the same game.
 */
export function arrive(t: Tournament, pid: string, newRoomId: () => string, now: number, chance: () => number = Math.random): Match {
  const match = currentMatch(t, pid) ?? fail(t.status === 'finished' ? 'The tournament is over' : 'You have no match right now');
  if (match.status === 'waiting') fail('Your next opponent is not decided yet');
  if (match.status !== 'ready') return match;
  if (!match.arrived.includes(pid)) match.arrived.push(pid);
  if (match.arrived.length < 2) return match;

  const last = match.games[match.games.length - 1];
  const white = last ? last.black : chance() < 0.5 ? match.a! : match.b!;
  match.status = 'playing';
  match.deadline = null;
  match.game = {
    roomId: newRoomId(),
    white,
    black: white === match.a ? match.b! : match.a!,
    clock: clockFor(t, match.games.length),
    startedAt: now,
  };
  return match;
}

/**
 * Takes the result of a finished game. Ignored unless it is the game being
 * played, so the same result reported twice counts once.
 */
export function recordGame(t: Tournament, roomId: string, winner: 'w' | 'b' | 'draw', reason: string, now: number): Match | null {
  const match = t.matches.find((m) => m.status === 'playing' && m.game?.roomId === roomId);
  if (!match?.game) return null;
  const { white, black } = match.game;
  match.games.push({ roomId, white, black, result: winner === 'draw' ? 'draw' : winner === 'w' ? white : black, reason });

  if (winner !== 'draw') decide(t, match, winner === 'w' ? white : black, now, null);
  else if (match.games.length >= MAX_GAMES) decide(t, match, black, now, 'Three draws, so Black goes through');
  else callPlayers(match, now, REPLAY_ARRIVE_MS);
  return match;
}

/** Puts a match back to the start of its game, when the room for it was lost. */
export function restartGame(t: Tournament, roomId: string, now: number): boolean {
  const match = t.matches.find((m) => m.status === 'playing' && m.game?.roomId === roomId);
  if (!match) return false;
  callPlayers(match, now, REPLAY_ARRIVE_MS);
  return true;
}

/** Applies every deadline that has passed. Returns whether anything changed. */
export function applyDeadlines(t: Tournament, now: number): boolean {
  if (t.status !== 'running') return false;
  let changed = false;
  // Not a loop until quiet: a match called by this pass has its own full wait.
  for (const match of t.matches) {
    if (match.status !== 'ready' || match.deadline === null || now < match.deadline) continue;
    changed = true;
    if (match.arrived.length === 1) decide(t, match, match.arrived[0], now, 'The other player did not turn up');
    // Nobody came. The bracket has to go on, and the draw put one of them first.
    else decide(t, match, higherSeed(t, match), now, 'Nobody turned up, so the draw decided');
  }
  return changed;
}

function higherSeed(t: Tournament, match: Match): string {
  const seed = (pid: string | null) => t.entrants.findIndex((e) => e.pid === pid);
  return seed(match.a) < seed(match.b) ? match.a! : match.b!;
}

export function roundName(round: number, rounds: number): string {
  const left = rounds - round;
  return left === 0 ? 'Final' : left === 1 ? 'Semi-finals' : left === 2 ? 'Quarter-finals' : `Round ${round}`;
}

/** What browsers are given: everything needed to draw the bracket, and no uid. */
export interface TournamentView {
  id: string;
  name: string;
  status: Tournament['status'];
  size: number;
  clock: StartingClock;
  players: { pid: string; name: string }[];
  matches: (Omit<Match, 'game' | 'games'> & { roomId: string | null; gamesPlayed: number; score: Record<string, number> })[];
  winner: string | null;
  me: string | null;
  organiser: boolean;
  /** The server's clock, so countdowns do not depend on the phone's. */
  now: number;
}

export function viewTournament(t: Tournament, uid: string | null, now: number): TournamentView {
  return {
    id: t.id,
    name: t.name,
    status: t.status,
    size: t.size,
    clock: t.clock,
    players: t.entrants.map(({ pid, name }) => ({ pid, name })),
    matches: t.matches.map(({ game, games, ...match }) => ({
      ...match,
      roomId: game?.roomId ?? null,
      gamesPlayed: games.length,
      score: Object.fromEntries(
        [match.a, match.b].filter((p): p is string => !!p).map((p) => [p, games.reduce((sum, g) => sum + (g.result === p ? 1 : g.result === 'draw' ? 0.5 : 0), 0)])
      ),
    })),
    winner: t.winner,
    me: (uid && t.entrants.find((e) => e.uid === uid)?.pid) || null,
    organiser: !!uid && uid === t.organiserUid,
    now,
  };
}
