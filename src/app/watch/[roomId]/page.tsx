'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Eye, Send } from 'lucide-react';
import AudienceStage, { AudienceScores } from '@/components/AudienceStage';
import Doorway from '@/components/home/Doorway';
import { plain } from '@/components/room/plain';
import css from '@/components/tournament/cup.module.css';
import { LOOKS, dress } from '@/components/ui/looks';
import ui from '@/components/ui/ui.module.css';
import { title, words } from '@/components/worlds/fonts';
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
  const showsOwnStory = ['chess_match', 'whot_match', 'words_match', 'lobby'].includes(room?.phase ?? '') || isBoardPhase(room?.phase);

  if (!room) {
    const closed = status === 'missing';
    return (
      <Doorway title={closed ? `Room ${roomId} is not open` : 'Finding the game'} sub={closed ? 'It may have finished. Ask for a new link.' : undefined} searching={!closed}>
        {closed && (
          <Link href="/" className={`${ui.go} ${title.className}`}>
            Go to Voice Party
          </Link>
        )}
      </Doorway>
    );
  }

  return (
    <main className={`${ui.kit} ${words.className} ${css.watch}`} style={dress(LOOKS.board)}>
      <div>
        <header className={css.bar}>
          <span className={css.onair} data-off={status !== 'live'}>
            {status === 'live' && <i />}
            {status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting' : 'Offline'}
          </span>
          {!!watching && (
            <span className={css.crowd} aria-label={`${watching} watching`}>
              <Eye className="h-5 w-5" aria-hidden="true" /> {watching}
            </span>
          )}
          <button type="button" onClick={() => void shareWatchLink(roomId)} className={ui.soft}>
            <Send className="h-5 w-5" aria-hidden="true" /> Share
          </button>
        </header>

        <AudienceScores room={room} />
        <AudienceStage room={room} holding={holding} onShown={onShown} />
        {latest && !showsOwnStory && (
          <p className={css.latest} aria-live="polite">
            {plain(latest)}
          </p>
        )}

        <footer className={css.links}>
          {room.tournament && (
            <Link href={`/tournament/${room.tournament.id}`} className={`${ui.link} py-3`}>
              See the whole tournament
            </Link>
          )}
          {!room.tournament && room.players.length < MAX_PLAYERS && (
            <Link href={`/game/${roomId}`} className={`${ui.link} py-3`}>
              Join this room to play
            </Link>
          )}
          <Link href="/" className={`${ui.link} py-3`}>
            Voice Party home
          </Link>
        </footer>
      </div>
    </main>
  );
}
