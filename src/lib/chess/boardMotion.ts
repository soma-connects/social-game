import { Chess, PieceSymbol, Square } from 'chess.js';
import { ChessPieceColor } from './chessTypes';

/**
 * Works out what moved.
 *
 * The room only publishes the position after each move, and a position does not
 * say how it came about. The 3D board has to know, because it slides the same
 * piece from one square to another instead of redrawing the board.
 */

export interface BoardPiece {
  id: number;
  type: PieceSymbol;
  color: ChessPieceColor;
  square: Square;
}

export interface BoardChange {
  pieces: BoardPiece[];
  moved: { id: number; from: Square; to: Square; type: PieceSymbol; promotedTo?: PieceSymbol }[];
  captured: BoardPiece[];
  /** Too different to be one move: a new match, or moves missed while away. */
  jump: boolean;
}

type Placed = Omit<BoardPiece, 'id'>;

export function placedPieces(fen: string): Placed[] {
  return new Chess(fen)
    .board()
    .flat()
    .filter((cell): cell is NonNullable<typeof cell> => !!cell)
    .map(({ type, color, square }) => ({ type, color, square }));
}

export function squarePosition(square: string): { x: number; z: number } {
  return { x: square.charCodeAt(0) - 97 - 3.5, z: 3.5 - (Number(square[1]) - 1) };
}

export function squareAt(x: number, z: number): Square | null {
  const file = Math.floor(x + 4);
  const rank = Math.floor(4 - z);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${'abcdefgh'[file]}${rank + 1}` as Square;
}

export function changeBoard(
  before: BoardPiece[],
  fen: string,
  lastMove: { from: string; to: string } | null | undefined,
  nextId: () => number
): BoardChange {
  const wanted = placedPieces(fen);
  const left = new Map(before.map((p) => [p.square as string, p]));
  const pieces: BoardPiece[] = [];
  const unplaced: Placed[] = [];

  for (const want of wanted) {
    const here = left.get(want.square);
    if (here && here.type === want.type && here.color === want.color) {
      pieces.push(here);
      left.delete(want.square);
    } else {
      unplaced.push(want);
    }
  }

  const moved: BoardChange['moved'] = [];
  let appeared = 0;
  for (const want of unplaced) {
    const isLastMove = lastMove?.to === want.square;
    const mover = isLastMove ? left.get(lastMove!.from) : undefined;
    const promoted = mover?.type === 'p' && mover.color === want.color && want.type !== 'p';
    const from =
      mover && mover.color === want.color && (mover.type === want.type || promoted)
        ? mover
        : Array.from(left.values()).find((p) => p.color === want.color && p.type === want.type);
    if (!from) {
      appeared += 1;
      pieces.push({ ...want, id: nextId() });
      continue;
    }
    left.delete(from.square);
    pieces.push({ ...want, id: from.id });
    moved.push({
      id: from.id,
      from: from.square,
      to: want.square,
      type: from.type,
      ...(from.type !== want.type ? { promotedTo: want.type } : {}),
    });
  }

  const captured = Array.from(left.values());
  // Castling moves two pieces and takes none; every other move moves one.
  const jump = appeared > 0 || captured.length > 1 || moved.length > 2 || (moved.length === 2 && captured.length > 0);
  return { pieces, moved, captured, jump };
}

const START: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };

/** Who has been taken, for a board opened in the middle of a match. */
export function missingPieces(fen: string): { type: PieceSymbol; color: ChessPieceColor }[] {
  const placed = placedPieces(fen);
  const out: { type: PieceSymbol; color: ChessPieceColor }[] = [];
  for (const color of ['w', 'b'] as const) {
    const count = (type: PieceSymbol) => placed.filter((p) => p.color === color && p.type === type).length;
    // A second queen was a pawn: that pawn is on the board, not taken.
    const extra = (['n', 'b', 'r', 'q'] as const).reduce((sum, t) => sum + Math.max(0, count(t) - START[t]), 0);
    for (const type of ['p', 'n', 'b', 'r', 'q'] as const) {
      const gone = START[type] - count(type) - (type === 'p' ? extra : 0);
      for (let i = 0; i < gone; i += 1) out.push({ type, color });
    }
  }
  return out;
}

/**
 * Which square a tap means.
 *
 * Seen at an angle, a tall piece covers part of the square behind it, so a tap
 * can mean either. Where the selected piece can go settles it.
 */
export function tappedSquare(piece: Square | null, floor: Square | null, destinations: Square[]): Square | null {
  if (piece && destinations.includes(piece)) return piece;
  if (floor && destinations.includes(floor)) return floor;
  return piece ?? floor;
}
