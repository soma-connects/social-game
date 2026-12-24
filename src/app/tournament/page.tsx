'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, Trophy } from 'lucide-react';
import { useAccount } from '@/hooks/useAccount';
import { getIdToken, signInWithGoogle, signOutOfGoogle } from '@/lib/firebase/auth';
import { insideAnotherApp } from '@/lib/googleSignIn';
import { MAX_PLAYER_NAME } from '@/lib/playerNames';

/** Google's own mark, in the colours its sign-in rules ask for. */
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

async function profile(method: 'GET' | 'PUT', name?: string): Promise<{ player?: { name: string } | null; error?: string }> {
  try {
    const res = await fetch('/api/tournament/me', {
      method,
      headers: { authorization: `Bearer ${(await getIdToken()) ?? ''}`, ...(name !== undefined ? { 'content-type': 'application/json' } : {}) },
      ...(name !== undefined ? { body: JSON.stringify({ name }) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : { error: data.error ?? 'Something went wrong. Please try again.' };
  } catch {
    return { error: 'Could not reach the tournament. Check your connection.' };
  }
}

export default function TournamentPage() {
  const account = useAccount();
  const uid = account?.kind === 'google' ? account.uid : null;
  const suggested = account?.kind === 'google' ? (account.name ?? '').split(' ')[0].slice(0, MAX_PLAYER_NAME) : '';

  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The saved name. Undefined while loading, null when none has been chosen. */
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [trapped, setTrapped] = useState(false);
  useEffect(() => setTrapped(insideAnotherApp(navigator.userAgent)), []);

  const load = useCallback(async () => {
    setProblem(null);
    setSaved(undefined);
    const { player, error } = await profile('GET');
    if (error) {
      setProblem(error);
      return;
    }
    setSaved(player?.name ?? null);
    setDraft(player?.name ?? suggested);
  }, [suggested]);

  useEffect(() => {
    setEditing(false);
    if (uid) void load();
    // Only a change of person reloads it, not a refreshed token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const attempts = useRef(0);
  const signIn = async () => {
    const attempt = (attempts.current += 1);
    setProblem(null);
    setBusy(true);
    const wentWrong = await signInWithGoogle();
    // A second tap replaces the first try, whose ending no longer matters.
    if (attempt !== attempts.current) return;
    setProblem(wentWrong);
    setBusy(false);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setProblem(null);
    setBusy(true);
    const { player, error } = await profile('PUT', draft);
    setBusy(false);
    if (error || !player) return setProblem(error ?? 'Something went wrong. Please try again.');
    setSaved(player.name);
    setDraft(player.name);
    setEditing(false);
  };

  const waiting = !account || (uid && saved === undefined && !problem);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-5 px-4 py-10 text-white">
      <header className="space-y-2 text-center">
        <Trophy className="mx-auto h-12 w-12 text-partyYellow" />
        <h1 className="text-3xl font-black">Chess Tournament</h1>
        <p className="text-sm text-slate-300">Free to enter. Win your matches, reach the final, take the trophy.</p>
      </header>

      <section className="space-y-4 rounded-3xl border border-white/15 bg-slate-900/90 p-5" aria-live="polite">
        {waiting ? (
          <p className="flex items-center justify-center gap-2 py-6 text-sm font-bold text-slate-200">
            <Loader2 className="h-4 w-4 animate-spin" /> One moment...
          </p>
        ) : !uid ? (
          <>
            <div className="space-y-1 text-center">
              <h2 className="text-lg font-black">Sign in to play</h2>
              <p className="text-sm text-slate-300">It keeps things fair: one person, one place in the tournament.</p>
            </div>
            {trapped ? (
              <p className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-center text-sm font-bold text-amber-100">
                Google does not allow signing in from inside this app. Open this page in Chrome or Safari, then try again.
              </p>
            ) : (
              <button
                onClick={() => void signIn()}
                // Never disabled: Firebase takes about ten seconds to notice a
                // closed window, which is a long time to stare at a dead button.
                className="flex w-full items-center justify-center gap-3 rounded-full border border-[#747775] bg-white px-5 py-3 text-base font-bold text-[#1f1f1f] active:scale-95"
              >
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleMark />} Continue with Google
              </button>
            )}
            <p className="text-center text-xs leading-relaxed text-slate-300">
              Other players only see the name you choose, never your email. You do not need this to play with friends in a normal room.
            </p>
          </>
        ) : saved && !editing ? (
          <div className="space-y-3 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
            <div>
              <h2 className="text-xl font-black">You are ready, {saved}!</h2>
              <p className="mt-1 text-sm text-slate-300">No tournament is open yet. Come back to this page when you get the date.</p>
            </div>
            <button onClick={() => setEditing(true)} className="text-sm font-bold text-cyan-200 underline">
              Change my name
            </button>
          </div>
        ) : saved === undefined ? (
          <button onClick={() => void load()} className="w-full rounded-xl bg-emerald-400 py-3 text-base font-black text-slate-950 active:scale-95">
            TRY AGAIN
          </button>
        ) : (
          <form onSubmit={(e) => void save(e)} className="space-y-3">
            <label htmlFor="tournament-name" className="block text-center text-lg font-black">
              What name should we show?
            </label>
            <input
              id="tournament-name"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={MAX_PLAYER_NAME}
              autoComplete="nickname"
              className="w-full rounded-xl border border-white/20 bg-slate-950 px-4 py-3 text-center text-lg font-bold text-white outline-none focus:border-cyan-300"
            />
            <p className="text-center text-xs text-slate-300">Everyone in the tournament will see it.</p>
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-emerald-400 py-3 text-base font-black text-slate-950 active:scale-95 disabled:opacity-60">
              {busy ? 'SAVING...' : 'SAVE MY NAME'}
            </button>
            {editing && (
              <button type="button" onClick={() => { setEditing(false); setDraft(saved ?? ''); setProblem(null); }} className="w-full text-sm font-bold text-slate-300 underline">
                Keep {saved}
              </button>
            )}
          </form>
        )}
        {problem && <p role="alert" className="text-center text-sm font-bold text-amber-200">{problem}</p>}
      </section>

      <footer className="space-y-3 text-center text-sm">
        {account?.kind === 'google' && (
          <p className="text-slate-300">
            <span className="break-all">{account.email}</span>{' '}
            <button onClick={() => void signOutOfGoogle()} className="font-bold text-white underline">
              Sign out
            </button>
          </p>
        )}
        <Link href="/" className="inline-block font-bold text-cyan-200 underline">
          Back to Voice Party
        </Link>
      </footer>
    </main>
  );
}
