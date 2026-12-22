import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeUpstash } from './server/testing/fakeUpstash';
import { nextPollDelay } from './voicePoll';

/**
 * The real call client on several "phones", each talking to its own server
 * instance, with only the browser's WebRTC and microphone faked. The fake
 * connection is strict about what the real one is strict about: it connects
 * only after both descriptions and a candidate from the other side.
 */

const room = vi.hoisted(() => ({ players: [] as { id: string }[], tokens: {} as Record<string, string> }));
vi.mock('./micStream', () => ({
  micStream: {
    acquire: async () => ({ stream: { getAudioTracks: () => [] }, error: null }),
    isMuted: () => false,
    setMuted: () => false,
    setCallActive: () => {},
    onStreamChange: () => () => {},
    release: () => {},
  },
}));
vi.mock('./firebase/client', () => ({ appCheckHeaders: async () => ({}) }));
vi.mock('@/lib/server/roomServer', () => ({
  readRoom: async () => ({ players: room.players }),
  readSecrets: async () => ({ tokens: { ...room.tokens } }),
}));

class FakeConnection {
  connectionState = 'new';
  signalingState = 'stable';
  onicecandidate: any = null;
  onconnectionstatechange: any = null;
  private candidates = 0;
  private local = false;
  private remote = false;
  createDataChannel = () => ({ close() {} });
  addTransceiver = () => ({ sender: { replaceTrack: async () => {} } });
  getTransceivers = () => [];
  getSenders = () => [];
  getStats = async () => new Map();
  createOffer = async () => ({ type: 'offer', sdp: 'o' });
  createAnswer = async () => ({ type: 'answer', sdp: 'a' });
  async setLocalDescription(d: any) {
    this.local = true;
    this.signalingState = d.type === 'offer' ? 'have-local-offer' : 'stable';
    // As in a browser: candidates trickle in after this call has resolved.
    for (let n = 0; n < 4; n++) {
      setTimeout(() => this.onicecandidate?.({ candidate: { toJSON: () => ({ n }) } }), n * 20);
    }
    this.settle();
  }
  async setRemoteDescription(d: any) {
    this.remote = true;
    if (d.type === 'answer') this.signalingState = 'stable';
    this.settle();
  }
  async addIceCandidate() {
    this.candidates++;
    this.settle();
  }
  private settle() {
    if (this.local && this.remote && this.candidates > 0) this.become('connected');
  }
  become(state: string) {
    if (this.connectionState === state) return;
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
  close() {}
}

let redis: FakeUpstash;
let requests: { player: string; action: string; kinds: string[]; token: unknown; status: number }[];
let phones: { leave(): void }[];

/** A phone whose every request reaches a server instance of its own, holding this token. */
async function phone(id: string, token: string | null = `tok-${id}`) {
  vi.resetModules();
  vi.doMock('./roomStore', () => ({ roomStore: { getMyToken: (roomId: string) => (roomId === 'R' ? token : null) } }));
  const { POST } = await import('@/app/api/room/[roomId]/signal/route');
  const { voiceChat } = await import('./voiceChat');
  servers.set(id, POST);
  phones.push(voiceChat);
  return voiceChat;
}
const servers = new Map<string, (r: Request, c: { params: { roomId: string } }) => Promise<Response>>();

beforeEach(() => {
  vi.useFakeTimers();
  redis = new FakeUpstash();
  requests = [];
  phones = [];
  vi.stubEnv('KV_REST_API_URL', 'https://redis.test');
  vi.stubEnv('KV_REST_API_TOKEN', 'test-token');
  vi.stubGlobal('RTCPeerConnection', FakeConnection);
  vi.stubGlobal('RTCSessionDescription', class { constructor(d: object) { Object.assign(this, d); } });
  vi.stubGlobal('RTCIceCandidate', class {});
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.startsWith('https://redis.test')) return redis.handle(url, init);
    if (url === '/api/ice') return Response.json({ iceServers: [], hasRelay: true, ttl: 600 });
    const body = JSON.parse(String(init.body));
    const res = await servers.get(body.playerId)!(new Request(`http://test${url}`, { method: 'POST', body: init.body }), { params: { roomId: 'R' } });
    const kinds = (body.messages ?? []).map((m: any) => m.kind);
    requests.push({ player: body.playerId, action: body.action, kinds, token: body.token, status: res.status });
    return res;
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  phones.forEach((p) => p.leave());
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Puts these players in the room, each with a token of their own. */
function seat(ids: string[]) {
  room.players = ids.map((id) => ({ id }));
  room.tokens = Object.fromEntries(ids.map((id) => [id, `tok-${id}`]));
}

async function startCall(ids: string[]) {
  seat(ids);
  const clients = [];
  for (const id of ids) clients.push(await phone(id));
  await Promise.all(clients.map((c, i) => c.join('R', ids[i], ids)));
  return clients;
}
const connected = (c: any) => c.getState().peers.filter((p: any) => p.connection === 'connected').length;

describe('a group call across server instances', () => {
  it('connects all six players, then polls slowly', async () => {
    const clients = await startCall(['a', 'b', 'c', 'd', 'e', 'f']);
    await vi.advanceTimersByTimeAsync(6000);
    expect(clients.map(connected)).toEqual([5, 5, 5, 5, 5, 5]);
    const setup = redis.commands.length;

    await vi.advanceTimersByTimeAsync(20_000);
    redis.commands = [];
    await vi.advanceTimersByTimeAsync(60_000);
    expect(clients.map(connected)).toEqual([5, 5, 5, 5, 5, 5]);
    // 6 players x 15 polls x 3 commands.
    expect(redis.commands.length).toBeGreaterThan(240);
    expect(redis.commands.length).toBeLessThanOrEqual(288);
    expect(setup).toBeLessThan(500);
  });

  it('sends the offer before its candidates, and candidates together', async () => {
    await startCall(['a', 'b']);
    await vi.advanceTimersByTimeAsync(3000);
    const sends = requests.filter((r) => r.player === 'a' && r.action === 'send');
    expect(sends.length).toBeLessThanOrEqual(2);
    expect(sends.flatMap((s) => s.kinds)).toEqual(['offer', 'ice', 'ice', 'ice', 'ice']);
  });

  it('lets a latecomer in while everybody else is polling slowly', async () => {
    const [a, b] = await startCall(['a', 'z']);
    await vi.advanceTimersByTimeAsync(40_000);
    seat(['a', 'm', 'z']);
    const late = await phone('m');
    a.syncPeers(['a', 'm', 'z']);
    b.syncPeers(['a', 'm', 'z']);
    await late.join('R', 'm', ['a', 'm', 'z']);
    await vi.advanceTimersByTimeAsync(9000);
    expect([a, b, late].map(connected)).toEqual([2, 2, 2]);
  });

  it('tells the player when the relay is down, keeps the call, and recovers', async () => {
    const [a, b] = await startCall(['a', 'b']);
    await vi.advanceTimersByTimeAsync(20_000);
    redis.outage = 'quota';
    await vi.advanceTimersByTimeAsync(30_000);
    expect(a.getState().error).toMatch(/cannot reach the game server/);
    expect(a.getState().status).toBe('live');
    expect(connected(a)).toBe(1);

    redis.outage = null;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(a.getState().error).toBeNull();
    expect([a, b].map(connected)).toEqual([1, 1]);
  });

  it('still connects when the relay was down as the handshake started', async () => {
    redis.outage = 'down';
    const clients = await startCall(['a', 'b']);
    await vi.advanceTimersByTimeAsync(5000);
    expect(clients.map(connected)).toEqual([0, 0]);
    redis.outage = null;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(clients.map(connected)).toEqual([1, 1]);
  });

  it('drops somebody who leaves, and stops polling for them', async () => {
    const [a, b] = await startCall(['a', 'b']);
    await vi.advanceTimersByTimeAsync(20_000);
    b.leave();
    await vi.advanceTimersByTimeAsync(5000);
    expect(a.getState().peers).toEqual([]);
    requests = [];
    await vi.advanceTimersByTimeAsync(20_000);
    expect(requests.filter((r) => r.player === 'b')).toEqual([]);
  });
});

describe('proving who is calling', () => {
  it("sends the player's own token with every request", async () => {
    const [a, b] = await startCall(['a', 'b']);
    await vi.advanceTimersByTimeAsync(5000);
    expect([a, b].map(connected)).toEqual([1, 1]);
    b.leave();
    await vi.advanceTimersByTimeAsync(100);
    expect(new Set(requests.map((r) => r.action))).toEqual(new Set(['poll', 'send', 'leave']));
    for (const r of requests) expect(r).toMatchObject({ token: `tok-${r.player}`, status: 200 });
  });

  it.each([
    ['no token', null],
    ['a wrong token', 'made-up'],
    ["another player's token", 'tok-c'],
  ])('keeps somebody with %s off the call without disturbing it', async (_what, token) => {
    const [a, c] = await startCall(['a', 'c']);
    seat(['a', 'b', 'c']);
    for (const client of [a, c]) client.syncPeers(['a', 'b', 'c']);
    const b = await phone('b', token);
    await b.join('R', 'b', ['a', 'b', 'c']);
    await vi.advanceTimersByTimeAsync(20_000);

    expect([a, b, c].map(connected)).toEqual([1, 0, 1]);
    expect(b.getState().error).toMatch(/cannot reach the game server/);
    expect(requests.filter((r) => r.player === 'b').every((r) => r.status === 401)).toBe(true);
    expect(a.getState().error).toBeNull();
  });

  it('never refuses a fresh joiner whose server remembers the room from before they joined', async () => {
    const [a] = await startCall(['a']);
    await vi.advanceTimersByTimeAsync(1000);
    seat(['a', 'b']);
    a.syncPeers(['a', 'b']);
    const b = await phone('b');
    servers.set('b', servers.get('a')!);
    await b.join('R', 'b', ['a', 'b']);
    await vi.advanceTimersByTimeAsync(5000);

    expect([a, b].map(connected)).toEqual([1, 1]);
    expect(requests.filter((r) => r.status !== 200)).toEqual([]);
  });
});

describe('nextPollDelay', () => {
  const at = (over: object) => nextPollDelay({ now: 100_000, joinedAt: 0, unsettledSince: null, failures: 0, ...over });
  it('is quick only while quick is useful', () => {
    expect(at({})).toBe(4000);
    expect(at({ joinedAt: 95_000 })).toBe(1000);
    expect(at({ unsettledSince: 90_000 })).toBe(1000);
    expect(at({ unsettledSince: 10_000 })).toBe(2000);
    expect([1, 2, 3, 4, 9].map((failures) => at({ failures }))).toEqual([1000, 2000, 4000, 8000, 8000]);
  });
});
