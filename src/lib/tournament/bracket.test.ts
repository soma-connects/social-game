import { describe, expect, it } from 'vitest';
import {
  ARRIVE_MS, REPLAY_ARRIVE_MS, Tournament, applyDeadlines, arrive, currentMatch, joinTournament, leaveTournament,
  openTournament, recordGame, restartGame, roundName, startTournament, viewTournament,
} from './bracket';

const person = (n: number) => ({ pid: `p${n}`, uid: `secret-${n}`, name: `Player ${n}` });
let rooms = 0;
const room = () => `R${(rooms += 1)}`;

function make(players: number, start = true): Tournament {
  const t = openTournament('ABC234', person(1), 8, 'blitz_5m', 0);
  for (let i = 2; i <= players; i += 1) joinTournament(t, person(i));
  if (start) startTournament(t, 0, () => 0.42);
  return t;
}
const ready = (t: Tournament) => t.matches.find((m) => m.status === 'ready')!;
const bothArrive = (t: Tournament, m = ready(t), now = 0) => {
  arrive(t, m.a!, room, now);
  return arrive(t, m.b!, room, now);
};

describe('entering', () => {
  it('takes each person once, up to the limit, and tells namesakes apart', () => {
    const t = openTournament('ABC234', person(1), 4, 'blitz_5m', 0);
    joinTournament(t, person(1));
    expect(t.entrants).toHaveLength(1);
    joinTournament(t, { ...person(2), name: 'player 1' });
    expect(t.entrants[1].name).toBe('player 1 2');
    joinTournament(t, person(3));
    joinTournament(t, person(4));
    expect(() => joinTournament(t, person(5))).toThrow('full');
  });

  it('lets people leave before the start and not after, but never the organiser', () => {
    const t = make(3, false);
    leaveTournament(t, 'secret-2');
    expect(t.uids).toEqual(['secret-1', 'secret-3']);
    expect(() => leaveTournament(t, 'secret-1')).toThrow();
    startTournament(t, 0);
    expect(() => leaveTournament(t, 'secret-3')).toThrow();
    expect(() => joinTournament(t, person(9))).toThrow('started');
  });

  it('needs two players', () => expect(() => startTournament(make(1, false), 0)).toThrow('at least 2'));
});

describe('the bracket', () => {
  it('works for every number of players, with nobody drawn against nobody', () => {
    for (let n = 2; n <= 8; n += 1) {
      const t = make(n);
      const first = t.matches.filter((m) => m.round === 1);
      const size = first.length * 2;
      expect(t.matches).toHaveLength(size - 1);
      expect(first.flatMap((m) => [m.a, m.b]).filter(Boolean).sort()).toEqual(t.entrants.map((e) => e.pid).sort());
      expect(first.filter((m) => m.note === 'Free pass')).toHaveLength(size - n);
      expect(first.every((m) => m.a || m.b)).toBe(true);
    }
  });

  it('plays through to one winner who never lost', () => {
    for (let n = 2; n <= 8; n += 1) {
      const t = make(n);
      const lost = new Set<string>();
      for (let i = 0; t.status === 'running'; i += 1) {
        expect(i).toBeLessThan(10);
        const m = bothArrive(t);
        const loser = m.game![i % 2 ? 'white' : 'black'];
        lost.add(loser);
        recordGame(t, m.game!.roomId, i % 2 ? 'b' : 'w', 'Checkmate', 0);
        expect(currentMatch(t, loser)).toBeNull();
      }
      expect(lost.size).toBe(n - 1);
      expect(lost.has(t.winner!)).toBe(false);
    }
  });

  it('names its rounds', () => expect([1, 2, 3].map((r) => roundName(r, 3))).toEqual(['Quarter-finals', 'Semi-finals', 'Final']));
});

describe('a match', () => {
  it('starts when the second player arrives, and gives a reload the same game', () => {
    const t = make(2);
    const m = ready(t);
    expect(arrive(t, m.a!, room, 1).status).toBe('ready');
    expect(arrive(t, m.a!, room, 2).status).toBe('ready');
    const id = arrive(t, m.b!, room, 3).game!.roomId;
    expect(arrive(t, m.a!, room, 4).game!.roomId).toBe(id);
  });

  it('counts a result once, and only for the game being played', () => {
    const t = make(4);
    const m = bothArrive(t);
    const id = m.game!.roomId;
    expect(recordGame(t, 'other', 'w', 'x', 0)).toBeNull();
    recordGame(t, id, 'w', 'Checkmate', 0);
    const winner = m.winner;
    expect(recordGame(t, id, 'b', 'Checkmate', 0)).toBeNull();
    expect(m.winner).toBe(winner);
  });

  it('replays a draw faster with colours swapped, and a third draw sends Black through', () => {
    const t = make(2);
    const played = [0, 1, 2].map(() => {
      const m = bothArrive(t);
      const game = { ...m.game! };
      recordGame(t, game.roomId, 'draw', 'Stalemate', 0);
      return game;
    });
    expect(played.map((g) => g.clock)).toEqual(['blitz_5m', 'blitz_3m', 'bullet_1m']);
    expect(played[1].white).toBe(played[0].black);
    expect(played[2].white).toBe(played[0].white);
    expect(t.winner).toBe(played[2].black);
  });

  it('can start its game again if the room was lost', () => {
    const t = make(2);
    const m = bothArrive(t);
    expect(restartGame(t, m.game!.roomId, 50)).toBe(true);
    expect([m.status, m.deadline, m.games.length]).toEqual(['ready', 50 + REPLAY_ARRIVE_MS, 0]);
  });
});

describe('nobody can hold it up', () => {
  it('sends through whoever turned up', () => {
    const t = make(4);
    const m = ready(t);
    arrive(t, m.b!, room, 0);
    expect(applyDeadlines(t, ARRIVE_MS - 1)).toBe(false);
    applyDeadlines(t, ARRIVE_MS);
    expect([m.winner, m.note]).toEqual([m.b, 'The other player did not turn up']);
  });

  it('finishes even if every single player disappears', () => {
    const t = make(8);
    let now = 0;
    for (let i = 0; t.status === 'running'; i += 1) {
      expect(i).toBeLessThan(5);
      now += ARRIVE_MS;
      applyDeadlines(t, now);
    }
    expect(t.winner).toBeTruthy();
  });

  it('gives the next round its full time, however late the last one was looked at', () => {
    const t = make(4);
    applyDeadlines(t, 24 * 3600_000);
    const final = t.matches.find((m) => m.round === 2)!;
    expect([final.status, final.deadline]).toEqual(['ready', 24 * 3600_000 + ARRIVE_MS]);
  });

  it('never ends a game that is being played', () => {
    const t = make(2);
    bothArrive(t);
    expect(applyDeadlines(t, 1e12)).toBe(false);
  });
});

describe('what browsers see', () => {
  it('has the bracket and who you are, and nobody’s sign-in', () => {
    const t = make(4);
    const m = bothArrive(t);
    const view = viewTournament(t, 'secret-1', 7);
    expect([view.me, view.organiser, viewTournament(t, null, 7).me]).toEqual(['p1', true, null]);
    expect(JSON.stringify(view)).not.toContain('secret-');
    expect(view.matches.find((x) => x.id === m.id)!.roomId).toBe(m.game!.roomId);
  });
});
