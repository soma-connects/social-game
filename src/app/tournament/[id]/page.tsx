'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Loader2, Share2, Trophy } from 'lucide-react';
import AccountCard from '@/components/tournament/AccountCard';
import Bracket from '@/components/tournament/Bracket';
import { audioSFX } from '@/lib/audioFeedback';
import { roomStore } from '@/lib/roomStore';
import { shareLink } from '@/lib/watchLink';
import { keepScreenAwake } from '@/lib/wakeLock';
import { tournamentApi } from '@/lib/tournament/client';
import { roundName, TournamentView } from '@/lib/tournament/bracket';

type Reply = { tournament: TournamentView; seat?: { roomId: string; playerId: string; token: string } | null };

const CARD = 'space-y-4 rounded-3xl border border-white/15 bg-slate-900/90 p-5 text-center';
const BIG = 'w-full rounded-xl py-3.5 text-base font-black text-slate-950 active:scale-95 disabled:opacity-60';
const LOOK_MS = 4_000;
/** Remembers which games this browser has been taken into, so coming back does not bounce it in again. */
const ENTERED = 'voice_party_tournament_entered';

export default function TournamentPage() {
  const id = String(useParams()?.id ?? '').toUpperCase();
  const router = useRouter();
  const [t, setT] = useState<TournamentView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  /** How far this phone's clock is from the server's, for the countdowns. */
  const skew = useRef(0);
  const leaving = useRef(false);

  const take = useCallback((next: TournamentView) => {
    skew.current = next.now - Date.now();
    setT(next);
  }, []);

  const look = useCallback(async () => {
    if (document.visibilityState !== 'visible' || leaving.current) return;
    const { tournament, status } = await tournamentApi<Reply>(`/${id}`);
    if (tournament) take(tournament);
    else if (status === 404) setMissing(true);
  }, [id, take]);

  useEffect(() => {
    void look();
    const timer = setInterval(look, LOOK_MS);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [look]);

  // Somebody waiting to be called must not have their phone fall asleep.
  const waiting = t?.status === 'running' && !!t.me;
  useEffect(() => (waiting ? keepScreenAwake(navigator, document) : undefined), [waiting]);

  const act = useCallback(
    async (action: 'join' | 'leave' | 'start' | 'enter') => {
      setBusy(true);
      setProblem(null);
      const { tournament, seat, error } = await tournamentApi<Reply>(`/${id}`, 'POST', { action });
      if (tournament) take(tournament);
      if (seat) {
        leaving.current = true;
        roomStore.setMyPlayerId(seat.playerId, seat.roomId);
        roomStore.setMyToken(seat.token, seat.roomId);
        try {
          sessionStorage.setItem(ENTERED, seat.roomId);
        } catch {
          /* private mode: they may be taken in twice, which does no harm */
        }
        router.push(`/game/${seat.roomId}`);
        return;
      }
      setBusy(false);
      if (error) setProblem(error);
    },
    [id, router, take]
  );

  const match = t?.me ? t.matches.find((m) => m.status !== 'done' && (m.a === t.me || m.b === t.me)) ?? null : null;

  // The opponent arrived second, so the game has started: go to it.
  const playing = match?.status === 'playing' ? match.roomId : null;
  useEffect(() => {
    if (!playing) return;
    let entered: string | null = null;
    try {
      entered = sessionStorage.getItem(ENTERED);
    } catch {
      /* treated as not entered */
    }
    if (entered === playing) return;
    audioSFX.playChoiSuccess();
    void act('enter');
  }, [playing, act]);

  if (missing || !t) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-4 px-4 text-center text-white">
        {missing ? (
          <>
            <h1 className="text-2xl font-black">There is no tournament called {id}</h1>
            <p className="text-sm text-slate-300">Check the code, or ask for the link again.</p>
            <Link href="/tournament" className="font-bold text-cyan-200 underline">Tournaments</Link>
          </>
        ) : (
          <p className="flex items-center justify-center gap-2 font-bold"><Loader2 className="h-5 w-5 animate-spin" /> Finding the tournament...</p>
        )}
      </main>
    );
  }

  const nameOf = (pid: string | null) => t.players.find((p) => p.pid === pid)?.name ?? 'your opponent';
  const share = () => shareLink(`/tournament/${id}`, t.status === 'open' ? `Join ${t.name} on Voice Party. Free to enter:` : `Watch ${t.name} live on Voice Party:`);
  const alert = problem && <p role="alert" className="text-sm font-bold text-amber-200">{problem}</p>;

  return (
    <main className="mx-auto min-h-screen w-full max-w-md space-y-5 px-4 py-6 text-white md:max-w-4xl">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-black">{t.name}</h1>
          <p className="text-sm text-slate-300">
            Code <b className="font-mono tracking-widest text-partyYellow">{t.id}</b> · {t.clock === 'rapid_10m' ? '10' : '5'} minutes each
          </p>
        </div>
        <button onClick={() => void share()} className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/20 bg-slate-900 px-3 text-xs font-black active:scale-95">
          <Share2 className="h-4 w-4" /> SHARE
        </button>
      </header>

      {t.status === 'finished' ? (
        <section className={`${CARD} border-amber-400/50`}>
          <Trophy className="mx-auto h-14 w-14 text-partyYellow" />
          <h2 className="text-2xl font-black">{t.winner === t.me ? 'You are the champion!' : `${nameOf(t.winner)} is the champion!`}</h2>
          <Link href="/tournament" className="inline-block font-bold text-cyan-200 underline">Play another one</Link>
        </section>
      ) : t.status === 'open' ? (
        <>
          <section className={CARD}>
            <h2 className="text-lg font-black">{t.players.length} of {t.size} players</h2>
            <ul className="flex flex-wrap justify-center gap-2">
              {t.players.map((p) => (
                <li key={p.pid} className="rounded-full border border-white/20 bg-slate-950/60 px-3 py-1.5 text-sm font-bold">
                  {p.name}{p.pid === t.me ? ' (you)' : ''}
                </li>
              ))}
            </ul>
            {t.organiser && (
              <>
                <button onClick={() => void act('start')} disabled={busy || t.players.length < 2} className={`${BIG} bg-partyYellow`}>
                  START THE TOURNAMENT
                </button>
                <p className="text-xs text-slate-300">
                  {t.players.length < 2 ? 'Share the link first. You need at least 2 players.' : 'Nobody can join after you start.'}
                </p>
              </>
            )}
            {t.me && !t.organiser && (
              <>
                <p className="text-sm text-slate-200">You are in. Keep this page open: it starts when the organiser is ready.</p>
                <button onClick={() => void act('leave')} disabled={busy} className="text-sm font-bold text-slate-300 underline">I cannot make it</button>
              </>
            )}
            {(t.me || t.organiser) && alert}
          </section>
          {!t.me && (
            <AccountCard>
              {() => (
                <section className={CARD}>
                  {t.players.length >= t.size ? (
                    <p className="text-sm font-bold">This tournament is full. You can still watch: keep this link.</p>
                  ) : (
                    <button onClick={() => void act('join')} disabled={busy} className={`${BIG} bg-emerald-400`}>JOIN THE TOURNAMENT</button>
                  )}
                  {alert}
                </section>
              )}
            </AccountCard>
          )}
        </>
      ) : match?.status === 'ready' ? (
        <section className={`${CARD} border-cyan-300/70`} aria-live="polite">
          <p className="text-sm font-black uppercase tracking-wider text-partyYellow">{roundName(match.round, Math.max(...t.matches.map((m) => m.round)))}</p>
          <h2 className="text-xl font-black">
            {match.gamesPlayed > 0 ? `A draw! Play ${nameOf(match.a === t.me ? match.b : match.a)} again` : `You play ${nameOf(match.a === t.me ? match.b : match.a)}`}
          </h2>
          {match.gamesPlayed > 0 && (
            <p className="text-sm text-slate-200">
              This game is faster, and you swap colours.{match.gamesPlayed === 2 ? ' It is the last one: if it is a draw, Black goes through.' : ''}
            </p>
          )}
          {match.arrived.includes(t.me!) ? (
            <p className="flex items-center justify-center gap-2 font-bold">
              <Loader2 className="h-5 w-5 animate-spin" /> Waiting for them. It starts by itself.
            </p>
          ) : (
            <button onClick={() => void act('enter')} disabled={busy} className={`${BIG} bg-emerald-400`}>I AM READY</button>
          )}
          <Countdown until={match.deadline} skew={skew.current} here={match.arrived.includes(t.me!)} />
          {alert}
        </section>
      ) : match?.status === 'playing' ? (
        <section className={`${CARD} border-cyan-300/70`}>
          <h2 className="text-xl font-black">Your game is on!</h2>
          <button onClick={() => void act('enter')} disabled={busy} className={`${BIG} bg-emerald-400`}>GO TO MY GAME</button>
          <p className="text-sm text-slate-300">Just finished? The result shows here in a moment.</p>
          {alert}
        </section>
      ) : match ? (
        <section className={CARD}>
          <h2 className="text-xl font-black">You are through!</h2>
          <p className="text-sm text-slate-200">Your next opponent is still playing. Keep this page open, or watch them below.</p>
        </section>
      ) : t.me ? (
        <section className={CARD}>
          <h2 className="text-xl font-black">You are out. Well played!</h2>
          <p className="text-sm text-slate-200">Stay and watch the others below.</p>
        </section>
      ) : null}

      {t.matches.length > 0 && <Bracket t={t} />}

      <details className="rounded-2xl border border-white/15 bg-slate-900/70 p-4 text-sm text-slate-200">
        <summary className="cursor-pointer font-bold text-white">The rules</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li>Lose a match and you are out. The last one standing wins.</li>
          <li>When your match is called you have 5 minutes to press I AM READY. After that, a player who is ready goes through.</li>
          <li>A draw is played again, faster, with colours swapped. If the third game is a draw, Black goes through.</li>
          <li>Leaving the game does not stop your clock.</li>
          <li>No help from chess programs or other people.</li>
        </ul>
      </details>
      <Link href="/tournament" className="block text-center text-sm font-bold text-cyan-200 underline">All tournaments</Link>
    </main>
  );
}

function Countdown({ until, skew, here }: { until: number | null; skew: number; here: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  if (until === null) return null;
  const left = Math.max(0, Math.ceil((until - Date.now() - skew) / 1000));
  return (
    <p className="text-sm text-slate-200">
      {here ? 'They have ' : 'You have '}
      <b className={`font-mono ${left < 60 ? 'text-amber-300' : 'text-white'}`}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>
      {here ? ' to arrive, or you go through.' : ' to press it.'}
    </p>
  );
}
