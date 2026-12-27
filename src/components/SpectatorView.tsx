'use client';

// What everyone else sees while one player is on the mic.
//
// Replaces a static "waiting…" panel. The room is the audience — if they cannot
// see what the performer was asked to do, they cannot laugh at how it went, and
// the reaction buttons become meaningless clicks.
//
// Everything here is pushed through room state: slow, about one update every
// 1.5 seconds, but it reaches everybody — no microphone, no peer connection,
// still negotiating, watching from outside the call. Pitch Bird, which also
// sends about 20 frames a second over the voice connection, has a view of its
// own (worlds/bird/BirdWatch).

import React from 'react';
import { LiveMiniGameState, Player } from '@/lib/types';
import type { BriefingId } from '@/lib/miniGameBriefings';
import { BRIEFING_LABELS } from './MiniGameBriefing';
import { plain } from './room/plain';
import Stage, { Hud, stage, titleFont } from './stage/Stage';
import { Waiting } from './stage/parts';
import ui from './ui/ui.module.css';
import { useCountdown } from '@/hooks/useCountdown';

interface SpectatorViewProps {
  activePlayer: Player;
  live: LiveMiniGameState | null;
  /** Fallback label when nothing has been reported yet. */
  label: string;
  /** Whose scenery to put up until they report in. */
  game?: BriefingId;
  /**
   * Epoch ms at which the room gives up on this performer and moves on.
   *
   * Spectators used to be told only that the signal had been lost, with no way
   * to tell a player thinking hard from a player who had gone for good — so the
   * honest read was always "this room is broken". The server does move on now;
   * this lets the room see it coming instead of guessing.
   */
  movingOnAt?: number | null;
}

/** Close enough that a waiting room wants the number rather than the reassurance. */
const SHOW_COUNTDOWN_WITHIN_MS = 90_000;

/** Older than this and the performer has probably stalled or dropped. */
const STALE_MS = 6000;

export default function SpectatorView({ activePlayer, live, label, game: on, movingOnAt }: SpectatorViewProps) {
  const mine = !!live && live.playerId === activePlayer.id;
  const quiet = !mine || Date.now() - (live?.at ?? 0) >= STALE_MS;
  /**
   * Silence is not a dropout.
   *
   * The performer's browser only reports when something a spectator can see
   * has changed (see pushLiveState), so a player reading the prompt, waiting to
   * tap START or looking at their result sends nothing at all — and treating
   * six quiet seconds as a lost connection told the room "lost their signal"
   * about somebody who was simply thinking. Presence is the server's job: it
   * marks a player disconnected when their heartbeat stops, and that is the
   * only thing that means they have gone.
   */
  const dropped = activePlayer.connected === false;
  const fresh = mine && !dropped;
  const game = live?.game;

  // Only once the performer has actually gone quiet: a countdown running under
  // somebody who is mid-attempt would read as a threat rather than an update.
  const secondsLeft = useCountdown(movingOnAt, SHOW_COUNTDOWN_WITHIN_MS);
  const showCountdown = quiet && secondsLeft !== null;

  const progress = fresh && typeof live?.progress === 'number' ? Math.max(0, Math.min(1, live.progress)) : null;

  return (
    <Stage game={game ?? on ?? 'voice_arena'}>
      <Hud player={activePlayer} sub={game ?? on ? BRIEFING_LABELS[(game ?? on)!] : 'Live'} talking={fresh}>
        {typeof live?.score === 'number' && fresh && (
          <span className={stage.clock} aria-label={`${live.score} points`}>
            {live.score} <small>pts</small>
          </span>
        )}
      </Hud>

      <div className={stage.middle}>
        {/* The prompt they are facing */}
        {fresh && live?.prompt ? (
          <>
            <p className={stage.hint}>They have to do this</p>
            <h2 className={`${stage.ask} ${titleFont.className}`} data-long={live.prompt.length > 26} style={{ color: 'var(--glow)' }}>
              {live.prompt}
            </h2>
            {live.detail && <p className={stage.say}>{calm(live.detail)}</p>}
            {live.status && (
              <p className={stage.streak} style={{ '--ink': live.good === false ? '#ff9d92' : live.good ? '#2ee59d' : '#fff' } as React.CSSProperties} aria-live="polite">
                {calm(live.status)}
              </p>
            )}
          </>
        ) : (
          <Waiting player={activePlayer} talking={!dropped}>
            {activePlayer.name} {plain(label)}
          </Waiting>
        )}
        {(showCountdown || (dropped && !fresh)) && (
          <p className={ui.alert}>{showCountdown ? `No answer. Moving on in ${secondsLeft}s` : 'Their connection dropped for a moment'}</p>
        )}
      </div>

      <div className={stage.bottom}>
        {/* How far through the attempt they are */}
        {progress !== null && (
          <div className={stage.track} role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="How far through they are">
            <i style={{ width: `${progress * 100}%` }} />
          </div>
        )}
        <p data-players-only className={stage.hint}>
          Listen in on the call while they go.
        </p>
      </div>
    </Stage>
  );
}

/** Shouting reads worse the bigger it is. */
const calm = (text: string) => {
  const t = plain(text);
  return t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t[0].toUpperCase() + t.slice(1);
};
