import { NextResponse } from 'next/server';
import { readRoom } from '@/lib/server/roomServer';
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

// Per-instance cache of room membership, to avoid a Firestore read on every poll.
// Being per instance is harmless: a miss only costs the read.
const memberCache = new Map<string, { members: Set<string>; cachedAt: number }>();
const MEMBER_CACHE_TTL_MS = 12_000;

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

  // Fast-path for polling: if membership is already cached, return immediately
  // without paying for an expensive Firestore read every time.
  if (body.action === 'poll') {
    const cached = memberCache.get(roomId);
    if (cached && Date.now() - cached.cachedAt < MEMBER_CACHE_TTL_MS && cached.members.has(playerId)) {
      return answerPoll(roomId, playerId);
    }
  }

  const room = await readRoom(roomId);
  if (!room) return NextResponse.json({ error: 'Room not found' }, { status: 404 });

  // Update cached membership
  memberCache.set(roomId, {
    members: new Set(room.players.map((p) => p.id)),
    cachedAt: Date.now(),
  });

  const isMember = room.players.some((p) => p.id === playerId);
  if (!isMember) {
    return NextResponse.json({ error: 'Not a player in this room' }, { status: 403 });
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
