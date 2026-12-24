import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeFirestore, Increment } from './testing/fakeFirestore';

/** Plays whole tournaments through the real tournament and room APIs. */
const at = vi.hoisted(() => ({ db: null as any }));

vi.mock('firebase-admin/app', () => ({ initializeApp: () => ({}), getApps: () => [{}], cert: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: async (token: string) => {
      if (!token.startsWith('google-')) throw new Error('bad token');
      return { uid: token.slice(7), email_verified: true, firebase: { identities: { 'google.com': ['1'] } } };
    },
  }),
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => new Proxy({}, { get: (_t, key) => (typeof at.db[key] === 'function' ? at.db[key].bind(at.db) : at.db[key]) }),
  FieldValue: { increment: (by: number) => new Increment(by) },
}));
vi.mock('@/lib/server/sessionArchive', () => ({ newSessionId: () => 's', recordSessionCreated: async () => {}, recordSessionStarted: async () => {}, recordSessionCompleted: async () => {} }));
vi.mock('@/lib/server/matchArchive', () => ({ archiveMatch: async () => {} }));

at.db = new FakeFirestore();
import { GET as list, POST as create } from '@/app/api/tournament/route';
import { GET as look, POST as act } from '@/app/api/tournament/[id]/route';
import { PUT as setName } from '@/app/api/tournament/me/route';
import { POST as roomAct } from '@/app/api/room/[roomId]/route';
import { ARRIVE_MS, TournamentView } from '@/lib/tournament/bracket';

const T0 = 1_800_000_000_000;
let person = 0;
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
const auth = (uid: string | null) => ({ 'content-type': 'application/json', 'x-forwarded-for': `ip-${uid}-${Math.random()}`, ...(uid ? { authorization: `Bearer google-${uid}` } : {}) });
const req = (uid: string | null, body?: unknown) => new Request('http://t/', { method: body ? 'POST' : 'GET', headers: auth(uid), ...(body ? { body: JSON.stringify(body) } : {}) });
const read = async (res: Response) => ({ status: res.status, ...((await res.json()) as any) });

const view = async (id: string, uid: string | null = null): Promise<TournamentView> => {
  later(2_001);
  return (await read(await look(req(uid), { params: { id } }))).tournament;
};
const send = async (id: string, uid: string | null, action: string) => read(await act(req(uid, { action }), { params: { id } }));
const inRoom = async (seat: any, body: Record<string, unknown>) =>
  read(await roomAct(new Request('http://t/', { method: 'POST', body: JSON.stringify({ token: seat.token, playerId: seat.playerId, ...body }) }), { params: { roomId: seat.roomId } }));

async function people(n: number): Promise<string[]> {
  const uids = Array.from({ length: n }, () => `u${(person += 1)}`);
  for (const uid of uids) await setName(new Request('http://t/', { method: 'PUT', headers: auth(uid), body: JSON.stringify({ name: `Name ${uid}` }) }));
  return uids;
}
async function running(n: number) {
  const uids = await people(n);
  const { id } = await read(await create(req(uids[0], { size: 8, clock: 'blitz_5m' })));
  for (const uid of uids.slice(1)) expect((await send(id, uid, 'join')).status).toBe(200);
  expect((await send(id, uids[0], 'start')).status).toBe(200);
  const pids = new Map<string, string>();
  for (const uid of uids) pids.set((await view(id, uid)).me!, uid);
  return { id, uids, uidOf: (pid: string | null) => pids.get(pid!)! };
}
/** Brings both players in, and returns their seats by colour. */
async function sitDown(id: string, a: string, b: string) {
  expect((await send(id, a, 'enter')).seat).toBeNull();
  const second = (await send(id, b, 'enter')).seat;
  const first = (await send(id, a, 'enter')).seat;
  expect(first.roomId).toBe(second.roomId);
  const cs = at.db.docs.get(`rooms/${first.roomId}`).chessState;
  const white = cs.whitePlayers[0].playerId === first.playerId ? first : second;
  return { white, black: white === first ? second : first };
}

beforeEach(() => {
  at.db = new FakeFirestore();
  vi.useFakeTimers({ now: T0, toFake: ['Date'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a tournament', () => {
  it('goes from eight players to one champion, with a trophy and every game kept', async () => {
    const { id, uidOf } = await running(8);
    let t = await view(id);
    for (let guard = 0; t.status === 'running'; guard += 1) {
      expect(guard).toBeLessThan(8);
      const m = t.matches.find((x) => x.status === 'ready')!;
      const { black } = await sitDown(id, uidOf(m.a), uidOf(m.b));
      await inRoom(black, { action: 'chess_resign' });
      t = await view(id);
      expect(t.matches.find((x) => x.id === m.id)!.status).toBe('done');
    }
    const champion = uidOf(t.winner);
    await view(id);
    expect(at.db.docs.get(`tournamentPlayers/${champion}`).trophies).toBe(1);
    expect([...at.db.docs.keys()].filter((k: string) => k.startsWith('tournamentGames/'))).toHaveLength(7);
    const home = await read(await list(req(champion)));
    expect(home.champions).toEqual([{ name: `Name ${champion}`, trophies: 1 }]);
    expect(home.mine.map((m: any) => m.id)).toEqual([id]);
    // A new name keeps the trophy.
    await setName(new Request('http://t/', { method: 'PUT', headers: auth(champion), body: JSON.stringify({ name: 'Champ' }) }));
    expect((await read(await list(req(null)))).champions).toEqual([{ name: 'Champ', trophies: 1 }]);
  });

  it('gives no sign-in away to anybody looking', async () => {
    const { id, uids } = await running(3);
    const seen = JSON.stringify(await view(id, uids[1]));
    for (const uid of uids) expect(seen).not.toContain(`"${uid}"`);
  });

  it('is only for people with a Google sign-in and a name', async () => {
    const [host] = await people(1);
    const { id } = await read(await create(req(host, {})));
    expect((await send(id, null, 'join')).status).toBe(401);
    expect(await send(id, 'nameless', 'join')).toMatchObject({ status: 409, error: 'Choose your tournament name first' });
    const [guest] = await people(1);
    await send(id, guest, 'join');
    expect((await send(id, guest, 'start')).status).toBe(409);
    expect((await read(await look(req(null), { params: { id: 'NOPE22' } }))).status).toBe(404);
    expect((await read(await look(req(null), { params: { id: '../../x' } }))).status).toBe(404);
  });

  it('starts one game when both arrive in the same instant', async () => {
    const { id, uids } = await running(2);
    const seats = await Promise.all(uids.map((uid) => send(id, uid, 'enter')));
    const again = await Promise.all(uids.map((uid) => send(id, uid, 'enter')));
    expect(new Set(again.map((s) => s.seat.roomId)).size).toBe(1);
    expect(seats.filter((s) => s.seat)).toHaveLength(1);
    expect(again[0].seat.token).not.toBe(again[1].seat.token);
    expect([...at.db.docs.keys()].filter((k: string) => /^rooms\/[^/]+$/.test(k))).toHaveLength(1);
  });

  it('lets nobody spoil a match', async () => {
    const { id, uids } = await running(2);
    const { white } = await sitDown(id, uids[0], uids[1]);
    for (const action of ['end_match', 'chess_start_match', 'kick_player', 'start_match', 'set_visibility', 'update_phase', 'add_local_player']) {
      expect((await inRoom(white, { action, mode: 'vs_ai' })).status).toBe(403);
    }
    expect(await inRoom({ roomId: white.roomId }, { action: 'join', playerName: 'Intruder' })).toMatchObject({ status: 403 });
    // Leaving keeps the seat, so they can come back.
    expect((await inRoom(white, { action: 'leave_room' })).status).toBe(200);
    expect(at.db.docs.get(`rooms/${white.roomId}`).players).toHaveLength(2);
    expect((await inRoom(white, { action: 'chess_make_move', from: 'e2', to: 'e4' })).status).toBe(200);
  });

  it('ends a game both players walked away from', async () => {
    const { id, uids } = await running(2);
    const { white, black } = await sitDown(id, uids[0], uids[1]);
    later(299_000);
    expect((await view(id)).status).toBe('running');
    later(20_000);
    const t = await view(id);
    expect([t.status, t.winner]).toEqual(['finished', black.playerId]);
    expect(at.db.docs.get(`rooms/${white.roomId}`).chessState.winReason).toBe('Timeout');
  });

  it('does not give time for moving during the head start', async () => {
    const { id, uids } = await running(2);
    const { white } = await sitDown(id, uids[0], uids[1]);
    const res = await inRoom(white, { action: 'chess_make_move', from: 'e2', to: 'e4' });
    expect(res.room.chessState.clocks.whiteTimeMs).toBe(303_000);
  });

  it('replays a draw in a new, faster game with colours swapped', async () => {
    const { id, uids } = await running(2);
    const one = await sitDown(id, uids[0], uids[1]);
    await inRoom(one.white, { action: 'chess_make_move', from: 'e2', to: 'e4' });
    await inRoom(one.black, { action: 'chess_make_move', from: 'e7', to: 'e5' });
    await inRoom(one.white, { action: 'chess_offer_draw' });
    await inRoom(one.black, { action: 'chess_offer_draw' });
    const t = await view(id);
    expect(t.matches[0]).toMatchObject({ status: 'ready', gamesPlayed: 1, score: { [one.white.playerId]: 0.5, [one.black.playerId]: 0.5 } });
    const two = await sitDown(id, uids[0], uids[1]);
    expect(two.white.roomId).not.toBe(one.white.roomId);
    expect(two.white.playerId).toBe(one.black.playerId);
    expect(at.db.docs.get(`rooms/${two.white.roomId}`).chessState.timeControl).toBe('blitz_3m');
  });

  it('sends through the one who turned up', async () => {
    const { id, uids } = await running(2);
    await send(id, uids[1], 'enter');
    later(ARRIVE_MS);
    const t = await view(id, uids[1]);
    expect([t.status, t.winner === t.me]).toEqual(['finished', true]);
  });

  it('starts a game again when its room is gone', async () => {
    const { id, uids } = await running(2);
    const { white } = await sitDown(id, uids[0], uids[1]);
    at.db.docs.delete(`rooms/${white.roomId}`);
    expect((await view(id)).matches[0].status).toBe('playing');
    later(60_000);
    expect((await view(id)).matches[0].status).toBe('ready');
    await sitDown(id, uids[0], uids[1]);
  });
});
