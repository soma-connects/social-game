import { adminDb } from '@/lib/firebase/server';
import { MAX_PLAYER_NAME } from '@/lib/playerNames';

/**
 * Somebody who can enter tournaments.
 *
 * Holds only what others will see. The email stays with Firebase sign-in, so a
 * mistake in a tournament screen has no address to leak.
 */
export interface TournamentPlayer {
  uid: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

const players = () => adminDb.collection('tournamentPlayers');

/** Tidies a name for a bracket, or says what is wrong with it. */
export function tournamentName(raw: unknown): { name: string } | { error: string } {
  const name = String(raw ?? '')
    .normalize('NFC')
    // Control and invisible characters, which can make two names look the same.
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (name.length < 2) return { error: 'Your name needs at least 2 letters' };
  if (name.length > MAX_PLAYER_NAME) return { error: `Keep your name to ${MAX_PLAYER_NAME} letters` };
  if (!/\p{L}/u.test(name)) return { error: 'Your name needs at least one letter' };
  return { name };
}

export async function readTournamentPlayer(uid: string): Promise<TournamentPlayer | null> {
  const doc = await players().doc(uid).get();
  return doc.exists ? (doc.data() as TournamentPlayer) : null;
}

export async function saveTournamentPlayer(uid: string, name: string): Promise<TournamentPlayer> {
  const now = Date.now();
  const existing = await readTournamentPlayer(uid);
  const player: TournamentPlayer = { uid, name, createdAt: existing?.createdAt ?? now, updatedAt: now };
  // Merged, so a new name does not cost anybody their trophies.
  await players().doc(uid).set(player, { merge: true });
  return player;
}
