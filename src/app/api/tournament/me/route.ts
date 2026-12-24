import { NextResponse } from 'next/server';
import { verifyGoogleUid } from '@/lib/firebase/server';
import { consume } from '@/lib/server/rateLimit';
import { readTournamentPlayer, saveTournamentPlayer, tournamentName } from '@/lib/server/tournamentPlayer';

export const dynamic = 'force-dynamic';

/** Your own tournament profile. There is no way to ask for anybody else's. */

async function signedIn(request: Request): Promise<string | null> {
  const [scheme, token] = (request.headers.get('authorization') ?? '').split(' ');
  return scheme === 'Bearer' ? verifyGoogleUid(token) : null;
}

const signInFirst = () => NextResponse.json({ error: 'Sign in with Google first' }, { status: 401 });

function failed(error: unknown) {
  console.error('[tournament] profile failed:', error);
  return NextResponse.json({ error: 'Could not reach the tournament. Please try again.' }, { status: 503 });
}

export async function GET(request: Request) {
  const uid = await signedIn(request);
  if (!uid) return signInFirst();
  try {
    const player = await readTournamentPlayer(uid);
    return NextResponse.json({ player: player && { name: player.name } });
  } catch (error) {
    return failed(error);
  }
}

export async function PUT(request: Request) {
  const uid = await signedIn(request);
  if (!uid) return signInFirst();
  const body = await request.json().catch(() => null);
  const checked = tournamentName(body?.name);
  if ('error' in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
  // Only real saves count: mistyping a name should not lock anybody out.
  const limit = consume(`tournament-name:${uid}`, 6, 20_000);
  if (!limit.ok) {
    return NextResponse.json({ error: 'Slow down a little, then try again.' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } });
  }
  try {
    const player = await saveTournamentPlayer(uid, checked.name);
    return NextResponse.json({ player: { name: player.name } });
  } catch (error) {
    return failed(error);
  }
}
