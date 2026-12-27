import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Drives the real room API for Whot and Words, with only storage replaced.
 *
 * The rules are unit-tested on their own. What matters here is that the room everybody receives
 * never holds anybody's cards in the open, and who may play whose turn.
 */

const store = vi.hoisted(() => ({
  rooms: new Map<string, any>(),
  secrets: new Map<string, { tokens: Record<string, string> }>(),
  tables: new Map<string, any>(),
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
    readTable: async (roomId: string) => structuredClone(store.tables.get(roomId) ?? {}),
    writeRoom: async (room: { roomId: string }, table?: unknown) => {
      if (table) store.tables.set(room.roomId, structuredClone(table));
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
import { openHand } from '@/lib/table/openHand';
import { CARDS, fits } from '@/lib/whot/whotRules';
import { TILES } from '@/lib/words/wordsRules';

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

async function room(action: string, options: Record<string, unknown> = {}) {
  const roomId = `TB${++counter}`;
  const created = await call(roomId, { action: 'create', playerName: 'Host' });
  const host: Who = { id: created.body.playerId, token: created.body.token };
  const joined = await call(roomId, { action: 'join', playerName: 'Ada' });
  const ada: Who = { id: joined.body.playerId, token: joined.body.token };
  const started = await call(roomId, { action, ...options }, host);
  expect(started.body.error).toBeUndefined();
  return { roomId, host, ada };
}

const whot = (roomId: string) => store.rooms.get(roomId).whotState;
const words = (roomId: string) => store.rooms.get(roomId).wordsState;
const edit = (roomId: string, change: (r: any, t: any) => void) => change(store.rooms.get(roomId), store.tables.get(roomId));
const numbers = (list: number[]) => [...list].sort((a, b) => a - b);

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('hidden cards', () => {
  it('sends each hand locked, and only its owner can open it', async () => {
    const { roomId, host, ada } = await room('whot_start_match', { bots: 1 });
    const { hands } = store.tables.get(roomId).whot;
    const { sealed, seats } = whot(roomId);
    expect(seats.map((s: any) => s.isAi)).toEqual([false, false, true]);
    expect(Object.keys(sealed).sort()).toEqual([host.id, ada.id].sort());
    expect(await openHand(roomId, host.token, sealed[host.id])).toEqual(hands[0]);
    expect(await openHand(roomId, ada.token, sealed[ada.id])).toEqual(hands[1]);
    await expect(openHand(roomId, ada.token, sealed[host.id])).rejects.toThrow();
  });

  it('never puts a hand, the market or the bag in the room itself', async () => {
    for (const [action, key, state] of [['whot_start_match', 'whot', whot], ['words_start_match', 'words', words]] as const) {
      const { roomId } = await room(action, { bots: 1 });
      const text = JSON.stringify(state(roomId));
      const secret = store.tables.get(roomId)[key];
      for (const list of [...Object.values(secret.hands), secret.market ?? secret.bag] as number[][]) {
        expect(list.length).toBeGreaterThan(0);
        expect(text).not.toContain(JSON.stringify(list));
      }
      expect(state(roomId)).not.toHaveProperty('hands');
      expect(store.secrets.get(roomId)).not.toHaveProperty(key);
    }
  });

  it('locks the same hand differently every time, so nobody can tell that it did not change', async () => {
    const { roomId, host, ada } = await room('whot_start_match');
    const before = whot(roomId).sealed[ada.id];
    await call(roomId, { action: 'whot_market' }, host);
    expect(whot(roomId).sealed[ada.id]).not.toBe(before);
  });
});

describe('who may play', () => {
  it('lets only the host start a game', async () => {
    const { roomId, ada } = await room('whot_start_match');
    expect((await call(roomId, { action: 'whot_start_match' }, ada)).status).toBe(403);
    expect((await call(roomId, { action: 'words_start_match' }, ada)).status).toBe(403);
  });

  it('plays a card from the caller’s own hand, on their own turn', async () => {
    const { roomId, host, ada } = await room('whot_start_match');
    expect((await call(roomId, { action: 'whot_market' }, ada)).status).toBe(400);
    const { hands } = store.tables.get(roomId).whot;
    expect((await call(roomId, { action: 'whot_play', card: hands[1][0] }, host)).status).toBe(400);

    // Hand the host a plain card that fits, in exchange for one of their own.
    const card = CARDS.findIndex((c, id) => c.n !== 20 && ![1, 2, 8, 14].includes(c.n) && !hands[0].includes(id) && !hands[1].includes(id) && fits(id, whot(roomId)) && !whot(roomId).pile.includes(id));
    edit(roomId, (_, t) => {
      const at = t.whot.market.indexOf(card);
      [t.whot.hands[0][0], t.whot.market[at]] = [card, t.whot.hands[0][0]];
    });
    const played = await call(roomId, { action: 'whot_play', card, seq: whot(roomId).seq }, host);
    expect(played.status).toBe(200);
    expect(whot(roomId)).toMatchObject({ turn: 1, counts: [4, 5] });
    expect(await openHand(roomId, host.token, whot(roomId).sealed[host.id])).not.toContain(card);
  });

  it('refuses a move made for a table that has moved on', async () => {
    const { roomId, host } = await room('whot_start_match');
    expect((await call(roomId, { action: 'whot_market', seq: whot(roomId).seq - 1 }, host)).status).toBe(409);
  });

  it('keeps somebody who came in later as a watcher', async () => {
    const { roomId } = await room('whot_start_match');
    const late = await call(roomId, { action: 'join', playerName: 'Late' });
    const who = { id: late.body.playerId, token: late.body.token };
    expect((await call(roomId, { action: 'whot_market' }, who)).status).toBe(403);
    expect(whot(roomId).sealed).not.toHaveProperty(who.id);
  });

  it('keeps every hand safe when somebody joins in the middle of a game', async () => {
    const { roomId } = await room('whot_start_match');
    const before = structuredClone(store.tables.get(roomId));
    await call(roomId, { action: 'join', playerName: 'Late' });
    expect(store.tables.get(roomId)).toEqual(before);
  });

  it('has the host’s phone play the bots, and nobody else’s', async () => {
    const { roomId, host, ada } = await room('whot_start_match', { bots: 1 });
    edit(roomId, (r) => (r.whotState.turn = 2));
    expect((await call(roomId, { action: 'table_bot' }, ada)).status).toBe(403);
    expect((await call(roomId, { action: 'table_bot' }, host)).status).toBe(200);
  });

  it('plays for somebody who has gone, and for somebody slow only after a while', async () => {
    const { roomId, host, ada } = await room('whot_start_match');
    expect((await call(roomId, { action: 'table_bot' }, ada)).status).toBe(409);
    edit(roomId, (r) => (r.whotState.turnAt -= 46_000));
    expect((await call(roomId, { action: 'table_bot' }, ada)).status).toBe(200);

    edit(roomId, (r) => {
      r.whotState.turn = 1;
      r.whotState.turnAt = Date.now();
      r.players.find((p: any) => p.id === ada.id).connected = false;
    });
    expect((await call(roomId, { action: 'table_bot' }, host)).status).toBe(200);
  });
});

describe('a whole game', () => {
  it('plays Whot to a winner with all 54 cards still there', async () => {
    const { roomId, host } = await room('whot_start_match', { bots: 2, target: 2 });
    for (let i = 0; i < 900 && whot(roomId).winner === null; i += 1) {
      if (whot(roomId).over) expect((await call(roomId, { action: 'whot_next_hand' }, host)).status).toBe(200);
      else {
        edit(roomId, (r) => (r.whotState.turnAt = 0));
        expect((await call(roomId, { action: 'table_bot' }, host)).status).toBe(200);
      }
      const t = store.tables.get(roomId).whot;
      expect(numbers([...Object.values(t.hands).flat(), ...t.market, ...t.pile] as number[])).toEqual(CARDS.map((_, id) => id));
    }
    expect(whot(roomId).winner).not.toBeNull();
    expect((await call(roomId, { action: 'table_bot' }, host)).status).toBe(400);
  });

  it('lays a word, scores it, and refuses one that is not a word', async () => {
    const { roomId, host } = await room('words_start_match');
    const pick = (letters: string) => {
      const free = TILES.map((letter, id) => ({ letter, id }));
      return [...letters].map((l) => free.splice(free.findIndex((t) => t.letter === l), 1)[0].id);
    };
    const mine = pick('catxqzv');
    edit(roomId, (_, t) => {
      const all = [...t.words.hands[0], ...t.words.hands[1], ...t.words.bag].filter((id: number) => !mine.includes(id));
      t.words = { hands: { 0: mine, 1: all.slice(0, 7) }, bag: all.slice(7) };
    });
    const lay = (ids: number[]) => ids.map((tile, i) => ({ square: 111 + i, tile }));
    const wrong = await call(roomId, { action: 'words_play', placed: lay([mine[0], mine[3], mine[4]]) }, host);
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toMatch(/\w/);
    const right = await call(roomId, { action: 'words_play', placed: lay(mine.slice(0, 3)) }, host);
    expect(right.status).toBe(200);
    expect(words(roomId).board.slice(111, 114)).toBe('cat');
    expect(words(roomId).turn).toBe(1);
    expect(await openHand(roomId, host.token, words(roomId).sealed[host.id])).toHaveLength(7);
  });

  it('plays Words to the end with the computer in every seat', async () => {
    const { roomId, host } = await room('words_start_match', { bots: 1, level: 'easy' });
    for (let i = 0; i < 200 && !words(roomId).over; i += 1) {
      edit(roomId, (r) => (r.wordsState.turnAt = 0));
      expect((await call(roomId, { action: 'table_bot' }, host)).status).toBe(200);
    }
    expect(words(roomId).over).toBeTruthy();
  });

  it('clears the table when the host ends the match', async () => {
    const { roomId, host } = await room('whot_start_match');
    expect((await call(roomId, { action: 'end_match' }, host)).status).toBe(200);
    expect(whot(roomId)).toBeNull();
    expect((await call(roomId, { action: 'whot_market' }, host)).status).toBe(400);
  });
});
