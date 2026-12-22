import { NextResponse } from 'next/server';
import { readRoom, readSecrets } from '@/lib/server/roomServer';
import {
  SignalMessage,
  enqueueSignals,
  leaveCall,
  logCallStateFailure,
  pollCall,
} from '@/lib/server/callState';

export const dynamic = 'force-dynamic';

// WebRTC signalling relay.
//
// Serverless functions are a poor fit for WebSockets, and a party game only needs
// a handful of messages to set up a call, so this is short polling. Each player
// has a mailbox; peers drop offers/answers/ICE candidates into it and the owner
// drains it on the next poll. The mailboxes are shared between server instances
// (see lib/server/callState.ts), because two players may reach different ones.
//
// The server never inspects SDP or candidates — it only relays them between two
// players who are already in the same room.
//
// Player ids are visible to everyone in the room, so the caller proves which
// player they are with their room token, as on every game action. Going by the
// id alone let anybody with the room code empty another player's mailbox.

function isValidSignal(value: unknown): value is SignalMessage {
  if (!value || typeof value !== 'object') return false;
  const msg = value as Record<string, unknown>;
  if (typeof msg.from !== 'string' || typeof msg.to !== 'string') return false;
  return (
    msg.kind === 'offer' ||
    msg.kind === 'answer' ||
    msg.kind === 'ice' ||
    msg.kind === 'bye' ||
    msg.kind === 'reset'
  );
}

type Seats = { members: Set<string>; tokens: Record<string, string>; cachedAt: number };

// Per-instance cache of who is in the room and their tokens, to avoid Firestore
// reads on every poll. It may only ever say yes: somebody who has just joined
// through another instance is missing from it, so a no is always checked
// against a fresh read.
const seatCache = new Map<string, Seats>();
const SEAT_CACHE_TTL_MS = 12_000;

/** True when the token is the one issued to this player and they are still in the room. */
function holdsSeat(seats: Seats, playerId: string, token: string): boolean {
  return token !== '' && seats.members.has(playerId) && seats.tokens[playerId] === token;
}

/** Same reply as the room route gives a browser that is not signed in to the room. */
function notSignedIn(): NextResponse {
  return NextResponse.json(
    { error: 'Rejoin the room — this browser is not signed in to it.', code: 'no_session' },
    { status: 401 }
  );
}

/**
 * Says plainly that the relay is down. The game itself does not depend on it,
 * so this is the only route that reports the failure, and the client shows it.
 */
function relayDown(what: string, error: unknown): NextResponse {
  logCallStateFailure(what, error);
  return NextResponse.json(
    { error: 'The voice call service is not responding', code: 'voice_relay_down' },
    { status: 503 }
  );
}

async function answerPoll(roomId: string, playerId: string): Promise<NextResponse> {
  try {
    return NextResponse.json(await pollCall(roomId, playerId));
  } catch (error) {
    return relayDown('poll', error);
  }
}

export async function POST(request: Request, { params }: { params: { roomId: string } }) {
  const roomId = params.roomId.toUpperCase();

  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  const playerId = String(body.playerId ?? '');
  const token = typeof body.token === 'string' ? body.token : '';

  // No fresh read could make a missing token valid, so refuse before paying for
  // one. This is also what a tab opened before tokens were required gets, as
  // often as every second, until it is refreshed. Letting those tabs through
  // would leave the hole open, since anybody can leave the token out.
  if (!token) return notSignedIn();

  // Fast-path for polling: if this player's seat is already cached, return
  // immediately without paying for expensive Firestore reads every time.
  if (body.action === 'poll') {
    const cached = seatCache.get(roomId);
    if (cached && Date.now() - cached.cachedAt < SEAT_CACHE_TTL_MS && holdsSeat(cached, playerId, token)) {
      return answerPoll(roomId, playerId);
    }
  }

  const [room, secrets] = await Promise.all([readRoom(roomId), readSecrets(roomId)]);
  if (!room) return NextResponse.json({ error: 'Room not found' }, { status: 404 });

  const seats: Seats = {
    members: new Set(room.players.map((p) => p.id)),
    tokens: secrets.tokens,
    cachedAt: Date.now(),
  };
  seatCache.set(roomId, seats);

  if (!holdsSeat(seats, playerId, token)) {
    // Which check failed — never the token.
    console.warn('signal auth: no_session', {
      room: roomId,
      action: body.action,
      playerInRoom: seats.members.has(playerId),
      players: room.players.length,
    });
    return notSignedIn();
  }

  switch (body.action) {
    case 'send': {
      const messages: unknown[] = Array.isArray(body.messages) ? body.messages : [body.message];

      const accepted = messages.filter(
        (raw): raw is SignalMessage =>
          // A player may only send as themselves, and only to someone in the room.
          isValidSignal(raw) && raw.from === playerId && room.players.some((p) => p.id === raw.to)
      );

      try {
        await enqueueSignals(roomId, accepted);
      } catch (error) {
        return relayDown('send', error);
      }
      return NextResponse.json({ sent: accepted.length });
    }

    case 'poll':
      return answerPoll(roomId, playerId);

    case 'leave': {
      try {
        await leaveCall(
          roomId,
          playerId,
          room.players.map((p) => p.id).filter((id) => id !== playerId)
        );
      } catch (error) {
        return relayDown('leave', error);
      }
      return NextResponse.json({ ok: true });
    }

    default:
      return NextResponse.json({ error: `Unknown action: ${body.action}` }, { status: 400 });
  }
}
