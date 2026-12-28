/** What the games with hidden hands have in common. */

export type BotLevel = 'easy' | 'medium' | 'hard';

export interface TableSeat {
  playerId: string;
  name: string;
  isAi: boolean;
}

/** Somebody who has not moved for this long can have the turn played for them. */
export const SLOW_TURN_MS = 45_000;

/** A move the rules do not allow. What it says is shown to the player. */
export class RuleError extends Error {}

export const nextSeat = (seat: number, seats: number, by = 1) => (seat + by) % seats;

/** The computer's names, so two of them are told apart. */
export const BOT_NAMES = ['Nova bot', 'Comet bot', 'Pixel bot', 'Orbit bot', 'Rocket bot'];

/** People first, in the order they sit in the room, and then the computer. */
export function fillSeats(people: { id: string; name: string }[], bots: number, most: number): TableSeat[] {
  const seats: TableSeat[] = people.slice(0, most).map((p) => ({ playerId: p.id, name: p.name, isAi: false }));
  for (let i = 0; i < bots && seats.length < most; i += 1) seats.push({ playerId: `bot_${i}`, name: BOT_NAMES[i], isAi: true });
  return seats;
}
