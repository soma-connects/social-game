'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, Square } from 'chess.js';
import { RotateCcw } from 'lucide-react';
import type { ChessPieceColor } from '@/lib/chess/chessTypes';
import { audioSFX } from '@/lib/audioFeedback';
import type { ChessBoardProps } from './ChessBoard';
import { BoardScene, BoardView } from './three/BoardScene';

interface ChessBoard3DProps extends ChessBoardProps {
  /** The side that was mated or resigned, whose king falls. */
  fallen: ChessPieceColor | null;
  /** Shorter motion for short clocks. */
  fast: boolean;
  /** Called when this device cannot show the board, so the flat one can take over. */
  onGiveUp: (reason: 'slow' | 'lost' | 'unsupported') => void;
}

/** The chess board in 3D. Takes what the flat board takes, so either can be shown. */
export default function ChessBoard3D(props: ChessBoard3DProps) {
  const { fen, selectedSquare, validDestinations, proposal, lastMove, flipBoard = false, voice = null, fallen, fast } = props;
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<BoardScene | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [turned, setTurned] = useState(false);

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
      lastMove: lastMove ?? null,
      selected: selectedSquare,
      destinations: validDestinations,
      checked: chess.inCheck() ? cells.find((c) => c.type === 'k' && c.color === chess.turn())!.square : null,
      fallen,
      names,
      numbers,
      proposal: proposal ?? null,
      fast,
    };
  }, [fen, flipBoard, lastMove, selectedSquare, validDestinations, voice, proposal, fallen, fast]);

  useEffect(() => {
    let board: BoardScene;
    try {
      board = new BoardScene(
        canvas.current!,
        {
          onSquare: (square: Square) => latest.current.onSquareClick(square),
          onLand: (tookPiece) => {
            audioSFX.playPieceLand(tookPiece);
            navigator.vibrate?.(tookPiece ? 35 : 12);
          },
          onTurned: setTurned,
          onGiveUp: (reason) => latest.current.onGiveUp(reason),
        },
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch {
      latest.current.onGiveUp('unsupported');
      return;
    }
    scene.current = board;
    const fit = () => board.resize(frame.current?.clientWidth ?? 0, frame.current?.clientHeight ?? 0);
    const watcher = new ResizeObserver(fit);
    watcher.observe(frame.current!);
    fit();
    return () => {
      watcher.disconnect();
      board.dispose();
      scene.current = null;
    };
  }, []);

  // Compared by content: the game page re-renders often, for things not on the board.
  const shown = JSON.stringify(view);
  useEffect(() => scene.current?.update(JSON.parse(shown)), [shown]);

  return (
    <div ref={frame} className="relative w-full max-w-[480px] aspect-[10/9] mx-auto select-none">
      <canvas
        ref={canvas}
        role="img"
        aria-label={`3D chess board, ${view.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move`}
        className="block w-full h-full cursor-pointer rounded-2xl"
        style={{ touchAction: 'pan-y' }}
      />
      {turned && (
        <button
          onClick={() => scene.current?.resetView()}
          className="absolute top-1 right-1 flex items-center gap-1 rounded-full border border-white/20 bg-slate-950/85 px-3 py-1.5 text-[11px] font-black text-white active:scale-95"
        >
          <RotateCcw className="h-3.5 w-3.5" /> RESET VIEW
        </button>
      )}
    </div>
  );
}
