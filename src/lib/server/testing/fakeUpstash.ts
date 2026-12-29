/**
 * Test double for an Upstash database: the REST pipeline endpoint, with real
 * semantics for just the commands the app uses. An unknown command throws, so
 * new code cannot pass against behaviour nobody modelled.
 */
type Entry = { value: string | string[] | Map<string, number> | Record<string, string>; expiresAt: number };

export class FakeUpstash {
  data = new Map<string, Entry>();
  commands: (string | number)[][] = [];
  /** Set to make every request fail: 'down' at the network, 'quota' as Upstash refuses it. */
  outage: 'down' | 'quota' | null = null;

  handle = async (url: string, init: RequestInit): Promise<Response> => {
    if (this.outage === 'down') throw new TypeError('fetch failed');
    if (this.outage === 'quota') {
      return Response.json({ error: 'ERR max requests limit exceeded. Limit: 500000' }, { status: 400 });
    }
    if (!url.endsWith('/pipeline')) throw new Error(`unexpected path ${url}`);
    if (new Headers(init.headers).get('authorization') !== 'Bearer test-token') {
      return Response.json({ error: 'WRONGPASS invalid or missing auth token' }, { status: 401 });
    }
    const commands = JSON.parse(String(init.body)) as (string | number)[][];
    return Response.json(commands.map((command) => ({ result: this.run(command) })));
  };

  private live(key: string): Entry | undefined {
    const entry = this.data.get(key);
    if (entry && entry.expiresAt <= Date.now()) {
      this.data.delete(key);
      return undefined;
    }
    return entry;
  }

  private open<T extends Entry['value']>(key: string, empty: T): T {
    let entry = this.live(key);
    if (!entry) this.data.set(key, (entry = { value: empty, expiresAt: Infinity }));
    return entry.value as T;
  }

  private run(command: (string | number)[]): unknown {
    this.commands.push(command);
    const [name, ...rest] = command;
    const args = rest.map(String);
    const key = args[0];
    switch (name) {
      case 'PING':
        return 'PONG';
      case 'RPUSH':
        return this.open<string[]>(key, []).push(...args.slice(1));
      case 'LPOP': {
        const list = this.live(key)?.value as string[] | undefined;
        if (!list) return null;
        const taken = list.splice(0, Number(args[1]));
        if (list.length === 0) this.data.delete(key);
        return taken;
      }
      case 'LRANGE':
        return ((this.live(key)?.value as string[] | undefined) ?? []).slice(Number(args[1]), Number(args[2]) + 1);
      case 'LTRIM': {
        // Only the "keep the last N" form.
        const list = this.open<string[]>(key, []);
        list.splice(0, Math.max(0, list.length + Number(args[1])));
        return 'OK';
      }
      case 'PEXPIRE': {
        const entry = this.live(key);
        if (!entry) return 0;
        entry.expiresAt = Date.now() + Number(args[1]);
        return 1;
      }
      case 'ZADD': {
        const set = this.open<Map<string, number>>(key, new Map());
        const added = set.has(args[2]) ? 0 : 1;
        set.set(args[2], Number(args[1]));
        return added;
      }
      case 'ZRANGEBYSCORE': {
        const set = this.live(key)?.value as Map<string, number> | undefined;
        return [...(set ?? [])]
          .filter(([, score]) => score >= Number(args[1]))
          .sort((a, b) => a[1] - b[1])
          .map(([member]) => member);
      }
      case 'ZCOUNT': {
        const set = this.live(key)?.value as Map<string, number> | undefined;
        return [...(set ?? [])].filter(([, score]) => score >= Number(args[1])).length;
      }
      case 'ZREMRANGEBYSCORE': {
        const set = this.open<Map<string, number>>(key, new Map());
        const below = Number(args[2].replace('(', ''));
        [...set].forEach(([member, score]) => score < below && set.delete(member));
        return 0;
      }
      case 'ZREM':
        return (this.live(key)?.value as Map<string, number> | undefined)?.delete(args[1]) ? 1 : 0;
      case 'HSET': {
        const hash = this.open<Record<string, string>>(key, {});
        const added = args[1] in hash ? 0 : 1;
        hash[args[1]] = args[2];
        return added;
      }
      case 'HDEL': {
        const hash = this.open<Record<string, string>>(key, {});
        return args.slice(1).filter((field) => field in hash && delete hash[field]).length;
      }
      case 'HVALS':
        return Object.values(this.live(key)?.value ?? {});
      case 'SET':
        if (args[2] !== 'PX') throw new Error('clips must expire');
        if (args[4] === 'NX' && this.live(key)) return null;
        this.data.set(key, { value: args[1], expiresAt: Date.now() + Number(args[3]) });
        return 'OK';
      case 'GET':
        return this.live(key)?.value ?? null;
      case 'DEL':
        return this.live(key) && this.data.delete(key) ? 1 : 0;
      default:
        throw new Error(`FakeUpstash does not model ${name}`);
    }
  }
}
