import { GamePhase, MiniGameId } from './types';

export type BriefingId =
  | MiniGameId
  | 'ai_master'
  | 'truth_or_dare'
  | 'chess'
  | 'ludo'
  | 'whot'
  | 'words'
  | 'team_battle'
  // The board game's own steps, which first-timers met with no explanation:
  | 'board'
  | 'shop';

/**
 * What each mini-game or mode actually asks of a player.
 *
 * Play-testing turned up one problem above all the others: people could not
 * tell what they were supposed to do. The games announce themselves with a name
 * and an icon and then start, which is fine for whoever built them and useless
 * to a first-time player holding a phone.
 *
 * Kept deliberately short. This is read once, under time pressure, by someone
 * who wants to start playing — a wall of text is the same as no text. One line
 * for the goal, at most three for the doing, one for how it scores.
 */
export interface MiniGameBriefing {
  /** One sentence: what winning looks like. */
  goal: string;
  /** The actual actions, in order. Three at most. */
  steps: string[];
  /** How points are earned, so the incentive is visible. */
  scoring: string;
  /** Whether the player needs to speak. Drives the mic warning. */
  usesMic: boolean;
  /** Optional single tip that materially changes how well you do. */
  tip?: string;
}

export const BRIEFINGS: Record<BriefingId, MiniGameBriefing> = {
  voice_arena: {
    goal: 'Say the word on screen before the timer runs out.',
    steps: [
      'A word appears with its pronunciation underneath.',
      'Say it clearly into your mic.',
      'Get it right before the clock hits zero.',
    ],
    scoring: 'Faster and clearer scores higher. The room can react to your attempt for bonus points.',
    usesMic: true,
    tip: 'Speak up and finish the whole word. Trailing off is what usually fails.',
  },

  pitch_bird: {
    goal: 'Fly the bird through the gaps by changing the pitch of your voice.',
    steps: [
      'Hum or sing. A higher pitch flies the bird up.',
      'Lower pitch drops it back down.',
      'Silence makes it fall, so keep making sound.',
    ],
    scoring: 'One point per gate you pass. Crashing ends the run.',
    usesMic: true,
    tip: 'A steady hum beats singing words. It is about pitch, not volume.',
  },

  solfege: {
    goal: 'Sing back the note you are asked for.',
    steps: [
      'Listen to the reference note ("Do") first.',
      'You are given a note to sing, like Re, Mi, Fa and so on.',
      'Sing it and hold it steady for a few seconds.',
    ],
    scoring: 'Closer to the true pitch scores more, across five rounds.',
    usesMic: true,
    tip: 'Hold one steady note. Sliding around loses more than starting slightly off.',
  },

  spelling_bee: {
    goal: 'Spell the word you hear, out loud, letter by letter.',
    steps: [
      'The word is read to you.',
      'Say each letter separately: "C, A, T".',
      'Finish before the timer expires.',
    ],
    scoring: 'Correct spellings score; speed adds to it.',
    usesMic: true,
    tip: 'Leave a small gap between letters so they are not heard as one word.',
  },

  truth_or_bluff: {
    goal: 'Speak two statements out loud, one truth and one bluff. Fool the room without getting caught!',
    steps: [
      'Privately choose which statement will be your bluff.',
      'Tap to speak Statement 1, then Statement 2 into your microphone.',
      'Open voting and see who was fooled by your bluff!',
    ],
    scoring: 'You score points for fooling players. Guessers score for catching your bluff.',
    usesMic: true,
    tip: 'Speak naturally and make your true statement sound wilder than your bluff!',
  },

  story_builder: {
    goal: 'Build one story together, a sentence each.',
    steps: [
      'Read what has been written so far.',
      'Add exactly one sentence when it is your turn.',
      'Vote for whoever made the best contribution.',
    ],
    scoring: 'Everyone banks points; the funniest line wins the vote.',
    usesMic: true,
    tip: 'Hand the next person something difficult to follow. That is where the laughs are.',
  },

  debate: {
    goal: 'Argue your side of a deliberately silly topic and win the room over.',
    steps: [
      'You are given a topic and a side. You do not get to choose.',
      'Make your case when it is your turn.',
      'Everyone not debating votes for a winner.',
    ],
    scoring: 'The room decides. Conviction beats being right.',
    usesMic: true,
    tip: 'Commit completely. Half-arguing a stupid position loses every time.',
  },

  guess_the_voice: {
    goal: 'Work out who is behind the disguised voice.',
    steps: [
      'One player secretly records a line.',
      'It plays back pitched down and distorted.',
      'Everyone guesses who it was.',
    ],
    scoring: 'Guessers score for being right; the speaker scores for staying hidden.',
    usesMic: true,
    tip: 'Listen for rhythm and phrasing. The distortion hides pitch, not habits.',
  },

  trivia_showdown: {
    goal: 'Answer the question out loud before the timer ends.',
    steps: [
      'The question is read out.',
      'Say your answer. The whole sentence is fine.',
      'You do not need to phrase it exactly.',
    ],
    scoring: 'A correct answer scores full marks. There is no penalty for guessing.',
    usesMic: true,
    tip: 'Say the answer plainly. Long preambles can run the clock out.',
  },

  asteroid_defense: {
    goal: 'Shoot down falling asteroids by saying the word written on them.',
    steps: [
      'Each asteroid carries a word.',
      'Say a word out loud to destroy that asteroid.',
      'Anything reaching the bottom costs you a life.',
    ],
    scoring: 'Points per rock, with a combo bonus for chaining them quickly.',
    usesMic: true,
    tip: 'Take the lowest one first. Height, not size, is what kills you.',
  },

  ai_master: {
    goal: 'Face the game master, and be the last one with a heart left.',
    steps: [
      'He picks somebody and gives them something to answer or do.',
      'If it is you, tap the mic and speak. The others vote on it.',
      'He rules. Fail, and you lose one of your three hearts.',
    ],
    scoring: 'Surviving pays points, and points buy favours from him.',
    usesMic: true,
    tip: 'You can talk back to him. And watch out: his dark side takes over when you least expect it.',
  },

  truth_or_dare: {
    goal: 'Complete the truth or dare challenge chosen by the room or spinner!',
    steps: [
      'Spin the wheel or let the room pick who gets challenged.',
      'Choose Truth or Dare.',
      'Speak your truth or perform the dare live on mic!',
    ],
    scoring: 'Pass the challenge to win points and keep your streak going.',
    usesMic: true,
    tip: 'Truths require honesty; dares require pure commitment!',
  },

  chess: {
    goal: "Checkmate your opponent's King before time expires!",
    steps: [
      'Tap a piece to see valid moves, then tap the square to move.',
      'Keep an eye on your clock timer.',
      'Confer with teammates in 2v2 or take on the bot in solo.',
      'In Voice Chess, turn on the mic, call a piece by name, then say the number on a square: “Nova, go to 1”.',
    ],
    scoring: 'Win by checkmate, resignation, or opponent timeout.',
    usesMic: false,
    tip: 'Control the center and do not leave pieces undefended.',
  },

  ludo: {
    goal: 'Run all four of your horses round the board and home before anybody else.',
    steps: [
      'Tap the die when it is your turn.',
      'A six brings a horse out of your yard.',
      'Land on somebody and their horse goes back to its yard.',
    ],
    scoring: 'You roll again after a six, after sending a horse back, and after bringing one home.',
    usesMic: false,
    tip: 'Nobody can be sent back from a square with a star.',
  },

  whot: {
    goal: 'Be the first to play all your cards.',
    steps: [
      'Match the shape or the number on the pile. If nothing fits, go to the market for a card.',
      'A Whot card goes on anything, and you ask for the next shape.',
      '1 lets you play again, 2 makes the next player pick two, 8 skips them and 14 sends everybody else to the market.',
    ],
    scoring: 'If the market runs out, the lowest count wins the hand. Stars count double.',
    usesMic: false,
    tip: 'A two can be answered with another two, and the next player takes them all.',
  },

  words: {
    goal: 'Make words on the board and finish with the most points.',
    steps: [
      'Drag your tiles onto the board, or tap a square and then your tiles in order.',
      'The first word covers the star. Every word after it has to join one that is there.',
      'Tap Play when the line under the board says it is a word.',
    ],
    scoring: '2L and 3L multiply a letter, 2W and 3W the whole word. All seven tiles in one go add 40.',
    usesMic: false,
    tip: 'Nothing fits? Swap some tiles instead of passing.',
  },

  team_battle: {
    goal: 'Compete in a series of mini-game duels to lead your crew to victory!',
    steps: [
      'Two crews (Red vs Blue) go head-to-head.',
      'Players take turns performing in selected mini-games.',
      'Earn points for your crew on each turn!',
    ],
    scoring: 'The crew with the highest combined score at the end of the series wins.',
    usesMic: true,
    tip: 'Cheer on your teammates. Every single point counts.',
  },

  board: {
    goal: 'Be the first to reach the finish line of the roadmap.',
    steps: [
      'When it is your turn, roll the dice.',
      'You move as far as your mini-game earned: the better you played, the further you go.',
      'Then press Next turn, so the next player can roll.',
    ],
    scoring: 'Special tiles can boost you, set you back or start a duel. A buried mine costs a life.',
    usesMic: false,
    tip: 'Falling behind? Players at the back get free SLIPSTREAM steps to catch up.',
  },

  shop: {
    goal: 'Spend the coins you won in the mini-game on powerups.',
    steps: [
      'Tap a powerup to buy it. The price is on the card.',
      'Use it later, on your turn, from your items: some help you, some hit a rival.',
      'Press DONE when you are finished. The board opens once everyone is done.',
    ],
    scoring: 'Coins you do not spend stay with you for the next round.',
    usesMic: false,
    tip: 'Everyone shops at the same time, so press DONE quickly and do not keep the room waiting.',
  },
};

/** Backwards-compatibility alias for mini-games */
export const MINIGAME_BRIEFINGS: Record<MiniGameId, MiniGameBriefing> = BRIEFINGS as Record<MiniGameId, MiniGameBriefing>;

/**
 * Maps the live room GamePhase to the briefing that explains it.
 * If a phase has no briefing (e.g. lobby, branch_choice), returns undefined so
 * no guide card is shown.
 */
export const PHASE_TO_BRIEFING: Partial<Record<GamePhase, BriefingId>> = {
  // Mini-games:
  qualifying_voice: 'voice_arena',
  pitch_bird: 'pitch_bird',
  solfege: 'solfege',
  spelling_bee: 'spelling_bee',
  truth_or_bluff: 'truth_or_bluff',
  story_builder: 'story_builder',
  debate: 'debate',
  guess_the_voice: 'guess_the_voice',
  trivia_showdown: 'trivia_showdown',
  asteroid_defense: 'asteroid_defense',

  // Game modes:
  ai_master_round: 'ai_master',
  truth_or_dare_round: 'truth_or_dare',
  chess_match: 'chess',
  ludo_match: 'ludo',
  whot_match: 'whot',
  words_match: 'words',
  team_battle_intro: 'team_battle',

  // The board game's own steps:
  roadmap_turn: 'board',
  powerup_shop: 'shop',
};
