'use client';

import React from 'react';
import { RoomState } from '@/lib/types';
import { MINIGAME_LABELS, getTeam } from '@/lib/gameRules';
import { CREW_LOOK } from './stage/crews';
import w from './stage/shows.module.css';
import { title, words } from './worlds/fonts';

interface BattleScoreboardProps {
  room: RoomState;
  /** One small line, for games that take the whole screen. */
  slim?: boolean;
}

/** The series so far, as a tug of war: the seam sits wherever the points have pulled it. */
export default function BattleScoreboard({ room, slim = false }: BattleScoreboardProps) {
  const scores = room.teamScores || { red: 0, blue: 0 };
  const series = room.teamBattleState;
  const red = getTeam('red');
  const blue = getTeam('blue');
  const count = series && `Game ${Math.min(series.currentGameIndex + 1, series.seriesLength)} of ${series.seriesLength}`;

  if (slim) {
    return (
      <p aria-label={`${red.name} ${scores.red}, ${blue.name} ${scores.blue}`} className={`${w.slim} ${words.className}`}>
        <i style={{ '--ink': CREW_LOOK.red.glow } as React.CSSProperties} />
        {scores.red}
        <span aria-hidden="true">:</span>
        {scores.blue}
        <i style={{ '--ink': CREW_LOOK.blue.ink } as React.CSSProperties} />
        {count && <small className="hidden lg:inline">{count}</small>}
      </p>
    );
  }

  const total = scores.red + scores.blue;
  // Held back from the ends, so the crew that is losing can still read its own name.
  const share = total > 0 ? Math.min(68, Math.max(32, (scores.red / total) * 100)) : 50;

  return (
    <div className={words.className}>
      <div className={w.tug} style={{ '--share': `${share}%` } as React.CSSProperties}>
        <i />
        <span>
          {red.name}
          <b className={title.className}>{scores.red}</b>
        </span>
        <span>
          {blue.name}
          <b className={title.className}>{scores.blue}</b>
        </span>
      </div>
      {count && (
        <p className={w.game}>
          {count}
          {/* Which game, not just which number: this is on screen during the game itself. */}
          {room.currentMiniGame && `, ${MINIGAME_LABELS[room.currentMiniGame]}`}
        </p>
      )}
    </div>
  );
}
