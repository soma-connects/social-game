'use client';

import React from 'react';
import { Flame, Zap } from 'lucide-react';
import { heatTier, isHot } from '@/lib/gameRules';
import s from './room/room.module.css';

/**
 * The streak flame.
 *
 * A streak is only worth building if the room can see it — both so the player
 * on one knows what they are protecting, and so everybody else knows who to
 * root against. Renders nothing below the first paying tier, which keeps the
 * roster quiet in the opening rounds rather than showing five grey zeroes.
 */
export default function HeatBadge({
  streak,
  size = 'sm',
}: {
  streak: number | undefined;
  size?: 'sm' | 'md';
}) {
  const value = streak ?? 0;
  if (!isHot(value)) return null;

  const tier = heatTier(value);
  const words = `${tier.label}: ${value} strong rounds in a row, coins x${tier.multiplier}`;
  const Icon = value >= 5 ? Zap : Flame;

  return (
    <span title={words} aria-label={words} className={s.heat} style={{ '--ink': tier.color } as React.CSSProperties}>
      <Icon fill="currentColor" /> {value}
      {size === 'md' && ` ${tier.label}`}
    </span>
  );
}
