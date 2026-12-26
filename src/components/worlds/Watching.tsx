'use client';

import React from 'react';
import type { LiveMiniGameState, Player } from '@/lib/types';
import { useCountdown } from '@/hooks/useCountdown';
import AvatarIllustration from '../AvatarIllustration';
import s from './worlds.module.css';

/** Close enough that a waiting room wants the number rather than the reassurance. */
const SHOW_COUNTDOWN_WITHIN_MS = 90_000;
/** Older than this and they have stalled, or are just thinking. */
const STALE_MS = 6000;

export interface WatchProps {
  activePlayer: Player;
  live: LiveMiniGameState | null;
  /** When the room gives up on this player and moves on, in epoch ms. */
  movingOnAt?: number | null;
  /** Fills the room's screen, rather than sitting in a page. */
  fill?: boolean;
}

/**
 * Who is playing, and whether they are still there.
 *
 * Silence is not a dropout: a player reading or thinking sends nothing. Only
 * the server knows that somebody has gone, so only that says so here.
 */
export default function Watching({ activePlayer, live, movingOnAt, doing }: WatchProps & { doing: string }) {
  const mine = !!live && live.playerId === activePlayer.id, quiet = !mine || Date.now() - (live?.at ?? 0) >= STALE_MS;
  const gone = activePlayer.connected === false, left = useCountdown(movingOnAt, SHOW_COUNTDOWN_WITHIN_MS);
  return (
    <>
      <div className={s.who}>
        <AvatarIllustration avatar={activePlayer.avatar} size="md" isSpeaking={mine && !gone} />
        <div>
          <b>{activePlayer.name}</b>
          <span className={s.label}>{gone ? 'Lost their signal for a moment' : doing}</span>
        </div>
      </div>
      {quiet && left !== null && <p className={s.warn}>No answer. Moving on in {left}s</p>}
    </>
  );
}
