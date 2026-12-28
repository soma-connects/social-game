import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeFirestore, Increment } from './testing/fakeFirestore';
import { FakeUpstash } from './testing/fakeUpstash';

/** Opens, fills and leaves rooms through the real room API, and reads the list a stranger sees. */
const at = vi.hoisted(() => ({ db: null as any, reads: 0 }));

vi.mock('firebase-admin/app', () => ({ initializeApp: () => ({}), getApps: () => [{}], cert: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ verifyIdToken: async () => { throw new Error('no token'); } }) }));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => new Proxy({}, { get: (_t, key) => { at.reads++; return typeof at.db[key] === 'function' ? at.db[key].bind(at.db) : at.db[key]; } }),
  FieldValue: { increment: (by: number) => new Increment(by) },
}));
vi.mock('@/lib/server/sessionArchive', () => ({ newSessionId: () => 's', recordSessionCreated: async () => {}, recordSessionStarted: async () => {}, recordSessionCompleted: async () => {} }));
vi.mock('@/lib/server/matchArchive', () => ({ archiveMatch: async () => {} }));

at.db = new FakeFirestore();
import { GET as listRoute } from '@/app/api/rooms/public/route';
import { POST as roomRoute } from '@/app/api/room/[roomId]/route';

let redis: FakeUpstash;
let ip = 0;
let rooms = 0;
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
const from = () => ({ 'x-forwarded-for': `10.1.${Math.floor(++ip / 250)}.${ip % 250}` });

const list = async () => {
  const res = await listRoute(new Request('http://t/api/rooms/public', { headers: from() }));
  return { status: res.status, cache: res.headers.get('cache-control'), ...((await res.json()) as any) };
};
const act = async (roomId: string, body: Record<string, unknown>) => {
  const res = await roomRoute(new Request('http://t/', { method: 'POST', headers: from(), body: JSON.stringify(body) }), { params: { roomId } });
  return { status: res.status, ...((await res.json()) as any) };
};
async function room(name = 'Ada') {
  const made = await act(`NJA-R${++rooms}`, { action: 'create', hostName: name, playerName: name });
  expect(made.status).toBe(200);
  const host = { roomId: made.room.roomId as string, playerId: made.playerId as string, token: made.token as string };
  return { ...host, as: (body: Record<string, unknown>) => act(host.roomId, { playerId: host.playerId, token: host.token, ...body }) };
}
const listCommands = () => redis.commands.filter((c) => c[1] === 'vp:open-rooms').map((c) => c[0]);

beforeEach(() => {
  at.db = new FakeFirestore();
  redis = new FakeUpstash();
  vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ['Date'] });
  vi.stubEnv('SOCIAL_GAME_STORAGE_REDIS_KV_REST_API_URL', '');
  vi.stubEnv('KV_REST_API_URL', 'https://redis.test');
  vi.stubEnv('KV_REST_API_TOKEN', 'test-token');
  vi.stubGlobal('fetch', redis.handle);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('rooms anyone can join', () => {
  it('shows a room once its host opens it, and hides it again', async () => {
    const mine = await room('Ada');
    expect((await list()).rooms).toEqual([]);
    expect((await mine.as({ action: 'set_visibility', isPublic: true })).status).toBe(200);
    expect((await list()).rooms).toEqual([
      expect.objectContaining({ roomId: mine.roomId, hostName: 'Ada', playerCount: 1, maxPlayers: 6, mode: expect.any(String) }),
    ]);
    await mine.as({ action: 'set_visibility', isPublic: false });
    expect((await list()).rooms).toEqual([]);
  });

  it('never reads the game database, however many rooms are saved', async () => {
    const mine = await room();
    await mine.as({ action: 'set_visibility', isPublic: true });
    at.reads = 0;
    for (let i = 0; i < 20; i++) expect((await list()).rooms).toHaveLength(1);
    expect(at.reads).toBe(0);
  });

  it('gives strangers nothing but what the list draws', async () => {
    const mine = await room();
    await mine.as({ action: 'set_visibility', isPublic: true });
    await act(mine.roomId, { action: 'join', playerName: 'Secret Friend' });
    const { rooms } = await list();
    expect(Object.keys(rooms[0]).sort()).toEqual(['createdAt', 'hostName', 'maxPlayers', 'mode', 'playerCount', 'roomId', 'vibe']);
    expect(JSON.stringify([...redis.data])).not.toContain('Secret Friend');
    expect(JSON.stringify([...redis.data])).not.toContain(mine.token);
  });

  it('counts who joins, and puts the fullest room first', async () => {
    const first = await room('Ada');
    const second = await room('Bola');
    await first.as({ action: 'set_visibility', isPublic: true });
    await second.as({ action: 'set_visibility', isPublic: true });
    expect((await act(second.roomId, { action: 'join', playerName: 'Chidi' })).status).toBe(200);
    expect((await list()).rooms.map((r: any) => [r.hostName, r.playerCount])).toEqual([['Bola', 2], ['Ada', 1]]);
  });

  it('stops offering a room when its players go quiet, and offers it again when they return', async () => {
    const mine = await room();
    await mine.as({ action: 'set_visibility', isPublic: true });
    later(26_000);
    expect((await list()).rooms).toEqual([]);
    await mine.as({ action: 'heartbeat' });
    expect((await list()).rooms).toHaveLength(1);
  });

  it('forgets an abandoned room for good', async () => {
    const mine = await room();
    await mine.as({ action: 'set_visibility', isPublic: true });
    later(181_000);
    expect((await list()).rooms).toEqual([]);
    expect(listCommands().slice(-2)).toEqual(['HVALS', 'HDEL']);
    await list();
    expect(listCommands().at(-1)).toBe('HVALS');
  });

  it('takes the room off when the match starts, and costs nothing after that', async () => {
    const mine = await room();
    await mine.as({ action: 'set_visibility', isPublic: true });
    const guest = await act(mine.roomId, { action: 'join', playerName: 'Chidi' });
    expect((await list()).rooms).toHaveLength(1);
    const key = `rooms/${mine.roomId}`;
    // Started by a request that read the room while it was still a lobby.
    const { readRoom, writeRoom } = await import('./roomServer');
    const starting = (await readRoom(mine.roomId))!;
    starting.phase = 'roadmap_turn';
    await writeRoom(starting);
    expect(at.db.docs.get(key).phase).toBe('roadmap_turn');
    expect((await list()).rooms).toEqual([]);
    redis.commands = [];
    later(9_000);
    const before = at.db.docs.get(key).rev;
    await act(mine.roomId, { action: 'heartbeat', playerId: guest.playerId, token: guest.token });
    expect(at.db.docs.get(key).rev).toBe(before + 1);
    expect(listCommands()).toEqual([]);
  });

  it('never lists or stores a private room', async () => {
    const mine = await room();
    await act(mine.roomId, { action: 'join', playerName: 'Chidi' });
    later(9_000);
    await mine.as({ action: 'heartbeat' });
    expect(listCommands()).toEqual([]);
  });

  it('lets the game go on while the list is down, and says so honestly', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const mine = await room();
    redis.outage = 'down';
    expect((await mine.as({ action: 'set_visibility', isPublic: true })).status).toBe(200);
    expect(at.db.docs.get(`rooms/${mine.roomId}`).isPublic).toBe(true);
    const down = await list();
    expect([down.status, down.error, down.cache]).toEqual([500, 'Could not load public rooms.', null]);
    // The next heartbeat repairs it.
    redis.outage = null;
    later(9_000);
    await mine.as({ action: 'heartbeat' });
    expect((await list()).rooms).toHaveLength(1);
    quiet.mockRestore();
  });

  it('lets one answer serve everybody for a few seconds', async () => {
    expect((await list()).cache).toContain('s-maxage=5');
  });

  it('works without Redis on one machine', async () => {
    vi.stubEnv('KV_REST_API_URL', '');
    const mine = await room();
    await mine.as({ action: 'set_visibility', isPublic: true });
    expect((await list()).rooms.map((r: any) => r.roomId)).toContain(mine.roomId);
    expect(redis.commands).toEqual([]);
  });
});
