/**
 * Names for people who would rather not think of one.
 *
 * Nothing that marks a player's gender, country, faith or title: the game
 * cannot know any of those.
 */
const FIRST = [
  'Sharp', 'Cosmic', 'Loud', 'Golden', 'Fearless', 'Lucky', 'Swift', 'Steady', 'Jolly', 'Mighty', 'Smooth', 'Royal',
];
const SECOND = [
  'Comet', 'Rocket', 'Falcon', 'Meteor', 'Panda', 'Tiger', 'Nova', 'Pepper', 'Eagle', 'Orbit', 'Thunder', 'Cactus', 'Waffle', 'Badger',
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
