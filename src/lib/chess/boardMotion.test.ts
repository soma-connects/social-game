import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { BoardPiece, changeBoard, missingPieces, placedPieces, squareAt, squarePosition, tappedSquare } from './boardMotion';

let id = 0;
const nextId = () => (id += 1);
const seat = (fen: string): BoardPiece[] => placedPieces(fen).map((p) => ({ ...p, id: nextId() }));

function play(fen: string, san: string) {
  const chess = new Chess(fen);
  const before = seat(chess.fen());
  const move = chess.move(san);
  return { before, change: changeBoard(before, chess.fen(), move, nextId), fen: chess.fen() };
}

describe('changeBoard', () => {
  it('slides one piece and keeps it the same piece', () => {
    const { before, change } = play(new Chess().fen(), 'Nf3');
    const knight = before.find((p) => p.square === 'g1')!;
    expect(change.moved).toEqual([{ id: knight.id, from: 'g1', to: 'f3', type: 'n' }]);
    expect(change.captured).toEqual([]);
    expect(change.jump).toBe(false);
  });

  it('knocks off the piece that was taken', () => {
    const { change } = play('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'exd5');
    expect(change.captured.map((p) => p.square)).toEqual(['d5']);
    expect(change.moved).toHaveLength(1);
  });

  it('finds the pawn taken in passing, which is not on the square moved to', () => {
    const { change } = play('rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', 'exf6');
    expect(change.captured.map((p) => p.square)).toEqual(['f5']);
    expect(change.jump).toBe(false);
  });

  it('moves king and rook together when castling', () => {
    const { change } = play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'O-O-O');
    expect(change.moved.map((m) => `${m.from}${m.to}`).sort()).toEqual(['a1d1', 'e1c1']);
    expect(change.jump).toBe(false);
  });

  it('turns the same pawn into the new piece, also when it takes', () => {
    const { before, change } = play('1n5k/P7/8/8/8/8/8/Q6K w - - 0 1', 'axb8=Q');
    const pawn = before.find((p) => p.square === 'a7')!;
    expect(change.moved).toEqual([{ id: pawn.id, from: 'a7', to: 'b8', type: 'p', promotedTo: 'q' }]);
    expect(change.captured.map((p) => p.type)).toEqual(['n']);
  });

  it('moves the piece named by the move when two could have gone', () => {
    const { before, change } = play('4k3/8/8/8/8/8/8/R4RK1 w - - 0 1', 'Rfd1');
    expect(change.moved[0].id).toBe(before.find((p) => p.square === 'f1')!.id);
  });

  it('does not act out a new match as a move', () => {
    const before = seat('4k3/8/8/8/8/8/8/R4RK1 w - - 0 1');
    expect(changeBoard(before, new Chess().fen(), null, nextId).jump).toBe(true);
  });

  it('follows whole games without losing a piece', () => {
    for (let game = 0; game < 25; game += 1) {
      const chess = new Chess();
      let pieces = seat(chess.fen());
      for (let i = 0; i < 80 && !chess.isGameOver(); i += 1) {
        const moves = chess.moves();
        const move = chess.move(moves[(game * 7 + i * 13) % moves.length]);
        const change = changeBoard(pieces, chess.fen(), move, nextId);
        expect(change.jump).toBe(false);
        expect(change.captured).toHaveLength(move.captured ? 1 : 0);
        pieces = change.pieces;
        const key = (p: { square: string; type: string; color: string }) => p.square + p.type + p.color;
        expect(pieces.map(key).sort()).toEqual(placedPieces(chess.fen()).map(key).sort());
      }
    }
  });
});

describe('the rest of the board', () => {
  it('counts who was taken, and does not call a promoted pawn taken', () => {
    expect(missingPieces(new Chess().fen())).toEqual([]);
    const gone = missingPieces('rnb1kbnr/pppppppp/8/8/8/8/1PPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(gone).toEqual([{ type: 'p', color: 'w' }, { type: 'q', color: 'b' }]);
    expect(missingPieces('rnbqkbnr/pppppppp/8/8/8/8/1PPPPPPP/RNBQKBNQ w Qkq - 0 1')).toEqual([{ type: 'r', color: 'w' }]);
  });

  it('maps every square to the board and back', () => {
    for (const file of 'abcdefgh') {
      for (let rank = 1; rank <= 8; rank += 1) {
        const { x, z } = squarePosition(`${file}${rank}`);
        expect(squareAt(x, z)).toBe(`${file}${rank}`);
      }
    }
    expect(squareAt(4.2, 0)).toBeNull();
  });

  it('reads a tap on a tall piece as the square behind it when that is where you can go', () => {
    expect(tappedSquare('e2', 'e3', ['e3', 'e4'])).toBe('e3');
    expect(tappedSquare('d5', 'd6', ['d5', 'd6'])).toBe('d5');
    expect(tappedSquare('e2', 'e3', [])).toBe('e2');
    expect(tappedSquare(null, 'e4', [])).toBe('e4');
  });
});
