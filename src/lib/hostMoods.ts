/**
 * How the AI Master can take what a player says to its face.
 *
 * The model picks one along with its answer, and its 3D figure plays it, so
 * this list is what the prompt offers and what the server will accept back.
 * Each has to be a mood the figure knows (see worlds/host/moods.ts).
 */
export const REPLY_MOODS = {
  teasing: 'playful, enjoying them',
  delighted: 'charmed, flattered',
  impressed: 'they got you, and you admit it',
  gloating: 'laughing at them',
  offended: 'insulted, hand up, not having it',
  furious: 'you have lost your temper',
  sulking: 'hurt',
  bored: 'unmoved, half asleep',
  greedy: 'you smell points',
  plotting: 'quietly planning what this will cost them',
} as const;

export type ReplyMood = keyof typeof REPLY_MOODS;

export const isReplyMood = (x: unknown): x is ReplyMood => typeof x === 'string' && Object.prototype.hasOwnProperty.call(REPLY_MOODS, x);

/** What one player may say to the AI Master in a round, what the room may, and how long a remark can be. */
export const TALK_BACK = { perPlayer: 2, perRound: 4, length: 240 } as const;

/**
 * How the AI Master sounds in each mood, so that its voice matches its face.
 * Any mood that is not listed is its usual self.
 */
export const HOST_TONES: Record<string, string> = {
  calling: 'announcing the next contestant with a grin, building suspense',
  hunting: 'menacing and slow, relishing that it finally caught its favourite enemy',
  teasing: 'playful and affectionate, teasing a favourite',
  impressed: 'genuinely surprised and excited',
  delighted: 'overjoyed and doting',
  grudging: 'grudging and reluctant, annoyed at having to admit it',
  gloating: 'laughing out loud at them, mock sympathy',
  farewell: 'dramatic and theatrical, a grand mocking goodbye',
  sulking: 'hurt and disappointed, sighing',
  furious: 'angry, sharp and loud, losing patience',
  bored: 'flat, bored and unimpressed',
  greedy: 'sly and delighted, rubbing its hands over money',
  offended: 'deeply offended, indignant',
  plotting: 'conspiratorial, low and scheming',
};

/** The same moods in the mouth of his dark side, who never raises his voice. */
export const DARK_TONES: Record<string, string> = {
  calling: 'solemn, pronouncing a name like a verdict',
  hunting: 'very slow and predatory, savouring every word',
  teasing: 'quietly amused, almost gentle, which makes it worse',
  impressed: 'a long pause, then slow, reluctant respect',
  delighted: 'a low, rolling, satisfied laugh under the words',
  grudging: 'cold and displeased, each word given up unwillingly',
  gloating: 'deep, slow, booming laughter, enjoying their defeat',
  farewell: 'final and echoing, closing the door on them for ever',
  sulking: 'weary, ancient sorrow',
  furious: 'barely contained wrath, a growl rising under every word',
  bored: 'endlessly tired, as if a thousand years had just passed',
  greedy: 'a hungry, low whisper',
  offended: 'icy disbelief, dangerously quiet',
  plotting: 'a slow, conspiratorial whisper',
};
