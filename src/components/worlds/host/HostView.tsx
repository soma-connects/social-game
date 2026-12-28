'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import type { RoomState } from '@/lib/types';
import { aiGameMaster } from '@/lib/aiGameMaster';
import { STARTING_LIVES } from '@/lib/gameRules';
import Face from '../../ui/Face';
import { title, words } from '../fonts';
import { useWorld } from '../useWorld';
import s from '../worlds.module.css';
import h from './host.module.css';
import { toneOf } from './moods';
import type { HostWorld } from './openHost';
import { aside, beatOf, hostScene, type Here } from './scene';

/** He gets at least this long for a moment, however short his line. After that he moves on once he has stopped speaking. */
const SHORTEST_MS = 3400, LONGEST_MS = 24_000;

/**
 * Where he may stand. On a phone that is between the words above and below him.
 * Where there is width to spare, he gets the left side from top to bottom, and
 * the words stand beside him.
 */
function useStage(world: HostWorld | null, host: React.RefObject<HTMLElement>, hud: React.RefObject<HTMLElement>, panel: React.RefObject<HTMLElement>): boolean {
  const [beside, setBeside] = useState(false);
  useLayoutEffect(() => {
    const measure = () => {
      if (!host.current || !hud.current || !panel.current) return;
      const { width, height, left, top } = host.current.getBoundingClientRect(), wide = width >= 600 && width > height * 1.3;
      setBeside(wide);
      if (!world) return;
      const words = panel.current.getBoundingClientRect(), above = hud.current.getBoundingClientRect().bottom - top;
      if (wide && beside) {
        world.setShare((words.left - left) / width);
        // The name and hearts of whoever is on the spot hang a little below the desk.
        world.setSpace(Math.min(18, height * 0.03), height * 0.94);
      } else if (!wide && !beside) {
        world.setShare(1);
        // The panel fades in from nothing, so he may reach a little way under it.
        world.setSpace(above, Math.max(above + 90, words.top - top + 22));
      }
    };
    const watcher = new ResizeObserver(measure);
    [host, hud, panel].forEach((r) => r.current && watcher.observe(r.current));
    measure();
    return () => watcher.disconnect();
  }, [world, beside, host, hud, panel]);
  return beside;
}

/** Whether he is done with what he was saying, and can go back to watching the room. */
function useSettled(beat: string): boolean {
  const [done, setDone] = useState('');
  useEffect(() => {
    const began = Date.now();
    let quiet = 0;
    const timer = setInterval(() => {
      const passed = Date.now() - began;
      quiet = aiGameMaster.isSpeaking() ? 0 : quiet + 1;
      if (passed < LONGEST_MS && (passed < SHORTEST_MS || quiet < 3)) return;
      setDone(beat);
      clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [beat]);
  return done === beat;
}

interface HostViewProps {
  room: RoomState;
  meId: string;
  busy: Here['busy'];
  /** Seconds left to answer, once that is worth knowing. */
  secondsLeft: number | null;
  heading: string;
  sub: string;
  line: string;
  /** Next to the clock. */
  corner?: React.ReactNode;
  /** Fills the room's screen, rather than sitting in a page. */
  fill?: boolean;
  /** The words along the bottom. */
  children: React.ReactNode;
}

/** The game master at his desk, with the whole room in front of him. */
export default function HostView({ room, meId, busy, secondsLeft, heading, sub, line, corner, fill = false, children }: HostViewProps) {
  const host = useRef<HTMLDivElement>(null), hud = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const state = room.aiMasterState ?? null, first = useRef(state?.being);
  first.current = state?.being;
  const { world } = useWorld<HostWorld>(host, async () => {
    const { openHost } = await import('./openHost');
    return (at, options, signal) => openHost(at, { ...options, first: first.current, voice: () => aiGameMaster.voice() }, signal);
  });
  const settled = useSettled(beatOf(state));
  const scene = hostScene(room, meId, { settled, busy, hurry: secondsLeft === null ? 0 : Math.max(0, Math.min(1, 1 - secondsLeft / 20)) }), picture = JSON.stringify(scene);
  useEffect(() => {
    if (!world) return;
    world.show(JSON.parse(picture));
    world.run(true);
  }, [world, picture]);
  const beside = useStage(world, host, hud, panel);

  // Money changing hands, or somebody talking back: say what he is answering.
  const why = state && aside(state), paid = state?.bribes?.[state.bribes.length - 1], chat = state?.chat;
  const cause =
    why?.kind === 'chat' && chat
      ? `${chat.playerId === meId ? 'You' : chat.playerName} said: ${chat.said}`
      : why?.kind === 'bribe' && paid
      ? `${paid.playerId === meId ? 'You' : paid.playerName} ${paid.accepted ? 'paid' : 'offered'} ${paid.amount} points`
      : null;
  const look = { '--deep': '#0b0620', '--glow': '#cdaeff', '--veil': '#0a0518c0', '--mood': `rgb(${toneOf(scene.mood, scene.being).map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255)).join(' ')})` } as React.CSSProperties;

  return (
    <section className={`${s.world} ${h.host} ${fill ? s.fill : ''} ${words.className}`} style={look} data-beside={beside} data-mood={scene.mood} data-being={scene.being} aria-label="AI Master">
      <div ref={host} className={s.stage} aria-hidden />
      <div ref={hud} className={h.top}>
        <div className={s.hud}>
          <div>
            <b className={`${s.big} ${h.round} ${title.className}`}>{heading}</b>
            <small>{sub}</small>
          </div>
          <div className={h.corner}>
            {corner}
            {secondsLeft !== null && (
              <span className={s.timer} data-hurry={secondsLeft <= 10} role="timer">
                {secondsLeft}s
              </span>
            )}
          </div>
        </div>
        <div className={h.says} key={line} aria-live="polite">
          {cause && <small>{cause}</small>}
          <p>{line}</p>
        </div>
      </div>
      <div className={`${s.gap} ${h.gap}`}>
        {/* Without 3D, or until it is here, he is a picture for every mood. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {!world && <img src={`/host/${scene.being}/${scene.mood}.webp`} alt="" className={h.still} />}
      </div>
      <div ref={panel} className={`${s.panel} ${h.panel}`}>
        {children}
        <ul className={world ? 'sr-only' : h.seats}>
          {scene.seats.map((seat, i) => (
            <li key={seat.id} data-out={seat.out} data-spot={seat.id === scene.onSpot}>
              <Face avatar={room.players[i].avatar} size={46} />
              <b>{seat.name}</b>
              {seat.out ? (
                <small>Out, still voting</small>
              ) : (
                <span role="img" aria-label={`${seat.lives} of ${STARTING_LIVES} hearts`}>
                  {Array.from({ length: STARTING_LIVES }, (_, n) => (
                    <Heart key={n} data-on={n < seat.lives} aria-hidden="true" />
                  ))}
                </span>
              )}
              {seat.mark && <em data-pet={seat.mark === 'pet'}>{seat.mark === 'pet' ? 'His pet' : 'Marked'}</em>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
