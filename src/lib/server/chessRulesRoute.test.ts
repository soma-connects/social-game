import { describe, expect, it, vi } from 'vitest';

/** Drives the real room API through whole chess games, with only storage replaced. */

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

import { replay } from '@/lib/chess/chessRules';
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
  const roomId = `CR${++counter}`;
  const created = await call(roomId, { action: 'create', playerName: 'Host' });
  const host: Who = { id: created.body.playerId, token: created.body.token };
  const joined = await call(roomId, { action: 'join', playerName: 'Blessing' });
  const guest: Who = { id: joined.body.playerId, token: joined.body.token };
  const watching = await call(roomId, { action: 'join', playerName: 'Chidi' });
  const watcher: Who = { id: watching.body.playerId, token: watching.body.token };
  const start = () => call(roomId, { action: 'chess_start_match', mode: '1v1', timeControl: 'blitz_5m', ...options }, host);
  expect((await start()).status).toBe(200);
  const seat = (color: 'w' | 'b') => {
    const cs = state(roomId);
    const id = (color === 'w' ? cs.whitePlayers : cs.blackPlayers)[0].playerId;
    return [host, guest, watcher].find((p) => p.id === id)!;
  };
  /** Plays moves in turn, given as "e2e4", or "a7a8n" for a promotion. */
  const play = async (...moves: string[]) => {
    let last: Awaited<ReturnType<typeof call>> | undefined;
    for (const m of moves) {
      last = await call(roomId, { action: 'chess_make_move', from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }, seat(state(roomId).turn));
    }
    return last!;
  };
  return { roomId, host, guest, watcher, seat, play, start };
}

const state = (roomId: string) => store.rooms.get(roomId).chessState;

describe('chess rules over the room API', () => {
  it('lets nobody resign for somebody else', async () => {
    const { roomId, seat, watcher } = await match();
    const forged = await call(roomId, { action: 'chess_resign', playerId: seat('w').id }, watcher);
    expect(forged.status).toBe(403);
    expect(state(roomId).winner).toBeUndefined();
    // A player who names the opponent resigns only themselves.
    await call(roomId, { action: 'chess_resign', playerId: seat('w').id }, seat('b'));
    expect(state(roomId).winner).toBe('w');
  });

  it('changes nothing once the game is over', async () => {
    const { roomId, seat, play } = await match();
    await play('f2f3', 'e7e5', 'g2g4', 'd8h4');
    expect([state(roomId).winner, state(roomId).winReason]).toEqual(['b', 'Checkmate']);
    await call(roomId, { action: 'chess_resign' }, seat('b'));
    expect(state(roomId).winner).toBe('b');
    expect((await play('a2a3')).status).toBe(409);
    expect((await call(roomId, { action: 'chess_offer_draw' }, seat('w'))).status).toBe(409);
  });

  it('keeps the whole game, which draws it on the third repetition', async () => {
    const { roomId, play } = await match();
    await play('g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1');
    expect(state(roomId).winner).toBeUndefined();
    await play('f6g8');
    const cs = state(roomId);
    expect([cs.winner, cs.winReason, cs.clocks.isRunning]).toEqual(['draw', 'Same position three times', false]);
    expect(cs.pgn).toContain('1. Nf3 Nf6');
    expect(cs.moveTimesMs).toHaveLength(8);
    expect(replay(cs.history).fen()).toBe(cs.fen);
  });

  it('refuses a move made after the time ran out', async () => {
    const { roomId, play } = await match();
    store.rooms.get(roomId).chessState.clocks.lastTickTimestamp -= 301_000;
    await play('e2e4');
    const cs = state(roomId);
    expect([cs.winner, cs.winReason, cs.history.length, cs.clocks.whiteTimeMs]).toEqual(['b', 'Timeout', 0, 0]);
  });

  it('makes the piece that was chosen', async () => {
    const { roomId, play } = await match();
    await play('a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'h7h6');
    expect((await play('b7a8n')).status).toBe(200);
    expect(state(roomId).history.at(-1)).toBe('bxa8=N');
  });

  it('draws by agreement, and an offer lapses when the other side plays on', async () => {
    const { roomId, seat, play, watcher } = await match();
    const offer = (who: Who) => call(roomId, { action: 'chess_offer_draw' }, who);
    await play('e2e4', 'e7e5');
    expect((await offer(watcher)).status).toBe(403);
    await offer(seat('w'));
    await play('g1f3');
    expect(state(roomId).drawOffer).toBe('w');
    await play('b8c6');
    expect(state(roomId).drawOffer).toBeNull();
    await offer(seat('b'));
    await call(roomId, { action: 'chess_decline_draw' }, seat('w'));
    expect(state(roomId).drawOffer).toBeNull();
    await offer(seat('w'));
    await offer(seat('b'));
    expect([state(roomId).winner, state(roomId).winReason]).toEqual(['draw', 'Draw agreed']);
  });

  it('swaps colours for a rematch, also after going back to the lobby', async () => {
    const { roomId, host, seat, start } = await match();
    const first = seat('w').id;
    await call(roomId, { action: 'chess_resign' }, seat('b'));
    expect((await start()).status).toBe(200);
    expect(seat('w').id).not.toBe(first);
    expect(state(roomId).winner).toBeUndefined();
    await call(roomId, { action: 'end_match' }, host);
    await start();
    expect(seat('w').id).toBe(first);
  });

  it('gives each colour out by chance', async () => {
    const seen = new Set<boolean>();
    for (let i = 0; i < 40 && seen.size < 2; i += 1) {
      const { seat, host } = await match();
      seen.add(seat('w').id === host.id);
    }
    expect(seen.size).toBe(2);
  });
});
