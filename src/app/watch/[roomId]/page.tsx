'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Eye, Share2 } from 'lucide-react';
import AudienceStage, { AudienceScores } from '@/components/AudienceStage';
import { useAudience } from '@/hooks/useAudience';
import { useBoardFirst } from '@/hooks/useBoardFirst';
import { isBoardPhase } from '@/lib/boardFirst';
import { roomStore, RoomSnapshot } from '@/lib/roomStore';
import { MAX_PLAYERS } from '@/lib/gameRules';
import { shareWatchLink } from '@/lib/watchLink';
import { keepScreenAwake } from '@/lib/wakeLock';

/**
 * Watching a room live, without joining it.
 *
 * Follows the same document the players do, so a move shows here when it shows
 * for them. No name, no seat, no place on the voice call, and any number of
 * people can watch.
 */
export default function WatchPage() {
  const params = useParams();
  const roomId = String(params?.roomId ?? '').toUpperCase();
  const [snapshot, setSnapshot] = useState<RoomSnapshot>({ room: null, status: 'connecting', error: null });
  const watching = useAudience(roomId, true);

  useEffect(() => {
    roomStore.setWatching(true);
    const stop = roomStore.subscribe(setSnapshot);
    roomStore.startPolling(roomId);
    const sleep = keepScreenAwake(navigator, document);
    return () => {
      stop();
      sleep();
      roomStore.stopPolling();
      roomStore.setWatching(false);
    };
  }, [roomId]);

  const { status } = snapshot;
  const { room, holding, onShown } = useBoardFirst(snapshot.room);
  const latest = room?.events?.[0]?.text;
  // On the board the news would give away where a ship is going before it gets there.
  const showsOwnStory = room?.phase === 'chess_match' || room?.phase === 'lobby' || isBoardPhase(room?.phase);

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl space-y-3 overflow-x-clip bg-partyDark px-3 pb-10 pt-3 text-white sm:px-6">
      <header className="flex items-center justify-between gap-2" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex items-center gap-2">
          {status === 'live' ? (
            <span className="flex items-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-black tracking-wider">
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" /> LIVE
            </span>
          ) : (
            <span className="rounded-lg bg-slate-700 px-2.5 py-1 text-xs font-black">{status === 'connecting' ? 'CONNECTING' : 'OFFLINE'}</span>
          )}
          {!!watching && (
            <span className="flex items-center gap-1 text-xs font-bold text-slate-200" aria-label={`${watching} watching`}>
              <Eye className="h-4 w-4" /> {watching}
            </span>
          )}
        </div>
        <button
          onClick={() => void shareWatchLink(roomId)}
          className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-slate-900 px-3 text-xs font-black active:scale-95"
        >
          <Share2 className="h-4 w-4" /> SHARE
        </button>
      </header>

      {!room ? (
        <div className="space-y-4 rounded-3xl border border-white/15 bg-slate-900/90 p-8 text-center">
          <p className="text-lg font-black">{status === 'missing' ? `Room ${roomId} is not open` : 'Finding the game...'}</p>
          {status === 'missing' && <p className="text-sm text-slate-300">It may have finished. Ask for a new link.</p>}
        </div>
      ) : (
        <>
          <AudienceScores room={room} />
          <AudienceStage room={room} holding={holding} onShown={onShown} />
          {latest && !showsOwnStory && (
            <p className="rounded-xl bg-slate-900/90 px-4 py-2.5 text-center text-sm font-bold text-cyan-100" aria-live="polite">
              {latest}
            </p>
          )}
        </>
      )}

      <footer className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-3 text-sm font-bold">
        {room?.tournament && (
          <Link href={`/tournament/${room.tournament.id}`} className="text-cyan-200 underline">
            See the whole tournament
          </Link>
        )}
        {room && !room.tournament && room.players.length < MAX_PLAYERS && (
          <Link href={`/game/${roomId}`} className="text-cyan-200 underline">
            Join this room to play
          </Link>
        )}
        <Link href="/" className="text-slate-300 underline">
          Voice Party home
        </Link>
      </footer>
    </main>
  );
}
