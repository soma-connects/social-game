/**
 * Names for people who would rather not think of one.
 *
 * Things everyone here grew up around, and nothing that marks a player's
 * gender, tribe, faith or title: the game cannot know any of those.
 */
const FIRST = [
  'Sharp', 'Correct', 'Loud', 'Golden', 'Fearless', 'Lucky', 'Swift', 'Steady', 'Jolly', 'Mighty', 'Smooth', 'Royal',
];
const SECOND = [
  'Jollof', 'Suya', 'Danfo', 'Agbada', 'Zobo', 'Okada', 'Plantain', 'Kilishi', 'Ankara', 'Boli', 'Eagle', 'Shekere', 'Moimoi', 'Pepper',
];

/** Longest name the name boxes accept. */
export const MAX_PLAYER_NAME = 20;

/** A fun name nobody in `taken` already has. */
export function generatePlayerName(taken: string[] = [], random: () => number = Math.random): string {
  const used = new Set(taken.map((name) => name.trim().toLowerCase()));
  const all = FIRST.flatMap((a) => SECOND.map((b) => `${a} ${b}`));
  const free = all.filter((name) => !used.has(name.toLowerCase()));
  const pool = free.length > 0 ? free : all;
  return pool[Math.floor(random() * pool.length)];
}
