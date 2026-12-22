import { useEffect, useRef } from 'react';

/**
 * Ends a room vote once its clock has run out, and keeps at it until it ends.
 *
 * Debate, Story Builder and Truth or Bluff used to send their reveal exactly
 * once, from the performer's own timer. If that one request failed, or the
 * performer refreshed or dropped during the vote, nothing ever ended it and
 * the room sat on the vote screen with no button. Now the performer asks
 * straight away and every few seconds after, and everyone else steps in after
 * a short grace — the server treats a repeated reveal as a no-op.
 */
export function useRevealWhenDue(due: boolean, isPerformer: boolean, reveal: () => Promise<unknown>) {
  const revealRef = useRef(reveal);
  revealRef.current = reveal;

  useEffect(() => {
    if (!due) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      void revealRef.current();
      timer = setTimeout(tick, 4000);
    };
    timer = setTimeout(tick, isPerformer ? 0 : 5000);
    return () => clearTimeout(timer);
  }, [due, isPerformer]);
}
