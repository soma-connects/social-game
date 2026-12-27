'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, Trophy } from 'lucide-react';
import AccountCard from '@/components/tournament/AccountCard';
import CupPage from '@/components/tournament/CupPage';
import Disc from '@/components/tournament/Disc';
import css from '@/components/tournament/cup.module.css';
import ui from '@/components/ui/ui.module.css';
import { title } from '@/components/worlds/fonts';
import { tournamentApi } from '@/lib/tournament/client';
import type { StartingClock, TournamentView } from '@/lib/tournament/bracket';

type Home = { mine: Pick<TournamentView, 'id' | 'name' | 'status'>[]; champions: { name: string; trophies: number }[] };

const STATUS = { open: 'Open to join', running: 'Playing now', finished: 'Finished' };

export default function TournamentHome() {
  const [home, setHome] = useState<Partial<Home>>({});
  const refresh = useCallback(async () => setHome(await tournamentApi<Home>('')), []);
  useEffect(() => void refresh(), [refresh]);

  return (
    <CupPage front back={{ href: '/', label: 'Voice Party' }}>
      <header className={css.hello}>
        <h1 className={title.className}>Chess tournament</h1>
        <p>Free to enter. Win your matches, reach the final, take the cup.</p>
      </header>

      <div className={css.stack}>
        <AccountCard>{() => <Play mine={home.mine} onShown={refresh} />}</AccountCard>

        {(home.champions ?? []).length > 0 && (
          <section>
            <h2 className={title.className}>Champions so far</h2>
            <ol className={css.champs}>
              {home.champions!.map((c, i) => (
                <li key={`${c.name}${i}`}>
                  <Disc name={c.name} seat={i} />
                  <span>{c.name}</span>
                  <b>
                    {c.trophies} <Trophy aria-label={c.trophies === 1 ? 'trophy' : 'trophies'} />
                  </b>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </CupPage>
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
      className={ui.choice}
    >
      {label}
    </button>
  );

  return (
    <div className="grid gap-8">
      {(mine ?? []).length > 0 && (
        <section>
          <h2 className={title.className}>Your tournaments</h2>
          <div className={css.rows}>
            {mine!.map((t, i) => (
              <Link key={t.id} href={`/tournament/${t.id}`}>
                <Disc name={t.name} seat={i} size={48} />
                <span>
                  <b>{t.name}</b>
                  <small data-live={t.status === 'running'}>{STATUS[t.status]}</small>
                </span>
                <ChevronRight className="h-6 w-6 shrink-0" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) router.push(`/tournament/${code}`);
          else setProblem('A tournament code has 6 letters and numbers.');
        }}
      >
        <h2 className={title.className}>
          <label htmlFor="tournament-code">Join with a code</label>
        </h2>
        <div className={css.code}>
          <input
            id="tournament-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="Six letters or numbers"
            className={ui.field}
          />
          <button type="submit" data-tone="call" className={`${ui.go} ${title.className}`}>
            Go
          </button>
        </div>
      </form>

      <section>
        <h2 className={title.className}>Start your own</h2>
        <fieldset>
          <legend className={ui.label}>Up to how many players?</legend>
          <div className={css.pair}>
            {pick(4, size, setSize, '4 players')}
            {pick(8, size, setSize, '8 players')}
          </div>
        </fieldset>
        <fieldset>
          <legend className={ui.label}>Time for each player</legend>
          <div className={css.pair}>
            {pick<StartingClock>('blitz_5m', clock, setClock, '5 minutes')}
            {pick<StartingClock>('rapid_10m', clock, setClock, '10 minutes')}
          </div>
        </fieldset>
        <button type="button" onClick={() => void create()} disabled={busy} className={`${ui.go} ${ui.wide} ${title.className}`}>
          {busy ? 'Opening it' : 'Open a tournament'}
        </button>
      </section>
      {problem && (
        <p role="alert" className={ui.alert}>
          {problem}
        </p>
      )}
    </div>
  );
}
