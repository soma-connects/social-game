import { NextResponse } from 'next/server';
import { consume } from '@/lib/server/rateLimit';
import { champions, createTournament, myTournaments } from '@/lib/server/tournament';
import { signedIn, signInFirst, tournamentFailed } from '@/lib/server/tournamentApi';

export const dynamic = 'force-dynamic';

/** The champions, and your own tournaments if you are signed in. */
export async function GET(request: Request) {
  try {
    const uid = await signedIn(request);
    const [mine, best] = await Promise.all([uid ? myTournaments(uid) : [], champions()]);
    return NextResponse.json({ mine, champions: best });
  } catch (error) {
    return tournamentFailed(error);
  }
}

/** Opens a tournament. Whoever opens it plays in it. */
export async function POST(request: Request) {
  const uid = await signedIn(request);
  if (!uid) return signInFirst();
  const body = await request.json().catch(() => null);
  const size = body?.size === 4 ? 4 : 8;
  const clock = body?.clock === 'rapid_10m' ? 'rapid_10m' : 'blitz_5m';
  const limit = consume(`tournament-new:${uid}`, 4, 60_000);
  if (!limit.ok) return NextResponse.json({ error: 'You have opened several already. Wait a minute.' }, { status: 429 });
  try {
    return NextResponse.json({ id: await createTournament(uid, size, clock) });
  } catch (error) {
    return tournamentFailed(error);
  }
}
