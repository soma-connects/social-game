'use client';

// Plays back the attempt the room just heard.
//
// This is the payoff of the Roast Lounge: the joke lands on the second listen,
// when everyone knows what is coming. Without it the funniest moment of the
// night exists for eight seconds and is gone.

import React, { useEffect, useRef, useState } from 'react';
import { MicOff, Pause, Play } from 'lucide-react';
import { VoiceClip } from '@/hooks/useVoiceRecorder';
import { stage } from './stage/Stage';

/** The shape of somebody talking, not of this recording: reading that would mean decoding it. */
const BARS = Array.from({ length: 34 }, (_, i) => 0.18 + Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.31)) * 0.82);

interface VoiceReplayProps {
  clip: VoiceClip | null;
  performerName: string;
  /** Shown instead of the player when there is nothing to replay. */
  emptyHint?: string;
}

export default function VoiceReplay({ clip, performerName, emptyHint }: VoiceReplayProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [plays, setPlays] = useState(0);

  // A new clip means a new turn — drop the old playback state.
  useEffect(() => {
    setPlaying(false);
    setProgress(0);
    setPlays(0);
  }, [clip?.url]);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      return;
    }
    el.currentTime = 0;
    void el.play().catch(() => setPlaying(false));
  };

  if (!clip) {
    return (
      <p className={stage.hint}>
        <MicOff className="mr-1.5 inline h-4 w-4 align-[-3px]" />
        {emptyHint ?? 'No replay this round.'}
      </p>
    );
  }

  const seconds = Math.max(1, Math.round(clip.durationMs / 1000));

  return (
    <div className={stage.replay}>
      <audio
        ref={audioRef}
        src={clip.url}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setPlays((n) => n + 1);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration && Number.isFinite(el.duration)) {
            setProgress((el.currentTime / el.duration) * 100);
          }
        }}
      />
      <button type="button" onClick={toggle} aria-label={playing ? 'Pause replay' : 'Play replay'}>
        {playing ? <Pause className="h-7 w-7 fill-current" /> : <Play className="ml-1 h-7 w-7 fill-current" />}
      </button>
      <div>
        <div className={stage.bars} aria-hidden="true">
          {BARS.map((h, i) => (
            <i key={i} data-on={progress > 0 && (i / BARS.length) * 100 <= progress} style={{ '--h': h } as React.CSSProperties} />
          ))}
        </div>
        <small>
          {plays > 0 ? `Played ${plays} ${plays === 1 ? 'time' : 'times'}` : `Hear ${performerName} again, ${seconds}s`}
        </small>
      </div>
    </div>
  );
}
