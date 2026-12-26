'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeFrames, type LiveFrame } from '@/lib/liveFrames';
import { title } from '../fonts';
import Watching, { type WatchProps } from '../Watching';
import s from '../worlds.module.css';
import BirdView, { RESTING, type BirdPicture } from './BirdView';
import { FIELD, adviceFor, nextGate, type Gate } from './flight';

/** Longer than this without news and the bird goes back to floating. */
const STALE_MS = 1200;

/** Reads a number off a frame without trusting a friend's phone to have sent one. */
const num = (frame: LiveFrame, key: string, fallback = 0) => {
  const value = frame.data[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};

/**
 * Somebody else's flight, drawn just as they see it.
 *
 * Their phone sends about twenty small notes a second (see liveFrames.ts), and
 * the flight is filled in between them. With no notes, because there is no call
 * to carry them, the bird floats and the words tell the story.
 */
export default function BirdWatch(props: WatchProps) {
  const { activePlayer, live, fill } = props;
  const seen = useRef({ frame: null as LiveFrame | null, at: 0, id: 0, gate: -9, y: FIELD.h / 2, vy: 0, distance: 0, score: 0, ms: 0 });
  const down = live?.playerId === activePlayer.id && live.status === 'CRASHED';
  const wasDown = useRef(false);
  const [watching, setWatching] = useState(false);

  useEffect(
    () =>
      subscribeFrames((frame) => {
        if (frame.playerId !== activePlayer.id || frame.game !== 'pitch_bird') return;
        const now = seen.current, gate = num(frame, 'gx', -1);
        // A gate only ever comes closer, so one that is further away is the next one.
        if (gate >= 0 && gate > now.gate + 0.12) now.id += 1;
        Object.assign(now, { frame, at: performance.now(), gate: gate >= 0 ? gate : -9 });
      }),
    [activePlayer.id]
  );

  const look = useCallback(
    (ms: number): BirdPicture => {
      const now = seen.current, dt = Math.min(0.1, (ms - now.ms) / 1000 || 0), age = performance.now() - now.at, { frame } = now;
      now.ms = ms;
      const fresh = !!frame && age < STALE_MS;
      setWatching((was) => (was === fresh ? was : fresh));
      const crashed = down && !wasDown.current;
      wasDown.current = down;
      if (!fresh) {
        if (!down) now.distance += dt * 160;
        now.y += (FIELD.h / 2 + Math.sin(ms / 900) * 26 - now.y) * Math.min(1, dt * 2);
        return { ...RESTING, y: now.y, distance: now.distance, down, score: live?.score ?? now.score, voice: down ? 0 : 0.25 + 0.2 * Math.sin(ms / 400), news: crashed ? 'crash' : null };
      }
      const speed = num(frame, 'sp', 5), score = num(frame, 'score'), y = num(frame, 'y', 0.5) * FIELD.h, was = now.y, cheer = score >= now.score + 100;
      now.score = score;
      now.y += (y - now.y) * (1 - Math.exp(-dt * 16));
      now.vy = dt ? (now.y - was) / (dt * 60) : 0;
      // Their distance arrives in whole metres: glide towards it, always forwards.
      const far = num(frame, 'dist') * 10 + (age / 1000) * speed * 60;
      now.distance = Math.abs(far - now.distance) > 200 ? far : now.distance + Math.max(0, speed * 60 * dt + (far - now.distance) * Math.min(1, dt * 3));
      const gates = (['g', 'h'] as const)
        .map((k, i): Gate => {
          const top = num(frame, `${k}t`) * FIELD.h, floor = num(frame, `${k}b`) * FIELD.h;
          return { id: now.id + i, x: num(frame, `${k}x`, -1) * FIELD.w - (age / 1000) * speed * 60, kind: top <= 0 ? 'high' : floor >= FIELD.h - 1 ? 'low' : 'steady', top, floor, done: false };
        })
        .filter((g, i) => num(frame, `${'gh'[i]}x`, -1) >= 0 && g.floor > g.top);
      return { y: now.y, vy: now.vy, gates, distance: now.distance, voice: Math.min(1, num(frame, 'vol', 30) / 80), hot: frame.data.hot === true, advice: adviceFor(now.y, nextGate(gates)), down, score, news: crashed ? 'crash' : cheer ? 'cheer' : null };
    },
    // Only the parts of `live` it reads: the room is read again every second or so.
    [down, live?.score]
  );

  const mine = live?.playerId === activePlayer.id;
  return (
    <BirdView player={activePlayer} look={look} fill={fill} label={`${activePlayer.name}'s bird, flying over a planet of clouds.`}>
      {down ? (
        <h2 className={title.className}>Down after {live?.prompt?.replace(/m$/, ' m') ?? 'a good try'}!</h2>
      ) : (
        !watching && mine && live?.prompt && <h2 className={title.className}>{live.prompt.replace(/m$/, ' m')} and still flying</h2>
      )}
      <Watching {...props} doing={down ? `${live?.score ?? 0} points` : mine ? (live?.status === 'straining!' ? 'Shouting a bit too loud' : 'Flying on the sound of their voice') : 'Getting ready to fly'} />
      <p className={s.quiet} data-players-only>Listen in on the call while they fly.</p>
    </BirdView>
  );
}
