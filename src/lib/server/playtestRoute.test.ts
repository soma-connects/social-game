import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Drives the real room API through the problems a playtest turned up, with only storage
 * replaced: what a round does to the people who played it, and where trivia
 * comes from.
 */

const store = vi.hoisted(() => ({
  rooms: new Map<string, any>(),
  secrets: new Map<string, { tokens: Record<string, string> }>(),
}));

vi.mock('@/lib/firebase/server', () => ({ verifyUid: async () => null, adminDb: {} }));
vi.mock('@/lib/server/sessionArchive', () => ({
  newSessionId: () => 'test-session',
  recordSessionCreated: async () => {},
  recordSessionStarted: async () => {},
  recordSessionCompleted: async () => {},
}));
vi.mock('@/lib/server/matchArchive', () => ({ archiveMatch: async () => {} }));
vi.mock('@/lib/server/aiHost', () => ({
  generateTriviaFromAi: async () => null,
  askHost: async () => null,
  coerceVibe: (vibe: unknown) => vibe ?? 'classic_party',
  generateChallenge: async () => ({ challenge: 'x', hostLine: 'y' }),
  judgeAnswer: async () => null,
}));

vi.mock('@/lib/server/roomServer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/roomServer')>();
  return {
    ...actual,
    readRoom: async (roomId: string) => {
      const room = store.rooms.get(roomId);
      return room ? structuredClone(room) : null;
    },
    writeRoom: async (room: { roomId: string }) => {
      store.rooms.set(room.roomId, structuredClone(room));
      return structuredClone(room);
    },
    readSecrets: async (roomId: string) => {
      let secrets = store.secrets.get(roomId);
      if (!secrets) {
        secrets = { tokens: {} };
        store.secrets.set(roomId, secrets);
      }
      return secrets;
    },
    writeSecrets: async (roomId: string, secrets: { tokens: Record<string, string> }) => {
      store.secrets.set(roomId, secrets);
    },
  };
});

import { POST } from '@/app/api/room/[roomId]/route';

type Who = { id: string; token: string };

let counter = 0;

async function call(roomId: string, body: Record<string, unknown>, who?: Who) {
  const res = await POST(
    new Request(`http://test/api/room/${roomId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: who?.token, ...body }),
    }),
    { params: { roomId } }
  );
  return { status: res.status, body: (await res.json()) as any };
}



async function roomWith(names: string[]) {
  const roomId = `PT${++counter}`;
  const created = await call(roomId, { action: 'create', playerName: names[0] });
  const people: Who[] = [{ id: created.body.playerId, token: created.body.token }];
  for (const name of names.slice(1)) {
    const j = await call(roomId, { action: 'join', playerName: name });
    people.push({ id: j.body.playerId, token: j.body.token });
  }
  return { roomId, people };
}

const room = (roomId: string) => store.rooms.get(roomId);
const active = (roomId: string) => room(roomId).players[room(roomId).activePlayerIndex];

beforeEach(() => {
  store.rooms.clear();
  store.secrets.clear();
});

describe('chess', () => {
  it('resigns only for the side that asked', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'chess_start_match', mode: '1v1', timeControl: 'casual' }, people[0]);
    const cs = room(roomId).chessState;
    const adaIsWhite = cs.whitePlayers.some((s: any) => s.playerId === people[1].id);

    // Ada names her opponent; the server must use Ada.
    await call(roomId, { action: 'chess_resign', playerId: people[0].id }, people[1]);

    expect(room(roomId).chessState.winner).toBe(adaIsWhite ? 'b' : 'w');
  });

  it('accepts nothing once the game is over', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'chess_start_match', mode: '1v1', timeControl: 'casual' }, people[0]);
    await call(roomId, { action: 'chess_resign' }, people[0]);
    const winner = room(roomId).chessState.winner;

    expect((await call(roomId, { action: 'chess_resign' }, people[1])).status).toBe(409);
    const white = room(roomId).chessState.whitePlayers[0].playerId === people[0].id ? people[0] : people[1];
    expect((await call(roomId, { action: 'chess_make_move', from: 'e2', to: 'e4' }, white)).status).toBe(409);
    expect(room(roomId).chessState.winner).toBe(winner);
  });
});

describe('leaving the room', () => {
  it('never hands the host role to a pass-and-play player', async () => {
    const { roomId, people } = await roomWith(['Host']);
    await call(roomId, { action: 'add_local_player', playerName: 'Lulu' }, people[0]);
    const g = await call(roomId, { action: 'join', playerName: 'Gina' });

    await call(roomId, { action: 'leave_room' }, people[0]);

    expect(room(roomId).hostId).toBe(g.body.playerId);
    // Lulu lived on the host's phone and went with it.
    expect(room(roomId).players.map((p: any) => p.name)).toEqual(['Gina']);
  });

  it('keeps the turn with its player when someone seated earlier leaves', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo', 'Cy']);
    await call(roomId, { action: 'update_minigames', miniGames: ['voice_arena'] }, people[0]);
    await call(roomId, { action: 'start_match' }, people[0]);
    for (const who of [people[0], people[1]]) {
      await call(roomId, { action: 'complete_voice_turn', pointsEarned: 50 }, who);
      await call(roomId, { action: 'finish_roast' }, who);
    }
    expect(active(roomId).id).toBe(people[2].id);

    await call(roomId, { action: 'kick_player', playerId: people[1].id }, people[0]);

    expect(active(roomId).id).toBe(people[2].id);
  });

  it('frees a departed player’s seat in the lobby for someone arriving', async () => {
    const { roomId, people } = await roomWith(['Host', 'A', 'B', 'C', 'D', 'E']);
    await call(roomId, { action: 'mark_away' }, people[3]);

    const late = await call(roomId, { action: 'join', playerName: 'Zed' });

    expect(late.status).toBe(200);
    expect(room(roomId).players.some((p: any) => p.id === people[3].id)).toBe(false);
    expect(room(roomId).players).toHaveLength(6);
  });
});

describe('Team Battle crews', () => {
  it('will not start a series with an empty crew', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'set_team_mode', teamMode: true }, people[0]);
    for (const p of people) await call(roomId, { action: 'switch_team', targetPlayerId: p.id, teamId: 'red' }, people[0]);
    await call(roomId, { action: 'start_match' }, people[0]);

    const res = await call(roomId, { action: 'team_battle_start_series', selectedGames: ['voice_arena'] }, people[0]);

    expect(res.status).toBe(409);
  });
});

describe('pass-and-play', () => {
  it('lets the host report a local player’s turn to the spectators', async () => {
    const { roomId, people } = await roomWith(['Host']);
    await call(roomId, { action: 'add_local_player', playerName: 'Lulu' }, people[0]);
    await call(roomId, { action: 'update_minigames', miniGames: ['voice_arena'] }, people[0]);
    await call(roomId, { action: 'start_match' }, people[0]);
    await call(roomId, { action: 'complete_voice_turn', pointsEarned: 50 }, people[0]);
    await call(roomId, { action: 'finish_roast' }, people[0]);
    expect(active(roomId).name).toBe('Lulu');

    const res = await call(roomId, { action: 'push_live_state', state: { prompt: 'x', attempting: true } }, people[0]);

    expect(res.status).toBe(200);
    expect(room(roomId).liveState.playerId).toBe(active(roomId).id);
  });
});

describe('names', () => {
  it('does not seat a player whose name is invisible', async () => {
    const { roomId } = await roomWith(['Host']);
    const res = await call(roomId, { action: 'join', playerName: '\u200B\u200B' });
    const seated = room(roomId).players.find((p: any) => p.id === res.body.playerId);

    expect(seated ? seated.name.replace(/\s/g, '').length > 0 : res.status >= 400).toBe(true);
  });
});

describe('the player on the spot walks out', () => {
  it('AI Master skips the round instead of freezing', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo', 'Cy']);
    await call(roomId, { action: 'ai_master_start' }, people[0]);
    const targetId = room(roomId).aiMasterState.targetId;
    const target = people.find((p) => p.id === targetId)!;
    await call(roomId, { action: 'ai_master_respond', response: 'hello' }, target);

    await call(roomId, { action: 'leave_room' }, target);

    expect(room(roomId).aiMasterState.phase).toBe('verdict');
    const host = people.find((p) => p.id === room(roomId).hostId)!;
    expect((await call(roomId, { action: 'ai_master_next_round' }, host)).status).toBe(200);
  });

  it('Truth or Dare moves on instead of freezing', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo']);
    await call(roomId, { action: 'truth_or_dare_start' }, people[0]);
    const r = room(roomId);
    r.truthOrDareState.phase = 'prompt';
    r.truthOrDareState.targetId = people[2].id;
    store.rooms.set(roomId, r);

    await call(roomId, { action: 'leave_room' }, people[2]);

    expect(room(roomId).truthOrDareState.phase).toBe('resolved');
  });
});

describe('Truth or Dare NEXT ROUND', () => {
  it('starts one round, not two, on a double tap', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo']);
    await call(roomId, { action: 'truth_or_dare_start' }, people[0]);
    const r = room(roomId);
    r.truthOrDareState.phase = 'resolved';
    store.rooms.set(roomId, r);
    const round = r.truthOrDareState.round;

    expect((await call(roomId, { action: 'truth_or_dare_next_round' }, people[0])).status).toBe(200);
    expect((await call(roomId, { action: 'truth_or_dare_next_round' }, people[0])).status).toBe(409);
    expect(room(roomId).truthOrDareState.round).toBe(round + 1);
  });
});

describe('AI Master bribes', () => {
  it('are refused from a player who is out', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo']);
    await call(roomId, { action: 'ai_master_start' }, people[0]);
    const r = room(roomId);
    const ghost = r.players.find((p: any) => p.id === people[1].id);
    ghost.eliminated = true;
    ghost.lives = 0;
    store.rooms.set(roomId, r);
    const before = ghost.score;

    const res = await call(roomId, { action: 'ai_master_bribe', amount: 10, ask: 'life' }, people[1]);

    expect(res.status).toBe(409);
    expect(room(roomId).players.find((p: any) => p.id === people[1].id).score).toBe(before);
  });
});

describe('banking a mini-game', () => {
  it('only works from the mini-game itself — no farming coins from the shop', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'update_minigames', miniGames: ['voice_arena'] }, people[0]);
    await call(roomId, { action: 'start_match' }, people[0]);
    await call(roomId, { action: 'complete_voice_turn', pointsEarned: 50 }, people[0]);
    await call(roomId, { action: 'finish_roast' }, people[0]);
    await call(roomId, { action: 'complete_voice_turn', pointsEarned: 50 }, people[1]);
    await call(roomId, { action: 'finish_roast' }, people[1]);
    expect(room(roomId).phase).toBe('powerup_shop');
    const coins = room(roomId).players.find((p: any) => p.id === people[1].id).score;

    const res = await call(roomId, { action: 'complete_voice_turn', pointsEarned: 500 }, people[1]);

    expect(res.status).toBe(409);
    expect(room(roomId).players.find((p: any) => p.id === people[1].id).score).toBe(coins);
    expect(room(roomId).phase).toBe('powerup_shop');
  });
});

describe('ending a room vote', () => {
  it('applies a sudden-death setback once, however many phones ask', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'start_match' }, people[0]);
    const r = room(roomId);
    r.phase = 'debate';
    r.players.find((p: any) => p.id === people[0].id).boardPosition = 10;
    r.debateState = { player1Id: people[0].id, player2Id: people[1].id, topic: 't', side1: 'For', side2: 'Against', phase: 'voting', votes: {}, source: 'trap' };
    store.rooms.set(roomId, r);

    expect((await call(roomId, { action: 'debate_reveal' }, people[0])).status).toBe(200);
    const after = room(roomId).players.find((p: any) => p.id === people[0].id).boardPosition;
    expect((await call(roomId, { action: 'debate_reveal' }, people[1])).status).toBe(200);

    expect(room(roomId).players.find((p: any) => p.id === people[0].id).boardPosition).toBe(after);
  });

  it('takes Truth or Bluff votes only while open and never from the bluffer', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo']);
    await call(roomId, { action: 'start_match' }, people[0]);
    const r = room(roomId);
    r.phase = 'truth_or_bluff';
    r.truthBluffState = { performerId: people[0].id, prompt: 'p', claims: ['a', 'b'], votes: {}, phase: 'voting' };
    store.rooms.set(roomId, r);

    expect((await call(roomId, { action: 'truth_bluff_vote', voteIndex: 1 }, people[0])).status).toBe(403);
    expect((await call(roomId, { action: 'truth_bluff_vote', voteIndex: 7 }, people[1])).status).toBe(400);
    expect((await call(roomId, { action: 'truth_bluff_vote', voteIndex: 1 }, people[1])).status).toBe(200);
    await call(roomId, { action: 'truth_bluff_reveal' }, people[0]);
    expect((await call(roomId, { action: 'truth_bluff_vote', voteIndex: 0 }, people[2])).status).toBe(409);
  });
});

describe('late and repeated taps', () => {
  it('starts a match once, however many times START arrives', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    expect((await call(roomId, { action: 'start_match' }, people[0])).status).toBe(200);
    expect((await call(roomId, { action: 'start_match' }, people[0])).status).toBe(409);
    expect((await call(roomId, { action: 'truth_or_dare_start' }, people[0])).status).toBe(409);
  });

  it('ignores a DONE from the shop once the board is open', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'update_minigames', miniGames: ['voice_arena'] }, people[0]);
    await call(roomId, { action: 'start_match' }, people[0]);
    for (const who of people) {
      await call(roomId, { action: 'complete_voice_turn', pointsEarned: 50 }, who);
      await call(roomId, { action: 'finish_roast' }, who);
    }
    for (const who of people) await call(roomId, { action: 'finish_shopping' }, who);
    expect(room(roomId).phase).toBe('roadmap_turn');
    const r = room(roomId);
    r.rollIndex = 1;
    store.rooms.set(roomId, r);

    expect((await call(roomId, { action: 'finish_shopping' }, people[1])).status).toBe(409);
    expect(room(roomId).rollIndex).toBe(1);
  });
});

describe('chess seats', () => {
  it('go to people who are still here', async () => {
    const { roomId, people } = await roomWith(['Host', 'Gone', 'Bo']);
    await call(roomId, { action: 'leave_room' }, people[1]).catch(() => {});
    const r = room(roomId);
    const gone = { ...r.players[0], id: 'ghost', name: 'Ghost', connected: false };
    r.players.splice(1, 0, gone);
    store.rooms.set(roomId, r);

    await call(roomId, { action: 'chess_start_match', mode: '1v1', timeControl: 'casual' }, people[0]);

    const seated = [...room(roomId).chessState.whitePlayers, ...room(roomId).chessState.blackPlayers].map((s: any) => s.playerId);
    expect(seated).not.toContain('ghost');
    expect(seated).toContain(people[2].id);
  });
});

describe('Truth or Bluff turns', () => {
  async function bluffRound() {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo']);
    await call(roomId, { action: 'update_minigames', miniGames: ['truth_or_bluff'] }, people[0]);
    await call(roomId, { action: 'start_match' }, people[0]);
    return { roomId, people, onTurn: people.find((p) => p.id === active(roomId).id)! };
  }

  it('cannot be finished before the vote is revealed', async () => {
    const { roomId, people, onTurn } = await bluffRound();
    await call(roomId, { action: 'truth_bluff_submit_claims', claims: ['a', 'b'], lieIndex: 0 }, onTurn);

    expect((await call(roomId, { action: 'complete_truth_bluff' }, onTurn)).status).toBe(409);
    expect((await call(roomId, { action: 'complete_voice_turn', pointsEarned: 500 }, onTurn)).status).toBe(409);
    expect(people).toBeTruthy();
  });

  it('takes claims only from the player on turn, once', async () => {
    const { roomId, people, onTurn } = await bluffRound();
    const other = people.find((p) => p.id !== onTurn.id)!;

    expect((await call(roomId, { action: 'truth_bluff_submit_claims', claims: ['a', 'b'], lieIndex: 0 }, other)).status).toBe(403);
    expect((await call(roomId, { action: 'truth_bluff_submit_claims', claims: ['a', 'b'], lieIndex: 0 }, onTurn)).status).toBe(200);
    expect((await call(roomId, { action: 'truth_bluff_submit_claims', claims: ['c', 'd'], lieIndex: 1 }, onTurn)).status).toBe(409);
    expect(room(roomId).truthBluffState.claims).toEqual(['a', 'b']);
  });
});

describe('debate turns', () => {
  it('a double tap from the first speaker does not skip the second', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo']);
    await call(roomId, { action: 'start_match' }, people[0]);
    const r = room(roomId);
    r.phase = 'debate';
    r.debateState = { player1Id: people[0].id, player2Id: people[1].id, topic: 't', side1: 'For', side2: 'Against', phase: 'p1_speaking', votes: {} };
    store.rooms.set(roomId, r);

    await call(roomId, { action: 'debate_submit_argument', argument: 'one' }, people[0]);
    expect((await call(roomId, { action: 'debate_submit_argument', argument: 'again' }, people[0])).status).toBe(403);

    expect(room(roomId).debateState.phase).toBe('p2_speaking');
  });
});

describe('Ludo seats', () => {
  it('go to people who are still here', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo']);
    const r = room(roomId);
    r.players.find((p: any) => p.id === people[1].id).connected = false;
    store.rooms.set(roomId, r);

    await call(roomId, { action: 'ludo_start_match', humanSeats: 3 }, people[0]);

    const humans = room(roomId).ludoState.players.filter((p: any) => !p.isAi).map((p: any) => p.playerId);
    expect(humans).not.toContain(people[1].id);
    expect(humans).toEqual([people[0].id, people[2].id]);
  });
});

describe('a host dropped by a slow server', () => {
  it('gets the room back when they reconnect', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'start_match' }, people[0]);
    const r = room(roomId);
    r.players.find((p: any) => p.id === people[0].id).lastSeen = Date.now() - 120_000;
    r.players.find((p: any) => p.id === people[1].id).lastSeen = 0;
    store.rooms.set(roomId, r);

    await call(roomId, { action: 'heartbeat' }, people[1]);
    expect(room(roomId).hostId).toBe(people[1].id);

    await call(roomId, { action: 'heartbeat' }, people[0]);
    expect(room(roomId).hostId).toBe(people[0].id);
    expect(room(roomId).players.find((p: any) => p.id === people[1].id).isHost).toBe(false);
  });
});

describe('ending a match early', () => {
  it('says who was leading', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'start_match' }, people[0]);
    const r = room(roomId);
    r.players.find((p: any) => p.id === people[1].id).score = 240;
    store.rooms.set(roomId, r);

    await call(roomId, { action: 'end_match' }, people[0]);

    expect(JSON.stringify(room(roomId).events)).toContain('Ada was leading with 240');
  });
});

describe('closing a vote early', () => {
  it('a bluffer cannot reveal their own vote before anyone has voted', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada', 'Bo']);
    await call(roomId, { action: 'update_minigames', miniGames: ['truth_or_bluff'] }, people[0]);
    await call(roomId, { action: 'start_match' }, people[0]);
    const onTurn = people.find((p) => p.id === active(roomId).id)!;
    await call(roomId, { action: 'truth_bluff_submit_claims', claims: ['a', 'b'], lieIndex: 0 }, onTurn);

    expect((await call(roomId, { action: 'truth_bluff_reveal' }, onTurn)).status).toBe(409);
    expect(room(roomId).truthBluffState.phase).toBe('voting');

    // Once everybody has voted it can close straight away.
    for (const p of people.filter((x) => x.id !== onTurn.id)) {
      await call(roomId, { action: 'truth_bluff_vote', voteIndex: 1 }, p);
    }
    expect((await call(roomId, { action: 'truth_bluff_reveal' }, onTurn)).status).toBe(200);
  });

  it('a trapped player cannot walk out of sudden death', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'start_match' }, people[0]);
    const r = room(roomId);
    r.phase = 'debate';
    r.activePlayerIndex = r.players.findIndex((p: any) => p.id === people[0].id);
    r.debateState = { player1Id: people[0].id, player2Id: people[1].id, topic: 't', side1: 'For', side2: 'Against', phase: 'p1_speaking', votes: {}, source: 'trap' };
    store.rooms.set(roomId, r);

    expect((await call(roomId, { action: 'complete_trap', coinsLost: 0 }, people[0])).status).toBe(409);
    expect(room(roomId).phase).toBe('debate');
  });
});

describe('Story Builder with pass-and-play', () => {
  it('takes a local player’s line from the host’s phone', async () => {
    const { roomId, people } = await roomWith(['Host', 'Ada']);
    await call(roomId, { action: 'add_local_player', playerName: 'Lulu' }, people[0]);
    await call(roomId, { action: 'start_match' }, people[0]);
    const r = room(roomId);
    r.phase = 'story_builder';
    const lulu = r.players.findIndex((p: any) => p.isLocal);
    r.storyBuilderState = { prompt: 'p', story: [], currentPlayerIndex: lulu, phase: 'speaking', votes: {} };
    store.rooms.set(roomId, r);

    const res = await call(roomId, { action: 'story_builder_submit', sentence: 'Lulu says hi.' }, people[0]);

    expect(res.status).toBe(200);
    expect(room(roomId).storyBuilderState.story[0].playerId).toBe(room(roomId).players[lulu].id);
  });
});
