'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, RotateCcw } from 'lucide-react';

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
      onClick={() => onPly(to)}
      disabled={to < 0 || to > plies || to === ply}
      aria-label={label}
      className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 bg-slate-800 text-white active:scale-95 disabled:opacity-30"
    >
      {icon}
    </button>
  );
  return (
    <div className="w-full space-y-3 rounded-2xl border border-amber-400/40 bg-slate-900/90 p-4 text-center">
      <div>
        <p className="text-lg font-black text-amber-300">{title}</p>
        <p className="text-sm font-bold text-slate-200">{reason}</p>
      </div>
      {plies > 0 && (
        <div className="flex items-center justify-center gap-2">
          {step('First position', 0, <ChevronsLeft className="h-5 w-5" />)}
          {step('One move back', ply - 1, <ChevronLeft className="h-5 w-5" />)}
          <span className="w-24 text-xs font-bold text-slate-200">{ply === plies ? 'Final position' : `Move ${ply} of ${plies}`}</span>
          {step('One move forward', ply + 1, <ChevronRight className="h-5 w-5" />)}
          {step('Final position', plies, <ChevronsRight className="h-5 w-5" />)}
        </div>
      )}
      {tournamentId ? (
        <Link href={`/tournament/${tournamentId}`} className="inline-block rounded-xl bg-partyYellow px-5 py-3 text-sm font-black text-slate-950 active:scale-95">
          BACK TO THE TOURNAMENT
        </Link>
      ) : onRematch ? (
        <button onClick={onRematch} className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-5 py-2.5 text-sm font-black text-slate-950 active:scale-95">
          <RotateCcw className="h-4 w-4" /> PLAY AGAIN
        </button>
      ) : (
        <p className="text-xs text-slate-300">The host can start another game.</p>
      )}
    </div>
  );
}
