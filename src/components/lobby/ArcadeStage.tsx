'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useLostGraphics, whenSeen } from '@/hooks/useLostGraphics';
import { lettering } from '@/lib/lettering';
import { markSlow, useLobbyLook, useWhyFlat } from '@/lib/lobbyLook';
import type { Arcade } from './arcade/openArcade';
import type { Friend } from './arcade/studio';
import { GAMES, frameArcade, onRing } from './games';
import s from './lobby.module.css';

/** How much of the arcade one picture shows, in arcade steps. The pictures were taken at this size. */
const PICTURE_STEPS = 1000 / 170;

interface ArcadeStageProps {
  here: number;
  onTurn: (pad: number) => void;
  friends: Friend[];
  /** Who can be heard right now. */
  talking: string[];
  /** Where the header ends and the words begin, in pixels from the top. */
  top: number;
  floor: number;
  dive: number;
  /** Something is on top of the arcade, so there is no point drawing it. */
  covered: boolean;
  font: string;
}

/**
 * The arcade behind the lobby's words.
 *
 * Pictures of the games show at once, while the 3D scene gets ready behind
 * them. They stay if this device has no 3D, cannot keep up with it, or the
 * player would rather save battery.
 */
export default function ArcadeStage(props: ArcadeStageProps) {
  const { here, friends, talking, top, floor, dive, covered, font } = props;
  const host = useRef<HTMLDivElement>(null);
  const arcade = useRef<Arcade | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const insist = useLobbyLook() === '3d', flat = !!useWhyFlat('lobby');
  const [failed, setFailed] = useState(false), graphics = useLostGraphics(), { again: reopen } = graphics;
  const [ready, setReady] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
    watcher.observe(host.current!);
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    if (failed || flat) return;
    const stop = new AbortController();
    const start = async () => {
      const [{ openArcade }] = await Promise.all([
        import('./arcade/openArcade'),
        // The signs are painted once, so the lettering has to be here first. Not for ever, though.
        lettering([font], 2000),
        whenSeen(stop.signal),
      ]);
      if (stop.signal.aborted) return;
      const made = await openArcade(
        host.current!,
        {
          here: latest.current.here,
          friends: latest.current.friends,
          font,
          calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          insist,
          onTurn: (pad) => latest.current.onTurn(pad),
          onGiveUp: (reason) => {
            // Slow stays slow for this visit, after every match too. Lost graphics usually come back.
            if (reason === 'slow') markSlow('lobby');
            else if (graphics.lose()) setFailed(true);
          },
        },
        stop.signal
      );
      if (!made) return;
      graphics.hold();
      arcade.current = made;
      // Anything that changed while it was being built.
      const { here: pad, friends: crew, talking: voices, top: from, floor: to, dive: lean, covered: under } = latest.current;
      made.show(pad);
      made.setFriends(crew);
      made.setTalking(voices);
      made.setSpace(from, to);
      made.dive(lean);
      if (under) made.pause(true);
      setReady(true);
    };
    start().catch((error) => {
      if (stop.signal.aborted) return;
      console.warn('[lobby] no 3D here, showing pictures', error);
      setFailed(true);
    });
    return () => {
      stop.abort();
      arcade.current?.dispose();
      arcade.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed, flat, insist, font, reopen]);

  useEffect(() => arcade.current?.show(here), [here]);
  useEffect(() => arcade.current?.setSpace(top, floor), [top, floor]);
  useEffect(() => arcade.current?.dive(dive), [dive]);
  // Compared by content: the room is read again every second or so, mostly unchanged.
  const crew = JSON.stringify(friends);
  useEffect(() => arcade.current?.setFriends(JSON.parse(crew)), [crew]);
  const voices = talking.join();
  useEffect(() => arcade.current?.setTalking(voices ? voices.split(',') : []), [voices]);
  useEffect(() => {
    if (!covered) {
      arcade.current?.pause(false);
      return;
    }
    // Long enough to finish leaning in.
    const wait = setTimeout(() => arcade.current?.pause(true), 700);
    return () => clearTimeout(wait);
  }, [covered]);

  const { unit, x, y } = frameArcade(box.width || 1, box.height || 1, top, floor || box.height * 0.6);
  const picture = unit * PICTURE_STEPS;
  const swipe = useRef<number | null>(null);

  return (
    <div
      ref={host}
      className={s.stage}
      role="img"
      aria-label={`A ring of floating pads in space, one for each game. ${GAMES[here].name} is in front.`}
    >
      {!ready && box.width > 0 && (
        <div
          className={s.pictures}
          onPointerDown={(e) => (swipe.current = e.clientX)}
          onPointerUp={(e) => {
            const gone = swipe.current === null ? 0 : e.clientX - swipe.current;
            swipe.current = null;
            if (Math.abs(gone) > 40) props.onTurn(onRing(here - Math.sign(gone)));
          }}
          onPointerCancel={() => (swipe.current = null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- drawn at one size, already small */}
          <img
            key={GAMES[here].id}
            src={`/arcade/${GAMES[here].id}.webp`}
            alt=""
            draggable={false}
            style={{ left: x - picture / 2, top: y - picture / 2, width: picture, height: picture }}
          />
          <ul className={s.faces} style={{ left: x, top: y + unit * 1.36, transform: `translate(-50%, -50%)` }}>
            {friends.map((f) => (
              <li key={f.id} data-talking={talking.includes(f.id)} data-away={f.away} data-team={f.team} style={{ '--ink': f.color } as React.CSSProperties}>
                {f.face ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.face} alt="" />
                ) : (
                  <b>{f.name.charAt(0).toUpperCase()}</b>
                )}
                <span>{f.name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
