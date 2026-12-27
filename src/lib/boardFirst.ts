import type { GamePhase, RoomState } from './types';

/** The room is looking at the board. A dare is performed over it, so the board stays behind that. */
export const isBoardPhase = (phase: GamePhase | undefined) => phase === 'roadmap_turn' || phase === 'branch_choice' || phase === 'peer_dare';

/** What landing on a space can lead to, in the very same answer as the roll. */
const AFTER_LANDING: GamePhase[] = ['peer_dare', 'debate', 'game_over'];

/**
 * Whether the room has moved on from the board before anybody could see why.
 *
 * The answer to a roll holds the dice, the walk, the space that was landed on
 * and whatever that space started. Without a pause the debate covers the board
 * before the dice have even stopped.
 */
export const leftTooSoon = (before: RoomState | null, now: RoomState | null): boolean =>
  !!before &&
  !!now &&
  before.roomId === now.roomId &&
  (before.phase === 'roadmap_turn' || before.phase === 'branch_choice') &&
  AFTER_LANDING.includes(now.phase) &&
  // Something new happened on the board. A match that ends because somebody left has nothing to show first.
  ((!!now.lastMove && now.lastMove.at !== before.lastMove?.at) || (!!now.boardEvent && now.boardEvent.id !== before.boardEvent?.id));

/** The same room, still at the board: what is already waiting behind it is not mentioned yet. */
export const stillOnBoard = (room: RoomState): RoomState => ({ ...room, phase: 'roadmap_turn', currentDare: null });
