import { BotLevel, RuleError, TableSeat, nextSeat } from '../table/tableTypes';
import { known } from './dictionary';

/**
 * The referee for Words: letter tiles on a board of 15 by 15. From the skill-games project, opened up
 * to four players. Our own board, letters and scores.
 */

/** Letter: how many there are, and the points. '?' is a blank: any letter, worth nothing. */
const LETTERS: Record<string, [number, number]> = {
  a: [9, 1], b: [2, 3], c: [3, 3], d: [4, 2], e: [11, 1], f: [2, 4], g: [3, 2], h: [3, 3], i: [8, 1], j: [1, 8], k: [2, 5], l: [4, 2], m: [3, 3], n: [6, 1],
  o: [8, 1], p: [3, 3], q: [1, 9], r: [6, 1], s: [5, 1], t: [7, 1], u: [4, 2], v: [2, 5], w: [2, 4], x: [1, 7], y: [2, 3], z: [1, 9], '?': [2, 0],
};
/** Every tile is known by its place in this list. */
export const TILES: readonly string[] = Object.entries(LETTERS).flatMap(([letter, [n]]) => Array<string>(n).fill(letter));
export const POINTS: Record<string, number> = Object.fromEntries(Object.entries(LETTERS).map(([letter, [, points]]) => [letter, points]));

export const SIZE = 15;
export const RACK = 7;
export const MIDDLE = 112;
export const MOST_SEATS = 4;
/** Extra for using all seven tiles in one go. */
export const FULL = 40;

/** One quarter of the board, mirrored to make the rest: d and t count the letter two or three times, D and T the word. */
const QUARTER = ['..T....d', '.D...t..', 'T..d...t', '..d.D...', '...D..d.', '.t...d..', '....d...', 'd.t.....'];
export type Bonus = '.' | 'd' | 't' | 'D' | 'T';
export const BONUS: readonly Bonus[] = Array.from({ length: 225 }, (_, i) => {
  const [r, c] = [Math.floor(i / 15), i % 15];
  return QUARTER[Math.min(r, 14 - r)][Math.min(c, 14 - c)] as Bonus;
});

/** The board is one string of 225: a dot, a letter, or a capital where a blank stands for that letter. */
export const EMPTY_BOARD = '.'.repeat(225);
export interface Cell {
  letter: string;
  blank: boolean;
}
export const cellsOf = (board: string): (Cell | null)[] => [...board].map((c) => (c === '.' ? null : { letter: c.toLowerCase(), blank: c !== c.toLowerCase() }));

/** A tile on its way to the board. `letter` is only needed for a blank. */
export interface Placed {
  square: number;
  tile: number;
  letter?: string;
}
export interface Scored {
  text: string;
  squares: number[];
  score: number;
  known: boolean;
}
export interface Verdict {
  words: Scored[];
  score: number;
  full: boolean;
  /** Why it cannot be played. */
  error: string | null;
}

/** The whole run of tiles through a square, in one direction: 1 across, 15 down. */
function run(cells: (Cell | null)[], square: number, step: number): number[] {
  const same = (a: number) => step === 15 || Math.floor(a / 15) === Math.floor(square / 15);
  let s = square;
  while (s - step >= 0 && same(s - step) && cells[s - step]) s -= step;
  const out: number[] = [];
  for (; s < 225 && same(s) && cells[s]; s += step) out.push(s);
  return out;
}

/** Would these tiles make a legal move? Says what it scores, or why not. */
export function judge(board: string, placed: Placed[]): Verdict {
  const no = (error: string, words: Scored[] = [], score = 0): Verdict => ({ words, score, full: false, error });
  if (!placed.length) return no('Place some tiles first.');
  const cells = cellsOf(board);
  const first = board === EMPTY_BOARD;
  const fresh = new Set<number>();
  for (const { square, tile, letter } of placed) {
    if (!Number.isInteger(square) || square < 0 || square > 224 || cells[square]) return no('That square is taken.');
    const blank = TILES[tile] === '?';
    const l = blank ? letter : TILES[tile];
    if (!l || !/^[a-z]$/.test(l)) return no('Choose a letter for the blank.');
    cells[square] = { letter: l, blank };
    fresh.add(square);
  }
  const rows = new Set(placed.map((p) => Math.floor(p.square / 15)));
  const cols = new Set(placed.map((p) => p.square % 15));
  if (rows.size > 1 && cols.size > 1) return no('Tiles must be in one straight line.');
  const start = placed[0].square;
  const step = placed.length > 1 ? (rows.size === 1 ? 1 : 15) : run(cells, start, 1).length > 1 ? 1 : 15;
  const main = run(cells, start, step);
  if (![...fresh].every((s) => main.includes(s))) return no('There is a gap between your tiles.');
  if (first && !fresh.has(MIDDLE)) return no('The first word must cover the star in the middle.');
  if (first && placed.length < 2) return no('The first word needs two letters or more.');
  const lines = [main, ...[...fresh].map((s) => run(cells, s, 16 - step))].filter((l) => l.length > 1);
  if (!first && !lines.some((l) => l.some((s) => !fresh.has(s)))) return no('Your tiles must touch a word on the board.');

  const full = placed.length === RACK;
  let score = full ? FULL : 0;
  const words = lines.map((squares): Scored => {
    let [sum, times] = [0, 1];
    for (const s of squares) {
      const { letter, blank } = cells[s]!;
      const b = fresh.has(s) ? BONUS[s] : '.';
      sum += (blank ? 0 : POINTS[letter]) * (b === 'd' ? 2 : b === 't' ? 3 : 1);
      times *= b === 'D' ? 2 : b === 'T' ? 3 : 1;
    }
    score += sum * times;
    const text = squares.map((s) => cells[s]!.letter).join('');
    return { text, squares, score: sum * times, known: known(text) > 0 };
  });
  const wrong = words.filter((w) => !w.known).map((w) => w.text.toUpperCase());
  return { words, score, full, error: wrong.length ? `${wrong.join(' and ')} ${wrong.length > 1 ? 'are' : 'is'} not in the word list.` : null };
}

export interface WordsEvent {
  kind: 'deal' | 'word' | 'swap' | 'pass';
  seat: number;
  words: string[];
  score: number;
  /** The squares that were filled. */
  squares: number[];
  /** Tiles drawn from the bag afterwards. */
  drew: number;
}

/** What everybody in the room may see. */
export interface WordsState {
  seats: TableSeat[];
  level: BotLevel;
  board: string;
  bag: number;
  counts: number[];
  scores: number[];
  /** The best single move of each seat, which settles a draw. */
  best: number[];
  turn: number;
  turnAt: number;
  /** Turns in a row without a word. */
  quiet: number;
  over: { winner: number; why: 'out' | 'still'; rest: number[]; hands: Record<string, number[]> } | null;
  last: WordsEvent;
  line: string;
  seq: number;
  /** Everybody's own tiles, each locked with that player's key. */
  sealed: Record<string, string>;
}
export interface WordsSecret {
  hands: Record<string, number[]>;
  bag: number[];
}
export interface WordsMatch {
  state: WordsState;
  secret: WordsSecret;
}

/** This many turns in a row without a word end the match. */
const still = (seats: number) => Math.max(6, seats * 2);

export function startWords(seats: TableSeat[], bag: number[], options: { level: BotLevel; now: number }): WordsMatch {
  if (bag.length !== TILES.length || new Set(bag).size !== TILES.length || bag.some((id) => !TILES[id])) throw new RuleError('That is not a full bag.');
  const rest = [...bag];
  const hands = Object.fromEntries(seats.map((_, seat) => [seat, rest.splice(0, RACK)]));
  const match: WordsMatch = {
    state: {
      seats,
      level: options.level,
      board: EMPTY_BOARD,
      bag: 0,
      counts: [],
      scores: seats.map(() => 0),
      best: seats.map(() => 0),
      turn: 0,
      turnAt: options.now,
      quiet: 0,
      over: null,
      last: { kind: 'deal', seat: 0, words: [], score: 0, squares: [], drew: 0 },
      line: `${seats[0].name} goes first.`,
      seq: 0,
      sealed: {},
    },
    secret: { hands, bag: rest },
  };
  publish(match);
  return match;
}

function publish({ state, secret }: WordsMatch): void {
  state.counts = state.seats.map((_, seat) => secret.hands[seat].length);
  state.bag = secret.bag.length;
  state.seq += 1;
}

function check({ state }: WordsMatch, seat: number): void {
  if (state.over) throw new RuleError('This match is over.');
  if (state.turn !== seat) throw new RuleError('It is not your turn.');
}

const draw = ({ secret }: WordsMatch, seat: number, n: number) => {
  const got = secret.bag.splice(0, n);
  secret.hands[seat].push(...got);
  return got.length;
};

export function playWord(match: WordsMatch, seat: number, placed: Placed[], now: number): void {
  const { state, secret } = match;
  check(match, seat);
  const hand = secret.hands[seat];
  const ids = placed.map((p) => p.tile);
  if (new Set(ids).size !== ids.length || !ids.every((id) => hand.includes(id))) throw new RuleError('You do not have those tiles.');
  const verdict = judge(state.board, placed);
  if (verdict.error) throw new RuleError(verdict.error);

  const board = [...state.board];
  for (const { square, tile, letter } of placed) board[square] = TILES[tile] === '?' ? letter!.toUpperCase() : TILES[tile];
  state.board = board.join('');
  state.scores[seat] += verdict.score;
  state.best[seat] = Math.max(state.best[seat], verdict.score);
  state.quiet = 0;
  secret.hands[seat] = hand.filter((id) => !ids.includes(id));
  const drew = draw(match, seat, ids.length);
  state.last = { kind: 'word', seat, words: verdict.words.map((w) => w.text), score: verdict.score, squares: placed.map((p) => p.square), drew };
  state.line = `${state.seats[seat].name} played ${verdict.words[0].text.toUpperCase()} for ${verdict.score}.${verdict.full ? ' All seven tiles!' : ''}`;
  close(match, seat, now);
}

/** Puts tiles back and takes as many new ones. `random(n)` gives 0 to n - 1. */
export function swapTiles(match: WordsMatch, seat: number, ids: number[], random: (n: number) => number, now: number): void {
  const { state, secret } = match;
  check(match, seat);
  if (secret.bag.length < RACK) throw new RuleError('There are too few tiles left to swap.');
  const hand = secret.hands[seat];
  if (!ids.length || new Set(ids).size !== ids.length || !ids.every((id) => hand.includes(id))) throw new RuleError('You do not have those tiles.');
  secret.hands[seat] = hand.filter((id) => !ids.includes(id));
  const drew = draw(match, seat, ids.length);
  for (const id of ids) secret.bag.splice(random(secret.bag.length + 1), 0, id);
  state.quiet += 1;
  state.last = { kind: 'swap', seat, words: [], score: 0, squares: [], drew };
  state.line = `${state.seats[seat].name} swapped ${drew} ${drew > 1 ? 'tiles' : 'tile'}.`;
  close(match, seat, now);
}

export function pass(match: WordsMatch, seat: number, now: number): void {
  const { state } = match;
  check(match, seat);
  state.quiet += 1;
  state.last = { kind: 'pass', seat, words: [], score: 0, squares: [], drew: 0 };
  state.line = `${state.seats[seat].name} passed.`;
  close(match, seat, now);
}

function close(match: WordsMatch, seat: number, now: number): void {
  const { state, secret } = match;
  state.turn = nextSeat(seat, state.seats.length);
  state.turnAt = now;
  const out = !secret.hands[seat].length;
  if (out || state.quiet >= still(state.seats.length)) finish(match, out ? seat : null);
  publish(match);
}

/** Tiles left over come off your score. Whoever went out gets everybody else's. */
function finish({ state, secret }: WordsMatch, out: number | null): void {
  const rest = state.seats.map((_, seat) => secret.hands[seat].reduce((sum, id) => sum + POINTS[TILES[id]], 0));
  state.scores = state.scores.map((score, seat) => score - rest[seat]);
  if (out !== null) state.scores[out] += rest.reduce((a, b) => a + b, 0);
  // Level: the best single move wins, then whoever went later.
  const [winner] = state.seats.map((_, seat) => seat).sort((a, b) => state.scores[b] - state.scores[a] || state.best[b] - state.best[a] || b - a);
  state.over = { winner, why: out === null ? 'still' : 'out', rest, hands: structuredClone(secret.hands) };
}
