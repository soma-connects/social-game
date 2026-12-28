'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { roomStore } from '@/lib/roomStore';
import { ROOM_VIBES } from '@/lib/roomVibes';
import { nextLook } from '@/lib/roomListTiming';
import type { PublicRoomSummary } from '@/lib/server/publicRooms';
import { ArtId, GAMES } from './lobby/games';
import { dress } from './ui/looks';
import ui from './ui/ui.module.css';
import s from './home/home.module.css';
import { title } from './worlds/fonts';

/** Which of the arcade's games a room is on. */
const ART: Record<string, ArtId> = { board_game: 'board', team_battle: 'team', chess: 'chess', ludo: 'ludo', whot: 'whot', words: 'words', ai_master: 'ai', truth_or_dare: 'dare' };

/** Signs that somebody is there. */
const TOUCHES = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove'] as const;

/**
 * The public lobby list.
 *
 * Polled rather than subscribed: firestore.rules refuses browsers a listing of
 * the rooms collection, so this goes through an API route that returns only
 * published rooms. Six seconds is slower than a live subscription and fast
 * enough that a room which fills up stops being offered before somebody taps a
 * game that has no seat left. A page nobody is looking at does not ask at all:
 * one tab forgotten overnight used to ask fourteen thousand times.
 */
export default function PublicRoomBrowser({
  onJoin,
  busy,
}: {
  onJoin: (roomId: string) => void;
  busy: boolean;
}) {
  const [rooms, setRooms] = useState<PublicRoomSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const result = await roomStore.listPublicRooms();
    setRooms(result.rooms);
    setError(result.error ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let touched = Date.now();
    let looked = 0;
    let over = false;

    const plan = () => {
      clearTimeout(timer);
      if (over) return;
      const wait = nextLook(document.hidden, Date.now() - touched);
      if (wait !== null) timer = setTimeout(look, Math.max(0, looked + wait - Date.now()));
    };
    const look = () => {
      // Counted from the question, not the answer, so switching back and forth cannot ask twice at once.
      looked = Date.now();
      void load().finally(plan);
    };
    const touch = () => {
      const wasIdle = nextLook(false, Date.now() - touched) !== nextLook(false, 0);
      touched = Date.now();
      if (wasIdle) plan();
    };
    const turn = () => {
      if (!document.hidden) touched = Date.now();
      plan();
    };

    plan();
    document.addEventListener('visibilitychange', turn);
    TOUCHES.forEach((name) => window.addEventListener(name, touch, { passive: true }));
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', turn);
      TOUCHES.forEach((name) => window.removeEventListener(name, touch));
    };
  }, [load]);

  return (
    <section>
      <div className={s.roomsHead}>
        <h2 className={title.className}>Rooms anyone can join</h2>
        <button type="button" onClick={() => void load()} className={ui.round} aria-label="Refresh the room list">
          <RefreshCw className="h-5 w-5" />
        </button>
      </div>
      <p>Your mic starts off in these and dares are disabled. You can mute, block or report anyone.</p>

      {loading ? (
        <p className={s.empty}>Looking for rooms...</p>
      ) : error ? (
        <p className={s.empty} role="alert">
          {error}
        </p>
      ) : rooms.length === 0 ? (
        <p className={s.empty}>Nobody has a room open right now. Start one, open it to anyone from the room panel, and it shows up here.</p>
      ) : (
        <ul className={s.rooms}>
          {rooms.map((room) => {
            const vibe = room.vibe ? ROOM_VIBES[room.vibe as keyof typeof ROOM_VIBES] : null;
            const full = room.playerCount >= room.maxPlayers;
            const game = GAMES.find((g) => g.id === ART[room.mode]) ?? GAMES[0];

            return (
              <li key={room.roomId} style={dress(game)}>
                <button type="button" onClick={() => onJoin(room.roomId)} disabled={busy || full}>
                  <i style={{ backgroundImage: `url(/posters/${game.id}.webp)` }} />
                  <span>
                    <b>{room.hostName}&apos;s room</b>
                    <small>
                      {game.name}
                      {vibe ? `, ${vibe.label}` : ''}
                    </small>
                  </span>
                  <span className={s.seats} role="img" aria-label={full ? 'Full' : `${room.playerCount} of ${room.maxPlayers} here`}>
                    {Array.from({ length: room.maxPlayers }, (_, i) => (
                      <em key={i} data-taken={i < room.playerCount} />
                    ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
