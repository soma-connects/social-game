'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, Trophy } from 'lucide-react';
import AccountCard from '@/components/tournament/AccountCard';
import { tournamentApi } from '@/lib/tournament/client';
import type { StartingClock, TournamentView } from '@/lib/tournament/bracket';

type Home = { mine: Pick<TournamentView, 'id' | 'name' | 'status'>[]; champions: { name: string; trophies: number }[] };

const CARD = 'space-y-4 rounded-3xl border border-white/15 bg-slate-900/90 p-5';
const STATUS = { open: 'Open to join', running: 'Playing now', finished: 'Finished' };

export default function TournamentHome() {
  const [home, setHome] = useState<Partial<Home>>({});
  const refresh = useCallback(async () => setHome(await tournamentApi<Home>('')), []);
  useEffect(() => void refresh(), [refresh]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-md space-y-5 px-4 py-8 text-white">
      <header className="space-y-2 text-center">
        <Trophy className="mx-auto h-12 w-12 text-partyYellow" />
        <h1 className="text-3xl font-black">Chess Tournament</h1>
        <p className="text-sm text-slate-300">Free to enter. Win your matches, reach the final, take the trophy.</p>
      </header>

      <AccountCard>{() => <Play mine={home.mine} onShown={refresh} />}</AccountCard>

      {(home.champions ?? []).length > 0 && (
        <section className={CARD}>
          <h2 className="text-lg font-black">Champions</h2>
          <ol className="space-y-2">
            {home.champions!.map((c, i) => (
              <li key={`${c.name}${i}`} className="flex items-center justify-between text-sm">
                <span className="truncate font-bold">{i + 1}. {c.name}</span>
                <span className="flex shrink-0 items-center gap-1 font-mono font-black text-partyYellow">
                  {c.trophies} <Trophy className="h-4 w-4" aria-label={c.trophies === 1 ? 'trophy' : 'trophies'} />
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <Link href="/" className="block text-center text-sm font-bold text-cyan-200 underline">
        Back to Voice Party
      </Link>
    </main>
  );
}

/** What somebody signed in can do: join one, start one, or go back to one. */
function Play({ mine, onShown }: { mine?: Home['mine']; onShown: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [size, setSize] = useState<4 | 8>(8);
  const [clock, setClock] = useState<StartingClock>('blitz_5m');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Loaded again now that it is known who is asking.
  useEffect(() => void onShown(), [onShown]);

  const create = async () => {
    setBusy(true);
    setProblem(null);
    const { id, error } = await tournamentApi<{ id: string }>('', 'POST', { size, clock });
    if (id) return router.push(`/tournament/${id}`);
    setBusy(false);
    setProblem(error ?? 'Something went wrong. Please try again.');
  };

  const pick = <T,>(value: T, current: T, choose: (v: T) => void, label: string) => (
    <button
      type="button"
      aria-pressed={value === current}
      onClick={() => choose(value)}
      className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-bold active:scale-95 ${value === current ? 'border-partyYellow bg-partyYellow text-slate-950' : 'border-white/20 text-white'}`}
    >
      {label}
    </button>
  );

  return (
    <>
      {(mine ?? []).length > 0 && (
        <section className={CARD}>
          <h2 className="text-lg font-black">Your tournaments</h2>
          {mine!.map((t) => (
            <Link key={t.id} href={`/tournament/${t.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-slate-950/60 px-4 py-3">
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{t.name}</span>
                <span className="text-xs text-slate-300">{STATUS[t.status]}</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
            </Link>
          ))}
        </section>
      )}

      <form
        className={CARD}
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) router.push(`/tournament/${code}`);
          else setProblem('A tournament code has 6 letters and numbers');
        }}
      >
        <label htmlFor="tournament-code" className="block text-lg font-black">Join with a code</label>
        <div className="flex gap-2">
          <input
            id="tournament-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="ABC234"
            className="min-w-0 flex-1 rounded-xl border border-white/20 bg-slate-950 px-4 py-3 text-center font-mono text-lg font-bold tracking-widest text-white outline-none placeholder:text-slate-500 focus:border-cyan-300"
          />
          <button type="submit" className="rounded-xl bg-emerald-400 px-5 text-base font-black text-slate-950 active:scale-95">GO</button>
        </div>
      </form>

      <section className={CARD}>
        <h2 className="text-lg font-black">Start your own</h2>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-bold text-slate-200">Up to how many players?</legend>
          <div className="flex gap-2">{pick(4, size, setSize, '4 players')}{pick(8, size, setSize, '8 players')}</div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-bold text-slate-200">Time for each player</legend>
          <div className="flex gap-2">{pick<StartingClock>('blitz_5m', clock, setClock, '5 minutes')}{pick<StartingClock>('rapid_10m', clock, setClock, '10 minutes')}</div>
        </fieldset>
        <button onClick={() => void create()} disabled={busy} className="w-full rounded-xl bg-partyYellow py-3 text-base font-black text-slate-950 active:scale-95 disabled:opacity-60">
          {busy ? 'OPENING...' : 'OPEN A TOURNAMENT'}
        </button>
      </section>
      {problem && <p role="alert" className="text-center text-sm font-bold text-amber-200">{problem}</p>}
    </>
  );
}
