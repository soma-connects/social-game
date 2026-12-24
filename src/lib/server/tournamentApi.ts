import { NextResponse } from 'next/server';
import { verifyGoogleUid } from '@/lib/firebase/server';
import { TournamentError } from '@/lib/tournament/bracket';

/** The uid behind a request's Google sign-in, or null. */
export async function signedIn(request: Request): Promise<string | null> {
  const [scheme, token] = (request.headers.get('authorization') ?? '').split(' ');
  return scheme === 'Bearer' ? verifyGoogleUid(token) : null;
}

export const signInFirst = () => NextResponse.json({ error: 'Sign in with Google first' }, { status: 401 });

/** A broken rule is told to the player. Anything else is logged, and they are asked to try again. */
export function tournamentFailed(error: unknown) {
  if (error instanceof TournamentError) return NextResponse.json({ error: error.message }, { status: 409 });
  console.error('[tournament] failed:', error);
  return NextResponse.json({ error: 'Could not reach the tournament. Please try again.' }, { status: 503 });
}
