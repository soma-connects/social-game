'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ChevronDown, Loader2, Send } from 'lucide-react';
import AccountCard from '@/components/tournament/AccountCard';
import Bracket from '@/components/tournament/Bracket';
import CupPage from '@/components/tournament/CupPage';
import Disc from '@/components/tournament/Disc';
import css from '@/components/tournament/cup.module.css';
import ui from '@/components/ui/ui.module.css';
import { title } from '@/components/worlds/fonts';
import { audioSFX } from '@/lib/audioFeedback';
import { roomStore } from '@/lib/roomStore';
import { shareLink } from '@/lib/watchLink';
import { keepScreenAwake } from '@/lib/wakeLock';
import { tournamentApi } from '@/lib/tournament/client';
import { roundName, TournamentView } from '@/lib/tournament/bracket';

type Reply = { tournament: TournamentView; seat?: { roomId: string; playerId: string; token: string } | null };

const BIG = `${ui.go} ${title.className}`;
const ALL = { href: '/tournament', label: 'All tournaments' };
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
      <CupPage front back={ALL}>
        <header className={css.hello} role="status">
          <h1 className={title.className}>{missing ? `There is no tournament called ${id}` : 'Finding the tournament'}</h1>
          {missing && <p>Check the code, or ask for the link again.</p>}
        </header>
      </CupPage>
    );
  }

  const nameOf = (pid: string | null) => t.players.find((p) => p.pid === pid)?.name ?? 'your opponent';
  const seatOf = (pid: string | null) => Math.max(0, t.players.findIndex((p) => p.pid === pid));
  const share = () => shareLink(`/tournament/${id}`, t.status === 'open' ? `Join ${t.name} on Voice Party. Free to enter:` : `Watch ${t.name} live on Voice Party:`);
  const alert = problem && (
    <p role="alert" className={ui.alert}>
      {problem}
    </p>
  );
  const them = match && (match.a === t.me ? match.b : match.a);
  const free = Math.max(0, t.size - t.players.length);

  return (
    <CupPage back={ALL}>
      <header className={css.name}>
        <div>
          <h1 className={title.className}>{t.name}</h1>
          <p>
            Code <b>{t.id}</b>, {t.clock === 'rapid_10m' ? '10' : '5'} minutes each
          </p>
        </div>
        <button type="button" onClick={() => void share()} className={ui.soft}>
          <Send className="h-5 w-5" aria-hidden="true" /> Share
        </button>
      </header>

      {t.status === 'finished' ? (
        <section className={css.now}>
          <Disc name={nameOf(t.winner)} seat={seatOf(t.winner)} size={104} />
          <h2 className={title.className}>{t.winner === t.me ? 'You are the champion!' : `${nameOf(t.winner)} is the champion!`}</h2>
          <Link href="/tournament" data-go className={BIG}>
            Play another one
          </Link>
        </section>
      ) : t.status === 'open' ? (
        <>
          <section className={css.now}>
            <h2 className={title.className}>
              {t.players.length} of {t.size} are in
            </h2>
            {/* Every seat, so an empty one asks to be filled. */}
            <ul className={css.seats}>
              {t.players.map((p, i) => (
                <li key={p.pid}>
                  <Disc name={p.name} seat={i} size={56} />
                  <b>{p.pid === t.me ? 'You' : p.name}</b>
                </li>
              ))}
              {Array.from({ length: free }, (_, i) => (
                <li key={`free-${i}`} data-free="true">
                  <Disc size={56} />
                  Free
                </li>
              ))}
            </ul>
            {t.organiser && (
              <>
                <button type="button" onClick={() => void act('start')} disabled={busy || t.players.length < 2} className={BIG}>
                  Start the tournament
                </button>
                <p>{t.players.length < 2 ? 'Share the link first. You need at least 2 players.' : 'Nobody can join after you start.'}</p>
              </>
            )}
            {t.me && !t.organiser && (
              <>
                <p>You are in. Keep this page open: it starts when the organiser is ready.</p>
                <button type="button" onClick={() => void act('leave')} disabled={busy} className={ui.link}>
                  I cannot make it
                </button>
              </>
            )}
            {(t.me || t.organiser) && alert}
          </section>
          {!t.me && (
            <div className={css.stack}>
              <AccountCard>
                {() => (
                  <div className={css.door}>
                    {free === 0 ? (
                      <p>This tournament is full. You can still watch: keep this link.</p>
                    ) : (
                      <button type="button" onClick={() => void act('join')} disabled={busy} data-tone="call" className={BIG}>
                        Join the tournament
                      </button>
                    )}
                    {alert}
                  </div>
                )}
              </AccountCard>
            </div>
          )}
        </>
      ) : match?.status === 'ready' ? (
        <section className={css.now} aria-live="polite">
          <small>{roundName(match.round, Math.max(...t.matches.map((m) => m.round)))}</small>
          <div className={css.versus}>
            <span>
              <Disc name={nameOf(t.me)} seat={seatOf(t.me)} size={72} />
              <b>You</b>
            </span>
            <i className={title.className}>v</i>
            <span>
              <Disc name={nameOf(them)} seat={seatOf(them)} size={72} />
              <b>{nameOf(them)}</b>
            </span>
          </div>
          <h2 className={title.className}>{match.gamesPlayed > 0 ? `A draw! Play ${nameOf(them)} again` : `You play ${nameOf(them)}`}</h2>
          {match.gamesPlayed > 0 && (
            <p>
              This game is faster, and you swap colours.{match.gamesPlayed === 2 ? ' It is the last one: if it is a draw, Black goes through.' : ''}
            </p>
          )}
          {match.arrived.includes(t.me!) ? (
            <p className="flex items-center justify-center gap-3">
              <Loader2 className="h-6 w-6 shrink-0 animate-spin" aria-hidden="true" /> Waiting for them. It starts by itself.
            </p>
          ) : (
            <button type="button" onClick={() => void act('enter')} disabled={busy} data-tone="call" className={BIG}>
              I am ready
            </button>
          )}
          <Countdown until={match.deadline} skew={skew.current} here={match.arrived.includes(t.me!)} />
          {alert}
        </section>
      ) : match?.status === 'playing' ? (
        <section className={css.now}>
          <h2 className={title.className}>Your game is on!</h2>
          <button type="button" onClick={() => void act('enter')} disabled={busy} data-tone="call" className={BIG}>
            Go to my game
          </button>
          <p>Just finished? The result shows here in a moment.</p>
          {alert}
        </section>
      ) : match ? (
        <section className={css.now}>
          <h2 className={title.className}>You are through!</h2>
          <p>Your next opponent is still playing. Keep this page open, or watch them below.</p>
        </section>
      ) : t.me ? (
        <section className={css.now}>
          <h2 className={title.className}>You are out. Well played!</h2>
          <p>Stay and watch the others below.</p>
        </section>
      ) : null}

      {t.matches.length > 0 && <Bracket t={t} />}

      <details className={css.rules}>
        <summary>
          The rules <ChevronDown aria-hidden="true" />
        </summary>
        <ul>
          <li>Lose a match and you are out. The last one standing wins.</li>
          <li>When your match is called you have 5 minutes to press “I am ready”. After that, a player who is ready goes through.</li>
          <li>A draw is played again, faster, with colours swapped. If the third game is a draw, Black goes through.</li>
          <li>Leaving the game does not stop your clock.</li>
          <li>No help from chess programs or other people.</li>
        </ul>
      </details>
    </CupPage>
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
    <p>
      {here ? 'They have ' : 'You have '}
      <b className={css.timer} data-hurry={left < 60}>
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
      </b>
      {here ? ' to arrive, or you go through.' : ' to press it.'}
    </p>
  );
}
