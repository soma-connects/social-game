'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { micStream } from '@/lib/micStream';
import { speechEngine } from '@/lib/speechService';

/**
 * Something said out loud, as text. One mic, on until it is stopped.
 *
 * `blocked` is set when the browser will not give us a mic, so that the screen
 * can offer the keyboard instead of a button that does nothing.
 */
export function useDictation(roomId: string) {
  const [text, setText] = useState('');
  const [recording, setRecording] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const session = useRef<{ stop: () => void } | null>(null);
  /** Bumped by every start and stop, so a permission that arrives late does not open a mic nobody wants any more. */
  const turn = useRef(0);

  const stop = useCallback(() => {
    turn.current += 1;
    session.current?.stop();
    session.current = null;
    setRecording(false);
  }, []);

  const begin = useCallback(() => {
    setRecording(true);
    setText('');
    session.current = speechEngine.listen({
      roomId,
      mode: 'dictation',
      targetWord: '',
      language: 'en-US',
      onResult: (res: { transcript?: string }) => setText(res.transcript ?? ''),
      onError: () => setRecording(false),
    });
  }, [roomId]);

  const toggle = async () => {
    if (recording) return stop();
    const mine = (turn.current += 1);
    const refused = await speechEngine.probeMicPermission();
    if (mine !== turn.current) return;
    setBlocked(!!refused);
    if (!refused) begin();
  };

  /** Takes the mic away from the call, for phones that can only give it to one of them. */
  const claim = () => {
    micStream.setSpeechPriority(true);
    session.current?.stop();
    begin();
  };

  useEffect(() => stop, [stop]);
  return { text, setText, recording, blocked, toggle, claim, stop };
}

export type Dictation = ReturnType<typeof useDictation>;
