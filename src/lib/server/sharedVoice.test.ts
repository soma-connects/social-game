import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeUpstash } from './testing/fakeUpstash';

/**
 * Two phones, one line, two copies of the server.
 *
 * In production the phones of a room usually reach different copies, which
 * share nothing but Redis. A copy is loaded here with its own memory each time.
 */
vi.mock('@/lib/server/roomAuth', () => ({ requireRoomPlayer: async () => ({ roomId: 'VP-TEST', playerId: 'p' }) }));
vi.mock('@/lib/server/appCheck', () => ({ passesAppCheck: async () => true }));
vi.mock('@/lib/server/rateLimit', () => ({ callerKey: () => 'ip', consume: () => ({ ok: true }) }));
const quota = vi.hoisted(() => ({ taken: 0, ok: true }));
vi.mock('@/lib/server/quota', () => ({
  takeQuota: async () => {
    quota.taken += 1;
    return { ok: quota.ok, scope: quota.ok ? null : 'room' };
  },
  quotaMessage: () => 'no more today',
}));

const URL_VAR = 'SOCIAL_GAME_STORAGE_REDIS_KV_REST_API_URL';
const TOKEN_VAR = 'SOCIAL_GAME_STORAGE_REDIS_KV_REST_API_TOKEN';
const SOUND = [new Uint8Array([1, 2, 3, 4]), new Uint8Array([5, 6]), new Uint8Array([7, 8, 9, 10])];
const WHOLE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

let redis: FakeUpstash;
let asked: { voice: string }[];
let service: (call: number) => Response;

const speech = (): Response => {
  const lines = SOUND.map((c) => `data: ${JSON.stringify({ delta: { type: 'audio', data: Buffer.from(c).toString('base64') } })}\n`);
  return new Response(new ReadableStream({
    async start(controller) {
      for (const line of lines) {
        controller.enqueue(new TextEncoder().encode(line));
        await new Promise((r) => setTimeout(r, 30));
      }
      controller.enqueue(new TextEncoder().encode('data: [DONE]\n'));
      controller.close();
    },
  }));
};
const refused = (delay: string): Response =>
  Response.json({ error: { status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'PerMinute' }] }, { retryDelay: delay }] } }, { status: 429 });

/** Another copy of the server: the same code, with none of the first one's memory. */
async function copyOfTheServer() {
  vi.resetModules();
  delete (globalThis as { __hostTtsLines?: unknown }).__hostTtsLines;
  const { POST } = await import('@/app/api/ai-tts/route');
  return async (text = 'Kneel.') => {
    const res = await POST(new Request('http://x/api/ai-tts', { method: 'POST', body: JSON.stringify({ text, being: 'overlord', roomId: 'VP-TEST', token: 't' }) }));
    return { status: res.status, sound: res.ok ? [...new Uint8Array(await res.arrayBuffer())] : [] };
  };
}

beforeEach(() => {
  redis = new FakeUpstash();
  asked = [];
  quota.taken = 0;
  quota.ok = true;
  service = speech;
  vi.stubEnv('GEMINI_API_KEY', 'k');
  vi.stubEnv(URL_VAR, 'https://fake.upstash.io');
  vi.stubEnv(TOKEN_VAR, 'test-token');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.startsWith('https://fake.upstash.io')) return redis.handle(url, init);
    asked.push({ voice: JSON.parse(String(init.body)).generation_config.speech_config[0].voice });
    return service(asked.length);
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('one recording for every phone', () => {
  it('asks once when the phones reach different copies of the server at the same moment', async () => {
    const phones = [await copyOfTheServer(), await copyOfTheServer(), await copyOfTheServer()];
    const heard = await Promise.all(phones.map((say) => say()));
    expect(heard.map((h) => h.status)).toEqual([200, 200, 200]);
    for (const h of heard) expect(h.sound).toEqual(WHOLE);
    expect(asked).toHaveLength(1);
    expect(quota.taken).toBe(1);
  });

  it('gives a phone that asks late the whole line, from the start', async () => {
    await (await copyOfTheServer())();
    const late = await (await copyOfTheServer())();
    expect(late).toEqual({ status: 200, sound: WHOLE });
    expect(asked).toHaveLength(1);
  });

  it('does not send every other phone back to a service that has just refused', async () => {
    service = () => refused('13s');
    const phones = [await copyOfTheServer(), await copyOfTheServer(), await copyOfTheServer()];
    const heard = await Promise.all(phones.map((say) => say()));
    expect(heard.map((h) => h.status)).toEqual([502, 502, 502]);
    expect(asked).toHaveLength(1);
  });

  it('tries again when the service will be free in a moment', async () => {
    service = (call) => (call === 1 ? refused('0.1s') : speech());
    expect(await (await copyOfTheServer())()).toEqual({ status: 200, sound: WHOLE });
    expect(asked).toHaveLength(2);
  });

  it('lets each phone ask for itself when Redis is down, or not there', async () => {
    redis.outage = 'down';
    expect((await (await copyOfTheServer())()).sound).toEqual(WHOLE);
    vi.stubEnv(URL_VAR, '');
    expect((await (await copyOfTheServer())()).sound).toEqual(WHOLE);
    expect(asked).toHaveLength(2);
  });

  it('asks after all when whoever claimed the line never got anywhere', async () => {
    const { claimLine } = await import('./sharedVoice');
    const first = await copyOfTheServer();
    // The claim of a copy that was stopped before it could say a word.
    await claimLine('gemini-3.8-flash-lite-tts|overlord||Kneel.');
    expect((await first()).sound).toEqual(WHOLE);
    expect(asked).toHaveLength(1);
  }, 8000);

  it('gives the claim back when this player has no allowance left', async () => {
    quota.ok = false;
    expect((await (await copyOfTheServer())()).status).toBe(429);
    quota.ok = true;
    expect((await (await copyOfTheServer())()).sound).toEqual(WHOLE);
  });

  it('leaves nothing behind for long', async () => {
    await (await copyOfTheServer())();
    for (const entry of redis.data.values()) expect(entry.expiresAt - Date.now()).toBeLessThanOrEqual(60_000);
    expect(JSON.stringify(redis.commands)).not.toContain('Kneel');
  });
});
