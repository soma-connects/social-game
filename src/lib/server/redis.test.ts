import { afterEach, describe, expect, it, vi } from 'vitest';
import { redisConfigured, redisPipeline } from './redis';

const NEW = 'SOCIAL_GAME_STORAGE_REDIS_KV_REST_API';

function setup(env: Record<string, string>) {
  for (const base of [NEW, 'KV_REST_API', 'UPSTASH_REDIS_REST']) {
    for (const end of ['URL', 'TOKEN']) vi.stubEnv(`${base}_${end}`, env[`${base}_${end}`] ?? '');
  }
  const fetched = vi.fn(async (_url: string, _init: RequestInit) => Response.json([{ result: 'PONG' }]));
  vi.stubGlobal('fetch', fetched);
  return async () => {
    await redisPipeline([['PING']]);
    const [url, init] = fetched.mock.calls[0];
    return `${url} ${new Headers(init.headers).get('authorization')}`;
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const old = { KV_REST_API_URL: 'https://old.test', KV_REST_API_TOKEN: 'old' };

describe('which database is used', () => {
  it('is the live one, though the archived one it replaced is still listed', async () => {
    const used = setup({ ...old, [`${NEW}_URL`]: 'https://new.test/', [`${NEW}_TOKEN`]: 'new' });
    expect(await used()).toBe('https://new.test/pipeline Bearer new');
  });

  it('never joins one address to the other token', async () => {
    const used = setup({ ...old, [`${NEW}_URL`]: 'https://new.test' });
    expect(await used()).toBe('https://old.test/pipeline Bearer old');
  });

  it('still takes the plain names, and says so when there are none', async () => {
    expect(await setup(old)()).toBe('https://old.test/pipeline Bearer old');
    setup({});
    expect(redisConfigured()).toBe(false);
  });
});
