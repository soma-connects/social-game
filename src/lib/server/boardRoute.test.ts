import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Drives the real room API for the board game's rounds, with only storage
 * replaced: what a round does to the people who played it, and where trivia
 * comes from.
 */

const store = vi.hoisted(() => ({
  rooms: new Map<string, any>(),
  secrets: new Map<string, { tokens: Record<string, string>; triviaAnswer?: string; triviaAccepted?: string[] }>(),
  aiTrivia: { calls: 0 },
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
  // Counted, so a test can prove the board's trivia never asks the model.
  generateTriviaFromAi: async () => {
    store.aiTrivia.calls++;
    return null;
  },
  askHost: async () => null,
  coerceVibe: (vibe: unknown) => vibe ?? 'classic_party',
  generateChallenge: async () => ({ challenge: 'x', hostLine: 'y' }),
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

/** A board match under way with a host and a guest; the host has the first turn. */
async function boardMatch() {
  const roomId = `BD${++counter}`;
  const created = await call(roomId, { action: 'create', playerName: 'Host' });
  const host: Who = { id: created.body.playerId, token: created.body.token };
  const joined = await call(roomId, { action: 'join', playerName: 'Ada' });
  const ada: Who = { id: joined.body.playerId, token: joined.body.token };
  // One game, so every test knows what the round is: a random pick could be
  // Truth or Bluff, which does not finish through complete_voice_turn.
  await call(roomId, { action: 'update_minigames', miniGames: ['voice_arena'] }, host);
  const started = await call(roomId, { action: 'start_match' }, host);
  expect(started.status).toBe(200);
  return { roomId, host, ada };
}

const room = (roomId: string) => store.rooms.get(roomId);
const player = (roomId: string, id: string) => room(roomId).players.find((p: any) => p.id === id);

beforeEach(() => {
  store.rooms.clear();
  store.secrets.clear();
  store.aiTrivia.calls = 0;
});

describe('a bad mini-game round', () => {
  it('costs no life — lives are for attacks and mines', async () => {
    const { roomId, host } = await boardMatch();
    expect(player(roomId, host.id).lives).toBe(3);

    // Scoring nothing at all, which used to take a life.
    const res = await call(roomId, { action: 'complete_voice_turn', pointsEarned: 0 }, host);

    expect(res.status).toBe(200);
    expect(player(roomId, host.id).lives).toBe(3);
    expect(JSON.stringify(room(roomId).events)).not.toMatch(/bombed|life|lives/i);
  });

  it('still counts as a bombed round in the match stats', async () => {
    const { roomId, host } = await boardMatch();
    await call(roomId, { action: 'complete_voice_turn', pointsEarned: 0 }, host);
    expect(player(roomId, host.id).bombs).toBe(1);
  });

  it('keeps every life through repeated bad rounds', async () => {
    const { roomId, host } = await boardMatch();
    for (let i = 0; i < 3; i++) {
      const r = room(roomId);
      // Put the host back on the mic each time.
      r.phase = 'qualifying_voice';
      r.activePlayerIndex = 0;
      r.currentMiniGame = 'voice_arena';
      store.rooms.set(roomId, r);
      await call(roomId, { action: 'complete_voice_turn', pointsEarned: 0 }, host);
    }
    expect(player(roomId, host.id).lives).toBe(3);
    expect(player(roomId, host.id).boardPosition).toBe(0);
  });

  it('tells the recap when the mic never opened, and nothing more', async () => {
    const { roomId, host } = await boardMatch();
    const res = await call(roomId, { action: 'complete_voice_turn', pointsEarned: 0, micFault: true }, host);
    expect(res.body.result.micFaultForgiven).toBe(true);
    expect(player(roomId, host.id).lives).toBe(3);
  });
});

describe('the board’s trivia', () => {
  it('comes from the question bank and never asks the model', async () => {
    const { roomId, host } = await boardMatch();

    const res = await call(roomId, { action: 'trivia_generate' }, host);

    expect(res.status).toBe(200);
    expect(res.body.room.triviaState.question.length).toBeGreaterThan(5);
    expect(store.aiTrivia.calls).toBe(0);
  });

  it('keeps the answer off the wire until the reveal', async () => {
    const { roomId, host } = await boardMatch();
    await call(roomId, { action: 'trivia_generate' }, host);
    const answer = store.secrets.get(roomId)!.triviaAnswer!;

    expect(JSON.stringify(room(roomId).triviaState)).not.toContain(answer);
  });

  it('marks a right answer right, and one the accent bent still right', async () => {
    const { roomId, host } = await boardMatch();
    await call(roomId, { action: 'trivia_generate' }, host);
    const secrets = store.secrets.get(roomId)!;
    // A known answer, so the test does not depend on which question was drawn.
    secrets.triviaAnswer = 'Lagos';
    secrets.triviaAccepted = ['lagos'];

    const res = await call(roomId, { action: 'trivia_answer', answerText: "I think it's Legos" }, host);

    expect(res.body.isCorrect).toBe(true);
  });

  it('marks a different answer wrong, and silence wrong', async () => {
    for (const said of ['Kenya', '']) {
      const { roomId, host } = await boardMatch();
      await call(roomId, { action: 'trivia_generate' }, host);
      const secrets = store.secrets.get(roomId)!;
      secrets.triviaAnswer = 'Kano';
      secrets.triviaAccepted = ['kano'];

      const res = await call(roomId, { action: 'trivia_answer', answerText: said }, host);
      expect(res.body.isCorrect).toBe(false);
    }
  });
});

describe('passing the turn', () => {
  it('is refused while a fork is still waiting on a choice', async () => {
    const { roomId, host } = await boardMatch();
    const stored = room(roomId);
    stored.phase = 'branch_choice';
    stored.rollOrder = stored.players.map((p: any) => p.id);
    stored.rollIndex = 0;
    stored.activePlayerIndex = 0;

    const res = await call(roomId, { action: 'advance_turn' }, host);

    // Accepting it left the next player on a fork they were not standing at.
    expect(res.status).toBe(409);
    expect(room(roomId).phase).toBe('branch_choice');
    expect(room(roomId).rollIndex).toBe(0);
  });

  it('cannot skip a round by landing after the next one has begun', async () => {
    const { roomId, host } = await boardMatch();
    // The match opens on the host's mini-game: exactly where a second tap on
    // NEXT TURN lands when the last roller is also first up next round.
    expect(room(roomId).roundNumber).toBe(1);

    const res = await call(roomId, { action: 'advance_turn' }, host);

    expect(res.status).toBe(409);
    expect(room(roomId).roundNumber).toBe(1);
  });
});

describe('a wait on the board that nobody answers', () => {
  /** Puts the room's current wait past its deadline, the way the heartbeat would find it. */
  function expire(roomId: string) {
    const stored = room(roomId);
    stored.phaseDeadline = Date.now() - 1000;
    stored.phaseDeadlineKey = `${stored.phase}:${stored.activePlayerIndex}:${stored.roundNumber ?? 0}`;
  }

  it('waves an unjudged dare through instead of holding the room on it', async () => {
    const { roomId, host, ada } = await boardMatch();
    const stored = room(roomId);
    stored.phase = 'peer_dare';
    stored.currentDare = { dareText: 'Sing it', targetPlayerId: host.id, challengerPlayerId: ada.id };
    const scoreBefore = player(roomId, host.id).score;
    expire(roomId);

    await call(roomId, { action: 'heartbeat' }, ada);

    expect(room(roomId).phase).toBe('roadmap_turn');
    expect(room(roomId).currentDare).toBeNull();
    // Nothing won, nothing lost: the silence was the judges', not the target's.
    expect(player(roomId, host.id).score).toBe(scoreBefore);
    expect(player(roomId, host.id).skipNextTurn).toBeFalsy();
  });

  it('hands the board back from an abandoned duel without reopening the shop', async () => {
    const { roomId, host, ada } = await boardMatch();
    const stored = room(roomId);
    stored.phase = 'debate';
    stored.rollOrder = [host.id, ada.id];
    stored.rollIndex = 0;
    stored.activePlayerIndex = 0;
    stored.roundResults = [
      { playerId: host.id, playerName: 'Host', game: 'voice_arena', pointsEarned: 40, performance: 0.5, steps: 5, rolled: true },
      { playerId: ada.id, playerName: 'Ada', game: 'voice_arena', pointsEarned: 20, performance: 0.3, steps: 3, rolled: false },
    ];
    stored.debateState = {
      player1Id: host.id, player2Id: ada.id, topic: 't', side1: 'For', side2: 'Against',
      phase: 'p1_speaking', votes: {}, source: 'trap',
    };
    expire(roomId);

    await call(roomId, { action: 'heartbeat' }, ada);

    expect(room(roomId).phase).toBe('roadmap_turn');
    // The roll the duel interrupted is still the host's, and still banked.
    expect(room(roomId).roundResults.find((r: any) => r.playerId === host.id).steps).toBe(5);
  });
});

describe('a page reload in the middle of a match', () => {
  it('keeps the turn of a player whose tab reloads', async () => {
    const { roomId, host, ada } = await boardMatch();
    expect(room(roomId).players[room(roomId).activePlayerIndex].id).toBe(host.id);

    // pagehide fires on every reload, and another player's beat lands meanwhile.
    await call(roomId, { action: 'mark_away' }, host);
    const r = room(roomId);
    r.players.find((p: any) => p.id === ada.id).lastSeen = 0; // forces Ada's beat to write and prune
    store.rooms.set(roomId, r);
    await call(roomId, { action: 'heartbeat' }, ada);
    expect(room(roomId).players[room(roomId).activePlayerIndex].id).toBe(host.id);
    expect(room(roomId).hostId).toBe(host.id);

    // The reloaded page beats again and everything is as it was.
    await call(roomId, { action: 'heartbeat' }, host);
    expect(player(roomId, host.id).connected).toBe(true);
    expect(player(roomId, host.id).awayAt).toBeUndefined();
    expect(room(roomId).players[room(roomId).activePlayerIndex].id).toBe(host.id);
  });

  it('moves the room on once a closed tab does not come back', async () => {
    const { roomId, host, ada } = await boardMatch();
    await call(roomId, { action: 'mark_away' }, host);
    const r = room(roomId);
    r.players.find((p: any) => p.id === host.id).awayAt -= 60_000;
    r.players.find((p: any) => p.id === ada.id).lastSeen = 0;
    store.rooms.set(roomId, r);

    await call(roomId, { action: 'heartbeat' }, ada);

    expect(room(roomId).players[room(roomId).activePlayerIndex].id).toBe(ada.id);
    expect(room(roomId).hostId).toBe(ada.id);
  });
});

describe('judging a dare', () => {
  /** A board match with a dare on the host, set by Ada. */
  async function dareOnHost() {
    const { roomId, host, ada } = await boardMatch();
    const r = room(roomId);
    r.phase = 'peer_dare';
    r.currentDare = { dareText: 'Sing', targetPlayerId: host.id, challengerPlayerId: ada.id };
    store.rooms.set(roomId, r);
    return { roomId, host, ada };
  }

  it('is refused when there is no dare on the table', async () => {
    const { roomId, host, ada } = await boardMatch();
    const before = player(roomId, host.id).score;

    const res = await call(roomId, { action: 'resolve_dare', targetPlayerId: host.id, passed: true }, ada);

    expect(res.status).toBe(409);
    expect(player(roomId, host.id).score).toBe(before);
  });

  it('cannot be passed by the person dared', async () => {
    const { roomId, host } = await dareOnHost();
    const before = player(roomId, host.id).score;

    const res = await call(roomId, { action: 'resolve_dare', targetPlayerId: host.id, passed: true }, host);

    expect(res.status).toBe(403);
    expect(player(roomId, host.id).score).toBe(before);
  });

  it('takes one verdict and refuses the second', async () => {
    const { roomId, host, ada } = await dareOnHost();
    const before = player(roomId, host.id).score;

    expect((await call(roomId, { action: 'resolve_dare', targetPlayerId: host.id, passed: true }, ada)).status).toBe(200);
    expect((await call(roomId, { action: 'resolve_dare', targetPlayerId: host.id, passed: false }, ada)).status).toBe(409);

    expect(player(roomId, host.id).score).toBe(before + 100);
    expect(player(roomId, host.id).skipNextTurn).toBeFalsy();
  });
});

describe('items', () => {
  it('cannot be used outside a board turn', async () => {
    const { roomId, host, ada } = await boardMatch();
    const r = room(roomId);
    r.phase = 'powerup_shop';
    r.players.find((p: any) => p.id === host.id).inventory = ['freeze'];
    store.rooms.set(roomId, r);

    const res = await call(roomId, { action: 'use_powerup', powerupId: 'freeze', targetPlayerId: ada.id }, host);

    expect(res.status).toBe(409);
    expect(player(roomId, host.id).inventory).toEqual(['freeze']);
  });

  it('never points a Point Bomb at the player using it', async () => {
    const { roomId, host, ada } = await boardMatch();
    const r = room(roomId);
    r.phase = 'roadmap_turn';
    r.activePlayerIndex = r.players.findIndex((p: any) => p.id === host.id);
    r.players.find((p: any) => p.id === host.id).score = 500;
    r.players.find((p: any) => p.id === host.id).inventory = ['bomb'];
    r.players.find((p: any) => p.id === ada.id).score = 200;
    store.rooms.set(roomId, r);

    expect((await call(roomId, { action: 'use_powerup', powerupId: 'bomb' }, host)).status).toBe(200);

    expect(player(roomId, host.id).score).toBe(500);
    expect(player(roomId, ada.id).score).toBe(150);
  });
});

describe('running out of time at a fork', () => {
  it('walks the rest of the roll down the first branch', async () => {
    const { roomId, host, ada } = await boardMatch();
    const r = room(roomId);
    r.phase = 'branch_choice';
    r.rollOrder = [host.id, ada.id];
    r.rollIndex = 0;
    r.activePlayerIndex = r.players.findIndex((p: any) => p.id === host.id);
    const me = r.players.find((p: any) => p.id === host.id);
    me.boardPosition = 3; // a fork: next is [33, 36]
    me.remainingSteps = 3;
    r.rollDeadline = Date.now() - 1000;
    r.players.find((p: any) => p.id === ada.id).lastSeen = 0;
    store.rooms.set(roomId, r);

    await call(roomId, { action: 'heartbeat' }, ada);

    // 3 -> 33 -> 34 -> 35: all three steps, not one.
    expect(player(roomId, host.id).boardPosition).toBe(35);
    expect(player(roomId, host.id).remainingSteps).toBeUndefined();
  });
});
