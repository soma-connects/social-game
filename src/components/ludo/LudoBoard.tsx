'use client';

import React, { useEffect, useRef } from 'react';
import type { LudoColor } from '@/lib/ludo/ludoTypes';
import { ROLL_MS } from '@/lib/ludo/ludoSteps';
import { EDGE, PAINT, SIDE, TURNS, layout, paintBoard, spot, turned } from './table';
import t from '../stage/tables.module.css';

interface LudoBoardProps {
  positions: Record<LudoColor, number[]>;
  /** Whose yard is towards us. */
  seat: LudoColor;
  turn: LudoColor;
  /** The pieces we may move, and the step each would land on. */
  choices: { id: number; to: number }[];
  /** The last piece ran because of a roll that has to be seen first. */
  afterRoll: boolean;
  onPiece: (id: number) => void;
}

const share = (squares: number) => `${(squares / SIDE) * 100}%`;

/** The flat board, for phones that cannot show the 3D one. The same picture, seen from straight above. */
export default function LudoBoard({ positions, seat, turn, choices, afterRoll, onPiece }: LudoBoardProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current!;
    paintBoard(c.getContext('2d')!, null, c.width);
  }, []);
  const place = (at: [number, number], size: number): React.CSSProperties => {
    const [c, r] = turned(at, -TURNS[seat]);
    return { left: share(c + 0.5 + EDGE), top: share(r + 0.5 + EDGE), width: share(size) };
  };

  return (
    <div className={t.ludo}>
      <canvas ref={canvas} width={1200} height={1200} style={{ transform: `rotate(${-90 * TURNS[seat]}deg)` }} aria-hidden="true" />
      {choices.map(({ id, to }) => (
        <i key={id} className={t.goal} style={place(spot(turn, to, id), 0.4)} />
      ))}
      {layout(positions).map((s) => {
        const move = s.color === turn ? choices.find((c) => c.id === s.id || positions[turn][c.id] === positions[turn][s.id]) : undefined;
        return (
          <button
            key={`${s.color}${s.id}`}
            type="button"
            disabled={!move}
            onClick={() => move && onPiece(move.id)}
            aria-label={move ? `Move this horse to step ${move.to}` : undefined}
            aria-hidden={!move}
            className={t.piece}
            style={{ ...place(s.spot, 0.86 * s.size), '--ink': PAINT[s.color].solid, '--deep': PAINT[s.color].deep, transitionDelay: afterRoll ? `${ROLL_MS}ms` : undefined } as React.CSSProperties}
          >
            <svg viewBox="0 0 45 45" aria-hidden="true">
              <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
            </svg>
          </button>
        );
      })}
    </div>
  );
}
