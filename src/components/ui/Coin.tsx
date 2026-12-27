import React from 'react';
import type { BriefingId } from '@/lib/miniGameBriefings';
import { LOOKS, dress } from './looks';
import s from './ui.module.css';

/** A game's badge. Drawn, so it looks the same on every phone, which emoji never did. */
export default function Coin({ game, size = 44 }: { game: BriefingId; size?: number }) {
  const look = LOOKS[game];
  const Icon = look.icon;
  return (
    <span className={s.coin} style={{ ...dress(look), '--size': `${size}px` } as React.CSSProperties} aria-hidden="true">
      <Icon strokeWidth={2.4} />
    </span>
  );
}
