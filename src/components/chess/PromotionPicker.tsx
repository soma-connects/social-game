'use client';

import React, { useEffect, useRef } from 'react';
import type { ChessPieceColor } from '@/lib/chess/chessTypes';
import type { PromotionPiece } from '@/lib/chess/promotion';
import t from '../stage/tables.module.css';
import ui from '../ui/ui.module.css';
import { title } from '../worlds/fonts';

const CHOICES: { piece: PromotionPiece; name: string; solid: string }[] = [
  { piece: 'q', name: 'Queen', solid: '♛' },
  { piece: 'r', name: 'Rook', solid: '♜' },
  { piece: 'b', name: 'Bishop', solid: '♝' },
  { piece: 'n', name: 'Knight', solid: '♞' },
];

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
      className={t.crowning}
    >
      <div>
        <h3 id="promotion-title" className={title.className}>Your pawn made it! What does it become?</h3>
        <ul>
          {CHOICES.map(({ piece, name, solid }, i) => (
            <li key={piece}>
              <button type="button" ref={i === 0 ? first : undefined} onClick={() => onPick(piece)}>
                <span style={color === 'w' ? { color: '#fdf6e4', textShadow: '0 2px 5px #000a' } : { color: '#10142e', textShadow: '0 0 3px #fff, 0 0 8px #fff8' }}>{solid}</span>
                {name}
              </button>
            </li>
          ))}
        </ul>
        {canSay && <p className={ui.label}>Or just say it.</p>}
        <button type="button" onClick={onCancel} className={ui.link}>
          Go back
        </button>
      </div>
    </div>
  );
}
