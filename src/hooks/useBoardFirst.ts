'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { leftTooSoon, stillOnBoard } from '@/lib/boardFirst';
import type { RoomState } from '@/lib/types';

/** Longer than any walk, its event and the fireworks. After this the room goes on without the board. */
const AT_MOST_MS = 20_000;

/**
 * The room, one step behind when it leaves the board in a hurry: everybody sees
 * the dice, the walk and the landing before the debate or the dare opens.
 *
 * `holding` is what is waiting, and the board calls `onShown` when it has shown
 * everything. Decided while drawing, not afterwards, so the next screen never
 * flashes up in between.
 */
export function useBoardFirst(live: RoomState | null) {
  const [seen, setSeen] = useState(live);
  const [held, setHeld] = useState<RoomState['phase'] | null>(null);
  if (live !== seen) {
    setSeen(live);
    if (leftTooSoon(seen, live)) setHeld(live.phase);
    else if (held && live?.phase !== held) setHeld(null);
  }

  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setHeld(null), AT_MOST_MS);
    return () => clearTimeout(timer);
  }, [held]);

  const room = useMemo(() => (held && live ? stillOnBoard(live) : live), [held, live]);
  const onShown = useCallback(() => setHeld(null), []);
  return { room, holding: held, onShown };
}
