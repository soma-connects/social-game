'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Mic, X } from 'lucide-react';
import { speechEngine, type SpeechError } from '@/lib/speechService';
import s from './room/room.module.css';
import ui from './ui/ui.module.css';

/**
 * Somewhere to find out the microphone is broken that is not a scored round.
 *
 * Half this game is voice, and until now the first thing that told a player
 * their mic was blocked was a mini-game they had just scored zero in. The
 * server no longer charges a life for that (see forgiveMicFault), but not
 * being punished for a round you could not play is a poor substitute for
 * playing it — and the grace runs out after two.
 *
 * Deliberately behind a button rather than always running. The lobby is
 * already busy, and holding the microphone open while six people pick avatars
 * is both rude and pointless.
 */

/**
 * Peak level that counts as "that was a voice".
 *
 * The meter reports 0-100 from an average over the frequency bins. Room noise
 * and a muted-at-OS-level mic sit in the low single digits; anyone actually
 * speaking goes well past this. Set where it is so the check cannot be passed
 * by a fan or a hiss, which would be worse than no check at all.
 */
const HEARD_THRESHOLD = 25;

type Verdict = 'idle' | 'listening' | 'heard' | 'too-quiet' | 'error';

export default function MicCheck() {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState(0);
  const [peak, setPeak] = useState(0);
  const [error, setError] = useState<SpeechError | null>(null);
  const peakRef = useRef(0);

  const stop = useCallback(() => {
    // No keepStream: hand the device back, or the voice call starts the match
    // fighting this check for the same microphone.
    speechEngine.stopAudioAnalyser();
    peakRef.current = 0;
    setLevel(0);
    setPeak(0);
  }, []);

  useEffect(() => {
    if (!open) return;

    setError(null);
    peakRef.current = 0;
    setPeak(0);

    void speechEngine.startAudioAnalyser(
      (vol) => {
        setLevel(vol);
        // Peak is what gives an answer. A bar that moves tells a player their
        // mic is live only if they happen to be watching at the right moment;
        // the high-water mark is still there when they look up.
        if (vol > peakRef.current) {
          peakRef.current = vol;
          setPeak(vol);
        }
      },
      (err) => setError(err)
    );

    return stop;
  }, [open, stop]);

  const verdict: Verdict = error
    ? 'error'
    : !open
      ? 'idle'
      : peak >= HEARD_THRESHOLD
        ? 'heard'
        : peak > 0
          ? 'too-quiet'
          : 'listening';

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${ui.soft} ${ui.wide}`}>
        <Mic className="h-5 w-5" /> Check my mic
      </button>
    );
  }

  return (
    <div className={`${ui.kit} ${s.check}`} style={{ '--loud': level / 100 } as React.CSSProperties}>
      <header>
        Mic check
        <button type="button" onClick={() => setOpen(false)} aria-label="Close microphone check" className={ui.round}>
          <X className="h-5 w-5" />
        </button>
      </header>

      {verdict === 'error' ? (
        <p role="alert" className={ui.alert}>
          {/* Already written for a player rather than a developer — it names the
              padlock, the setting, or the browser to switch to. */}
          {error?.message}
        </p>
      ) : (
        <>
          <div
            className={s.hears}
            data-ok={verdict === 'heard'}
            role="meter"
            aria-valuenow={level}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Microphone input level"
          >
            {verdict === 'heard' ? <Check className="h-10 w-10" strokeWidth={3.2} /> : <Mic className="h-10 w-10" />}
          </div>
          <div aria-live="polite">
            <b>{verdict === 'heard' ? 'We can hear you' : verdict === 'too-quiet' ? 'You sound far away' : 'Say something'}</b>
            <p>
              {verdict === 'heard'
                ? 'Your mic is ready to play.'
                : verdict === 'too-quiet'
                  ? 'Move closer, or check that the mic is not muted.'
                  : 'Try “testing, testing”.'}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
