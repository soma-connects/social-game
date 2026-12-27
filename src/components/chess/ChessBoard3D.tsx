'use client';

import React, { useMemo, useRef } from 'react';
import { Chess } from 'chess.js';
import type { ChessPieceColor } from '@/lib/chess/chessTypes';
import { audioSFX } from '@/lib/audioFeedback';
import CourtView, { GiveUp } from '../court/CourtView';
import type { Person } from '../court/people';
import type { ChessBoardProps } from './ChessBoard';
import { BoardScene, BoardView } from './three/BoardScene';

interface ChessBoard3DProps extends ChessBoardProps {
  /** The side that was mated or resigned, whose king falls. */
  fallen: ChessPieceColor | null;
  /** Shorter motion for short clocks. */
  fast: boolean;
  /** Who stands across the board, and who watches. */
  people: Person[];
  /** Called when this device cannot show the board, so the flat one can take over. */
  onGiveUp: GiveUp;
}

/** The chess board in space. Takes what the flat board takes, so either can be shown. */
export default function ChessBoard3D(props: ChessBoard3DProps) {
  const { fen, myColor, isMyTurn, selectedSquare, validDestinations, proposal, lastMove, flipBoard = false, voice = null, fallen, fast, people } = props;
  const latest = useRef(props);
  latest.current = props;

  const view = useMemo<BoardView>(() => {
    const chess = new Chess(fen);
    const cells = chess.board().flat().filter((c): c is NonNullable<typeof c> => !!c);
    const names: BoardView['names'] = {};
    const numbers: BoardView['numbers'] = {};
    voice?.numbered.forEach((square, i) => (numbers[square] = { number: i + 1, called: voice.called === square }));
    if (voice) {
      for (const { square, color } of cells) {
        const name = voice.names[color][square]?.name;
        if (!name || (color !== voice.side && !numbers[square])) continue;
        names[square] = { text: name, tone: square === selectedSquare ? 'called' : color === voice.side ? 'own' : 'target' };
      }
    }
    return {
      fen,
      flipped: flipBoard,
      mine: isMyTurn ? myColor : null,
      lastMove: lastMove ?? null,
      selected: selectedSquare,
      destinations: validDestinations,
      checked: chess.inCheck() ? cells.find((c) => c.type === 'k' && c.color === chess.turn())!.square : null,
      fallen,
      names,
      numbers,
      proposal: proposal ? { from: proposal.from, to: proposal.to } : null,
      fast,
      people,
    };
  }, [fen, flipBoard, isMyTurn, myColor, lastMove, selectedSquare, validDestinations, voice, proposal, fallen, fast, people]);

  return (
    <CourtView
      make={(canvas, events, calm) =>
        new BoardScene(
          canvas,
          {
            ...events,
            onSquare: (square) => latest.current.onSquareClick(square),
            onLand: (tookPiece) => {
              audioSFX.playPieceLand(tookPiece);
              navigator.vibrate?.(tookPiece ? 35 : 12);
            },
          },
          calm
        )
      }
      view={view}
      show={(scene, next) => scene.update(next)}
      label={`3D chess board, ${fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move`}
      onGiveUp={(reason) => latest.current.onGiveUp(reason)}
    />
  );
}
