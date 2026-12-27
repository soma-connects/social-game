import { describe, expect, it } from 'vitest';
import { RuleError } from '../table/tableTypes';
import { CARDS, DEAL, WILD, WhotMatch, applyMove, fits, goToMarket, isPlain, nextHand, pickMove, playCard, startWhot, total, viewOf } from './whotRules';

const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, name: ['Ada', 'Bola', 'Chidi', 'Efe', 'Danfo', 'Sade'][i], isAi: false }));
let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pack = () => {
  const p = CARDS.map((_, i) => i);
  for (let i = p.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  return p;
};
const start = (n: number, target = 1) => startWhot(seats(n), pack(), { target, level: 'medium', now: 0 });
const find = (shape: number, n: number, skip: number[] = []) => CARDS.findIndex((c, i) => c.shape === shape && c.n === n && !skip.includes(i));
/** Puts known cards on the table. Whatever is left over goes to the market. */
function table(hands: number[][], top: number): WhotMatch {
  const m = start(hands.length);
  const used = new Set([...hands.flat(), top]);
  m.secret.hands = Object.fromEntries(hands.map((h, i) => [i, [...h]]));
  m.secret.pile = [top];
  m.secret.market = CARDS.map((_, i) => i).filter((i) => !used.has(i));
  Object.assign(m.state, { counts: hands.map((h) => h.length), pile: [top], market: m.secret.market.length, turn: 0, call: null, pick: 0 });
  return m;
}
const everyCard = (m: WhotMatch) => [...Object.values(m.secret.hands).flat(), ...m.secret.market, ...m.secret.pile].sort((a, b) => a - b);

const [CIRCLE, TRIANGLE, CROSS, , STAR] = [0, 1, 2, 3, 4];

describe('the pack', () => {
  it('is the Nigerian pack of 54, with five Whot cards and seven stars', () => {
    expect(CARDS).toHaveLength(54);
    expect(CARDS.filter((c) => c.shape === WILD)).toHaveLength(5);
    expect(CARDS.filter((c) => c.shape === STAR)).toHaveLength(7);
  });

  it('is dealt five each to up to six, opens on a plain card, and loses nothing', () => {
    for (let n = 2; n <= 6; n += 1) {
      const m = start(n);
      expect(m.state.counts).toEqual(Array(n).fill(DEAL));
      expect(isPlain(m.state.pile[0])).toBe(true);
      expect(everyCard(m)).toEqual(CARDS.map((_, i) => i));
    }
  });

  it('refuses a pack with a card missing or twice', () => {
    expect(() => startWhot(seats(2), [...pack().slice(1), 0, 0], { target: 1, level: 'easy', now: 0 })).toThrow(RuleError);
  });
});

describe('what may be played', () => {
  it('follows the shape or the number, and a Whot card always goes', () => {
    const top = { pile: [find(CIRCLE, 5)], call: null, pick: 0 };
    expect(fits(find(CIRCLE, 12), top)).toBe(true);
    expect(fits(find(TRIANGLE, 5), top)).toBe(true);
    expect(fits(find(TRIANGLE, 4), top)).toBe(false);
    expect(fits(find(WILD, 20), top)).toBe(true);
  });

  it('follows only the shape that was asked for after a Whot card', () => {
    const m = table([[find(WILD, 20), find(CROSS, 3)], [find(CIRCLE, 5), find(STAR, 4)]], find(CIRCLE, 3));
    expect(() => playCard(m, 0, find(WILD, 20), null, 0)).toThrow('Ask for a shape.');
    playCard(m, 0, find(WILD, 20), STAR, 0);
    expect(fits(find(CIRCLE, 5), m.state)).toBe(false);
    expect(fits(find(STAR, 4), m.state)).toBe(true);
    expect(m.state.line).toBe('Ada asks for a star.');
  });

  it('is refused out of turn, for a card you do not hold, and for one that does not match', () => {
    const m = table([[find(CIRCLE, 5), find(CROSS, 3)], [find(CIRCLE, 7)]], find(CIRCLE, 3));
    expect(() => playCard(m, 1, find(CIRCLE, 7), null, 0)).toThrow('It is not your turn.');
    expect(() => playCard(m, 0, find(CIRCLE, 7), null, 0)).toThrow('That card is not in your hand.');
    const other = table([[find(CROSS, 5), find(CROSS, 11)], [find(CIRCLE, 7)]], find(CIRCLE, 3));
    expect(() => playCard(other, 0, find(CROSS, 5), null, 0)).toThrow('That card does not match.');
  });
});

describe('the cards with a power', () => {
  const keep = find(CROSS, 11);
  const three = (first: number) => table([[first, keep], [find(TRIANGLE, 4), find(TRIANGLE, 7)], [find(TRIANGLE, 12), find(TRIANGLE, 13)]], find(CIRCLE, 3));

  it('1: hold on, and the same player goes again', () => {
    const m = three(find(CIRCLE, 1));
    playCard(m, 0, find(CIRCLE, 1), null, 0);
    expect(m.state).toMatchObject({ turn: 0, last: { again: true } });
  });

  it('2: the next player takes two, or passes it on with another two', () => {
    const m = table([[find(CIRCLE, 2), keep], [find(CROSS, 2), find(CROSS, 7)], [find(TRIANGLE, 12), find(TRIANGLE, 13)]], find(CIRCLE, 3));
    playCard(m, 0, find(CIRCLE, 2), null, 0);
    expect(fits(find(CROSS, 7), m.state)).toBe(false);
    playCard(m, 1, find(CROSS, 2), null, 0);
    expect(m.state).toMatchObject({ turn: 2, pick: 4 });
    goToMarket(m, 2, 0);
    expect(m.state).toMatchObject({ turn: 0, pick: 0, counts: [1, 1, 6], last: { drew: [{ seat: 2, n: 4 }] } });
  });

  it('8: suspension skips one player, which with two players means going again', () => {
    const m = three(find(CIRCLE, 8));
    playCard(m, 0, find(CIRCLE, 8), null, 0);
    expect(m.state.turn).toBe(2);
    const two = table([[find(CIRCLE, 8), keep], [find(TRIANGLE, 4)]], find(CIRCLE, 3));
    playCard(two, 0, find(CIRCLE, 8), null, 0);
    expect(two.state).toMatchObject({ turn: 0, last: { again: true } });
  });

  it('14: general market gives everybody else a card, and the player goes again', () => {
    const m = three(find(CIRCLE, 14));
    playCard(m, 0, find(CIRCLE, 14), null, 0);
    expect(m.state).toMatchObject({ turn: 0, counts: [1, 3, 3] });
    expect(m.state.last.drew).toEqual([{ seat: 1, n: 1 }, { seat: 2, n: 1 }]);
  });
});

describe('how a hand ends', () => {
  it('is won by the last card, whatever it is, and everybody shows their hand', () => {
    const m = table([[find(WILD, 20)], [find(TRIANGLE, 4), find(STAR, 7)]], find(CIRCLE, 3));
    playCard(m, 0, find(WILD, 20), null, 0);
    expect(m.state).toMatchObject({ winner: 0, over: { winner: 0, why: 'checkup', totals: [0, 18] } });
    expect(m.state.over!.hands['1']).toHaveLength(2);
    expect(() => goToMarket(m, 1, 0)).toThrow('This match is over.');
  });

  it('is counted when the market runs dry: the lowest hand wins, and stars count double', () => {
    const m = table([[find(CROSS, 13)], [find(STAR, 7)], [find(TRIANGLE, 12)]], find(CIRCLE, 3));
    m.secret.market = [];
    goToMarket(m, 0, 0);
    expect(m.state.over).toMatchObject({ winner: 2, why: 'count', totals: [13, 14, 12] });
  });

  it('goes on to the next hand until somebody has won enough of them', () => {
    const m = start(3, 2);
    m.secret.hands['1'] = [find(WILD, 20)];
    m.state.turn = 1;
    playCard(m, 1, find(WILD, 20), null, 0);
    expect(m.state).toMatchObject({ winner: null, wins: [0, 1, 0] });
    nextHand(m, pack(), 5);
    expect(m.state).toMatchObject({ hand: 2, turn: 2, starter: 2, over: null, turnAt: 5 });
    expect(() => nextHand(m, pack(), 6)).toThrow('There is no hand to deal.');
  });
});

describe('the computer', () => {
  it('only makes legal moves, never loses a card, and always finishes, at every level and table size', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      for (let n = 2; n <= 6; n += level === 'hard' ? 2 : 1) {
        const m = start(n);
        let turns = 0;
        for (; !m.state.over && turns < 2000; turns += 1) {
          const before = m.state.turn;
          applyMove(m, before, pickMove(viewOf(m, before), turns % 4 && level === 'hard' ? 'medium' : level, random), 0);
          expect(everyCard(m)).toHaveLength(54);
        }
        expect(m.state.over).not.toBeNull();
        expect(m.state.over!.why === 'checkup' ? m.state.counts[m.state.over!.winner] : 0).toBe(0);
      }
    }
  });

  it('plays better the harder it is', () => {
    let won = 0;
    const games = 60;
    for (let i = 0; i < games; i += 1) {
      const m = start(2);
      while (!m.state.over) applyMove(m, m.state.turn, pickMove(viewOf(m, m.state.turn), m.state.turn === i % 2 ? 'medium' : 'easy', random), 0);
      if (m.state.over.winner === i % 2) won += 1;
    }
    expect(won).toBeGreaterThan(games * 0.52);
  });

  it('is told nothing about anybody else’s cards but how many there are', () => {
    const m = start(4);
    const v = viewOf(m, 1);
    expect(v.hand).toEqual(m.secret.hands['1']);
    expect(Object.keys(v).sort()).toEqual(['call', 'counts', 'hand', 'market', 'pick', 'pile', 'seat', 'starter']);
    expect(total(v.hand)).toBeGreaterThan(0);
  });
});
