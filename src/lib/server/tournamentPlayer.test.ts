import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Drives the real tournament profile API, with Firebase itself replaced. */
const fake = vi.hoisted(() => ({ docs: new Map<string, any>(), tokens: new Map<string, any>(), down: false }));

vi.mock('firebase-admin/app', () => ({ initializeApp: () => ({}), getApps: () => [{}], cert: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: async (token: string) => {
      const decoded = fake.tokens.get(token);
      if (!decoded) throw new Error('bad token');
      return decoded;
    },
  }),
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {},
  getFirestore: () => ({
    settings: () => {},
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: async () => {
          if (fake.down) throw new Error('unavailable');
          const data = fake.docs.get(`${name}/${id}`);
          return { exists: !!data, data: () => data };
        },
        set: async (data: any) => void fake.docs.set(`${name}/${id}`, data),
      }),
    }),
  }),
}));

import { GET, PUT } from '@/app/api/tournament/me/route';
import { tournamentName } from './tournamentPlayer';

const person = (uid: string, over = {}) => ({ uid, email: `${uid}@example.com`, email_verified: true, firebase: { identities: { 'google.com': ['1'] } }, ...over });

async function ask(token: string | null, name?: unknown) {
  const request = new Request('http://test/api/tournament/me', {
    method: name === undefined ? 'GET' : 'PUT',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(name === undefined ? {} : { body: JSON.stringify({ name }) }),
  });
  const res = await (name === undefined ? GET : PUT)(request);
  return { status: res.status, body: (await res.json()) as any };
}

beforeEach(() => {
  fake.docs.clear();
  fake.down = false;
  fake.tokens = new Map<string, any>([
    ['ada', person('ada')],
    ['bola', person('bola')],
    ['guest', { uid: 'guest', firebase: { identities: {}, sign_in_provider: 'anonymous' } }],
    ['unproven', person('unproven', { email_verified: false })],
  ]);
});

describe('tournament profile', () => {
  it('is only for people signed in with Google', async () => {
    for (const token of [null, 'forged', 'guest', 'unproven']) {
      expect((await ask(token)).status).toBe(401);
      expect((await ask(token, 'Ada')).status).toBe(401);
    }
    expect(fake.docs.size).toBe(0);
  });

  it('keeps one name per person, and never gives out the email', async () => {
    expect((await ask('ada')).body).toEqual({ player: null });
    expect((await ask('ada', '  Queen   Ada ')).body).toEqual({ player: { name: 'Queen Ada' } });
    await ask('ada', 'Ada the Great');
    expect((await ask('ada')).body).toEqual({ player: { name: 'Ada the Great' } });
    expect((await ask('bola')).body).toEqual({ player: null });
    expect(fake.docs.size).toBe(1);
    expect(JSON.stringify([...fake.docs.values()])).not.toContain('@');
  });

  it('turns down names nobody could read on a bracket', async () => {
    for (const bad of ['', 'A', '!!!', '12345', '\u200b\u200b\u200b', 'x'.repeat(21), null]) expect((await ask('bola', bad)).status).toBe(400);
    expect(tournamentName('Ada\u202e\u200bBola')).toEqual({ name: 'AdaBola' });
    expect(tournamentName('Ọlá Ṣadé')).toEqual({ name: 'Ọlá Ṣadé'.normalize('NFC') });
  });

  it('says so when the database cannot be reached', async () => {
    fake.down = true;
    expect((await ask('ada')).status).toBe(503);
  });
});
