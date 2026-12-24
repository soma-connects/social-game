import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { ChessRoomState } from './chessTypes';
import { currentGame, drawReason, endGame, firstHasWhite, flagIfOutOfTime, offerDraw, replay } from './chessRules';
import { spokenPromotion } from '@/components/chess/PromotionPicker';

const slot = (playerId: string, color: 'w' | 'b') => ({ playerId, name: playerId, color });

function game(over: Partial<ChessRoomState> = {}): ChessRoomState {
  return {
    mode: '1v1', timeControl: 'blitz_5m', fen: new Chess().fen(), pgn: '', history: [], turn: 'w',
    isCheck: false, isCheckmate: false, isDraw: false, isStalemate: false,
    whitePlayers: [slot('ada', 'w')], blackPlayers: [slot('bola', 'b')], spectators: [], proposals: {},
    clocks: { whiteTimeMs: 1000, blackTimeMs: 1000, incrementMs: 0, lastTickTimestamp: 0, activeColor: 'w', isRunning: true },
    ...over,
  };
}

describe('remembering the game', () => {
  const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'];

  it('sees the same position a third time, which the position alone cannot show', () => {
    const fen = replay(shuffle).fen();
    expect(drawReason(currentGame({ fen, history: shuffle }))).toBe('Same position three times');
    expect(drawReason(new Chess(fen))).toBeNull();
  });

  it('plays on from the position when the record does not lead to it', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    expect(currentGame({ fen, history: ['e4'] }).fen()).toBe(fen);
    expect(currentGame({ fen, history: ['Qh9'] }).fen()).toBe(fen);
  });

  it('names each kind of draw', () => {
    expect(drawReason(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toBe('Stalemate');
    expect(drawReason(new Chess('7k/8/6K1/8/8/8/8/8 b - - 0 1'))).toBe('Not enough pieces to win');
    expect(drawReason(new Chess('7k/8/6K1/8/8/8/8/R7 b - - 100 90'))).toBe('Fifty moves without progress');
    expect(drawReason(new Chess())).toBeNull();
  });
});

describe('running out of time', () => {
  it('loses the game, and only once the time is really gone', () => {
    const cs = game();
    expect(flagIfOutOfTime(cs, 999)).toBe(false);
    expect(flagIfOutOfTime(cs, 1000)).toBe(true);
    expect([cs.winner, cs.winReason, cs.clocks.whiteTimeMs, cs.clocks.isRunning]).toEqual(['b', 'Timeout', 0, false]);
  });

  it('is a draw against a lone king', () => {
    const cs = game({ fen: '7k/8/6K1/8/8/8/8/R7 w - - 0 1' });
    flagIfOutOfTime(cs, 5000);
    expect(cs.winner).toBe('draw');
  });

  it('never happens while the clock is stopped', () => {
    const cs = game();
    cs.clocks.isRunning = false;
    expect(flagIfOutOfTime(cs, 1e12)).toBe(false);
  });
});

describe('ending the game', () => {
  it('keeps the first result', () => {
    const cs = game();
    endGame(cs, 'w', 'Checkmate');
    endGame(cs, 'b', 'Resignation');
    expect([cs.winner, cs.winReason]).toEqual(['w', 'Checkmate']);
  });

  it('agrees a draw only when both sides want one', () => {
    const cs = game({ history: ['e4', 'e5'] });
    expect(offerDraw(cs, 'w')).toEqual({ result: 'offered' });
    expect(offerDraw(cs, 'w')).toHaveProperty('error');
    expect(cs.winner).toBeUndefined();
    expect(offerDraw(cs, 'b')).toEqual({ result: 'agreed' });
    expect(cs.winner).toBe('draw');
  });

  it('stops one side asking over and over', () => {
    const cs = game({ history: ['e4', 'e5'] });
    offerDraw(cs, 'w');
    cs.drawOffer = null;
    expect(offerDraw(cs, 'w')).toHaveProperty('error');
    cs.history.push('Nf3', 'Nc6');
    expect(offerDraw(cs, 'w')).toEqual({ result: 'offered' });
  });

  it('takes no draws from the computer, nor before both have moved', () => {
    expect(offerDraw(game({ mode: 'vs_ai', history: ['e4', 'e5'] }), 'w')).toHaveProperty('error');
    expect(offerDraw(game({ history: ['e4'] }), 'w')).toHaveProperty('error');
  });
});

describe('who has White', () => {
  it('is chance the first time, and swaps for a rematch', () => {
    expect(firstHasWhite(['ada'], ['bola'], null, () => 0.1)).toBe(true);
    expect(firstHasWhite(['ada'], ['bola'], null, () => 0.9)).toBe(false);
    expect(firstHasWhite(['ada'], ['bola'], game(), () => 0.1)).toBe(false);
    expect(firstHasWhite(['bola'], ['ada'], game(), () => 0.9)).toBe(true);
    expect(firstHasWhite(['ada'], ['chidi'], game(), () => 0.1)).toBe(true);
  });
});

describe('saying what the pawn becomes', () => {
  it('knows the usual words, and does not guess', () => {
    expect(['make it a queen', 'Horse!', 'castle', 'the bishop please'].map(spokenPromotion)).toEqual(['q', 'n', 'r', 'b']);
    expect(spokenPromotion('Musa')).toBeNull();
  });
});
