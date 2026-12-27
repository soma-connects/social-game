'use client';

import React from 'react';
import { Loader2, LucideIcon, Mic, Square } from 'lucide-react';
import type { Player } from '@/lib/types';
import Face from '../ui/Face';
import { Paint, LOOKS, dress } from '../ui/looks';
import ui from '../ui/ui.module.css';
import { title, words } from '../worlds/fonts';
import Scene, { SceneId } from './Scene';
import s from './stage.module.css';

/** A comedy night: a red curtain and one white lamp. */
const ROAST: Paint = { room: '#5c0f2c', glow: '#ffd166', also: '#ff6b8a' };
/** The last screen of a match: gold light over a dark hall. */
const WIN: Paint = { room: '#7a4a00', glow: '#ffd166', also: '#ff8a3d' };

interface StageProps {
  game: SceneId;
  look?: Paint;
  /** 0 to 1. The scenery of some games moves with the voice. */
  loud?: number;
  /** A board stands on it, so there is light behind it and no picture. */
  table?: boolean;
  /** Only as tall as what is on it. */
  short?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** A stage in the game's own light. Goes edge to edge on a phone. */
export default function Stage({ game, look, loud, table, short, className = '', children }: StageProps) {
  return (
    <section className={`${ui.kit} ${s.stage} ${words.className} ${className}`} data-short={short} style={dress(look ?? (game === 'roast' ? ROAST : game === 'win' ? WIN : LOOKS[game]))}>
      <Scene game={game} loud={loud} table={table} />
      {children}
    </section>
  );
}

interface HudProps {
  player?: Player;
  /** Replaces the player's name, for games everybody plays at once. */
  heading?: React.ReactNode;
  sub?: React.ReactNode;
  talking?: boolean;
  /** Seconds left. */
  time?: number | null;
  /** Seconds below which the clock turns white. */
  hurry?: number;
  children?: React.ReactNode;
}

/** Whose go it is, how they are doing, and how long is left. */
export function Hud({ player, heading, sub, talking, time, hurry = 5, children }: HudProps) {
  return (
    <header className={s.hud}>
      {player && <Face avatar={player.avatar} size={48} talking={talking} />}
      <div>
        <b>{heading ?? player?.name}</b>
        {sub && <small>{sub}</small>}
      </div>
      {children}
      {time != null && (
        <span className={s.clock} role="timer" aria-label={`${time} seconds left`} data-hurry={time <= hurry}>
          {time}
        </span>
      )}
    </header>
  );
}

interface MicButtonProps {
  /** What pressing it does, for somebody who cannot see it. */
  label: string;
  on: boolean;
  /** 0 to 1. Left out where the game cannot measure it. */
  loud?: number;
  /** 0 to 1 of the time that is left. */
  left?: number;
  busy?: boolean;
  disabled?: boolean;
  /** Shown while it is on. A square says that pressing ends it. */
  icon?: LucideIcon;
  onClick?: () => void;
}

/** The one mic every voice game uses. */
export function MicButton({ label, on, loud, left = 1, busy, disabled, icon: OnIcon = Mic, onClick }: MicButtonProps) {
  const Icon = busy ? Loader2 : on ? OnIcon : Mic;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy || !onClick}
      aria-label={label}
      aria-pressed={on}
      data-idle={!on}
      data-off={disabled || busy}
      data-breathe={on && loud === undefined}
      className={s.mic}
      style={{ '--loud': Math.min(1, loud ?? 0), '--left': Math.max(0, Math.min(1, left)) } as React.CSSProperties}
    >
      <i />
      <i />
      <span>
        <Icon className={busy ? 'animate-spin' : ''} strokeWidth={2.4} />
      </span>
    </button>
  );
}

export const Stop = Square;
export { s as stage, title as titleFont };
