import { useEffect, useState } from 'react';
import type { RoomState } from '@/lib/types';
import { roomStore } from '@/lib/roomStore';
import { SLOW_TURN_MS, TableSeat } from '@/lib/table/tableTypes';

interface Turns {
  seats: TableSeat[];
  turn: number;
  seq: number;
}

/**
 * Keeps a table going. The host's browser asks the server to play for the computer, and for
 * somebody who has left. Anybody may ask it to play for a person who is here but has not moved for
 * a long time.
 *
 * @param settleMs how long the table takes to show the last move. The next one waits for that.
 */
export function useTableTurns(room: RoomState, state: Turns | null | undefined, over: boolean, isHost: boolean, settleMs: number) {
  const [again, setAgain] = useState(0);
  const [slow, setSlow] = useState<number | null>(null);
  const seat = state && !over ? state.seats[state.turn] : null;
  const person = seat && room.players.find((p) => p.id === seat.playerId);
  const automatic = !!seat && (seat.isAi || !person || person.connected === false);
  const { roomId } = room;

  useEffect(() => {
    if (!isHost || !automatic || !state) return;
    let gone = false;
    let retry = 0;
    const timer = window.setTimeout(async () => {
      const result = await roomStore.playForSeat(roomId, state.seq);
      // Refused or lost on the way: try the same turn again rather than stall.
      if (!gone && result?.error) retry = window.setTimeout(() => setAgain((n) => n + 1), 2000);
    }, settleMs + 650);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      window.clearTimeout(retry);
    };
    // Keyed on the move: the room is handed over again for many things that are not one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, automatic, state?.seq, roomId, again]);

  useEffect(() => {
    if (!state || over || automatic) return;
    // Counted here and not from the server's clock, which may differ from this phone's.
    const timer = window.setTimeout(() => setSlow(state.seq), SLOW_TURN_MS + 1500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.seq, over, automatic]);

  return { slow: !!state && slow === state.seq && !over && !automatic, playForThem: () => state && void roomStore.playForSeat(roomId, state.seq) };
}

/** True once `ms` have gone by since this move, so a result is never read before it has been seen. */
export function useAfter(key: number | string | null | undefined, ms: number): boolean {
  const [done, setDone] = useState<number | string | null>(null);
  useEffect(() => {
    if (key === null || key === undefined) return;
    const timer = window.setTimeout(() => setDone(key), ms);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return key !== null && key !== undefined && done === key;
}
