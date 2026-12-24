import { getIdToken } from '../firebase/auth';

type Answer<T> = Partial<T> & { error?: string; status?: number };

/** Calls a tournament API as whoever is signed in. Always answers: a failure is an `error` in words. */
export async function tournamentApi<T extends object>(path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: object): Promise<Answer<T>> {
  try {
    const token = await getIdToken();
    const res = await fetch(`/api/tournament${path}`, {
      method,
      cache: 'no-store',
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : ({ error: data.error ?? 'Something went wrong. Please try again.', status: res.status } as Answer<T>);
  } catch {
    return { error: 'Could not reach the tournament. Check your connection.' } as Answer<T>;
  }
}
