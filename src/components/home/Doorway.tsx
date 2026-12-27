'use client';

import React, { useState } from 'react';
import { Mic } from 'lucide-react';
import { AVATARS } from '@/lib/gameContent';
import type { Player, RoomState } from '@/lib/types';
import ArcadeStage from '../lobby/ArcadeStage';
import { GAMES, firstPad, onRing } from '../lobby/games';
import { dress } from '../ui/looks';
import ui from '../ui/ui.module.css';
import { title as titleFont, words } from '../worlds/fonts';
import s from './home.module.css';
import { useSpace } from './useSpace';

interface DoorwayProps {
  title: string;
  sub?: string;
  /** Who is already inside. They float in the arcade, waiting. Without them the lights are off. */
  players?: Player[];
  /** The game the room is on. */
  game?: RoomState['roomType'];
  /** What the visitor has typed so far: they wear it. */
  typed?: string;
  /** Still looking for the room. */
  searching?: boolean;
  /** Something is on top. */
  covered?: boolean;
  children?: React.ReactNode;
}

/** What somebody sees with one foot in the door: looking for the room, invited into it, or told it has closed. */
export default function Doorway({ title, sub, players, game, typed, searching, covered = false, children }: DoorwayProps) {
  const { front, header, info, space } = useSpace();
  const [here, setHere] = useState(() => firstPad(game));
  const pad = GAMES[here];

  return (
    <main className={`${s.home} ${ui.kit} ${words.className}`} style={dress(pad)}>
      <section ref={front} className={s.front} data-lights={players ? 'on' : 'off'}>
        {players ? (
          <ArcadeStage
            here={here}
            onTurn={(next) => setHere(onRing(next))}
            friends={[
              ...players.map((p) => ({
                id: p.id,
                name: p.name,
                color: p.avatar.color || '#ffd166',
                face: (AVATARS.find((a) => a.id === p.avatar.id) ?? p.avatar).faceUrl,
                team: null,
                away: p.connected === false,
              })),
              ...(typed === undefined ? [] : [{ id: 'visitor', name: typed || 'You', color: '#ffffff', team: null, away: false }]),
            ]}
            talking={[]}
            top={space.top}
            floor={space.floor}
            dive={0}
            covered={covered}
            font={titleFont.style.fontFamily}
          />
        ) : (
          <div className={s.dark}>{searching ? <i className={s.sweep} /> : <span />}</div>
        )}
        <div className={s.edge} />
        <div className={s.shade} />
        <header ref={header} className={s.top}>
          <span className={`${s.brand} ${titleFont.className}`}>
            <i>
              <Mic className="h-[18px] w-[18px]" strokeWidth={2.8} />
            </i>
            Voice Party
          </span>
        </header>
        <div className={s.view} />
        <div ref={info} className={s.info} data-searching={searching} role={searching ? 'status' : undefined}>
          <h1 className={`${titleFont.className} ${s.said}`}>{title}</h1>
          {sub && <p className={s.lead}>{sub}</p>}
          {children && <div className={s.enter}>{children}</div>}
        </div>
      </section>
    </main>
  );
}
