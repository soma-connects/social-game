import { describe, expect, it, vi } from 'vitest';

/** Drives the real room API for Voice Chess, with only storage replaced. */

const store = vi.hoisted(() => ({
  rooms: new Map<string, any>(),
  secrets: new Map<string, { tokens: Record<string, string> }>(),
}));

vi.mock('@/lib/firebase/server', () => ({ verifyUid: async () => null, adminDb: {} }));
vi.mock('@/lib/server/sessionArchive', () => ({
  newSessionId: () => 'test-session',
  recordSessionCreated: async () => {},
  recordSessionStarted: async () => {},
  recordSessionCompleted: async () => {},
}));
vi.mock('@/lib/server/matchArchive', () => ({ archiveMatch: async () => {} }));
vi.mock('@/lib/server/aiHost', () => ({
  generateTriviaFromAi: async () => null,
  askHost: async () => null,
  coerceVibe: (vibe: unknown) => vibe,
  generateChallenge: async () => null,
}));

vi.mock('@/lib/server/roomServer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/roomServer')>();
  return {
    ...actual,
    readRoom: async (roomId: string) => {
      const room = store.rooms.get(roomId);
      return room ? structuredClone(room) : null;
    },
    writeRoom: async (room: { roomId: string }) => {
      store.rooms.set(room.roomId, structuredClone(room));
      return structuredClone(room);
    },
    readSecrets: async (roomId: string) => {
      let secrets = store.secrets.get(roomId);
      if (!secrets) {
        secrets = { tokens: {} };
        store.secrets.set(roomId, secrets);
      }
      return secrets;
    },
    writeSecrets: async (roomId: string, secrets: { tokens: Record<string, string> }) => {
      store.secrets.set(roomId, secrets);
    },
  };
});

import { POST } from '@/app/api/room/[roomId]/route';

type Who = { id: string; token: string };

let counter = 0;

async function call(roomId: string, body: Record<string, unknown>, who?: Who) {
  const res = await POST(
    new Request(`http://test/api/room/${roomId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: who?.token, ...body }),
    }),
    { params: { roomId } }
  );
  return { status: res.status, body: (await res.json()) as any };
}

async function match(options: Record<string, unknown> = {}) {
  const roomId = `VC${++counter}`;
  const created = await call(roomId, { action: 'create', playerName: 'Host' });
  const host: Who = { id: created.body.playerId, token: created.body.token };
  const joined = await call(roomId, { action: 'join', playerName: 'Blessing' });
  const guest: Who = { id: joined.body.playerId, token: joined.body.token };
  // Colours are drawn by chance; these tests need the host to have White.
  const luck = vi.spyOn(Math, 'random').mockReturnValue(0);
  const started = await call(
    roomId,
    { action: 'chess_start_match', mode: '1v1', timeControl: 'rapid_10m', voiceNames: 'nigerian', ...options },
    host
  );
  luck.mockRestore();
  expect(started.status).toBe(200);
  return { roomId, host, guest };
}

const state = (roomId: string) => store.rooms.get(roomId).chessState;
const move = (roomId: string, who: Who, from: string, to: string) =>
  call(roomId, { action: 'chess_make_move', playerId: who.id, from, to }, who);

describe('Voice Chess over the room API', () => {
  it('leaves ordinary chess alone, and 2v2 or a made-up set never turns it on', async () => {
    const plain = await match({ voiceNames: undefined });
    expect(state(plain.roomId).voice).toBeNull();
    expect(state(plain.roomId).clocks.isRunning).toBe(true);
    const odd = await match({ voiceNames: 'klingon' });
    expect(state(odd.roomId).voice).toBeNull();
    expect((await move(plain.roomId, plain.host, 'e2', 'e4')).status).toBe(200);
  });

  it('starts the clock on the first move and announces captures by name', async () => {
    const { roomId, host, guest } = await match();
    expect(state(roomId).clocks.isRunning).toBe(false);
    await move(roomId, host, 'e2', 'e4');
    expect(state(roomId).clocks.isRunning).toBe(true);
    expect(state(roomId).clocks.whiteTimeMs).toBeGreaterThanOrEqual(600_000);
    await move(roomId, guest, 'd7', 'd5');
    await move(roomId, host, 'e4', 'd5');
    expect(state(roomId).voice.lastLine).toBe('Hauwa captured Halima!');
    expect(store.rooms.get(roomId).events[0].text).toContain('Hauwa captured Halima!');
  });

  it('never starts a clock in a casual match', async () => {
    const { roomId, host } = await match({ timeControl: 'casual' });
    await move(roomId, host, 'e2', 'e4');
    expect(state(roomId).clocks.isRunning).toBe(false);
  });

  it('lets each player name only their own royals, until they have moved', async () => {
    const { roomId, host, guest } = await match();
    const name = (who: Who, piece: string, n: string) =>
      call(roomId, { action: 'chess_name_piece', piece, name: n, heard: [], playerId: host.id }, who);

    expect((await name(host, 'k', 'Papa Joe')).status).toBe(200);
    expect(state(roomId).voice.names.w.e1.name).toBe('Papa Joe');
    expect((await name(host, 'p', 'Papa')).status).toBe(400);
    expect((await name(host, 'q', 'Tunday')).status).toBe(400);

    await move(roomId, host, 'e2', 'e4');
    expect((await name(host, 'q', 'Blessing')).status).toBe(409);
    // The guest has not moved yet, and a forged playerId does not reach White.
    expect((await name(guest, 'q', 'Rukayat')).status).toBe(200);
    expect(state(roomId).voice.names.b.d8.name).toBe('Rukayat');
    expect(state(roomId).voice.names.w.d1.name).toBe('Ngozi');
  });

  it('names pieces after the room', async () => {
    const { roomId } = await match({ voiceNames: 'friends' });
    expect(state(roomId).voice.names.w.e1.name).toBe('Host');
    expect(state(roomId).voice.names.b.e8.name).toBe('Blessing');
  });
});
