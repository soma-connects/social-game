'use client';

import React, { useEffect, useState } from 'react';
import { ChessClockState, ChessPieceColor } from '@/lib/chess/chessTypes';
import t from '../stage/tables.module.css';
import { title } from '../worlds/fonts';

interface ChessClocksProps {
  clocks: ChessClockState;
  activeColor: ChessPieceColor;
  whiteName: string;
  blackName: string;
  /** Their faces. */
  faces: Record<ChessPieceColor, React.ReactNode>;
  /** Whose side of the board is towards us. */
  near: ChessPieceColor;
  /** Said under the name of the side to move. */
  note?: string;
  /** Lays out the two seats: the one across the board, and the one on our side. */
  children: (seats: { far: React.ReactNode; near: React.ReactNode }) => React.ReactNode;
  /** Fired once when the side to move runs out, so the match can be ended. */
  onFlagFall?: (loser: ChessPieceColor) => void;
}

function formatTime(ms: number): string {
  const totalSecs = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function ChessClocks({
  clocks,
  activeColor,
  whiteName,
  blackName,
  faces,
  near,
  note,
  children,
  onFlagFall,
}: ChessClocksProps) {
  /**
   * Live countdown for the side to move.
   *
   * The server only adjusts the clock when a move is made, so these numbers sat
   * frozen between moves and then jumped. A chess clock that does not tick is
   * not a clock — you cannot feel time pressure, and you cannot tell whether
   * your opponent is thinking or has walked away.
   *
   * The server value stays authoritative; this only counts down from the last
   * tick it published, and every move resets it.
   */
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!clocks.isRunning) return;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [clocks.isRunning]);

  const elapsed = clocks.isRunning ? Math.max(0, now - clocks.lastTickTimestamp) : 0;
  const whiteTimeMs = Math.max(0, clocks.whiteTimeMs - (activeColor === 'w' ? elapsed : 0));
  const blackTimeMs = Math.max(0, clocks.blackTimeMs - (activeColor === 'b' ? elapsed : 0));

  // Flag fall. Without this a player could sit at 0:00 indefinitely — the
  // clamp at zero simply held there and the game never ended.
  const flagged = clocks.isRunning && ((activeColor === 'w' && whiteTimeMs <= 0) || (activeColor === 'b' && blackTimeMs <= 0));
  useEffect(() => {
    if (flagged) onFlagFall?.(activeColor);
  }, [flagged, activeColor, onFlagFall]);

  const seat = (side: ChessPieceColor) => {
    const [name, ms] = side === 'w' ? [whiteName, whiteTimeMs] : [blackName, blackTimeMs];
    return (
      <div className={t.seat} data-up={activeColor === side && clocks.isRunning} data-low={ms < 30_000 && ms > 0}>
        <span>{faces[side]}</span>
        <i data-side={side} role="img" aria-label={side === 'w' ? 'White' : 'Black'} />
        <b title={name}>
          {name}
          {note && activeColor === side && clocks.isRunning && <small>{note}</small>}
        </b>
        <span className={`${t.time} ${title.className}`} role="timer">
          {formatTime(ms)}
        </span>
      </div>
    );
  };

  return <>{children({ far: seat(near === 'w' ? 'b' : 'w'), near: seat(near) })}</>;
}
