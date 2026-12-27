import type { LudoColor, LudoRoomState } from './ludoTypes';

/**
 * A piece's walk, counted from its own start: -1 in the yard, 0 to 50 on the shared track,
 * 51 to 55 in its own lane, 56 home. The match stores a position on the board instead
 * (0 to 51 shared by everybody, 100 to 104 in the lane, 999 home).
 */
export const LANE = 51;
export const HOME = 56;
export const TRACK = 52;

export const START: Record<LudoColor, number> = { red: 0, green: 13, yellow: 26, blue: 39 };

export function stepOf(color: LudoColor, position: number): number {
  if (position < 0) return -1;
  if (position === 999) return HOME;
  if (position >= 100) return LANE + position - 100;
  return (position - START[color] + TRACK) % TRACK;
}

export function positionAt(color: LudoColor, step: number): number {
  if (step < 0) return -1;
  if (step >= HOME) return 999;
  if (step >= LANE) return 100 + step - LANE;
  return (START[color] + step) % TRACK;
}

// ── How long the table takes to show what happened ──────────────────────────

/** The die tumbles and settles. */
export const ROLL_MS = 760;
/** A piece that was landed on gallops back to its yard. */
export const SENT_HOME_MS = 800;
/** A gallop from one step to another. */
export const runMs = (from: number, to: number) => (from < 0 ? 760 : 240 + (to - from) * 135);

/** The time the last change needs, so a bot does not play over the top of it. */
export function showTime(ls: LudoRoomState): number {
  const moved = ls.lastMove?.seq === ls.seq ? ls.lastMove : null;
  return (
    (ls.rollSeq === ls.seq && ls.seq ? ROLL_MS : 0) +
    (moved ? runMs(stepOf(moved.color, moved.from), stepOf(moved.color, moved.to)) + (moved.hit ? SENT_HOME_MS : 0) : 0)
  );
}
