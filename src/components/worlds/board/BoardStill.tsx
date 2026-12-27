'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Player } from '@/lib/types';
import { title, words } from '../fonts';
import { colorsOf } from './picture';
import { graphPath } from './road';
import { SPACES } from './spaces';
import s from './still.module.css';

/** How long a face takes from one space to the next. */
export const PACE = 210;

interface BoardStillProps {
  players: Player[];
  /** Whose turn it is, and who is looking. */
  turn: string;
  meId?: string;
}

/**
 * The whole road as a picture, with everybody's face where they stand.
 *
 * It is there from the first moment, while the 3D board is still on its way,
 * and stays where that cannot be had. Nothing in it moves unless a player does,
 * so it costs a slow device next to nothing.
 */
export default function BoardStill({ players, turn, meId = '' }: BoardStillProps) {
  const at = useWalking(players), colors = useMemo(() => colorsOf(players), [players]);
  return (
    <div className={s.still} aria-hidden>
      <ul className={s.road}>
        {players.map((p) => {
          const spot = at[p.id] ?? p.boardPosition, [x, y, across, down] = SPACES[spot] ?? SPACES[0];
          // When they share a space they stand in rows, so nobody is hidden. Whoever's turn it is comes to the front.
          const beside = players.filter((q) => (at[q.id] ?? q.boardPosition) === spot).sort((q, r) => +(q.id === turn) - +(r.id === turn));
          const { i, j } = inRows(beside.indexOf(p), beside.length);
          return (
            <li
              key={p.id}
              data-turn={p.id === turn}
              data-away={p.connected === false}
              style={{ '--x': `${x}%`, '--y': `${y}%`, '--across': `${across}%`, '--down': `${down}%`, '--i': i, '--j': j, '--ink': colors[p.id], zIndex: p.id === turn ? 99 : Math.round(y / 2) + Math.round(j * 2) } as React.CSSProperties}
            >
              <Face player={p} />
              {(p.id === turn || p.id === meId) && <span>{p.id === meId ? 'You' : p.name}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The same picture in a frame of its own, for a look at the board from somewhere else. */
export function BoardCard(props: BoardStillProps) {
  const now = props.players.find((p) => p.id === props.turn);
  return (
    <figure className={`${s.frame} ${words.className}`}>
      <BoardStill {...props} />
      {now && (
        <figcaption>
          <b className={title.className}>{now.id === props.meId ? 'Your turn' : `${now.name}’s turn`}</b>
        </figcaption>
      )}
    </figure>
  );
}

/** The place of number `k` out of `n`: at most three beside each other, counted from the middle. */
export const inRows = (k: number, n: number): { i: number; j: number } => {
  const across = n > 4 ? 3 : n > 2 ? 2 : n, rows = Math.ceil(n / across), row = Math.floor(k / across);
  const here = row === rows - 1 ? n - row * across : across;
  return { i: (k % across) - (here - 1) / 2, j: row - (rows - 1) / 2 };
};

/** Where every face is right now: a move goes along the road, space by space, and not straight across. */
function useWalking(players: Player[]): Record<string, number> {
  const [at, setAt] = useState<Record<string, number>>(() => Object.fromEntries(players.map((p) => [p.id, p.boardPosition])));
  const latest = useRef(at);
  latest.current = at;
  const goals = JSON.stringify(players.map((p) => [p.id, p.boardPosition]));
  useEffect(() => {
    const wanted: [string, number][] = JSON.parse(goals), calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const roads = wanted.map(([id, to]) => ({ id, path: calm ? [to] : graphPath(latest.current[id] ?? to, to).slice(1) }));
    if (calm) return setAt(Object.fromEntries(wanted));
    const longest = Math.max(0, ...roads.map((r) => r.path.length));
    if (!longest) return;
    let i = 0;
    const step = () => {
      const now = i++;
      setAt((was) => ({ ...was, ...Object.fromEntries(roads.filter((r) => r.path.length).map((r) => [r.id, r.path[Math.min(now, r.path.length - 1)]])) }));
      if (i >= longest) clearInterval(timer);
    };
    const timer = setInterval(step, PACE);
    step();
    return () => clearInterval(timer);
  }, [goals]);
  return at;
}

export function Face({ player }: { player: Player }) {
  const [failed, setFailed] = useState(false);
  const src = player.avatar.faceUrl ?? player.avatar.cardUrl;
  if (!src || failed) return <b>{player.name.charAt(0).toUpperCase()}</b>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" decoding="async" onError={() => setFailed(true)} />;
}
