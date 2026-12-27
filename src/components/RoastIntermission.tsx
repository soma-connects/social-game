'use client';

// 25-Second Open-Mic Roast Intermission ("Roast Lounge").
//
// After every mini-game turn, the room enters this 25-second intermission phase.
// All players' microphones stay active so everyone can laugh, roast, tease, or
// hype up the performer's attempt over live audio. Spectators can blast party
// SFX from the interactive soundboard and send floating reaction badges.

import React, { useState, useEffect, useRef } from 'react';
import { Flame, Snowflake } from 'lucide-react';
import { Player, RoomState } from '@/lib/types';
import { audioSFX } from '@/lib/audioFeedback';
import { HEAT_TIERS, heatTier } from '@/lib/gameRules';
import { socialArt } from '@/lib/gameIcons';
import GameIcon from './GameIcon';
import { VoiceClip } from '@/hooks/useVoiceRecorder';
import VoiceReplay from './VoiceReplay';
import Stage, { stage, titleFont } from './stage/Stage';
import Face from './ui/Face';
import ui from './ui/ui.module.css';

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
  { id: 'horn', name: 'Danfo horn', icon: '🎺', ink: '#ffc53d', action: () => audioSFX.playStreetVendorBell() },
  { id: 'gen', name: 'Generator', icon: '🚜', ink: '#ff8f5c', action: () => audioSFX.playGeneratorRev() },
  { id: 'bell', name: 'Vendor bell', icon: '🔔', ink: '#4fd8a8', action: () => audioSFX.playStreetVendorBell() },
  { id: 'brass', name: 'Nollywood', icon: '🎭', ink: '#c08bff', action: () => audioSFX.playNollywoodBrass() },
  { id: 'choi', name: 'Choi!', icon: '✨', ink: '#5cc8ff', action: () => audioSFX.playChoiSuccess() },
  { id: 'whaala', name: 'Whaala!', icon: '🚨', ink: '#ff6b7f', action: () => audioSFX.playWhaalaFailure() },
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

  const streak = activePlayer.streak ?? 0;
  const tier = heatTier(streak);
  const points = turnResult?.pointsEarned ?? 0;

  return (
    <Stage game="roast">
      <div className={stage.middle}>
        <div className={stage.star} style={{ '--left': timeLeft / ROAST_SECONDS } as React.CSSProperties}>
          <Face avatar={activePlayer.avatar} size={146} />
          <em role="timer" aria-label={`${timeLeft} seconds left`} data-hurry={timeLeft <= 5}>
            {timeLeft}
          </em>
        </div>

        <div className="mt-4">
          <h2 className={`${stage.ask} ${titleFont.className}`}>{isPerformer ? 'Now they roast you' : `Roast ${activePlayer.name}`}</h2>
          <p className={`${stage.say} mt-2`}>Every mic is open. Laugh, tease, hit the buttons.</p>
        </div>

        {turnResult && (
          <div className={stage.numbers}>
            <p>
              <b className={titleFont.className}>+{points}</b>
              <small>{room.roomType === 'team_battle' ? 'for the crew' : 'coins'}</small>
            </p>
            {room.roomType !== 'team_battle' && (
              <p>
                <b className={titleFont.className}>{turnResult.steps}</b>
                <small>{turnResult.steps === 1 ? 'space to move' : 'spaces to move'}</small>
              </p>
            )}
          </div>
        )}

        {/* Where the streak stands after that round. This is the beat where
            momentum is won or lost, so it gets its own line. Only worth calling
            out a break where there was something to break. */}
        {tier.multiplier > 1 ? (
          <p className={stage.streak} style={{ '--ink': tier.color } as React.CSSProperties}>
            <Flame className="h-5 w-5 fill-current" /> {tier.label}: {streak} in a row, coins x{tier.multiplier}
          </p>
        ) : streak === 0 && (activePlayer.bestStreak ?? 0) >= 2 ? (
          <p className={stage.streak} style={{ '--ink': '#8fd8ff' } as React.CSSProperties}>
            <Snowflake className="h-5 w-5" /> The streak is over
          </p>
        ) : null}

        {/* The mic never opening is worth saying: it explains a round of nothing. */}
        {turnResult?.micFaultForgiven && (
          <p className={ui.alert}>
            The mic did not open.{' '}
            {isPerformer
              ? 'Allow it from the padlock in the address bar, and the next round counts as normal.'
              : `${activePlayer.name} never got a turn, so this round does not count against them.`}
          </p>
        )}
      </div>

      <div className={stage.bottom}>
        {/* The replay: the joke lands on the second listen. */}
        <VoiceReplay
          clip={replayClip}
          performerName={activePlayer.name}
          emptyHint={isPerformer ? 'Your turn was not recorded. Check that your mic is on.' : `Join the call to catch ${activePlayer.name}'s next one.`}
        />

        <div className={`${stage.pads} my-3`} role="group" aria-label="Soundboard">
          {SOUNDBOARD.map((item) => (
            <button key={item.id} type="button" onClick={item.action}>
              <span style={{ '--ink': item.ink } as React.CSSProperties}>
                <GameIcon src={socialArt(item.id)} emoji={item.icon} className="text-3xl" eager />
              </span>
              <b>{item.name}</b>
            </button>
          ))}
        </div>

        {/* The performer's call, so only they see it. Team Battle has no shop
            and no board; the next thing is the next performer. */}
        {isPerformer ? (
          <button type="button" onClick={onFinishRoast} className={`${ui.go} ${titleFont.className}`}>
            {room.roomType === 'team_battle' ? 'Next player' : 'Go to the shop'}
          </button>
        ) : (
          <p className={stage.hint}>Next up when the clock runs out.</p>
        )}
      </div>
    </Stage>
  );
}
