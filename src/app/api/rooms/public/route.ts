import { NextResponse } from 'next/server';
import { listPublicRooms } from '@/lib/server/publicRooms';
import { callerKey, consume } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

/**
 * The public room browser's feed.
 *
 * Served through an API route rather than by letting browsers query Firestore,
 * for the reason firestore.rules gives: listing the rooms collection would hand
 * out every private room's code along with the names and transcripts inside it.
 * This returns only rooms a host chose to publish, and only the handful of
 * fields the browser screen actually draws.
 */
export async function GET(request: Request) {
  // Unauthenticated and cheap to call in a loop, so it gets the same cost guard
  // as the other open routes. Generous, because the browser polls it.
  const limit = consume(`public-rooms:${callerKey(request)}`, 20, 2000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: 'Slow down a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } }
    );
  }

  try {
    // The same answer for everybody, so Vercel may hand one out for a few
    // seconds: a hundred open home pages then cost what one does.
    return NextResponse.json({ rooms: await listPublicRooms() }, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=5' } });
  } catch (error) {
    console.error('public rooms listing failed:', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ error: 'Could not load public rooms.' }, { status: 500 });
  }
}
