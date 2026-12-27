import { beforeAll, describe, expect, it } from 'vitest';
import { known } from './dictionary';
import { loadWords } from './serverWords';
import { findMoves, pickWord } from './wordsBot';
import { BONUS, EMPTY_BOARD, FULL, MIDDLE, POINTS, Placed, TILES, WordsMatch, judge, pass, playWord, startWords, swapTiles } from './wordsRules';

beforeAll(loadWords);

let seed = 11;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const below = (n: number) => Math.floor(random() * n);
const bag = () => {
  const b = TILES.map((_, i) => i);
  for (let i = b.length - 1; i > 0; i -= 1) {
    const j = below(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, name: ['Ada', 'Bola', 'Chidi', 'Efe'][i], isAi: false }));
/** The tiles that spell a word, with a star for a blank: 'c*t' and 'a'. */
const tilesFor = (word: string, skip: number[] = []) => {
  const used = [...skip];
  return [...word].map((l) => {
    const id = TILES.findIndex((t, i) => t === (l === '*' ? '?' : l) && !used.includes(i));
    used.push(id);
    return id;
  });
};
const lay = (word: string, from: number, step: number, blanks = ''): Placed[] => tilesFor(word).map((tile, i) => ({ square: from + i * step, tile, ...(word[i] === '*' ? { letter: blanks[0] } : {}) }));
/** A match where the first player holds these tiles. */
const holding = (word: string, n = 2): WordsMatch => {
  const m = startWords(seats(n), bag(), { level: 'medium', now: 0 });
  m.secret.hands['0'] = tilesFor(word);
  return m;
};
const everyTile = (m: WordsMatch) => Object.values(m.secret.hands).flat().length + m.secret.bag.length + [...m.state.board].filter((c) => c !== '.').length;

describe('the word list', () => {
  it('knows common words, and not nonsense', () => {
    expect(known('house')).toBe(3);
    expect(['qi', 'zebra', 'the'].map((w) => known(w) > 0)).toEqual([true, true, true]);
    expect(['hous', 'zzzz', 'xq', ''].map(known)).toEqual([0, 0, 0, 0]);
  });
});

describe('the board', () => {
  it('has 105 tiles and the same bonuses in all four corners', () => {
    expect(TILES).toHaveLength(105);
    for (let i = 0; i < 225; i += 1) expect(BONUS[i]).toBe(BONUS[224 - i]);
    expect(BONUS[MIDDLE]).toBe('.');
  });
});

describe('judging a move', () => {
  it('needs the first word to cover the middle, with two letters or more, in one line without a gap', () => {
    expect(judge(EMPTY_BOARD, lay('cat', 0, 1)).error).toMatch(/middle/);
    expect(judge(EMPTY_BOARD, lay('a', MIDDLE, 1)).error).toMatch(/two letters/);
    expect(judge(EMPTY_BOARD, []).error).toMatch(/Place some tiles/);
    const bent = lay('cat', MIDDLE, 1);
    bent[2].square += 15;
    expect(judge(EMPTY_BOARD, bent).error).toMatch(/straight line/);
    const gap = lay('cat', MIDDLE, 1);
    gap[2].square += 1;
    expect(judge(EMPTY_BOARD, gap).error).toMatch(/gap/);
  });

  it('scores the letters, the bonus squares and every word that is made', () => {
    const m = holding('cat');
    playWord(m, 0, lay('cat', MIDDLE, 1), 0);
    expect(m.state.scores[0]).toBe(POINTS.c + POINTS.a + POINTS.t);
    // An S at the end of CAT that also starts a word going down makes two words at once.
    const verdict = judge(m.state.board, lay('so', MIDDLE + 3, 15));
    expect(verdict.words.map((w) => w.text).sort()).toEqual(['cats', 'so']);
    expect(verdict.error).toBeNull();
  });

  it('gives nothing for a blank, and forty more for all seven', () => {
    const blank = judge(EMPTY_BOARD, [{ square: MIDDLE, tile: TILES.indexOf('?'), letter: 'a' }, { square: MIDDLE + 1, tile: TILES.indexOf('t') }]);
    expect(blank).toMatchObject({ score: POINTS.t, error: null });
    const all = judge(EMPTY_BOARD, lay('strange', MIDDLE - 3, 1));
    expect(all.full).toBe(true);
    expect(all.score).toBeGreaterThan(FULL);
  });

  it('says which word is not one, and refuses a move that touches nothing', () => {
    expect(judge(EMPTY_BOARD, lay('tca', MIDDLE, 1)).error).toBe('TCA is not in the word list.');
    const m = holding('cat');
    playWord(m, 0, lay('cat', MIDDLE, 1), 0);
    expect(judge(m.state.board, lay('dog', 0, 1)).error).toMatch(/touch a word/);
  });
});

describe('turns', () => {
  it('go round the table, and only with tiles you hold', () => {
    const m = holding('cat', 3);
    expect(() => playWord(m, 1, lay('cat', MIDDLE, 1), 0)).toThrow('It is not your turn.');
    expect(() => playWord(m, 0, lay('dog', MIDDLE, 1), 0)).toThrow('You do not have those tiles.');
    playWord(m, 0, lay('cat', MIDDLE, 1), 9);
    expect(m.state).toMatchObject({ turn: 1, turnAt: 9, line: `Ada played CAT for ${POINTS.c + POINTS.a + POINTS.t}.` });
    pass(m, 1, 10);
    pass(m, 2, 11);
    expect(m.state).toMatchObject({ turn: 0, quiet: 2 });
  });

  it('swap keeps every tile in play', () => {
    const m = startWords(seats(2), bag(), { level: 'medium', now: 0 });
    const gone = m.secret.hands['0'].slice(0, 3);
    swapTiles(m, 0, gone, below, 0);
    expect(m.secret.hands['0']).toHaveLength(7);
    expect(everyTile(m)).toBe(TILES.length);
    expect(gone.every((id) => m.secret.bag.includes(id) || m.secret.hands['0'].includes(id))).toBe(true);
  });

  it('end when nobody plays a word for long enough, and what is left comes off', () => {
    const m = startWords(seats(4), bag(), { level: 'medium', now: 0 });
    for (let i = 0; i < 8; i += 1) pass(m, i % 4, 0);
    expect(m.state.over).toMatchObject({ why: 'still' });
    expect(m.state.scores).toEqual(m.state.over!.rest.map((r) => (r ? -r : 0)));
    expect(m.state.over!.winner).toBe(m.state.scores.indexOf(Math.max(...m.state.scores)));
  });

  it('end when a rack is empty and the bag is too, and the leftovers go to whoever is out', () => {
    const m = holding('cat', 3);
    m.secret.bag = [];
    const left = [1, 2].map((s) => m.secret.hands[s].reduce((sum, id) => sum + POINTS[TILES[id]], 0));
    playWord(m, 0, lay('cat', MIDDLE, 1), 0);
    expect(m.state.over).toMatchObject({ why: 'out', winner: 0 });
    expect(m.state.scores[0]).toBe(POINTS.c + POINTS.a + POINTS.t + left[0] + left[1]);
  });
});

describe('the computer', () => {
  it('finds moves that the referee agrees with, down to the score', () => {
    const m = holding('cat');
    playWord(m, 0, lay('cat', MIDDLE, 1), 0);
    const hand = tilesFor('sohe*rn');
    const moves = findMoves(m.state.board, hand, 1);
    expect(moves.length).toBeGreaterThan(100);
    for (const move of moves.filter((_, i) => i % 37 === 0)) {
      const placed = move.tiles.map((t) => ({ square: t.square, tile: t.blank ? TILES.indexOf('?') : TILES.indexOf(String.fromCharCode(97 + t.letter)), letter: String.fromCharCode(97 + t.letter) }));
      expect(judge(m.state.board, placed)).toMatchObject({ error: null, score: move.score });
    }
  });

  it('plays whole matches at every level without losing a tile', () => {
    for (const [i, level] of (['easy', 'medium', 'hard'] as const).entries()) {
      const m = startWords(seats(2 + i), bag(), { level, now: 0 });
      let turns = 0;
      for (; !m.state.over && turns < 300; turns += 1) {
        const { turn } = m.state;
        const move = pickWord({ board: m.state.board, hand: m.secret.hands[turn], bag: m.state.bag }, level, random);
        if (move.kind === 'word') playWord(m, turn, move.placed, 0);
        else if (move.kind === 'swap') swapTiles(m, turn, move.ids, below, 0);
        else pass(m, turn, 0);
        expect(everyTile(m)).toBe(TILES.length);
      }
      expect(m.state.over).not.toBeNull();
      expect(Math.max(...m.state.scores)).toBeGreaterThan(60);
    }
  });
});
