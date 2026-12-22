import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Drives the real room API through Team Battle series, with only storage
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


/** A Team Battle series on one game, three players, the host performing first. */
async function series(game: string) {
  const roomId = `TB${++counter}`;
  const created = await call(roomId, { action: 'create', playerName: 'Host' });
  const host: Who = { id: created.body.playerId, token: created.body.token };
  const a = await call(roomId, { action: 'join', playerName: 'Ada' });
  const ada: Who = { id: a.body.playerId, token: a.body.token };
  const b = await call(roomId, { action: 'join', playerName: 'Bo' });
  const bo: Who = { id: b.body.playerId, token: b.body.token };
  expect((await call(roomId, { action: 'set_team_mode', teamMode: true }, host)).status).toBe(200);
  expect((await call(roomId, { action: 'start_match' }, host)).status).toBe(200);
  expect((await call(roomId, { action: 'team_battle_start_series', selectedGames: [game] }, host)).status).toBe(200);
  expect((await call(roomId, { action: 'team_battle_begin_game' }, host)).status).toBe(200);
  const players = { [host.id]: host, [ada.id]: ada, [bo.id]: bo };
  return { roomId, host, ada, bo, players };
}

const room = (roomId: string) => store.rooms.get(roomId);
const active = (roomId: string) => room(roomId).players[room(roomId).activePlayerIndex];

beforeEach(() => {
  store.rooms.clear();
  store.secrets.clear();
});

describe('each performer in a series gets a fresh round', () => {
  it('Story Builder does not hand the next player the last story', async () => {
    const { roomId, players } = await series('story_builder');
    const first = active(roomId);
    room(roomId).storyBuilderState = { prompt: 'p', story: [], currentPlayerIndex: 0, phase: 'reveal', votes: {} };

    await call(roomId, { action: 'complete_voice_turn', pointsEarned: 100 }, players[first.id]);
    await call(roomId, { action: 'finish_roast' }, players[first.id]);

    expect(active(roomId).id).not.toBe(first.id);
    expect(room(roomId).storyBuilderState?.phase ?? 'prompting').toBe('prompting');
  });

  it('Debate does not hand the next player the last result', async () => {
    const { roomId, players } = await series('debate');
    const first = active(roomId);
    room(roomId).debateState = {
      player1Id: first.id, player2Id: 'x', topic: 't', side1: 'For', side2: 'Against', phase: 'reveal', votes: {},
    };

    await call(roomId, { action: 'complete_team_battle' }, players[first.id]);

    expect(active(roomId).id).not.toBe(first.id);
    expect(room(roomId).debateState?.phase ?? 'intro').toBe('intro');
  });

  it('Truth or Bluff does not hand the next player the last reveal', async () => {
    const { roomId, players } = await series('truth_or_bluff');
    const first = active(roomId);
    room(roomId).truthBluffState = { performerId: first.id, prompt: 'p', claims: ['a', 'b'], votes: {}, phase: 'reveal' };

    await call(roomId, { action: 'complete_truth_bluff' }, players[first.id]);
    await call(roomId, { action: 'finish_roast' }, players[first.id]);

    expect(room(roomId).truthBluffState?.phase ?? 'prompting').toBe('prompting');
  });
});

describe('Guess the Voice', () => {
  it('names the player on turn as the mystery voice and gives them a line to read', async () => {
    const { roomId } = await series('guess_the_voice');
    const state = room(roomId).guessTheVoiceState;

    expect(state.performerId).toBe(active(roomId).id);
    expect(state.prompt.length).toBeGreaterThan(0);
    expect(state.phase).toBe('prompting');
  });

  it('runs from a recording to a vote to a reveal', async () => {
    const { roomId, players } = await series('guess_the_voice');
    const voice = active(roomId);
    const others = Object.values(players).filter((p) => p.id !== voice.id);

    await call(roomId, { action: 'guess_voice_submit', audioBlobUrl: 'data:audio/webm;base64,AAAA' }, players[voice.id]);
    expect(room(roomId).guessTheVoiceState.phase).toBe('voting');

    // The voice cannot vote, and nobody can guess themselves.
    expect((await call(roomId, { action: 'guess_voice_vote', vote: others[0].id }, players[voice.id])).status).toBe(403);
    expect((await call(roomId, { action: 'guess_voice_vote', vote: others[0].id }, others[0])).status).toBe(400);

    await call(roomId, { action: 'guess_voice_vote', vote: voice.id }, others[0]);
    expect(room(roomId).guessTheVoiceState.phase).toBe('voting');
    await call(roomId, { action: 'guess_voice_vote', vote: others[0].id }, others[1]);

    // Everybody who can guess has guessed.
    expect(room(roomId).guessTheVoiceState.phase).toBe('reveal');
  });

  it('lets only the voice end the vote early', async () => {
    const { roomId, players } = await series('guess_the_voice');
    const voice = active(roomId);
    const other = Object.values(players).find((p) => p.id !== voice.id)!;
    await call(roomId, { action: 'guess_voice_submit', audioBlobUrl: 'data:audio/webm;base64,AAAA' }, players[voice.id]);

    expect((await call(roomId, { action: 'guess_voice_reveal' }, other)).status).toBe(403);
    expect((await call(roomId, { action: 'guess_voice_reveal' }, players[voice.id])).status).toBe(200);
    expect(room(roomId).guessTheVoiceState.phase).toBe('reveal');
  });

  it('cannot be pushed to another phase by somebody else sending one', async () => {
    const { roomId, players } = await series('guess_the_voice');
    const voice = active(roomId);
    const other = Object.values(players).find((p) => p.id !== voice.id)!;

    await call(roomId, { action: 'guess_voice_submit', phase: 'reveal' }, other);

    expect(room(roomId).guessTheVoiceState.phase).toBe('prompting');
  });
});

describe('Trivia in a series', () => {
  it('gives the next performer a new question, not the last one', async () => {
    const { roomId, players } = await series('trivia_showdown');
    const first = active(roomId);
    room(roomId).triviaState = { question: 'Old?', phase: 'reveal' };

    await call(roomId, { action: 'complete_voice_turn', pointsEarned: 0 }, players[first.id]);
    await call(roomId, { action: 'finish_roast' }, players[first.id]);

    expect(active(roomId).id).not.toBe(first.id);
    expect(room(roomId).triviaState ?? null).toBeNull();
  });
});

describe('Trivia scoring', () => {
  it('banks nothing for a wrong answer, whatever the phone claims', async () => {
    const { roomId, players } = await series('trivia_showdown');
    const first = active(roomId);
    room(roomId).triviaState = { question: 'Q?', phase: 'reveal', winnerId: null };
    const before = first.score;

    await call(roomId, { action: 'complete_voice_turn', pointsEarned: 100 }, players[first.id]);

    expect(room(roomId).players.find((p: any) => p.id === first.id).score).toBe(before);
  });
});
