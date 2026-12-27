import { describe, expect, it } from 'vitest';
import { BOARD_GRAPH, FINISH_NODE, walkBack, walkForward } from '@/lib/gameRules';
import { ROADS, SAYS, diceFor, forkFacts, graphPath, kindOf, legMs, planMove, type Kind } from './road';

const ids = Object.keys(BOARD_GRAPH).map(Number);
const all = (...kinds: Kind[]) => ids.filter((id) => kinds.includes(kindOf(id)));
/** The space some steps before another one, going back along the first road that leads there. */
const before = (id: number, steps: number) => walkBack(id, steps);
const nextTo = (a: number, b: number) => BOARD_GRAPH[a].next.includes(b) || BOARD_GRAPH[b].next.includes(a);

describe('the road', () => {
  it('has something to say about every space', () => {
    ids.forEach((id) => expect(SAYS[kindOf(id)].does).toBeTruthy());
    expect(kindOf(0)).toBe('start');
    expect(kindOf(FINISH_NODE)).toBe('finish');
  });

  it('covers every space, along real connections only', () => {
    const covered = new Set(ROADS.flatMap((r) => r.nodes));
    expect(ids.filter((id) => !covered.has(id))).toEqual([]);
    ROADS.forEach((r) => r.nodes.slice(1).forEach((id, i) => expect(BOARD_GRAPH[r.nodes[i]].next).toContain(id)));
  });

  it('finds a way between two spaces in either direction', () => {
    ids.filter((id) => id !== 0).forEach((id) => {
      for (const path of [graphPath(0, id), graphPath(id, 0)]) path.slice(1).forEach((to, i) => expect(nextTo(path[i], to)).toBe(true));
    });
    expect(graphPath(5, 5)).toEqual([5]);
  });
});

describe('a fork', () => {
  it('shows both ways from left to right, each in a colour and with a name of its own', () => {
    const forks = ids.filter((id) => BOARD_GRAPH[id].next.length > 1);
    expect(forks).toHaveLength(2);
    forks.forEach((id) => {
      const ways = forkFacts(id);
      expect(ways.map((w) => w.node).sort()).toEqual([...BOARD_GRAPH[id].next].sort());
      expect(new Set(ways.map((w) => w.ink)).size).toBe(2);
      expect(new Set(ways.map((w) => w.through)).size).toBe(2);
      expect(ways.map((w) => w.way).sort()).toEqual(['long', 'short']);
      ways.forEach((w) => w.spaces.forEach((kind) => expect(SAYS[kind].badge).toBeTruthy()));
    });
    // Measured on the finished worlds: these two leave to the left of somebody looking down the road.
    expect(forks.map((id) => forkFacts(id)[0].node).sort()).toEqual([33, 72]);
  });
});

describe('how a piece got somewhere', () => {
  it('stays put when nothing happened', () => expect(planMove(4, 4, null)).toEqual([]));

  it('walks to where the dice took it', () => {
    const legs = planMove(0, walkForward(0, 5), null);
    expect(legs.map((l) => l.how)).toEqual(['walk']);
    expect(legs[0].path).toHaveLength(6);
  });

  it('walks into a wormhole before it is thrown out of the other end', () => {
    all('wormhole').forEach((hole) => {
      const from = before(hole, 2), legs = planMove(from, walkForward(hole, 5), { kind: 'wormhole', from, to: walkForward(hole, 5) });
      expect(legs.map((l) => l.how)).toEqual(['walk', 'warp']);
      expect(legs[0].path.at(-1)).toBe(hole);
      expect(legs[1].path[0]).toBe(hole);
    });
  });

  it('walks onto an asteroid field or a mine before it is knocked back', () => {
    all('asteroids', 'trap').forEach((id) => {
      const from = before(id, 2), to = walkBack(id, 3), legs = planMove(from, to, { kind: 'asteroid', from, to });
      expect(legs.map((l) => l.how)).toEqual(['walk', 'knocked']);
      expect(legs[0].path.at(-1)).toBe(id);
      expect(legs[1].by).toBe(kindOf(id) === 'trap' ? 'mine' : 'rock');
      expect(legs[1].path.at(-1)).toBe(to);
    });
  });

  it('is thrown back from where it stands after a failed dare', () => {
    all('dare').forEach((id) => {
      const to = walkBack(id, 6), legs = planMove(id, to, { kind: 'asteroid', from: id, to });
      expect(legs.map((l) => l.how)).toEqual(['knocked']);
      expect(legs[0].path[0]).toBe(id);
    });
  });

  it('flies all the way home when a mine took the last life', () => {
    const from = walkForward(0, 14), legs = planMove(from, 0, { kind: 'bomb', from, to: 0 });
    expect(legs).toEqual([{ how: 'home', path: [from, 0] }]);
  });

  it('gives every part of a journey time to be seen, and no walk forever', () => {
    expect(legMs({ how: 'walk', path: [0, 24] })).toBeGreaterThan(300);
    expect(legMs({ how: 'walk', path: graphPath(0, walkForward(0, 19)) })).toBeLessThan(7000);
  });
});

describe('the dice', () => {
  it('always add up to what was rolled', () => {
    for (let total = 2; total <= 12; total += 1) for (let seed = 0; seed < 12; seed += 1) {
      const dice = diceFor(total, seed);
      expect(dice[0] + dice[1]).toBe(total);
      dice.forEach((d) => expect(d >= 1 && d <= 6).toBe(true));
    }
  });
  it('are the same on every screen', () => expect(diceFor(7, 1766)).toEqual(diceFor(7, 1766)));
});
