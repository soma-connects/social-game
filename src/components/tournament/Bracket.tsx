'use client';

import React from 'react';
import Link from 'next/link';
import { Eye } from 'lucide-react';
import { roundName, TournamentView } from '@/lib/tournament/bracket';

type ViewMatch = TournamentView['matches'][number];

/** Every match, by round: side by side on a wide screen, one under another on a phone. */
export default function Bracket({ t }: { t: TournamentView }) {
  const rounds = Math.max(0, ...t.matches.map((m) => m.round));
  const nameOf = (pid: string | null) => t.players.find((p) => p.pid === pid)?.name;

  return (
    <div className="grid gap-5 md:auto-cols-fr md:grid-flow-col md:items-stretch">
      {Array.from({ length: rounds }, (_, i) => i + 1).map((round) => (
        <section key={round} className="flex flex-col gap-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-partyYellow">{roundName(round, rounds)}</h2>
          <ul className="flex flex-1 flex-col justify-around gap-3">
            {t.matches.filter((m) => m.round === round).map((m) => (
              <MatchCard key={m.id} m={m} me={t.me} nameOf={nameOf} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function MatchCard({ m, me, nameOf }: { m: ViewMatch; me: string | null; nameOf: (pid: string | null) => string | undefined }) {
  const mine = !!me && (m.a === me || m.b === me);
  const freePass = m.note === 'Free pass';
  const row = (pid: string | null) => {
    if (freePass && !pid) return null;
    const won = !!pid && m.winner === pid;
    const lost = !!m.winner && !won;
    return (
      <p className={`flex items-center justify-between gap-2 text-sm font-bold ${won ? 'text-emerald-300' : lost ? 'text-slate-400' : 'text-white'}`}>
        <span className="truncate">{nameOf(pid) ?? 'Winner of the last round'}{pid && pid === me ? ' (you)' : ''}</span>
        <span className="shrink-0 font-mono text-xs">
          {won ? 'WON' : m.status === 'ready' && pid && m.arrived.includes(pid) ? 'HERE' : m.gamesPlayed > 0 && pid ? m.score[pid] : ''}
        </span>
      </p>
    );
  };
  return (
    <li className={`space-y-2 rounded-2xl border bg-slate-900/90 p-3 ${mine ? 'border-cyan-300/70' : 'border-white/15'}`}>
      {row(m.a)}
      {row(m.b)}
      {m.note && <p className="text-xs text-slate-300">{m.note}</p>}
      {m.status === 'ready' && <p className="text-xs text-slate-300">{m.gamesPlayed > 0 ? 'Drawn. Getting ready to play again.' : 'Waiting for both players'}</p>}
      {m.status === 'playing' && m.roomId && (
        <Link href={`/watch/${m.roomId}`} className="flex items-center justify-center gap-1.5 rounded-xl bg-red-600 py-2 text-xs font-black text-white active:scale-95">
          <Eye className="h-4 w-4" /> WATCH LIVE
        </Link>
      )}
    </li>
  );
}
