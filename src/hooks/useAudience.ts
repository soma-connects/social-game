import { useEffect, useState } from 'react';

const CHECK_IN_MS = 45_000;
const LOOK_MS = 60_000;

/**
 * How many people are watching, or null when that is not known.
 *
 * @param roomId null while nobody needs to know
 * @param asViewer counts this browser as one of them
 */
export function useAudience(roomId: string | null, asViewer: boolean): number | null {
  const [watching, setWatching] = useState<number | null>(null);

  useEffect(() => {
    if (!roomId) return setWatching(null);
    const viewerId = crypto.randomUUID?.() ?? `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    let stopped = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(
          `/api/room/${roomId}/audience`,
          asViewer
            ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ viewerId }) }
            : { cache: 'no-store' }
        );
        const data = await res.json();
        if (!stopped && res.ok) setWatching(typeof data.watching === 'number' ? data.watching : null);
      } catch {
        /* a missed count is not worth a word to anybody */
      }
    };
    void ask();
    const timer = setInterval(ask, asViewer ? CHECK_IN_MS : LOOK_MS);
    document.addEventListener('visibilitychange', ask);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', ask);
    };
  }, [roomId, asViewer]);

  return watching;
}
