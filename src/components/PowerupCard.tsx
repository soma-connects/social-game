'use client';

import React from 'react';
import { PowerupItem } from '@/lib/types';
import { powerupArt } from '@/lib/gameIcons';
import GameIcon from './GameIcon';
import s from './room/room.module.css';

interface PowerupCardProps {
  powerup: PowerupItem;
  /** What a tap does, for somebody holding one for the first time. */
  hint?: string;
  onUse?: () => void;
  disabled?: boolean;
}

/** Something from the shop that this player is holding. */
export default function PowerupCard({ powerup, hint, onUse, disabled = false }: PowerupCardProps) {
  return (
    <button type="button" onClick={onUse} disabled={disabled || powerup.count === 0} className={s.item}>
      <span data-art>
        <GameIcon src={powerupArt(powerup.id)} emoji={powerup.icon} className="h-full w-full" />
      </span>
      <span>
        <b>{powerup.name}</b>
        <small>{hint ?? powerup.description}</small>
      </span>
      <em aria-label={`You have ${powerup.count}`}>{powerup.count}</em>
    </button>
  );
}
