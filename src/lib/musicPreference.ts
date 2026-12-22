import { useEffect, useState } from 'react';

/** Muting is a preference about the person, not the room, so it follows them. */
const MUTE_KEY = 'voice_party_music_muted';

const listeners = new Set<(muted: boolean) => void>();
/** Stands in for storage in private mode, where writing to it throws. */
let current: boolean | null = null;

function read(): boolean {
  if (current === null) {
    try {
      current = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      current = false;
    }
  }
  return current;
}

export function toggleMusic(): void {
  current = !read();
  try {
    localStorage.setItem(MUTE_KEY, current ? '1' : '0');
  } catch {
    /* private mode — the preference just will not persist */
  }
  listeners.forEach((tell) => tell(read()));
}

/**
 * Whether music is off, shared by the player and every button that switches it.
 *
 * Null until mounted: storage does not exist during SSR, and reading it in
 * render would desync the first paint.
 */
export function useMusicMuted(): boolean | null {
  const [muted, setMuted] = useState<boolean | null>(null);
  useEffect(() => {
    setMuted(read());
    listeners.add(setMuted);
    return () => {
      listeners.delete(setMuted);
    };
  }, []);
  return muted;
}
