'use client';

import { useRef, useState } from 'react';
import { boardProgress, heatTier, leaderProgressOf, slipstreamSteps } from '@/lib/gameRules';
import { roomStore } from '@/lib/roomStore';
import type { Player, RoomState } from '@/lib/types';

const FAILED = 'The roll did not go through. Try again.';
/** How long the room gives somebody to roll. See ROLL_DEADLINE_MS in the room's route. */
const CLOCK_MS = 60_000;

/**
 * One player's turn on the board: whether they have rolled, what the roll is
 * already worth, and sending it. Both boards, in 3D and flat, take their turns
 * from here.
 */
export function useBoardTurn(room: RoomState, activePlayer: Player, canRoll: boolean) {
  // Keyed on the turn, and not on `roundResults`: that array is new in every
  // snapshot, so any player's heartbeat would start the turn over.
  const turnKey = `${room.roundNumber ?? 0}:${room.rollIndex ?? 0}:${activePlayer.id}`;
  const [sent, setSent] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ turn: string; why: string } | null>(null);
  const busy = useRef(false);
  const result = room.roundResults?.find((r) => r.playerId === activePlayer.id), last = room.lastMove;
  const start = useRef({ turnKey, at: last?.at });
  if (start.current.turnKey !== turnKey) start.current = { turnKey, at: last?.at };
  /**
   * The room is the authority on this, so it survives a reload half way through
   * a turn. Somebody who joined half way through a round has no result for the
   * room to mark, and then the move itself has to tell.
   */
  const rolled = result ? !!result.rolled : last?.playerId === activePlayer.id && (last.at !== start.current.at || last.at > (room.rollDeadline ?? Infinity) - CLOCK_MS);

  /** Resolves with what the room answered, or with null if it did not go through. */
  const roll = async () => {
    if (busy.current || rolled || !canRoll) return null;
    busy.current = true;
    setSent(turnKey);
    setFailed(null);
    try {
      const result = await roomStore.rollDice(room.roomId);
      if (!result.error && result.roll !== null) return result;
      setFailed({ turn: turnKey, why: result.error ?? FAILED });
    } catch (error) {
      setFailed({ turn: turnKey, why: error instanceof Error && error.message ? error.message : FAILED });
    } finally {
      busy.current = false;
      setSent(null);
    }
    return null;
  };

  return {
    turnKey,
    rolled,
    /** The dice have left the hand, and the room has not answered yet. */
    throwing: sent === turnKey,
    error: failed?.turn === turnKey ? failed.why : null,
    roll,
    /** Steps on top of the dice. Worked out here from the rules the room uses too, so it can be promised in advance. */
    bonus: {
      heat: heatTier(activePlayer.streak ?? 0).stepBonus,
      slipstream: slipstreamSteps(boardProgress(activePlayer.boardPosition), leaderProgressOf(room.players)),
    },
  };
}
