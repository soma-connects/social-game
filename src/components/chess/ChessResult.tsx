'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import t from '../stage/tables.module.css';
import ui from '../ui/ui.module.css';
import { title as titleFont } from '../worlds/fonts';

/** Who won, why, and the game to look back through. */
export default function ChessResult({
  title,
  reason,
  plies,
  ply,
  onPly,
  onRematch,
  tournamentId,
}: {
  title: string;
  reason: string;
  /** Half-moves played. */
  plies: number;
  /** The half-move being shown. */
  ply: number;
  onPly: (ply: number) => void;
  /** Only the host can start one. */
  onRematch: (() => void) | null;
  /** Set in a tournament, where the bracket decides what comes next. */
  tournamentId?: string;
}) {
  const step = (label: string, to: number, icon: React.ReactNode) => (
    <button
      type="button"
      onClick={() => onPly(to)}
      disabled={to < 0 || to > plies || to === ply}
      aria-label={label}
      className={ui.round}
    >
      {icon}
    </button>
  );
  return (
    <div className={t.end}>
      <h3 className={titleFont.className}>{title}</h3>
      <p>{reason}</p>
      {plies > 0 && (
        <div className={t.reel}>
          {step('First position', 0, <ChevronsLeft className="h-6 w-6" />)}
          {step('One move back', ply - 1, <ChevronLeft className="h-6 w-6" />)}
          <span>{ply === plies ? 'How it ended' : `Move ${ply} of ${plies}`}</span>
          {step('One move forward', ply + 1, <ChevronRight className="h-6 w-6" />)}
          {step('Final position', plies, <ChevronsRight className="h-6 w-6" />)}
        </div>
      )}
      {tournamentId ? (
        <Link href={`/tournament/${tournamentId}`} className={`${ui.go} ${titleFont.className}`}>
          Back to the tournament
        </Link>
      ) : onRematch ? (
        <button type="button" onClick={onRematch} className={`${ui.go} ${titleFont.className}`}>
          Play again
        </button>
      ) : (
        <p>The host can start another game.</p>
      )}
    </div>
  );
}
