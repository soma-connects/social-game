'use client';

import { useEffect, useRef, useState } from 'react';
import { speechEngine, SpeechError } from '@/lib/speechService';

/**
 * How long an unchanged guess stands before it counts as finished.
 *
 * With music or friends talking the recogniser may never report a pause, and a
 * command that is only acted on "once the room goes quiet" feels broken.
 */
const SETTLE_MS = 1200;
const MUTE_CHECK_MS = 1000;

interface UtteranceListenerOptions {
  roomId: string;
  active: boolean;
  keyterms: string[];
  /** `settled` is false while the words may still change. */
  onUtterance: (text: string, settled: boolean) => void;
  /** Listening ended without being asked to: an error, a mute, or giving up. */
  onStopped: (error: SpeechError | null) => void;
}

/** Listens for short spoken commands for as long as `active` is true. */
export function useUtteranceListener({ roomId, active, keyterms, onUtterance, onStopped }: UtteranceListenerOptions) {
  const [connected, setConnected] = useState(false);
  const callbacks = useRef({ onUtterance, onStopped });
  callbacks.current = { onUtterance, onStopped };
  const termsKey = keyterms.join('|');
  const terms = useRef(keyterms);
  terms.current = keyterms;

  useEffect(() => {
    if (!active) return;
    let done = false;
    let settle: ReturnType<typeof setTimeout> | null = null;
    /** Already acted on by the settle timer, so the late final is a repeat. */
    let acted = '';

    const clearSettle = () => {
      if (settle) clearTimeout(settle);
      settle = null;
    };
    const stopped = (error: SpeechError | null) => {
      if (done) return;
      done = true;
      clearSettle();
      setConnected(false);
      callbacks.current.onStopped(error);
    };

    const session = speechEngine.listen({
      roomId,
      mode: 'command',
      targetWord: '',
      // As the other voice games do: Android often has no en-NG model at all.
      language: 'en-US',
      keyterms: terms.current,
      onEngine: () => {
        if (!done) setConnected(true);
      },
      onResult: ({ utterance, isFinal }) => {
        if (done || !utterance) return;
        clearSettle();
        if (isFinal) {
          if (utterance !== acted) callbacks.current.onUtterance(utterance, true);
          acted = '';
          return;
        }
        if (utterance === acted) return;
        callbacks.current.onUtterance(utterance, false);
        settle = setTimeout(() => {
          acted = utterance;
          if (!done) callbacks.current.onUtterance(utterance, true);
        }, SETTLE_MS);
      },
      onError: stopped,
      onEnd: () => stopped(null),
    });

    // Muting from the call bar kills recognition without telling anybody.
    const muteCheck = setInterval(() => {
      if (speechEngine.getIsMicMuted()) stopped(null);
    }, MUTE_CHECK_MS);

    return () => {
      done = true;
      clearSettle();
      clearInterval(muteCheck);
      session.stop();
      setConnected(false);
    };
  }, [active, roomId, termsKey]);

  return { connected };
}
