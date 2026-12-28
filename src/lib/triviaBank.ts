/**
 * The trivia question bank.
 *
 * Trivia used to be five questions hardcoded inside aiGameMaster, behind a
 * comment admitting it ("In a real app we'd call the Gemini AI here, but for
 * this demo...") and a one-second sleep pretending to be a model. Five with no
 * memory of what had already been asked meant a room saw a repeat within a
 * couple of rounds.
 *
 * WRITING QUESTIONS FOR THIS BANK
 *
 * Answers here are *spoken* and graded by fuzzy match, which rules out a lot of
 * otherwise fine trivia:
 *
 *  - Keep answers to a word or three. "The Treaty of Versailles" is a sentence
 *    to say and a lottery to transcribe.
 *  - Give every form somebody might say in `accept`. A year is the usual trap:
 *    a recogniser hands back "1960" from one phone and "nineteen sixty" from
 *    the next, and only one of those matches a bare "1960".
 *  - Avoid answers that sound like other words, and anything whose spelling the
 *    recogniser has to guess at.
 *  - No multiple choice. There is nowhere to show the options and the whole
 *    round is someone shouting at a microphone.
 */

export type TriviaCategory =
  | 'general'
  | 'science'
  | 'geography'
  | 'history'
  | 'sport'
  | 'screen_and_song'
  | 'space';

export type TriviaQuestion = {
  id: string;
  category: TriviaCategory;
  question: string;
  /** Shown at the reveal, so write it the way you would say it. */
  answer: string;
  /** Other spoken forms that should count. Matched case-insensitively. */
  accept?: string[];
  funFact?: string;
  difficulty: 'easy' | 'medium' | 'hard';
};

export const TRIVIA_CATEGORY_LABELS: Record<TriviaCategory, string> = {
  general: 'General Knowledge',
  science: 'Science & Nature',
  geography: 'Geography',
  history: 'History',
  sport: 'Sport',
  screen_and_song: 'Screen & Song',
  space: 'Space',
};

/**
 * Questions are deliberately the enduring kind, whose answers do not move.
 *
 * Anything genuinely current belongs to the Gemini path, which can be asked at
 * the moment of play. A "current affairs" question baked into a file is out of
 * date the week after it is written, and wrong answers in a party game are
 * worse than no question.
 */
export const TRIVIA_BANK: TriviaQuestion[] = [
  // ── Space ────────────────────────────────────────────────────────────────
  { id: 'spc1', category: 'space', difficulty: 'easy', question: 'What is the biggest planet in our solar system?', answer: 'Jupiter', funFact: 'More than a thousand Earths would fit inside it.' },
  { id: 'spc2', category: 'space', difficulty: 'easy', question: 'Which planet is famous for its bright rings?', answer: 'Saturn', funFact: 'The rings are mostly ice, from dust up to pieces as big as a house.' },
  { id: 'spc3', category: 'space', difficulty: 'easy', question: 'Which planet is closest to the Sun?', answer: 'Mercury', funFact: 'Its year is only eighty-eight days long.' },
  { id: 'spc4', category: 'space', difficulty: 'medium', question: 'Which planet is the hottest?', answer: 'Venus', funFact: 'Its thick air traps the heat, so it is hotter than Mercury.' },
  { id: 'spc5', category: 'space', difficulty: 'easy', question: 'What is the name of our galaxy?', answer: 'Milky Way', accept: ['the milky way', 'milky way galaxy', 'the milky way galaxy'], funFact: 'It holds at least a hundred billion stars.' },
  { id: 'spc6', category: 'space', difficulty: 'hard', question: 'Which big galaxy is our nearest large neighbour?', answer: 'Andromeda', accept: ['the andromeda galaxy', 'andromeda galaxy'], funFact: 'You can see it without a telescope on a very dark night.' },
  { id: 'spc7', category: 'space', difficulty: 'medium', question: 'What was the first satellite people put into orbit?', answer: 'Sputnik', accept: ['sputnik one', 'sputnik 1'], funFact: 'It went up in 1957 and beeped for three weeks.' },
  { id: 'spc8', category: 'space', difficulty: 'medium', question: 'Who was the first human in space?', answer: 'Yuri Gagarin', accept: ['gagarin'], funFact: 'His flight in 1961 lasted less than two hours.' },
  { id: 'spc9', category: 'space', difficulty: 'easy', question: 'What do we call a person who travels into space?', answer: 'Astronaut', accept: ['an astronaut', 'cosmonaut', 'a cosmonaut'], funFact: 'The word means star sailor.' },
  { id: 'spc10', category: 'space', difficulty: 'easy', question: 'What do we call the path a planet takes around the Sun?', answer: 'Orbit', accept: ['an orbit', 'its orbit'], funFact: 'Earth covers about thirty kilometres of its orbit every second.' },
  { id: 'spc11', category: 'space', difficulty: 'medium', question: 'Which planet spins on its side?', answer: 'Uranus', funFact: 'Each of its poles gets about forty-two years of daylight in a row.' },
  { id: 'spc12', category: 'space', difficulty: 'easy', question: 'What has such strong gravity that even light cannot escape it?', answer: 'Black hole', accept: ['a black hole', 'blackhole', 'black holes'], funFact: 'The first picture of one was shown in 2019.' },
  { id: 'spc13', category: 'space', difficulty: 'hard', question: 'How many moons does Mars have?', answer: 'Two', accept: ['2', 'two moons'], funFact: 'They are called Phobos and Deimos, fear and dread.' },
  { id: 'spc14', category: 'space', difficulty: 'easy', question: 'What force keeps your feet on the ground?', answer: 'Gravity', accept: ['the force of gravity'], funFact: 'On the Moon you would weigh about a sixth of what you do here.' },
  { id: 'spc15', category: 'space', difficulty: 'medium', question: 'Which famous space telescope was launched in 1990?', answer: 'Hubble', accept: ['the hubble', 'hubble telescope', 'the hubble telescope', 'hubble space telescope', 'the hubble space telescope'], funFact: 'Its first pictures were blurry, so astronauts flew up and fixed it.' },
  { id: 'spc16', category: 'space', difficulty: 'easy', question: 'What kind of space rock is thought to have wiped out the dinosaurs?', answer: 'Asteroid', accept: ['an asteroid', 'the asteroid', 'meteorite', 'a meteorite', 'meteor', 'a meteor'], funFact: 'Its crater is buried under Mexico.' },
  { id: 'spc17', category: 'space', difficulty: 'medium', question: 'A shooting star is not a star. What is it?', answer: 'Meteor', accept: ['a meteor', 'meteoroid', 'space rock', 'a space rock', 'a rock'], funFact: 'Most are no bigger than a grain of sand.' },
  { id: 'spc18', category: 'space', difficulty: 'hard', question: 'What is the giant storm on Jupiter called?', answer: 'Great Red Spot', accept: ['the great red spot', 'red spot', 'the red spot'], funFact: 'The storm is wider than the whole Earth.' },
  { id: 'spc19', category: 'space', difficulty: 'hard', question: 'What was the name of the first dog to orbit the Earth?', answer: 'Laika', accept: ['leica', 'lika'], funFact: 'She was a stray from the streets of Moscow.' },
  { id: 'spc20', category: 'space', difficulty: 'medium', question: 'Which Apollo mission first landed people on the Moon?', answer: 'Apollo 11', accept: ['apollo eleven', 'eleven', '11'], funFact: 'It came down with less than a minute of fuel to spare.' },
  { id: 'spc21', category: 'space', difficulty: 'hard', question: 'On which planet is the tallest volcano we know of?', answer: 'Mars', funFact: 'Olympus Mons is more than twice as high as Mount Everest.' },
  { id: 'spc22', category: 'space', difficulty: 'medium', question: 'Which former planet was made a dwarf planet in 2006?', answer: 'Pluto', funFact: 'It has not finished one trip around the Sun since it was found in 1930.' },

  // ── Geography ────────────────────────────────────────────────────────────
  { id: 'g1', category: 'geography', difficulty: 'easy', question: 'What is the largest continent in the world?', answer: 'Asia', funFact: 'It holds about sixty percent of the world population.' },
  { id: 'g2', category: 'geography', difficulty: 'easy', question: 'How many continents are there?', answer: 'Seven', accept: ['7'], funFact: 'Some countries teach six by joining the Americas.' },
  { id: 'g3', category: 'geography', difficulty: 'easy', question: 'What is the longest river in Africa?', answer: 'Nile', accept: ['the nile', 'river nile'], funFact: 'It runs through eleven countries.' },
  { id: 'g4', category: 'geography', difficulty: 'easy', question: 'What is the largest hot desert in the world?', answer: 'Sahara', accept: ['the sahara'], funFact: 'It is roughly the size of the United States.' },
  { id: 'g5', category: 'geography', difficulty: 'medium', question: 'Which is the highest mountain in Africa?', answer: 'Kilimanjaro', accept: ['mount kilimanjaro'], funFact: 'It stands in Tanzania and can be climbed without ropes.' },
  { id: 'g6', category: 'geography', difficulty: 'easy', question: 'What is the capital of Kenya?', answer: 'Nairobi', funFact: 'It has a national park inside the city limits.' },
  { id: 'g7', category: 'geography', difficulty: 'medium', question: 'Which country has the most people in the world?', answer: 'India', funFact: 'India passed China in 2023.' },
  { id: 'g8', category: 'geography', difficulty: 'easy', question: 'Which ocean lies between Africa and South America?', answer: 'Atlantic', accept: ['the atlantic', 'atlantic ocean'], funFact: 'It is the second largest ocean, after the Pacific.' },
  { id: 'g9', category: 'geography', difficulty: 'medium', question: 'What is the smallest country in the world?', answer: 'Vatican City', accept: ['vatican', 'the vatican'], funFact: 'It covers less than half a square kilometre.' },
  { id: 'g10', category: 'geography', difficulty: 'medium', question: 'Which country is shaped like a boot?', answer: 'Italy', funFact: 'The big island by its toe is Sicily.' },
  { id: 'g11', category: 'geography', difficulty: 'easy', question: 'What is the capital of Japan?', answer: 'Tokyo', funFact: 'Say its two halves the other way round and you get Kyoto, the old capital.' },
  { id: 'g12', category: 'geography', difficulty: 'hard', question: 'Which is the largest lake in Africa?', answer: 'Lake Victoria', accept: ['victoria'], funFact: 'It borders Uganda, Kenya and Tanzania.' },

  // ── Science & Nature ─────────────────────────────────────────────────────
  { id: 'sc1', category: 'science', difficulty: 'easy', question: 'What is the chemical symbol for water?', answer: 'H2O', accept: ['h two o', 'h 2 o'], funFact: 'Water covers about seventy-one percent of the Earth.' },
  { id: 'sc2', category: 'science', difficulty: 'easy', question: 'Which planet is known as the Red Planet?', answer: 'Mars', funFact: 'Its colour comes from iron oxide, which is rust.' },
  { id: 'sc3', category: 'science', difficulty: 'easy', question: 'What is the tallest mammal on Earth?', answer: 'Giraffe', accept: ['the giraffe'], funFact: 'A giraffe has the same number of neck bones as you do.' },
  { id: 'sc4', category: 'science', difficulty: 'easy', question: 'How many bones does an adult human have?', answer: '206', accept: ['two hundred and six', 'two hundred six'], funFact: 'A baby is born with about three hundred.' },
  { id: 'sc5', category: 'science', difficulty: 'easy', question: 'What gas do plants absorb from the air?', answer: 'Carbon dioxide', accept: ['co2', 'carbon dioxide gas'], funFact: 'They release oxygen as a by-product.' },
  { id: 'sc6', category: 'science', difficulty: 'medium', question: 'What is the largest animal on Earth?', answer: 'Blue whale', accept: ['the blue whale'], funFact: 'Its heart alone can weigh as much as a small car.' },
  { id: 'sc7', category: 'science', difficulty: 'medium', question: 'What is the hardest natural substance?', answer: 'Diamond', funFact: 'It is pure carbon under enormous pressure.' },
  { id: 'sc8', category: 'science', difficulty: 'easy', question: 'How many planets are in our solar system?', answer: 'Eight', accept: ['8'], funFact: 'Pluto was reclassified as a dwarf planet in 2006.' },
  { id: 'sc9', category: 'science', difficulty: 'medium', question: 'What organ pumps blood around the body?', answer: 'Heart', accept: ['the heart'], funFact: 'It beats roughly a hundred thousand times a day.' },
  { id: 'sc10', category: 'science', difficulty: 'medium', question: 'What is the closest star to Earth?', answer: 'The Sun', accept: ['sun'], funFact: 'Its light takes about eight minutes to reach us.' },
  { id: 'sc11', category: 'science', difficulty: 'hard', question: 'What does DNA stand for?', answer: 'Deoxyribonucleic acid', accept: ['deoxyribo nucleic acid'], funFact: 'Stretched out, the DNA in one cell is about two metres long.' },
  { id: 'sc12', category: 'science', difficulty: 'medium', question: 'Which blood cells fight infection?', answer: 'White blood cells', accept: ['white cells', 'leukocytes'], funFact: 'They make up about one percent of your blood.' },

  // ── History ──────────────────────────────────────────────────────────────
  { id: 'h1', category: 'history', difficulty: 'easy', question: 'Who was the first President of South Africa after apartheid?', answer: 'Nelson Mandela', accept: ['mandela', 'madiba'], funFact: 'He had spent twenty-seven years in prison.' },
  { id: 'h2', category: 'history', difficulty: 'medium', question: 'Which ancient civilisation built the pyramids at Giza?', answer: 'Egyptians', accept: ['ancient egyptians', 'egypt'], funFact: 'The Great Pyramid stood as the tallest structure on Earth for millennia.' },
  { id: 'h3', category: 'history', difficulty: 'medium', question: 'Which West African empire was famed for the wealth of Mansa Musa?', answer: 'Mali', accept: ['mali empire', 'the mali empire'], funFact: 'His pilgrimage to Mecca is said to have moved gold prices for years.' },
  { id: 'h4', category: 'history', difficulty: 'easy', question: 'In which year did the Second World War end?', answer: '1945', accept: ['nineteen forty five'], funFact: 'It had lasted six years.' },
  { id: 'h5', category: 'history', difficulty: 'medium', question: 'Who was the first person to walk on the moon?', answer: 'Neil Armstrong', accept: ['armstrong'], funFact: 'Buzz Aldrin followed him about twenty minutes later.' },
  { id: 'h6', category: 'history', difficulty: 'hard', question: 'Which European city was split in two by a wall until 1989?', answer: 'Berlin', accept: ['berlin germany'], funFact: 'The wall stood for twenty-eight years.' },
  { id: 'h7', category: 'history', difficulty: 'medium', question: 'Who led India to independence through non-violent protest?', answer: 'Gandhi', accept: ['mahatma gandhi'], funFact: 'India became independent in 1947.' },
  { id: 'h8', category: 'history', difficulty: 'medium', question: 'Which country gifted the Statue of Liberty to the United States?', answer: 'France', funFact: 'It arrived in crates and was assembled in New York.' },

  // ── Sport ────────────────────────────────────────────────────────────────
  { id: 'sp1', category: 'sport', difficulty: 'easy', question: 'How many players are on a football team on the pitch?', answer: 'Eleven', accept: ['11'], funFact: 'One of them has to be the goalkeeper.' },
  { id: 'sp2', category: 'sport', difficulty: 'easy', question: 'How often is the FIFA World Cup held?', answer: 'Every four years', accept: ['four years', 'every 4 years', '4 years'], funFact: 'The first was in 1930 in Uruguay.' },
  { id: 'sp3', category: 'sport', difficulty: 'medium', question: 'Which country has won the most FIFA World Cups?', answer: 'Brazil', funFact: 'Brazil is also the only country to play in every tournament.' },
  { id: 'sp4', category: 'sport', difficulty: 'medium', question: 'In which sport would you perform a slam dunk?', answer: 'Basketball', funFact: 'The hoop stands ten feet above the floor.' },
  { id: 'sp5', category: 'sport', difficulty: 'medium', question: 'How many rings are on the Olympic flag?', answer: 'Five', accept: ['5'], funFact: 'They stand for the five inhabited continents.' },
  { id: 'sp6', category: 'sport', difficulty: 'hard', question: 'Which sprinter holds the world record for the hundred metres?', answer: 'Usain Bolt', accept: ['bolt'], funFact: 'He ran it in 9.58 seconds in Berlin in 2009.' },
  { id: 'sp7', category: 'sport', difficulty: 'medium', question: 'How many points is a try worth in rugby union?', answer: 'Five', accept: ['5', 'five points'], funFact: 'A conversion adds two more.' },

  // ── Screen & Song ────────────────────────────────────────────────────────
  { id: 'm1', category: 'screen_and_song', difficulty: 'easy', question: 'How many strings does a standard guitar have?', answer: 'Six', accept: ['6'], funFact: 'A bass guitar usually has four.' },
  { id: 'm2', category: 'screen_and_song', difficulty: 'easy', question: 'Which instrument has black and white keys?', answer: 'Piano', accept: ['the piano', 'keyboard'], funFact: 'A full piano has eighty-eight keys.' },
  { id: 'm3', category: 'screen_and_song', difficulty: 'medium', question: 'Which band recorded Bohemian Rhapsody?', answer: 'Queen', funFact: 'It runs for almost six minutes and has no chorus.' },
  { id: 'm4', category: 'screen_and_song', difficulty: 'medium', question: 'Which Jamaican genre is Bob Marley most associated with?', answer: 'Reggae', funFact: 'He was born in Nine Mile, Saint Ann.' },
  { id: 'm5', category: 'screen_and_song', difficulty: 'easy', question: 'How many notes are in a musical octave?', answer: 'Eight', accept: ['8'], funFact: 'Octave comes from the Latin for eighth.' },
  { id: 'm6', category: 'screen_and_song', difficulty: 'medium', question: 'What is the highest female singing voice called?', answer: 'Soprano', funFact: 'The lowest male voice is the bass.' },

  // ── General ──────────────────────────────────────────────────────────────
  { id: 'gk1', category: 'general', difficulty: 'easy', question: 'How many days are in a leap year?', answer: '366', accept: ['three hundred and sixty six', 'three hundred sixty six'], funFact: 'The extra day is the twenty-ninth of February.' },
  { id: 'gk2', category: 'general', difficulty: 'easy', question: 'How many sides does a hexagon have?', answer: 'Six', accept: ['6'], funFact: 'Honeycomb cells are hexagonal because it wastes the least wax.' },
  { id: 'gk3', category: 'general', difficulty: 'easy', question: 'What colour do you get mixing blue and yellow?', answer: 'Green', funFact: 'Blue and yellow are both primary colours in paint.' },
  { id: 'gk4', category: 'general', difficulty: 'easy', question: 'How many minutes are in a full day?', answer: '1440', accept: ['one thousand four hundred and forty', 'fourteen forty'], funFact: 'That is twenty-four times sixty.' },
  { id: 'gk5', category: 'general', difficulty: 'medium', question: 'What is the most spoken language in the world by number of speakers?', answer: 'English', funFact: 'Counting native speakers only, Mandarin Chinese leads.' },
  { id: 'gk6', category: 'general', difficulty: 'easy', question: 'How many letters are in the English alphabet?', answer: '26', accept: ['twenty six', 'twenty-six'], funFact: 'Five of them are vowels.' },
  { id: 'gk7', category: 'general', difficulty: 'medium', question: 'What do you call a group of lions?', answer: 'Pride', accept: ['a pride'], funFact: 'A group of crows is called a murder.' },
  { id: 'gk9', category: 'general', difficulty: 'medium', question: 'Who wrote the novel Things Fall Apart?', answer: 'Chinua Achebe', accept: ['achebe'], funFact: 'It has been translated into more than fifty languages.' },
  { id: 'gk8', category: 'general', difficulty: 'medium', question: 'How many squares are on a chessboard?', answer: '64', accept: ['sixty four', 'sixty-four'], funFact: 'Eight rows of eight.' },
];

/** Every form of an answer that should be accepted, lowercased. */
export function acceptedAnswers(q: TriviaQuestion): string[] {
  return [q.answer, ...(q.accept ?? [])].map((a) => a.toLowerCase().trim()).filter(Boolean);
}

/**
 * Picks a question the room has not just had.
 *
 * The old picker was a bare random index into five questions, so a repeat was a
 * one-in-five event on every single round and rooms saw the same question twice
 * in a sitting. Anything in `recentIds` is skipped, and the rule relaxes rather
 * than failing when the bank runs dry.
 */
export function pickTriviaQuestion(
  recentIds: string[] = [],
  categories?: TriviaCategory[]
): TriviaQuestion {
  const inCategory = categories?.length
    ? TRIVIA_BANK.filter((q) => categories.includes(q.category))
    : TRIVIA_BANK;
  const pool = inCategory.length > 0 ? inCategory : TRIVIA_BANK;

  const unseen = pool.filter((q) => !recentIds.includes(q.id));
  const choices = unseen.length > 0 ? unseen : pool;
  return choices[Math.floor(Math.random() * choices.length)];
}

/** How many past questions to remember. Roughly a long session's worth. */
export const TRIVIA_HISTORY_WINDOW = 40;

export function rememberTrivia(recent: string[] | undefined, id: string): string[] {
  return [...(recent ?? []), id].slice(-TRIVIA_HISTORY_WINDOW);
}
