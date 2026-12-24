'use client';

import React, { useEffect, useRef } from 'react';
import type { ChessPieceColor } from '@/lib/chess/chessTypes';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

const CHOICES: { piece: PromotionPiece; name: string; solid: string }[] = [
  { piece: 'q', name: 'Queen', solid: '♛' },
  { piece: 'r', name: 'Rook', solid: '♜' },
  { piece: 'b', name: 'Bishop', solid: '♝' },
  { piece: 'n', name: 'Knight', solid: '♞' },
];

/** Hears the choice said aloud, in the words people really use for the pieces. */
export function spokenPromotion(text: string): PromotionPiece | null {
  const said = text.toLowerCase();
  if (/\bqueen\b/.test(said)) return 'q';
  if (/\b(rook|castle|tower)\b/.test(said)) return 'r';
  if (/\bbishop\b/.test(said)) return 'b';
  if (/\b(knight|night|horse)\b/.test(said)) return 'n';
  return null;
}

/** Asks what a pawn becomes when it reaches the far side. */
export default function PromotionPicker({
  color,
  canSay,
  onPick,
  onCancel,
}: {
  color: ChessPieceColor;
  canSay: boolean;
  onPick: (piece: PromotionPiece) => void;
  onCancel: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus({ preventScroll: true }), []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="promotion-title"
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      className="absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-slate-950/75 p-3"
    >
      <div className="w-full max-w-[340px] space-y-3 rounded-2xl border border-amber-400/50 bg-slate-900 p-4 text-center shadow-2xl">
        <p id="promotion-title" className="text-base font-black text-white">Your pawn made it! What should it become?</p>
        <div className="grid grid-cols-4 gap-2">
          {CHOICES.map(({ piece, name, solid }, i) => (
            <button
              key={piece}
              ref={i === 0 ? first : undefined}
              onClick={() => onPick(piece)}
              className="flex flex-col items-center rounded-xl border border-white/15 bg-slate-700 px-1 py-2 active:scale-95 hover:border-amber-300"
            >
              <span
                className="text-4xl leading-none"
                style={color === 'w' ? { color: '#f4ecdb', textShadow: '0 1px 3px #000' } : { color: '#0f172a', textShadow: '0 0 2px #67e8f9, 0 0 6px #22d3ee' }}
              >
                {solid}
              </span>
              <span className="mt-1 text-[11px] font-bold text-white">{name}</span>
            </button>
          ))}
        </div>
        {canSay && <p className="text-xs text-cyan-200">Or just say it.</p>}
        <button onClick={onCancel} className="text-xs font-bold text-slate-300 underline">
          Go back
        </button>
      </div>
    </div>
  );
}
