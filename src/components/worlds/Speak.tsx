'use client';

import React, { useState } from 'react';
import { Keyboard, Mic, Send, Square } from 'lucide-react';
import type { Dictation } from '@/hooks/useDictation';
import MicContentionNotice from '../MicContentionNotice';
import { title } from './fonts';
import s from './speak.module.css';

interface SpeakProps {
  mic: Dictation;
  ask: string;
  /** What the button that sends it says, and what it says while that is on its way. */
  send: string;
  sending?: string | null;
  onSend: () => void;
  /** Matches the server's limit, so a long line stops here and is not cut short later. */
  max: number;
}

/**
 * Say it, check it, send it, in one row that leaves the world its room.
 *
 * Speaking is the point, so the mic is the big one. Typing stays within reach
 * for noisy rooms and for accents the recogniser cannot follow.
 */
export default function Speak({ mic, ask, send, sending = null, onSend, max }: SpeakProps) {
  const [wanted, setWanted] = useState(false);
  const typing = wanted || mic.blocked, ready = !!mic.text.trim() && !sending;
  return (
    <div className={s.speak}>
      {typing ? (
        <input
          type="text"
          value={mic.text}
          onChange={(e) => mic.setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ready && onSend()}
          maxLength={max}
          autoFocus={wanted}
          placeholder="Type it here"
          aria-label="Type it here"
          className={s.line}
        />
      ) : (
        <p className={s.line} data-empty={!mic.text} aria-live="polite">
          {mic.text || (mic.recording ? 'Listening to you' : ask)}
        </p>
      )}
      {mic.blocked && <p className={s.note}>Your browser is not letting us use the mic, so type it instead.</p>}
      <div className={s.row}>
        <button type="button" className={s.side} onClick={() => setWanted(!wanted)} aria-pressed={typing} aria-label={typing ? 'Hide the keyboard' : 'Type it instead'}>
          <Keyboard aria-hidden="true" />
          Type
        </button>
        <button type="button" className={s.mic} onClick={mic.toggle} data-on={mic.recording} aria-label={mic.recording ? 'Stop listening' : mic.text ? 'Say it again' : 'Start speaking'}>
          {mic.recording ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
        </button>
        <button type="button" className={`${s.send} ${title.className}`} onClick={onSend} disabled={!ready}>
          {sending ? null : <Send aria-hidden="true" />}
          {sending ?? send}
        </button>
      </div>
      <MicContentionNotice active={mic.recording} onClaimPriority={mic.claim} />
    </div>
  );
}
