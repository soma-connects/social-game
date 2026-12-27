'use client';

import React, { useEffect, useState } from 'react';
import { speechEngine } from '@/lib/speechService';
import { isMobileAudioPlatform, micStream } from '@/lib/micStream';
import s from './room/room.module.css';
import { words } from './worlds/fonts';

interface MicContentionNoticeProps {
  /** Whether a listenForSpeech session is currently meant to be running. */
  active: boolean;
  /**
   * Restarts the caller's own listening session.
   *
   * Claiming priority only takes effect for a session started after it, so the
   * caller has to redo its own `listenForSpeech` call — this component cannot
   * do that itself, every caller's options (targetWord, onResult) differ.
   */
  onClaimPriority: () => void;
}

/** How long a session may sit at zero results before this is shown. */
const STALL_MS = 6000;
const POLL_MS = 1500;

/**
 * Surfaces the one Android failure mode nine different voice mini-games share:
 * a live group call and the speech recogniser cannot use the microphone at
 * once, and the call wins by default (see micStream.ts). Only Asteroid Defense
 * had this affordance — every other voice-driven game just went silent on
 * Android with a call up, which is indistinguishable from "broken" to whoever
 * is holding the phone. One component, so the fix cannot drift out of sync
 * across the nine places it is needed again.
 */
export default function MicContentionNotice({ active, onClaimPriority }: MicContentionNoticeProps) {
  const [stalled, setStalled] = useState(false);

  useEffect(() => {
    if (!active) {
      setStalled(false);
      return;
    }
    const timer = setInterval(() => {
      const d = speechEngine.getDiagnostics();
      const silentFor = d.startedAt ? Date.now() - d.startedAt : 0;
      setStalled(
        // Streaming engines share the call's mic, so there is no contention to report.
        d.engine === 'browser' &&
          d.results === 0 &&
          silentFor > STALL_MS &&
          !d.suspendedMic &&
          micStream.isCallActive() &&
          isMobileAudioPlatform()
      );
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [active]);

  if (!stalled) return null;

  return (
    <div className={`${s.note} ${words.className}`} role="alert">
      <span>
        <b>Not hearing you</b>
        The call has your mic, and a phone can only give it to one thing at a time.
      </span>
      <button type="button" onClick={onClaimPriority}>
        Let the game hear me
      </button>
    </div>
  );
}
