import { createHash } from 'node:crypto';
import { redisConfigured, redisPipeline, type RedisCommand } from './redis';

/**
 * One recording of a host line for every phone in the room.
 *
 * All the phones ask for the same line in the same second, and in production
 * they usually reach different copies of the server, which share no memory. Each
 * copy then asked the voice service for itself, the service answered "too many
 * requests", and that phone got the browser's robot instead of the host.
 *
 * So the first copy to claim a line asks for it, and passes the sound on
 * through Redis while it is still being made. The others play it from there. If
 * Redis is missing or down, every copy asks for itself, as before.
 */

/** Long enough for a phone that was slow to ask, short enough to leave nothing lying about. */
const KEEP_MS = 60_000;
/** After a refusal, the same line may be asked for again this soon. */
const FORGET_FAILURE_MS = 4_000;
/** Every command is billed, so the sound is passed on in a few larger pieces. */
const BEAT_MS = 300;
/** How long to wait for the first sound. The phone itself gives up at four seconds. */
const PATIENCE_MS = 2_400;
/** How long a line that had begun may stay silent before it is given up. */
const STALL_MS = 5_000;
const PAGE = 20;

// Sound is stored as base64, whose length is always a multiple of four, so neither can be mistaken for it.
const END = 'end';
const FAILED = 'failed';

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function names(key: string): { claim: string; list: string } {
  const id = createHash('sha256').update(key).digest('hex').slice(0, 32);
  return { claim: `voice:claim:${id}`, list: `voice:line:${id}` };
}

/** Whether this copy of the server is the one to ask for the line. */
export async function claimLine(key: string): Promise<boolean> {
  if (!redisConfigured()) return true;
  try {
    const [won] = await redisPipeline([['SET', names(key).claim, '1', 'PX', KEEP_MS, 'NX']]);
    return won !== null;
  } catch {
    return true;
  }
}

/** Gives the claim back, when it turned out this copy may not ask after all. */
export async function dropClaim(key: string): Promise<void> {
  if (!redisConfigured()) return;
  await redisPipeline([['DEL', names(key).claim]]).catch(() => {});
}

export type SharedLine = { add(chunk: Uint8Array): void; finish(ok: boolean): Promise<void> };

/** Passes a line on as it is made. It never throws: this phone has its own sound either way. */
export function shareLine(key: string): SharedLine {
  if (!redisConfigured()) return { add: () => {}, finish: async () => {} };
  const { claim, list } = names(key);
  let waiting: Uint8Array[] = [];
  let started = false;
  let broken = false;
  let sending: Promise<void> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const send = (last?: typeof END | typeof FAILED): Promise<void> => {
    if (timer) clearTimeout(timer);
    timer = null;
    const values = waiting.length ? [Buffer.concat(waiting).toString('base64')] : [];
    waiting = [];
    if (last) values.push(last);
    if (!values.length) return sending;
    const commands: RedisCommand[] = [];
    // An older recording of the same words must not be played in front of this one.
    if (!started) commands.push(['DEL', list]);
    started = true;
    commands.push(['RPUSH', list, ...values], ['PEXPIRE', list, last === FAILED ? FORGET_FAILURE_MS : KEEP_MS]);
    if (last === FAILED) commands.push(['PEXPIRE', claim, FORGET_FAILURE_MS]);
    // One after another: the pieces have to arrive in order.
    sending = sending.then(async () => {
      if (!broken) await redisPipeline(commands).then(() => {}, () => void (broken = true));
    });
    return sending;
  };

  return {
    add(chunk) {
      waiting.push(chunk);
      // The first sound goes at once: the other phones are waiting for it.
      if (!started) void send();
      else timer ??= setTimeout(() => void send(), BEAT_MS);
    },
    finish: (ok) => send(ok ? END : FAILED),
  };
}

/**
 * Plays along with a line another copy of the server is getting.
 *
 * 'failed' means the voice service refused it, and asking again would only be
 * refused too. 'lost' means nothing ever came, so it is worth asking.
 */
export async function followLine(key: string, onChunk: (chunk: Uint8Array) => void): Promise<'done' | 'failed' | 'lost'> {
  const { list } = names(key);
  let at = 0;
  let heardAt = Date.now();
  try {
    for (;;) {
      const [page] = (await redisPipeline([['LRANGE', list, at, at + PAGE - 1]])) as [string[]];
      for (const item of page) {
        if (item === END) return 'done';
        if (item === FAILED) return 'failed';
        at += 1;
        onChunk(new Uint8Array(Buffer.from(item, 'base64')));
      }
      if (page.length) heardAt = Date.now();
      if (page.length === PAGE) continue;
      if (Date.now() - heardAt > (at ? STALL_MS : PATIENCE_MS)) break;
      await pause(BEAT_MS);
    }
  } catch {
    // Redis went away. What was heard so far stands.
  }
  return at ? 'failed' : 'lost';
}
