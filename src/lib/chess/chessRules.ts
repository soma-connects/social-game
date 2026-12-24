import { Chess } from 'chess.js';
import type { ChessPieceColor, ChessRoomState, ChessTimeControl } from './chessTypes';

/**
 * The rules around the moves: how a game is remembered, and how it ends.
 *
 * chess.js knows how pieces move. It cannot know that a position came up twice
 * before unless it has seen the whole game, and it knows nothing of clocks,
 * resignations or draw offers.
 */

const other = (color: ChessPieceColor): ChessPieceColor => (color === 'w' ? 'b' : 'w');

/** Plays a finished or running game back from the start, up to `plies` half-moves. */
export function replay(history: string[], plies = history.length): Chess {
  const chess = new Chess();
  for (const san of history.slice(0, plies)) chess.move(san);
  return chess;
}

/**
 * The game as it stands, with everything that led to it.
 *
 * Rebuilding from the position alone is what used to lose the past: a third
 * repetition went unnoticed, and the saved record held one move.
 */
export function currentGame(cs: Pick<ChessRoomState, 'fen' | 'history'>): Chess {
  try {
    const chess = replay(cs.history);
    if (chess.fen() === cs.fen) return chess;
  } catch {
    /* fall through */
  }
  // A record that does not lead here must not stop two people playing on.
  return new Chess(cs.fen);
}

/** Why the game is drawn, in words for the screen, or null if it is not. */
export function drawReason(chess: Chess): string | null {
  if (chess.isStalemate()) return 'Stalemate';
  if (chess.isThreefoldRepetition()) return 'Same position three times';
  if (chess.isInsufficientMaterial()) return 'Not enough pieces to win';
  if (chess.isDraw()) return 'Fifty moves without progress';
  return null;
}

/** Ends the game. Whoever calls this first decides it: a result never changes. */
export function endGame(cs: ChessRoomState, winner: ChessPieceColor | 'draw', reason: string): void {
  if (cs.winner) return;
  cs.winner = winner;
  cs.winReason = reason;
  cs.isDraw = winner === 'draw';
  cs.clocks.isRunning = false;
  cs.drawOffer = null;
  cs.proposals = { w: null, b: null };
}

/** What each time control gives a player, and adds for every move. Casual is a day, which never runs. */
const CLOCKS: Record<ChessTimeControl, { baseMs: number; incrementMs: number }> = {
  bullet_1m: { baseMs: 60_000, incrementMs: 0 },
  blitz_3m: { baseMs: 180_000, incrementMs: 2_000 },
  blitz_5m: { baseMs: 300_000, incrementMs: 3_000 },
  rapid_10m: { baseMs: 600_000, incrementMs: 5_000 },
  casual: { baseMs: 86_400_000, incrementMs: 0 },
};
export const startingClock = (control: ChessTimeControl) => CLOCKS[control] ?? CLOCKS.blitz_5m;

/** Time left for the side to move. Infinite while the clock is stopped. */
export function timeLeft(cs: ChessRoomState, now: number): number {
  if (!cs.clocks.isRunning) return Infinity;
  const banked = cs.turn === 'w' ? cs.clocks.whiteTimeMs : cs.clocks.blackTimeMs;
  return banked - (now - cs.clocks.lastTickTimestamp);
}

/**
 * Ends the game if the side to move is out of time. A player with only a king
 * left can never mate, so running out against them is a draw.
 */
export function flagIfOutOfTime(cs: ChessRoomState, now: number): boolean {
  if (cs.winner || timeLeft(cs, now) > 0) return false;
  const late = cs.turn;
  if (late === 'w') cs.clocks.whiteTimeMs = 0;
  else cs.clocks.blackTimeMs = 0;
  const rival = other(late);
  const pieces = new Chess(cs.fen).board().flat().filter((cell) => cell?.color === rival).length;
  if (pieces > 1) endGame(cs, rival, 'Timeout');
  else endGame(cs, 'draw', 'Time ran out, but a lone king cannot win');
  return true;
}

/** Which side a player is on. */
export function sideOf(cs: ChessRoomState, playerId: unknown): ChessPieceColor | null {
  if (cs.whitePlayers.some((p) => p.playerId === playerId)) return 'w';
  if (cs.blackPlayers.some((p) => p.playerId === playerId)) return 'b';
  return null;
}

/**
 * Offers a draw, or accepts the one on the table.
 *
 * One offer per move played, so nobody can be pestered with them while they
 * think. Returns what happened, or why not.
 */
export function offerDraw(cs: ChessRoomState, by: ChessPieceColor): { result: 'offered' | 'agreed' } | { error: string } {
  if (cs.winner) return { error: 'The game is over' };
  if (cs.mode === 'vs_ai') return { error: 'The computer does not take draws' };
  if (cs.drawOffer && cs.drawOffer !== by) {
    endGame(cs, 'draw', 'Draw agreed');
    return { result: 'agreed' };
  }
  if (cs.drawOffer) return { error: 'You have already offered a draw' };
  if (cs.history.length < 2) return { error: 'Both sides must move first' };
  const last = cs.drawOfferedAt?.[by];
  if (typeof last === 'number' && cs.history.length < last + 2) return { error: 'You can offer again after your next move' };
  cs.drawOffer = by;
  cs.drawOfferedAt = { w: null, b: null, ...cs.drawOfferedAt, [by]: cs.history.length };
  return { result: 'offered' };
}

/**
 * Who plays White. The same two sides swap for a rematch; anybody else is
 * decided by chance, because White has the first move.
 *
 * @returns true if the first side has White
 */
export function firstHasWhite(
  first: string[],
  second: string[],
  previous: Pick<ChessRoomState, 'whitePlayers' | 'blackPlayers'> | null | undefined,
  chance: () => number = Math.random
): boolean {
  const key = (ids: string[]) => [...ids].sort().join('|');
  const white = key(previous?.whitePlayers.map((p) => p.playerId) ?? []);
  const black = key(previous?.blackPlayers.map((p) => p.playerId) ?? []);
  if (white === key(first) && black === key(second)) return false;
  if (white === key(second) && black === key(first)) return true;
  return chance() < 0.5;
}
