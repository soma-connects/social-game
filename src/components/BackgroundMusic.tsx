'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import { Music, VolumeX } from 'lucide-react';
import { toggleMusic, useMusicMuted } from '@/lib/musicPreference';
import { SOUNDTRACKS, SoundtrackScreen } from '@/lib/soundtrack';

interface BackgroundMusicProps {
  screen: SoundtrackScreen;
  /** Hides the toggle where a screen already has its own audio controls. */
  showToggle?: boolean;
}

/**
 * Background music for one screen.
 *
 * Replaces the bare `<audio autoPlay loop>` each screen used to carry. Two
 * things that markup cannot do:
 *
 *  1. **Autoplay is blocked.** Browsers refuse to start audio before the user
 *     has interacted with the page, and a plain `autoPlay` attribute fails
 *     silently — so on a fresh tab the music simply never played. This retries
 *     on the first real interaction.
 *  2. **Mute was per screen.** Asteroid Defense had a toggle, the board did not,
 *     and neither remembered anything. Muting now sticks across every screen and
 *     survives a refresh.
 *
 * `preload="none"` matters too: eight tracks live in the app and only one is
 * ever wanted, so nothing is fetched until it is actually going to play.
 */
export default function BackgroundMusic({ screen, showToggle = true }: BackgroundMusicProps) {
  const track = SOUNDTRACKS[screen];
  const audioRef = useRef<HTMLAudioElement>(null);
  const stored = useMusicMuted();
  const ready = stored !== null;
  const muted = stored ?? true;

  const attemptPlay = useCallback(() => {
    const el = audioRef.current;
    if (!el || muted) return;
    el.volume = track.volume;
    void el.play().catch(() => {
      /* still gesture-locked; the listener below will try again */
    });
  }, [muted, track.volume]);

  useEffect(() => {
    if (!ready) return;
    const el = audioRef.current;
    if (!el) return;

    if (muted) {
      el.pause();
      return;
    }

    attemptPlay();

    // If the browser refused, start on the first thing the user does. Once is
    // enough — after that the element is unlocked for the rest of the session.
    const unlock = () => attemptPlay();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [ready, muted, attemptPlay, track.src]);

  return (
    <>
      <audio ref={audioRef} src={track.src} loop preload="none" className="hidden" />
      {/* Desktop only. On a phone it sat on whatever was in the corner, so there
          the menu has it instead. */}
      {showToggle && ready && (
        <button
          onClick={toggleMusic}
          aria-label={muted ? 'Turn music on' : 'Turn music off'}
          title={muted ? 'Music off' : 'Music on'}
          className={`hidden lg:flex fixed bottom-6 left-4 z-40 w-11 h-11 rounded-full border shadow-xl backdrop-blur-md transition active:scale-95 items-center justify-center ${
            muted
              ? 'bg-slate-900/90 border-white/15 text-gray-500'
              : 'bg-slate-900/90 border-partyCyan/50 text-partyCyan'
          }`}
        >
          {muted ? <VolumeX className="w-5 h-5" /> : <Music className="w-5 h-5" />}
        </button>
      )}
    </>
  );
}
