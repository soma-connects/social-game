'use client';

import React from 'react';
import Link from 'next/link';
import { roundName, TournamentView } from '@/lib/tournament/bracket';
import { title } from '../worlds/fonts';
import Disc from './Disc';
import c from './cup.module.css';

type ViewMatch = TournamentView['matches'][number];

/** Every match, by round: one under another on a phone, a tree with its lines drawn in on a wide screen. */
export default function Bracket({ t }: { t: TournamentView }) {
  const rounds = Math.max(0, ...t.matches.map((m) => m.round));

  return (
    <div className={c.tree}>
      {Array.from({ length: rounds }, (_, i) => i + 1).map((round) => (
        <section key={round}>
          <h2 className={title.className}>{roundName(round, rounds)}</h2>
          <ul>
            {t.matches.filter((m) => m.round === round).map((m) => (
              <li key={m.id}>
                <Match m={m} t={t} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Match({ m, t }: { m: ViewMatch; t: TournamentView }) {
  const { me } = t;
  const freePass = m.note === 'Free pass';
  const side = (pid: string | null) => {
    if (freePass && !pid) return null;
    const seat = t.players.findIndex((p) => p.pid === pid);
    const name = t.players[seat]?.name;
    const won = !!pid && m.winner === pid;
    return (
      <p className={c.side} data-won={won} data-lost={!!m.winner && !won} data-open={!name}>
        <Disc name={name} seat={Math.max(0, seat)} size={38} />
        <span>
          {name ?? 'Not decided yet'}
          {pid && pid === me ? ' (you)' : ''}
        </span>
        <small>{won ? 'Won' : m.status === 'ready' && pid && m.arrived.includes(pid) ? 'Here' : m.gamesPlayed > 0 && pid ? m.score[pid] : ''}</small>
      </p>
    );
  };
  return (
    <div className={c.match} data-mine={!!me && (m.a === me || m.b === me)}>
      {side(m.a)}
      {side(m.b)}
      {m.note && <p>{m.note}</p>}
      {m.status === 'ready' && <p>{m.gamesPlayed > 0 ? 'Drawn. Getting ready to play again.' : 'Waiting for both players'}</p>}
      {m.status === 'playing' && m.roomId && (
        <Link href={`/watch/${m.roomId}`} className={c.live}>
          <i /> Watch live
        </Link>
      )}
    </div>
  );
}
