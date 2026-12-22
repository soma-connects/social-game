// The smallest Redis client that does the job: Upstash's REST API over fetch.
//
// Vercel's Upstash integration injects KV_REST_API_URL / KV_REST_API_TOKEN; a
// database made directly on upstash.com calls the same two values
// UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN. Either pair works.
//
// Every command in a pipeline is billed separately (so is every call inside a
// Lua script), so batching here saves round trips, not quota.

export type RedisCommand = (string | number)[];

/** Raised for anything that stops a command completing: network, auth, quota. */
export class RedisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RedisError';
  }
}

/** A poll runs every second or so; a store slower than this is down as far as a call is concerned. */
const TIMEOUT_MS = 4000;

// Read per call rather than at module load, so a test can switch it on and off.
function credentials(): { url: string; token: string } | null {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

export function redisConfigured(): boolean {
  return credentials() !== null;
}

/**
 * Runs commands in order in one round trip and returns their results.
 *
 * Throws if any of them failed. Not a transaction: other clients' commands can
 * land in between, so anything that must be atomic has to be a single command.
 */
export async function redisPipeline(commands: RedisCommand[]): Promise<unknown[]> {
  const config = credentials();
  if (!config) throw new RedisError('Redis is not configured');
  if (commands.length === 0) return [];

  let status: number;
  let payload: unknown;
  try {
    const res = await fetch(`${config.url}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = res.status;
    payload = await res.json();
  } catch (error) {
    // Only the kind of failure: fetch errors can carry the address, and this
    // text ends up in logs.
    throw new RedisError(`Redis request failed (${error instanceof Error ? error.name : 'unknown'})`);
  }

  if (!Array.isArray(payload)) {
    const reason = (payload as { error?: unknown } | null)?.error;
    throw new RedisError(`Redis answered ${status}: ${String(reason ?? 'unexpected response').slice(0, 200)}`);
  }
  if (payload.length !== commands.length) throw new RedisError('Redis answered with the wrong number of results');

  return payload.map((entry: { result?: unknown; error?: unknown } | null) => {
    if (!entry || entry.error !== undefined) {
      throw new RedisError(`Redis command failed: ${String(entry?.error ?? 'no result').slice(0, 200)}`);
    }
    return entry.result ?? null;
  });
}
