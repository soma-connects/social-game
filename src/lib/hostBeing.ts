/**
 * Who sits at the AI Master's desk: the showman, or his dark side.
 *
 * They are one game master. The dark side only takes the chair for a round, and
 * the rules, the points and the bias stay as they are. What changes is how he
 * looks, how he sounds and how he talks.
 */
export type HostBeing = 'showman' | 'overlord';

/** What the room's host may ask for. "Surprise" lets the game decide round by round. */
export type HostChoice = 'surprise' | HostBeing;

export const HOST_CHOICES: Record<HostChoice, { label: string; blurb: string }> = {
  surprise: { label: 'Surprise us', blurb: 'The dark side takes over when you least expect it.' },
  showman: { label: 'The Showman', blurb: 'A quick robot in a ringmaster’s coat.' },
  overlord: { label: 'The Overlord', blurb: 'Older than the stars. He judges, and he hands out sentences.' },
};

export const isHostChoice = (x: unknown): x is HostChoice => typeof x === 'string' && Object.prototype.hasOwnProperty.call(HOST_CHOICES, x);

/** How often he comes for no reason at all. */
const CHANCE = 0.34;
/** He stays away for no longer than this many rounds. */
const LONGEST_AWAY = 3;

/**
 * Who runs a round.
 *
 * Left to itself, the first round is the showman's, so that there is something
 * to take over. After that the dark side comes for anybody on their last heart,
 * now and then without a reason, and at the latest when he has not been seen
 * for a while.
 */
export function beingFor(round: number, { choice, lastHeart, lastDark, random }: { choice?: HostChoice; lastHeart: boolean; lastDark?: number; random: () => number }): HostBeing {
  // Drawn whether it is needed or not, so that the round's other draws do not depend on it.
  const draw = random();
  if (choice === 'showman' || choice === 'overlord') return choice;
  if (round <= 1) return 'showman';
  return lastHeart || draw < CHANCE || round - (lastDark ?? 1) > LONGEST_AWAY ? 'overlord' : 'showman';
}
