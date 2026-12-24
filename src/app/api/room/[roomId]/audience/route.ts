import { NextResponse } from 'next/server';
import { countAudience } from '@/lib/server/callState';
import { callerKey, consume } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

/**
 * How many people are watching a room.
 *
 * Only a number: watching needs no name and no sign-in. The players are shown
 * it, because they should know when they have an audience.
 */

const ROOM = /^[A-Z0-9-]{3,12}$/;
const VIEWER = /^[a-z0-9-]{8,40}$/;

async function answer(request: Request, roomId: string, viewerId: string | null) {
  const room = roomId.toUpperCase();
  if (!ROOM.test(room)) return NextResponse.json({ error: 'No such room' }, { status: 400 });
  const limit = consume(`audience:${callerKey(request)}`, 40, 3_000);
  if (!limit.ok) return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } });
  try {
    return NextResponse.json({ watching: await countAudience(room, viewerId) });
  } catch {
    // Nobody misses a game because it could not be counted.
    return NextResponse.json({ watching: null });
  }
}

export async function GET(request: Request, { params }: { params: { roomId: string } }) {
  return answer(request, params.roomId, null);
}

export async function POST(request: Request, { params }: { params: { roomId: string } }) {
  const body = await request.json().catch(() => null);
  const viewerId = String(body?.viewerId ?? '');
  if (!VIEWER.test(viewerId)) return NextResponse.json({ error: 'Missing viewer' }, { status: 400 });
  return answer(request, params.roomId, viewerId);
}
