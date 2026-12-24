/**
 * Test double for the parts of Firestore the server uses: documents in memory,
 * with subcollections, simple queries and transactions.
 *
 * Transactions run one after another, which is what Firestore's retries amount
 * to. Data is copied in and out, so a test cannot pass by sharing an object the
 * real database would have separated.
 */
type Data = Record<string, any>;

const copy = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));

/** Stands in for FieldValue.increment. */
export class Increment {
  constructor(public by: number) {}
}

export class FakeFirestore {
  docs = new Map<string, Data>();
  private queue: Promise<unknown> = Promise.resolve();

  settings() {}

  collection(path: string): any {
    const query = (filters: ((d: Data) => boolean)[], order: string | null, max: number): any => ({
      where: (field: string, _op: 'array-contains', value: unknown) => query([...filters, (d) => (d[field] ?? []).includes(value)], order, max),
      orderBy: (field: string) => query(filters, field, max),
      limit: (n: number) => query(filters, order, n),
      get: async () => {
        const found = [...this.docs]
          .filter(([key]) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'))
          .map(([, data]) => data)
          // Ordering by a field leaves out documents without it, as Firestore does.
          .filter((d) => filters.every((f) => f(d)) && (!order || d[order] !== undefined))
          .sort((a, b) => (order ? b[order] - a[order] : 0));
        return { docs: found.slice(0, max).map((d) => ({ data: () => copy(d) })) };
      },
    });
    return { ...query([], null, Infinity), doc: (id: string) => this.doc(`${path}/${id}`) };
  }

  private doc(path: string): any {
    return {
      path,
      collection: (name: string) => this.collection(`${path}/${name}`),
      get: async () => this.snapshot(path),
      set: async (data: Data, options?: { merge?: boolean }) => this.write(path, data, options?.merge),
      create: async (data: Data) => {
        if (this.docs.has(path)) throw Object.assign(new Error('ALREADY_EXISTS'), { code: 6 });
        this.write(path, data);
      },
    };
  }

  private snapshot(path: string) {
    const data = this.docs.get(path);
    return { exists: !!data, data: () => copy(data) };
  }

  private write(path: string, data: Data, merge = false) {
    const before = merge ? this.docs.get(path) ?? {} : {};
    const next: Data = { ...before };
    for (const [key, value] of Object.entries(data)) next[key] = value instanceof Increment ? (before[key] ?? 0) + value.by : copy(value);
    this.docs.set(path, next);
  }

  runTransaction<T>(body: (tx: any) => Promise<T>): Promise<T> {
    const run = async () => {
      const writes: (() => void)[] = [];
      const out = await body({
        get: async (ref: { path: string }) => this.snapshot(ref.path),
        set: (ref: { path: string }, data: Data, options?: { merge?: boolean }) => void writes.push(() => this.write(ref.path, data, options?.merge)),
      });
      writes.forEach((w) => w());
      return out;
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => {});
    return result;
  }
}
