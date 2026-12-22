'use client';

// 25-Second Open-Mic Roast Intermission ("Roast Lounge").
//
// After every mini-game turn, the room enters this 25-second intermission phase.
// All players' microphones stay active so everyone can laugh, roast, tease, or
// hype up the performer's attempt over live audio. Spectators can blast party
// SFX from the interactive soundboard and send floating reaction badges.

import React, { useState, useEffect, useRef } from 'react';
import {
  Clock,
  Flame,
  Laugh,
  Sparkles,
  Theater,
  Volume2,
  Trophy,
  ArrowRight,
  Sparkle,
  Zap,
  Mic,
} from 'lucide-react';
import { Player, RoomState } from '@/lib/types';
import { audioSFX } from '@/lib/audioFeedback';
import { HEAT_TIERS, MINIGAME_FAIL_THRESHOLD, STARTING_LIVES, heatTier } from '@/lib/gameRules';
import { socialArt } from '@/lib/gameIcons';
import GameIcon from './GameIcon';
import { VoiceClip } from '@/hooks/useVoiceRecorder';
import AvatarIllustration from './AvatarIllustration';
import VoiceReplay from './VoiceReplay';

interface RoastIntermissionProps {
  room: RoomState;
  activePlayer: Player;
  myPlayer: Player;
  /** The attempt this client just captured, for the room to hear again. */
  replayClip: VoiceClip | null;
  onFinishRoast: () => void;
}

/** Long enough to actually replay the clip and then react to it. */
const ROAST_SECONDS = 25;

const SOUNDBOARD = [
  { id: 'horn', name: 'Danfo Horn', icon: '🎺', action: () => audioSFX.playStreetVendorBell() },
  { id: 'gen', name: 'Generator Rev', icon: '🚜', action: () => audioSFX.playGeneratorRev() },
  { id: 'bell', name: 'Vendor Bell', icon: '🔔', action: () => audioSFX.playStreetVendorBell() },
  { id: 'brass', name: 'Nollywood Brass', icon: '🎭', action: () => audioSFX.playNollywoodBrass() },
  { id: 'choi', name: 'Choi Chime', icon: '✨', action: () => audioSFX.playChoiSuccess() },
  { id: 'whaala', name: 'Whaala Buzzer', icon: '🚨', action: () => audioSFX.playWhaalaFailure() },
];

export default function RoastIntermission({
  room,
  activePlayer,
  myPlayer,
  replayClip,
  onFinishRoast,
}: RoastIntermissionProps) {
  const [timeLeft, setTimeLeft] = useState<number>(ROAST_SECONDS);

  const isPerformer = activePlayer.id === myPlayer.id;
  const isHost = myPlayer.isHost;
  const turnResult = room.turnResult;

  // Keep the callback in a ref so the countdown effect has no changing
  // dependency — otherwise a re-render mid-roast restarts the countdown.
  const finishRef = useRef(onFinishRoast);
  finishRef.current = onFinishRoast;

  // Countdown. Runs once per performer, not once per render.
  //
  // Everyone runs the same clock so the room sees the same numbers, but only
  // the performer's client sends the "roast over" request — the server accepts
  // a turn ending from the active player alone, so the other five would be
  // rejected and each would surface an error.
  useEffect(() => {
    setTimeLeft(ROAST_SECONDS);
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          if (isPerformer) finishRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [activePlayer.id, isPerformer]);

  // Punctuate the streak, once per performer.
  //
  // Plays for the whole room rather than only the performer: a streak is
  // something the others are watching build, and the moment it breaks is worth
  // more with everybody hearing it at once. Keyed on the performer so a
  // re-render, or a snapshot arriving on the poll, cannot retrigger it.
  const streakSoundKey = useRef<string | null>(null);
  useEffect(() => {
    const streak = activePlayer.streak ?? 0;
    const key = `${activePlayer.id}:${streak}`;
    if (streakSoundKey.current === key) return;
    streakSoundKey.current = key;

    const tier = heatTier(streak);
    if (tier.multiplier > 1) {
      // 1-based index over the paying tiers, so each one sounds a step bigger.
      audioSFX.playStreakUp(HEAT_TIERS.filter((t) => t.multiplier > 1).indexOf(tier) + 1);
    } else if (streak === 0 && (activePlayer.bestStreak ?? 0) >= 2) {
      audioSFX.playStreakLost();
    }
  }, [activePlayer.id, activePlayer.streak, activePlayer.bestStreak]);

  const triggerSound = (action: () => void) => {
    action();
  };

  const timerPct = Math.round((timeLeft / ROAST_SECONDS) * 100);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6 relative overflow-hidden">
      {/* Top Banner & Timer */}
      <div className="glass-card rounded-3xl p-6 border border-partyYellow/50 text-center relative overflow-hidden backdrop-blur-xl bg-slate-900/85 space-y-5 shadow-2xl">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-left">
            <AvatarIllustration avatar={activePlayer.avatar} size="lg" isSpeaking />
            <div>
              <span className="flex items-center gap-1.5 text-[10px] font-black text-partyYellow uppercase tracking-widest animate-pulse">
                <Mic className="w-3 h-3" /> OPEN MIC ROAST LOUNGE
              </span>
              <h3 className="font-extrabold text-2xl text-white">{activePlayer.name}&apos;s Turn Recap</h3>
              <p className="text-xs text-partyCyan font-bold">
                {turnResult
                  ? room.roomType === 'team_battle'
                    ? `${turnResult.pointsEarned} coins for the crew`
                    : `${turnResult.pointsEarned} coins banked • ${turnResult.steps} steps earned`
                  : 'Voice round complete'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="px-5 py-2.5 rounded-2xl bg-partyDark border border-partyYellow/50 font-mono font-black text-2xl text-partyYellow flex items-center gap-2 glow-yellow animate-pulse">
              <Clock className="w-6 h-6 text-partyYellow" />
              <span>00:{String(timeLeft).padStart(2, '0')}</span>
            </div>
          </div>
        </div>

        {/* The replay — the reason the roast is funny. Sits above everything
            else so the room hears the attempt before reacting to it. */}
        <VoiceReplay
          clip={replayClip}
          performerName={activePlayer.name}
          emptyHint={
            isPerformer
              ? 'Your attempt was not captured — check the mic is on.'
              : `Join the voice call to capture ${activePlayer.name}'s attempts.`
          }
        />

        {/* Progress timer bar */}
        <div className="w-full bg-partyDark h-3 rounded-full overflow-hidden border border-white/10 p-0.5">
          <div
            className="h-full bg-gradient-to-r from-emerald-400 via-partyYellow to-terracotta rounded-full transition-all duration-1000"
            style={{ width: `${timerPct}%` }}
          />
        </div>

        <p className="inline-flex items-center gap-1.5 text-xs text-gray-300 font-bold bg-white/5 py-2 px-4 rounded-xl border border-white/10">
          <Mic className="w-3.5 h-3.5 shrink-0" /> Live mics stay open! Laugh at each other&apos;s flaws, tease the accent, and blast the soundboard!
        </p>

        {/* Where the streak stands after that round.
            This is the beat where momentum is won or lost, so it gets its own
            line rather than being buried in the event feed the room is not
            reading mid-roast. */}
        {(() => {
          const streak = activePlayer.streak ?? 0;
          if (streak >= 2) {
            const tier = heatTier(streak);
            return (
              <div
                className="rounded-2xl px-4 py-2.5 border-2 font-black text-sm inline-flex items-center gap-2 animate-pulse"
                style={{ color: tier.color, borderColor: tier.color, backgroundColor: `${tier.color}1A` }}
              >
                {tier.icon} {tier.label.toUpperCase()} — {streak} IN A ROW · x{tier.multiplier} COINS
              </div>
            );
          }
          // Only worth calling out a break where there was something to break.
          if (streak === 0 && (activePlayer.bestStreak ?? 0) >= 2) {
            return (
              <div className="rounded-2xl px-4 py-2.5 border-2 border-sky-400/60 bg-sky-500/10 text-sky-300 font-black text-sm inline-flex items-center gap-2">
                💧 STREAK BROKEN — back to zero
              </div>
            );
          }
          return null;
        })()}

        {/* Turn Performance & Badges Card */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2">
          <div className="glass-pill rounded-2xl p-4 border border-partyYellow/30 space-y-1">
            <span className="text-[10px] font-black text-partyYellow uppercase">Coins banked</span>
            <p className="text-2xl font-black text-white">{turnResult?.pointsEarned ?? 0} COINS</p>
            <p className="text-[11px] text-gray-400">Earned from mini-game performance</p>
          </div>

          <div className="glass-pill rounded-2xl p-4 border border-purple-400/30 space-y-1">
            <span className="text-[10px] font-black text-purple-300 uppercase">Voice Badge</span>
            <div className="flex items-center gap-1.5 pt-0.5">
              <Trophy className="w-4 h-4 text-partyYellow shrink-0" />
              <p className="text-xs font-black text-white truncate">
                {activePlayer.badges?.[activePlayer.badges.length - 1] ?? 'Nollywood Vibe'}
              </p>
            </div>
            <p className="text-[11px] text-gray-400">Level {activePlayer.level ?? 1} Performer</p>
          </div>
        </div>

        {/* The mic never opening is worth saying: it explains a round of nothing. */}
        {turnResult?.micFaultForgiven && (
          <div className="rounded-2xl border border-partyCyan/40 bg-partyCyan/10 p-4 text-left">
            <p className="flex items-center gap-2 text-sm font-black text-partyCyan">
              <Mic className="w-4 h-4 shrink-0" /> MIC DIDN&apos;T OPEN
            </p>
            <p className="text-[11px] text-partyCyan/70 mt-0.5">
              {isPerformer
                ? 'Allow the microphone from the padlock in the address bar, then the next round counts normally.'
                : `${activePlayer.name} never got a turn — that round says nothing about how they play.`}
            </p>
          </div>
        )}

        {/* Interactive Soundboard Pad */}
        <div className="space-y-2 pt-2 text-left">
          <span className="flex items-center gap-1.5 text-[10px] font-black text-gray-400 uppercase tracking-wider">
            <Volume2 className="w-3 h-3" /> LIVE PARTY SOUNDBOARD (TAP TO BLAST OVER MIC):
          </span>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {SOUNDBOARD.map((item) => (
              <button
                key={item.id}
                onClick={() => triggerSound(item.action)}
                className="glass-pill hover:bg-white/20 active:scale-95 text-white font-extrabold text-xs py-3 px-2 rounded-xl border border-white/20 flex flex-col items-center justify-center gap-1 transition-all shadow-md"
              >
                <GameIcon src={socialArt(item.id)} emoji={item.icon} className="w-7 h-7 text-xl mx-auto" />
                <span className="text-[10px] truncate w-full text-center">{item.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Proceed / Skip Control — the performer's call, so only they see it. */}
        <div className="pt-3">
          {isPerformer ? (
            <button
              onClick={onFinishRoast}
              className="w-full bg-gradient-to-r from-emerald-500 via-partyYellow to-emerald-400 text-partyDark font-black text-base py-4 rounded-2xl flex items-center justify-center gap-2 transition-all transform hover:scale-[1.02] shadow-2xl glow-emerald"
            >
              {/* Team Battle has no shop and no board; the next thing is the
                  next performer. */}
              <span>
                {(() => {
                  // Says where the tap actually goes: usually the next
                  // player's mini-game, and the shop only after the last.
                  if (room.roomType === 'team_battle') return 'CONTINUE';
                  const done = new Set((room.roundResults ?? []).map((r) => r.playerId));
                  const waiting = room.players.some(
                    (p) => p.connected !== false && !p.latecomer && !done.has(p.id)
                  );
                  return waiting ? 'NEXT PLAYER' : 'ON TO THE POWER-UP SHOP';
                })()}
              </span>
              <ArrowRight className="w-5 h-5" />
            </button>
          ) : (
            <p className="text-center text-xs font-bold text-gray-400 py-4">
              {activePlayer.name} moves the room on when the clock runs out.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
