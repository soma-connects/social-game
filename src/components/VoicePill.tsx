'use client';

import React, { useState } from 'react';
import { Loader2, Mic, MicOff, PhoneCall, Volume2 } from 'lucide-react';
import { Player } from '@/lib/types';
import { voiceChat } from '@/lib/voiceChat';
import { joinVoiceCall, toggleVoiceMute, useVoiceState } from '@/lib/voiceCallActions';
import s from './room/room.module.css';
import { words } from './worlds/fonts';

interface VoicePillProps {
  roomId: string;
  players: Player[];
  myPlayer: Player;
  micLive: boolean;
  isStranger: boolean;
  onMicOptIn?: (optIn: boolean) => void;
  /** Just an icon once on the call. Joining keeps its words, or nobody would. */
  iconWhenLive?: boolean;
}

/**
 * The voice call in one small button, for screens with no room for the bar.
 *
 * On a phone the board fills the screen and the call bar is hidden, so anyone
 * not already on the call could not get on it until the next mini-game. Off
 * the call this is a JOIN CALL button; on it, a mute switch.
 *
 * Only ever an extra control: the full VoiceCallBar stays mounted underneath,
 * because unmounting it is what hangs up.
 */
export default function VoicePill({ roomId, players, myPlayer, micLive, isStranger, onMicOptIn, iconWhenLive = false }: VoicePillProps) {
  const state = useVoiceState();
  const [joining, setJoining] = useState(false);
  const alone = players.length < 2;

  const base = `${s.pill} ${words.className}`;

  if (state.status === 'connecting' || joining) {
    return (
      <span className={base}>
        <Loader2 className="animate-spin" /> Connecting
      </span>
    );
  }

  if (state.status !== 'live') {
    return (
      <button
        type="button"
        disabled={alone}
        onClick={async () => {
          setJoining(true);
          try {
            await joinVoiceCall(roomId, myPlayer.id, players.map((p) => p.id), micLive);
          } finally {
            setJoining(false);
          }
        }}
        title={alone ? 'Opens once someone else is in the room' : 'Talk and hear everyone'}
        data-tone="join"
        className={base}
      >
        <PhoneCall />
        {state.status === 'error' ? 'Try again' : 'Join call'}
      </button>
    );
  }

  // On the call, but the browser will not play it without a tap. The full bar
  // says so; where this stands in for the bar, silence would go unexplained.
  if (state.audioBlocked) {
    return (
      <button
        type="button"
        onClick={() => voiceChat.resumeAudio()}
        data-tone="tap"
        className={base}
      >
        <Volume2 /> Tap to hear
      </button>
    );
  }

  if (iconWhenLive) {
    // A phone, not a mic: Voice Chess has a mic of its own right below.
    return (
      <button
        type="button"
        onClick={() => toggleVoiceMute({ isStranger, micLive, onMicOptIn })}
        aria-label={state.muted ? 'On the call, muted. Tap to unmute' : 'On the call. Tap to mute'}
        data-tone={state.muted ? 'muted' : 'live'}
        data-round="true"
        className={base}
      >
        {state.muted ? <MicOff /> : <PhoneCall />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => toggleVoiceMute({ isStranger, micLive, onMicOptIn })}
      aria-label={state.muted ? 'Unmute your mic on the call' : 'Mute your mic on the call'}
      data-tone={state.muted ? 'muted' : 'live'}
      className={base}
    >
      {state.muted ? <MicOff /> : <Mic />}
      {state.muted ? 'Muted' : 'On call'}
    </button>
  );
}
