'use client';

// What everyone else sees while one player is on the mic.
//
// Replaces a static "waiting…" panel. The room is the audience — if they cannot
// see what the performer was asked to do, they cannot laugh at how it went, and
// the reaction buttons become meaningless clicks.
//
// Two layers, because they fail in different ways.
//
// The summary below is pushed through room state: slow, about one update every
// 1.5 seconds, but it reaches everybody — no microphone, no peer connection,
// still negotiating, watching from outside the call.
//
// LiveMirror on top of it is peer to peer over the voice connection's data
// channel, roughly 20fps. That is what makes an attempt watchable rather than
// readable: at one frame a second you are reading a number, at twenty you are
// watching somebody nearly hit a wall. It renders nothing when no frames are
// arriving, and the summary underneath carries the panel on its own.

import React from 'react';
import { Mic, Radio, AlertTriangle } from 'lucide-react';
import { LiveMiniGameState, Player } from '@/lib/types';
import { MINIGAME_ICONS, MINIGAME_LABELS } from '@/lib/gameRules';
import AvatarIllustration from './AvatarIllustration';
import { useCountdown } from '@/hooks/useCountdown';
import LiveMirror from './LiveMirror';

interface SpectatorViewProps {
  activePlayer: Player;
  live: LiveMiniGameState | null;
  /** Fallback label when nothing has been reported yet. */
  label: string;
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

export default function SpectatorView({ activePlayer, live, label, movingOnAt }: SpectatorViewProps) {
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

  return (
    <div className="glass-card rounded-3xl p-5 sm:p-6 border border-partyCyan/40 bg-slate-900/70 space-y-4">
      {/* Who is on */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <AvatarIllustration avatar={activePlayer.avatar} size="md" isSpeaking={fresh} />
          <div className="min-w-0">
            <span className="text-[10px] text-partyCyan font-black uppercase tracking-wider flex items-center gap-1.5">
              <Radio className="w-3 h-3 animate-pulse" /> WATCHING LIVE
            </span>
            <h3 className="font-extrabold text-lg text-white truncate">{activePlayer.name}</h3>
            {game && (
              <p className="text-[11px] text-gray-400">
                {MINIGAME_ICONS[game]} {MINIGAME_LABELS[game]}
              </p>
            )}
          </div>
        </div>

        {typeof live?.score === 'number' && fresh && (
          <div className="text-right shrink-0">
            <p className="text-[10px] font-black text-gray-400 uppercase">Score</p>
            <p className="text-2xl font-black text-partyYellow">{live.score}</p>
          </div>
        )}
      </div>

      {/* The attempt itself, when frames are reaching us. */}
      <LiveMirror playerId={activePlayer.id} />

      {/* The prompt they are facing */}
      {fresh && live?.prompt ? (
        <div
          className={`rounded-2xl border-2 p-5 text-center transition-colors ${
            live.good === false
              ? 'bg-red-500/15 border-red-500/50'
              : live.good
              ? 'bg-emerald-500/15 border-emerald-400/50'
              : 'bg-partyDark/80 border-partyYellow/40'
          }`}
        >
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
            They have to
          </p>
          <p className="text-3xl sm:text-4xl font-black text-partyYellow drop-shadow break-words">
            {live.prompt}
          </p>
          {live.detail && <p className="text-xs text-partyCyan font-mono mt-1">{live.detail}</p>}
          {live.status && (
            <p
              className={`text-sm font-extrabold mt-2 ${
                live.good === false ? 'text-red-300' : live.good ? 'text-emerald-300' : 'text-white'
              }`}
            >
              {live.status}
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center space-y-2">
          <Mic className="w-8 h-8 text-gray-500 mx-auto animate-pulse" />
          <p className="text-sm font-bold text-gray-300">{label}</p>
          {dropped && !showCountdown && (
            <p className="text-[11px] text-amber-300 flex items-center justify-center gap-1.5">
              <AlertTriangle className="w-3 h-3" /> Lost their signal for a moment…
            </p>
          )}
        </div>
      )}

      {showCountdown && (
        <p className="text-[11px] text-amber-300 flex items-center justify-center gap-1.5 font-bold">
          <AlertTriangle className="w-3 h-3" />
          No answer — moving on in {secondsLeft}s
        </p>
      )}

      {/* How far through the attempt they are */}
      {fresh && typeof live?.progress === 'number' && (
        <div className="h-2 rounded-full bg-partyDark overflow-hidden border border-white/10">
          <div
            className="h-full bg-gradient-to-r from-emerald-400 via-partyYellow to-terracotta transition-all duration-500"
            style={{ width: `${Math.round(Math.max(0, Math.min(1, live.progress)) * 100)}%` }}
          />
        </div>
      )}

      <p data-players-only className="text-[10px] text-gray-500 text-center">
        Listen in on the group call while they go
      </p>
    </div>
  );
}
