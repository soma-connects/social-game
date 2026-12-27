import { describe, expect, it } from 'vitest';
import { LUDO_COLOR_ORDER, TRACK_GRID_COORDS, canMoveLudoToken, chooseBestLudoMove, getLudoNextPosition, playLudoToken, rollLudo } from './ludoRules';
import { HOME, LANE, ROLL_MS, SENT_HOME_MS, positionAt, runMs, showTime, stepOf } from './ludoSteps';
import type { LudoColor, LudoRoomState, LudoToken } from './ludoTypes';

const here = () => false;
const pieces = (color: LudoColor, steps: number[]): LudoToken[] => steps.map((s, id) => ({ id, color, position: positionAt(color, s) }));

/** Red and green are people, the other two are bots. Steps are counted from each colour's own start. */
function match(steps: Partial<Record<LudoColor, number[]>> = {}, over: Partial<LudoRoomState> = {}): LudoRoomState {
  const yard = [-1, -1, -1, -1];
  return {
    players: LUDO_COLOR_ORDER.map((color, i) => ({ playerId: `p_${color}`, name: ['Ada', 'Bola', '', ''][i], color, isAi: i > 1 })),
    activeColor: 'red',
    diceValue: null,
    hasRolled: false,
    consecutiveSixes: 0,
    tokens: {
      red: pieces('red', steps.red ?? yard),
      green: pieces('green', steps.green ?? yard),
      yellow: pieces('yellow', steps.yellow ?? yard),
      blue: pieces('blue', steps.blue ?? yard),
    },
    winner: null,
    rankings: [],
    seq: 0,
    ...over,
  };
}
const stepsOf = (ls: LudoRoomState, color: LudoColor) => ls.tokens[color].map((t) => stepOf(color, t.position));

describe('the walk round the board', () => {
  it('comes back to the same step for every colour and every step', () => {
    for (const color of LUDO_COLOR_ORDER) for (let step = -1; step <= HOME; step += 1) expect(stepOf(color, positionAt(color, step))).toBe(step);
  });

  it('turns into the lane right after the square before it, not one square later', () => {
    // The last square of the shared track has to touch the first square of the lane.
    const firstOfLane: Record<LudoColor, [number, number]> = { red: [1, 7], green: [7, 1], yellow: [13, 7], blue: [7, 13] };
    for (const color of LUDO_COLOR_ORDER) {
      const last = TRACK_GRID_COORDS[positionAt(color, LANE - 1)];
      const [col, row] = firstOfLane[color];
      expect(Math.abs(last.col - col) + Math.abs(last.row - row)).toBe(1);
      expect(getLudoNextPosition(pieces(color, [LANE - 1])[0], 1)).toBe(100);
    }
  });

  it('needs a six to leave the yard and the exact number to come home', () => {
    const [yard, near, done] = pieces('green', [-1, 53, HOME]);
    expect([1, 5, 6].map((n) => canMoveLudoToken(yard, n))).toEqual([false, false, true]);
    expect([2, 3, 4].map((n) => canMoveLudoToken(near, n))).toEqual([true, true, false]);
    expect(canMoveLudoToken(done, 1)).toBe(false);
    expect(getLudoNextPosition(near, 3)).toBe(999);
    expect(getLudoNextPosition(yard, 6)).toBe(13);
  });
});

describe('rolling', () => {
  it('passes the turn when nothing can move, and says so', () => {
    const ls = match();
    expect(rollLudo(ls, 4, here)).toBeNull();
    expect(ls).toMatchObject({ activeColor: 'green', lastRoll: 4, roller: 'red', rollSeq: 1, diceValue: null, hasRolled: false });
    expect(ls.lastActionText).toBe('Ada rolled 4. Nothing could move.');
  });

  it('asks only when there is a real choice: horses on one square are the same move', () => {
    expect(rollLudo(match(), 6, here)?.id).toBe(0);
    expect(rollLudo(match({ red: [7, 7, -1, -1] }), 3, here)?.id).toBe(0);
    const ls = match({ red: [7, 9, -1, -1] });
    expect(rollLudo(ls, 3, here)).toBeNull();
    expect(ls).toMatchObject({ activeColor: 'red', hasRolled: true, diceValue: 3 });
  });

  it('takes the turn away on the third six in a row', () => {
    const ls = match({ red: [7, 9, -1, -1] }, { consecutiveSixes: 2 });
    expect(rollLudo(ls, 6, here)).toBeNull();
    expect(ls).toMatchObject({ activeColor: 'green', consecutiveSixes: 0 });
    expect(stepsOf(ls, 'red')).toEqual([7, 9, -1, -1]);
  });
});

describe('moving', () => {
  const play = (ls: LudoRoomState, id: number, roll: number) => {
    ls.seq = (ls.seq ?? 0) + 1;
    return playLudoToken(ls, ls.tokens[ls.activeColor][id], roll, here);
  };

  it('sends back whoever was on the square, and rolls again', () => {
    // Blue starts 39 squares after red, so red's step 9 is blue's step 22.
    const ls = match({ red: [5, -1, -1, -1], blue: [22, 22, -1, -1] });
    expect(play(ls, 0, 4).sentHome).toEqual(['blue', 'blue']);
    expect(stepsOf(ls, 'blue')).toEqual([-1, -1, -1, -1]);
    expect(ls.activeColor).toBe('red');
    expect(ls.lastMove).toMatchObject({ color: 'red', id: 0, hit: true, seq: 1 });
  });

  it('leaves everybody alone on a star', () => {
    const ls = match({ red: [4, -1, -1, -1], blue: [21, -1, -1, -1] });
    expect(play(ls, 0, 4).sentHome).toEqual([]);
    expect(stepsOf(ls, 'blue')[0]).toBe(21);
    expect(ls.activeColor).toBe('green');
  });

  it('rolls again after a six and after bringing one home, and not otherwise', () => {
    const again = (steps: number[], roll: number) => {
      const ls = match({ red: steps });
      play(ls, 0, roll);
      return ls.activeColor === 'red';
    };
    expect(again([10, -1, -1, -1], 6)).toBe(true);
    expect(again([54, -1, -1, -1], 2)).toBe(true);
    expect(again([10, -1, -1, -1], 5)).toBe(false);
  });

  it('ends the match when the fourth one is home', () => {
    const ls = match({ red: [54, HOME, HOME, HOME] });
    expect(play(ls, 0, 2).won).toBe(true);
    expect(ls).toMatchObject({ winner: 'red', rankings: ['red'], lastActionText: 'Ada brought the last horse home.' });
  });

  it('can be played to the end by four bots, and somebody always wins', () => {
    let seed = 7;
    const die = () => ((seed = (seed * 48271) % 2147483647) % 6) + 1;
    const ls = match({}, { players: match().players.map((p) => ({ ...p, isAi: true })) });
    for (let i = 0; i < 4000 && !ls.winner; i += 1) {
      const roll = die();
      const token = rollLudo(ls, roll, here) ?? (ls.hasRolled ? chooseBestLudoMove(ls.tokens[ls.activeColor], roll, ls.tokens) : null);
      if (token) playLudoToken(ls, token, roll, here);
      for (const color of LUDO_COLOR_ORDER) for (const s of stepsOf(ls, color)) expect(s >= -1 && s <= HOME).toBe(true);
    }
    expect(ls.winner).not.toBeNull();
  });
});

describe('how long the table needs', () => {
  it('is nothing for a turn that was only passed on', () => {
    expect(showTime(match({}, { seq: 4, rollSeq: 3, lastMove: { color: 'red', id: 0, from: 0, to: 3, hit: false, seq: 3 } }))).toBe(0);
    expect(showTime(match())).toBe(0);
  });

  it('adds the roll, the run and the horse that goes back', () => {
    const ls = match({ red: [5, -1, -1, -1], blue: [22, -1, -1, -1] });
    const only = rollLudo(ls, 4, here)!;
    playLudoToken(ls, only, 4, here);
    expect(showTime(ls)).toBe(ROLL_MS + runMs(5, 9) + SENT_HOME_MS);
  });
});
