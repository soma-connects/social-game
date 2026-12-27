'use client';

import React from 'react';
import Link from 'next/link';
import { GAMES } from '../lobby/games';
import { dress } from '../ui/looks';
import { title } from '../worlds/fonts';
import s from './home.module.css';

/** Every game as a poster. Tapping one brings it to the front of the arcade; the tournament has a page of its own. */
export default function GameWall({ here, onPick }: { here: number; onPick: (pad: number) => void }) {
  return (
    <section>
      <h2 className={title.className}>Eight games and a tournament</h2>
      <p>One room plays them all. Whoever starts the room picks the game, and you can change it any time.</p>
      <div className={s.wall}>
        {GAMES.map((game, i) => {
          const inside = (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- already the right size */}
              <img src={`/posters/${game.id}.webp`} alt="" loading="lazy" draggable={false} />
              <b className={title.className}>{game.name}</b>
              <span>{game.line}</span>
            </>
          );
          return game.mode ? (
            <button key={game.id} type="button" className={s.poster} style={dress(game)} aria-current={i === here} onClick={() => onPick(i)}>
              {inside}
            </button>
          ) : (
            <Link key={game.id} href="/tournament" className={s.poster} style={dress(game)}>
              {inside}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
