import { useRef, useState } from 'react';

/** Soon enough after opening that it is not because of another app. */
const SOON = 10_000;

/**
 * For a 3D scene whose graphics are taken away.
 *
 * Phones do that when another app needs them, such as while an invitation is
 * being sent, and give them back afterwards. So the scene opens again, unless
 * it keeps being lost right after it opened: then this device cannot hold it.
 * `again` changes whenever it is time to open once more.
 */
export function useLostGraphics() {
  const [again, setAgain] = useState(0), opened = useRef(0), inARow = useRef(0);
  return {
    again,
    /** The scene is up. */
    hold: () => void (opened.current = performance.now()),
    /** The graphics are gone. Says whether to give up on them. */
    lose: () => {
      inARow.current = performance.now() - opened.current < SOON ? inARow.current + 1 : 1;
      if (inARow.current > 3) return true;
      setAgain((n) => n + 1);
      return false;
    },
  };
}

/** Waits until the page can be seen: there are no graphics to be had behind another app. */
export const whenSeen = (signal: AbortSignal) =>
  new Promise<void>((go) => {
    if (document.visibilityState !== 'hidden') return go();
    const look = () => {
      if (document.visibilityState === 'hidden' && !signal.aborted) return;
      document.removeEventListener('visibilitychange', look);
      go();
    };
    document.addEventListener('visibilitychange', look);
    signal.addEventListener('abort', look);
  });
