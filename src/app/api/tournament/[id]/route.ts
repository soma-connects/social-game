import { NextResponse } from 'next/server';
import { callerKey, consume } from '@/lib/server/rateLimit';
import { TOURNAMENT_ID, enter, join, leave, start, upToDate, viewTournament } from '@/lib/server/tournament';
import { signedIn, signInFirst, tournamentFailed } from '@/lib/server/tournamentApi';

export const dynamic = 'force-dynamic';

const missing = () => NextResponse.json({ error: 'There is no tournament with that code' }, { status: 404 });

/** The bracket. Open to everybody, because an audience is the point. */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  const id = params.id.toUpperCase();
  if (!TOURNAMENT_ID.test(id)) return missing();
  const limit = consume(`tournament-look:${callerKey(request)}`, 60, 500);
  if (!limit.ok) return NextResponse.json({ error: 'Slow down a little.' }, { status: 429 });
  try {
    const [t, uid] = await Promise.all([upToDate(id), signedIn(request)]);
    return t ? NextResponse.json({ tournament: viewTournament(t, uid, Date.now()) }) : missing();
  } catch (error) {
    return tournamentFailed(error);
  }
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const id = params.id.toUpperCase();
  if (!TOURNAMENT_ID.test(id)) return missing();
  const uid = await signedIn(request);
  if (!uid) return signInFirst();
  const body = await request.json().catch(() => null);
  try {
    if (body?.action === 'enter') {
      await upToDate(id);
      const { t, seat } = await enter(id, uid);
      return NextResponse.json({ tournament: viewTournament(t, uid, Date.now()), seat });
    }
    const act = { join, leave, start }[body?.action as 'join' | 'leave' | 'start'];
    if (!act) return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    return NextResponse.json({ tournament: viewTournament(await act(id, uid), uid, Date.now()) });
  } catch (error) {
    return tournamentFailed(error);
  }
}
