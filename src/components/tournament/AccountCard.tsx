'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAccount } from '@/hooks/useAccount';
import { signInWithGoogle, signOutOfGoogle } from '@/lib/firebase/auth';
import { insideAnotherApp } from '@/lib/googleSignIn';
import { MAX_PLAYER_NAME } from '@/lib/playerNames';
import { tournamentApi } from '@/lib/tournament/client';
import ui from '../ui/ui.module.css';
import { title } from '../worlds/fonts';
import c from './cup.module.css';

/** Google's own mark, in the colours its sign-in rules ask for. */
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

type Profile = { player: { name: string } | null };

/**
 * Signs somebody in and gets the name they play under, then shows `children`.
 * Used by every tournament page, so a shared link works for a first-timer.
 */
export default function AccountCard({ children }: { children: (name: string) => React.ReactNode }) {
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
    const { player, error } = await tournamentApi<Profile>('/me');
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
    const { player, error } = await tournamentApi<Profile>('/me', 'PUT', { name: draft });
    setBusy(false);
    if (error || !player) return setProblem(error ?? 'Something went wrong. Please try again.');
    setSaved(player.name);
    setDraft(player.name);
    setEditing(false);
  };

  if (uid && saved && !editing) {
    return (
      <div className="grid gap-7">
        {children(saved)}
        <p className={c.me}>
          Playing as <b>{saved}</b> ({account?.kind === 'google' ? account.email : ''}).
          <br />
          <button type="button" onClick={() => setEditing(true)} className={ui.link}>
            Change name
          </button>{' '}
          <button type="button" onClick={() => void signOutOfGoogle()} className={ui.link}>
            Sign out
          </button>
        </p>
      </div>
    );
  }

  const waiting = !account || (uid && saved === undefined && !problem);

  return (
    <section className={c.door} aria-live="polite">
      {waiting ? (
        <p className="flex items-center justify-center gap-3 py-6">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> One moment
        </p>
      ) : !uid ? (
        <>
          <h2 className={title.className}>Sign in to play</h2>
          <p>It keeps things fair: one person, one place in the tournament.</p>
          {trapped ? (
            <p className={ui.alert}>Google does not allow signing in from inside this app. Open this page in Chrome or Safari, then try again.</p>
          ) : (
            <button
              type="button"
              onClick={() => void signIn()}
              // Never disabled: Firebase takes about ten seconds to notice a
              // closed window, which is a long time to stare at a dead button.
              className={c.google}
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleMark />} Continue with Google
            </button>
          )}
          <p data-small="true">Other players only see the name you choose, never your email. You do not need this to play with friends in a normal room.</p>
        </>
      ) : saved === undefined ? (
        <button type="button" onClick={() => void load()} className={`${ui.go} ${title.className}`}>
          Try again
        </button>
      ) : (
        <form onSubmit={(e) => void save(e)} className="grid gap-3">
          <h2 className={title.className}>
            <label htmlFor="tournament-name">What name should we show?</label>
          </h2>
          <input id="tournament-name" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MAX_PLAYER_NAME} autoComplete="nickname" className={`${ui.field} text-center`} />
          <p>Everyone in the tournament will see it.</p>
          <button type="submit" disabled={busy} className={`${ui.go} ${title.className}`}>
            {busy ? 'Saving' : 'Save my name'}
          </button>
          {editing && (
            <button type="button" onClick={() => { setEditing(false); setDraft(saved ?? ''); setProblem(null); }} className={ui.link}>
              Keep {saved}
            </button>
          )}
        </form>
      )}
      {problem && (
        <p role="alert" className={ui.alert}>
          {problem}
        </p>
      )}
    </section>
  );
}
