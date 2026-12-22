import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeUpstash } from './testing/fakeUpstash';

/**
 * Two server instances, one shared store.
 *
 * On the live site two players' requests land on different instances, which
 * have nothing in common but the database. Each `serverInstance()` below loads
 * the real routes from scratch, so anything kept in a module is not shared.
 */

const db = vi.hoisted(() => ({
  rooms: new Map<string, any>(),
  tokens: { a: 'tok-a', b: 'tok-b', c: 'tok-c' } as Record<string, string>,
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
  coerceVibe: (vibe: unknown) => vibe,
  generateChallenge: async () => null,
}));
vi.mock('@/lib/server/roomServer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/roomServer')>()),
  readRoom: async (id: string) => (db.rooms.has(id) ? structuredClone(db.rooms.get(id)) : null),
  writeRoom: async (room: any) => {
    db.rooms.set(room.roomId, structuredClone(room));
    return structuredClone(room);
  },
  readSecrets: async () => ({ tokens: db.tokens }),
  writeSecrets: async () => {},
}));

const ROOM = 'NJA-TEST';
const globals = globalThis as unknown as { __voicePartyCallState?: unknown };
let redis: FakeUpstash;

async function serverInstance() {
  vi.resetModules();
  const signal = await import('@/app/api/room/[roomId]/signal/route');
  const room = await import('@/app/api/room/[roomId]/route');
  const call = async (post: typeof signal.POST, body: Record<string, unknown>) => {
    const res = await post(
      new Request(`http://test/api/room/${ROOM}`, { method: 'POST', body: JSON.stringify(body) }),
      { params: { roomId: ROOM } }
    );
    return { status: res.status, body: await res.json() };
  };
  return {
    signal: (playerId: string, action: string, messages?: unknown[]) =>
      call(signal.POST, { playerId, action, messages }),
    room: (playerId: string, body: Record<string, unknown>) =>
      call(room.POST, { ...body, token: db.tokens[playerId] }),
  };
}

const ice = (n: number, from = 'a', to = 'b') => ({ kind: 'ice', from, to, candidate: { n } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  redis = new FakeUpstash();
  vi.stubEnv('KV_REST_API_URL', 'https://redis.test/');
  vi.stubEnv('KV_REST_API_TOKEN', 'test-token');
  vi.stubGlobal('fetch', redis.handle);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  delete globals.__voicePartyCallState;
  db.rooms.clear();
  db.rooms.set(ROOM, {
    roomId: ROOM,
    hostId: 'a',
    phase: 'mini_game',
    currentMiniGame: 'guess_the_voice',
    activePlayerIndex: 0,
    players: ['a', 'b', 'c'].map((id) => ({ id, name: id, isHost: id === 'a', points: 0, boardPosition: 0, lastSeen: Date.now(), powerups: [] })),
    events: [],
    guessTheVoiceState: { performerId: 'a', prompt: 'hi', audioBlobUrl: null, clipAt: null, phase: 'prompting', votes: {} },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a call spread over two server instances', () => {
  it('carries an offer, an answer and candidates across, in order and once', async () => {
    const [one, two] = [await serverInstance(), await serverInstance()];
    const offer = { kind: 'offer', from: 'a', to: 'b', sdp: { type: 'offer', sdp: 'x' }, session: 's1', offerId: 's1:1' };
    const answer = { kind: 'answer', from: 'b', to: 'a', sdp: { type: 'answer', sdp: 'y' }, session: 's2', offerId: 's1:1' };

    expect((await one.signal('a', 'send', [offer, ice(1)])).body).toEqual({ sent: 2 });
    await one.signal('a', 'send', [ice(2), ice(3)]);
    expect((await two.signal('b', 'poll')).body.messages).toEqual([offer, ice(1), ice(2), ice(3)]);
    expect((await one.signal('b', 'poll')).body.messages).toEqual([]);

    await two.signal('b', 'send', [answer, ice(9, 'b', 'a')]);
    expect((await one.signal('a', 'poll')).body.messages).toEqual([answer, ice(9, 'b', 'a')]);
    expect(globals.__voicePartyCallState).toBeUndefined();
  });

  it('delivers each message to exactly one of two overlapping polls', async () => {
    const [one, two] = [await serverInstance(), await serverInstance()];
    await one.signal('a', 'send', [ice(1), ice(2)]);
    const polls = await Promise.all([one.signal('b', 'poll'), two.signal('b', 'poll')]);
    expect(polls.flatMap((p) => p.body.messages)).toEqual([ice(1), ice(2)]);
  });

  it('shares who is on the call, and drops leavers at once and silent players later', async () => {
    const [one, two] = [await serverInstance(), await serverInstance()];
    await one.signal('a', 'poll');
    await one.signal('c', 'poll');
    expect((await two.signal('b', 'poll')).body.present.sort()).toEqual(['a', 'b', 'c']);

    await one.signal('a', 'leave');
    const after = (await two.signal('b', 'poll')).body;
    expect(after.present.sort()).toEqual(['b', 'c']);
    expect(after.messages).toEqual([{ kind: 'bye', from: 'a', to: 'b' }]);

    vi.setSystemTime(Date.now() + 15_000);
    expect((await two.signal('b', 'poll')).body.present).toEqual(['b']);
  });

  it('keeps the newest messages when a mailbox overflows, and none that are stale', async () => {
    const [one, two] = [await serverInstance(), await serverInstance()];
    await one.signal('a', 'send', Array.from({ length: 50 }, (_, n) => ice(n)));
    await two.signal('a', 'send', Array.from({ length: 20 }, (_, n) => ice(50 + n)));
    const got = (await two.signal('b', 'poll')).body.messages;
    expect(got.map((m: any) => m.candidate.n)).toEqual(Array.from({ length: 60 }, (_, n) => n + 10));

    // The newer message keeps the mailbox alive, not the older one in it.
    await one.signal('a', 'send', [ice(1)]);
    vi.setSystemTime(Date.now() + 20_000);
    await one.signal('a', 'send', [ice(2)]);
    vi.setSystemTime(Date.now() + 15_000);
    expect((await two.signal('b', 'poll')).body.messages).toEqual([ice(2)]);
  });

  it('refuses messages sent as somebody else or to a stranger', async () => {
    const one = await serverInstance();
    const res = await one.signal('a', 'send', [ice(1, 'c', 'b'), ice(2, 'a', 'zz'), { kind: 'nope' }]);
    expect(res.body).toEqual({ sent: 0 });
    expect(redis.commands).toEqual([]);
  });

  it('polls for three commands', async () => {
    const one = await serverInstance();
    await one.signal('a', 'poll');
    redis.commands = [];
    await one.signal('a', 'poll');
    expect(redis.commands.map((c) => c[0])).toEqual(['ZADD', 'ZRANGEBYSCORE', 'LPOP']);
  });
});

describe('a Guess the Voice clip', () => {
  const clip = 'data:audio/webm;base64,AAAA';

  it('recorded through one instance plays from another, and goes with the round', async () => {
    const [one, two] = [await serverInstance(), await serverInstance()];
    expect((await one.room('a', { action: 'guess_voice_submit', playerId: 'a', audioBlobUrl: clip })).status).toBe(200);
    expect(JSON.stringify(db.rooms.get(ROOM))).not.toContain(clip);
    expect((await two.room('b', { action: 'guess_voice_clip' })).body).toEqual({ clip });

    expect((await two.room('a', { action: 'complete_voice_turn', pointsEarned: 10 })).status).toBe(200);
    expect([...redis.data.keys()]).toEqual([]);
    expect((await one.room('b', { action: 'guess_voice_clip' })).status).toBe(404);
  });

  it('expires by itself if the round is abandoned', async () => {
    const one = await serverInstance();
    await one.room('a', { action: 'guess_voice_submit', playerId: 'a', audioBlobUrl: clip });
    vi.setSystemTime(Date.now() + 10 * 60_000 + 1);
    expect((await one.room('b', { action: 'guess_voice_clip' })).status).toBe(404);
  });

  it('says so when it cannot be stored, and the round can still finish', async () => {
    const one = await serverInstance();
    await one.room('a', { action: 'guess_voice_submit', playerId: 'a', audioBlobUrl: clip });
    redis.outage = 'down';
    expect((await one.room('a', { action: 'guess_voice_submit', playerId: 'a', audioBlobUrl: clip })).status).toBe(503);
    expect((await one.room('a', { action: 'guess_voice_vote', guessedPlayerId: 'b' })).status).toBe(200);
    expect((await one.room('a', { action: 'complete_voice_turn', pointsEarned: 10 })).status).toBe(200);
  });
});

describe('when Redis fails', () => {
  it.each(['down', 'quota'] as const)('reports the call as unavailable (%s), logs once and leaks no credentials', async (outage) => {
    const one = await serverInstance();
    redis.outage = outage;
    for (const [action, messages] of [['poll'], ['poll'], ['send', [ice(1)]], ['leave']] as [string, unknown[]?][]) {
      const res = await one.signal('a', action, messages);
      expect(res).toMatchObject({ status: 503, body: { code: 'voice_relay_down' } });
    }
    const logged = vi.mocked(console.error).mock.calls.map((args) => args.join(' '));
    expect(logged.filter((line) => line.includes('poll failed'))).toHaveLength(1);
    expect(logged.join()).not.toMatch(/test-token|redis\.test/);
    expect(globals.__voicePartyCallState).toBeUndefined();
  });
});

describe('without Redis configured', () => {
  beforeEach(() => {
    vi.stubEnv('KV_REST_API_URL', '');
    vi.stubEnv('KV_REST_API_TOKEN', '');
  });

  it('works in memory, shared by both routes of the one process', async () => {
    const one = await serverInstance();
    await one.signal('a', 'send', Array.from({ length: 65 }, (_, n) => ice(n)));
    const got = (await one.signal('b', 'poll')).body;
    expect(got.messages.map((m: any) => m.candidate.n)).toEqual(Array.from({ length: 60 }, (_, n) => n + 5));
    expect(got.present).toEqual(['b']);
    await one.room('a', { action: 'guess_voice_submit', playerId: 'a', audioBlobUrl: 'clip' });
    expect((await one.room('b', { action: 'guess_voice_clip' })).body).toEqual({ clip: 'clip' });
    expect(redis.commands).toEqual([]);
  });
});
