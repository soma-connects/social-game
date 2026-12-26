'use client';

import React, { useEffect, useRef } from 'react';
import type { Player } from '@/lib/types';
import { title, words } from '../fonts';
import { toFriends } from '../friends';
import { useSpace, useWorld } from '../useWorld';
import s from '../worlds.module.css';
import type { Beat, QuizShow } from './openQuiz';

interface QuizViewProps {
  question: string;
  /** Whose question it is, above the question. */
  asker: string;
  beat: Beat;
  /** Time left, 1 to 0, and in seconds for whoever is racing it. */
  share: number;
  seconds?: number | null;
  /** What has been heard so far. */
  said?: string;
  /** Everybody but the one answering. */
  crowd: Player[];
  onBuzz?: () => void;
  /** Fills the room's screen, rather than sitting in a page. */
  fill?: boolean;
  /** The words along the bottom. */
  children: React.ReactNode;
}

/** The quiz show, for whoever is looking: the one at the buzzer or the front row. */
export default function QuizView({ question, asker, beat, share, seconds = null, said = '', crowd, onBuzz, fill = false, children }: QuizViewProps) {
  const host = useRef<HTMLDivElement>(null), hud = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const tap = useRef(onBuzz);
  tap.current = onBuzz;
  const { world } = useWorld<QuizShow>(host, async () => {
    const { openQuiz } = await import('./openQuiz');
    return (at, options, signal) => openQuiz(at, { ...options, onTap: () => tap.current?.() }, signal);
  });
  const picture = JSON.stringify({ beat, share: Math.max(0, Math.min(1, share)), said: said.length, friends: toFriends(crowd) });
  useEffect(() => {
    if (!world) return;
    world.show(JSON.parse(picture));
    world.run(true);
  }, [world, picture]);
  useSpace(world, host, hud, panel);

  return (
    <section className={`${s.world} ${s.quiz} ${fill ? s.fill : ''} ${words.className}`} data-beat={beat} style={{ '--deep': '#22062f', '--glow': '#ffcf5c', '--veil': '#12031ce0' } as React.CSSProperties} aria-label="Trivia">
      <div ref={host} className={s.stage} aria-hidden>
        {!world && (
          <div className={s.sunny}>
            <i style={{ '--left': `${Math.round(Math.max(0, Math.min(1, share)) * 360)}deg` } as React.CSSProperties}>?</i>
          </div>
        )}
      </div>
      <div ref={hud} className={`${s.hud} ${s.asked}`}>
        <div>
          <small>{asker}</small>
          <h2 className={title.className} data-long={question.length > 85}>{question}</h2>
        </div>
        {seconds !== null && (
          <span className={s.timer} data-hurry={seconds <= 5} role="timer">
            {Math.max(0, seconds)}s
          </span>
        )}
      </div>
      <div className={s.gap} />
      <div ref={panel} className={s.panel} aria-live="polite">
        {children}
      </div>
    </section>
  );
}
