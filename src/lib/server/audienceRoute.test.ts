import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeUpstash } from './testing/fakeUpstash';
import { GET, POST } from '@/app/api/room/[roomId]/audience/route';
import { AUDIENCE_WINDOW_MS } from './callState';
import { roomStore } from '../roomStore';

let redis: FakeUpstash;
let ip = 0;

const url = 'http://test/api/room/x/audience';
const from = () => ({ 'x-forwarded-for': `10.0.0.${ip}` });
const count = async (room: string) => (await GET(new Request(url, { headers: from() }), { params: { roomId: room } })).json();
const watch = (room: string, viewerId: unknown) =>
  POST(new Request(url, { method: 'POST', headers: from(), body: JSON.stringify({ viewerId }) }), { params: { roomId: room } });

beforeEach(() => {
  ip += 1;
  redis = new FakeUpstash();
  vi.useFakeTimers({ now: 1_800_000_000_000 });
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

describe('the audience', () => {
  it('counts each viewer once, per room, until they stop checking in', async () => {
    await watch('NJA-ONE', 'viewer-aaaa');
    await watch('nja-one', 'viewer-aaaa');
    await watch('NJA-ONE', 'viewer-bbbb');
    await watch('NJA-TWO', 'viewer-cccc');
    expect(await count('NJA-ONE')).toEqual({ watching: 2 });
    vi.advanceTimersByTime(AUDIENCE_WINDOW_MS - 1000);
    await watch('NJA-ONE', 'viewer-bbbb');
    vi.advanceTimersByTime(2000);
    expect(await count('NJA-ONE')).toEqual({ watching: 1 });
  });

  it('costs two commands to stay counted', async () => {
    await watch('NJA-ONE', 'viewer-aaaa');
    redis.commands = [];
    await watch('NJA-ONE', 'viewer-aaaa');
    expect(redis.commands).toHaveLength(2);
  });

  it('turns down nonsense, and a broken count stops nobody watching', async () => {
    expect((await watch('NJA-ONE', 'x')).status).toBe(400);
    expect((await watch('../../secrets', 'viewer-aaaa')).status).toBe(400);
    redis.outage = 'down';
    const res = await watch('NJA-ONE', 'viewer-aaaa');
    expect([res.status, await res.json()]).toEqual([200, { watching: null }]);
  });

  it('can never act in the game it watches', async () => {
    const sent = vi.fn(async () => Response.json({}));
    vi.stubGlobal('fetch', sent);
    roomStore.setWatching(true);
    expect(await roomStore.send('NJA-ONE', { action: 'end_match' })).toHaveProperty('error');
    await roomStore.chessTimeout('NJA-ONE');
    roomStore.pushLiveState('NJA-ONE', 'x', {} as any);
    expect(sent).not.toHaveBeenCalled();
    roomStore.setWatching(false);
    await roomStore.send('NJA-ONE', { action: 'anything' });
    expect(sent).toHaveBeenCalledTimes(1);
  });
});
