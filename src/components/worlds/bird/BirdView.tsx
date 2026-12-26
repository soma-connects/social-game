'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { Player } from '@/lib/types';
import { AVATARS } from '@/lib/gameContent';
import { title, words } from '../fonts';
import { useWorld } from '../useWorld';
import s from '../worlds.module.css';
import { drawFlat } from './drawFlat';
import { FIELD, HIGH_Y, LOW_Y, type Gate } from './flight';
import type { Pilot, SkyState } from './openSky';

/** What there is to see right now. `news` is for things that happen once. */
export type BirdPicture = SkyState & { score: number; news?: 'cheer' | 'crash' | null };

const INK = { high: '#ff4d4d', low: '#1fb4ff', steady: '#ffb612' };
/** How far up the gauge a height is. The voice's own range fills it. */
const onRail = (y: number) => Math.max(0, Math.min(1, (y - HIGH_Y) / (LOW_Y - HIGH_Y)));

interface BirdViewProps {
  player: Player;
  /** Asked before every picture. */
  look: (ms: number) => BirdPicture;
  /** Fills the room's screen, rather than sitting in a page. */
  fill?: boolean;
  label: string;
  /** The words along the bottom. */
  children: React.ReactNode;
  extra?: React.ReactNode;
  /** Called once, when the picture is up and moving smoothly. */
  onReady?: () => void;
}

/** The flight, however it is being drawn, for whoever is looking: the pilot or the room. */
export default function BirdView({ player, look, fill = false, label, children, extra, onReady }: BirdViewProps) {
  const host = useRef<HTMLDivElement>(null), hud = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLCanvasElement>(null), rail = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLElement>(null), dot = useRef<HTMLElement>(null), points = useRef<HTMLElement>(null), metres = useRef<HTMLElement>(null);
  const avatar = AVATARS.find((a) => a.id === player.avatar.id) ?? player.avatar;
  const pilot = useRef<Pilot>({ color: '', name: '' });
  pilot.current = { color: avatar.color || '#ffd23f', face: avatar.faceUrl, name: player.name };
  const [late, setLate] = useState(false);
  const { world, flat } = useWorld(host, async () => {
    const { openSky } = await import('./openSky');
    return (at, options, signal) => openSky(at, options, signal, pilot.current);
  }, late);
  const ask = useRef(look);
  ask.current = look;
  const tell = useRef(onReady);
  tell.current = onReady;
  const told = useRef(false);
  // Building a sky holds the page up, and somebody singing would not be heard.
  // If it is not here by now, this flight goes ahead without it.
  const waiting = !!onReady && !world && !flat;
  useEffect(() => {
    if (!waiting) return;
    const enough = setTimeout(() => setLate(true), 7000);
    return () => clearTimeout(enough);
  }, [waiting]);

  useEffect(() => {
    let frame = 0, space = { top: 0, floor: 0 }, last = 0, smooth = 0;
    const photo = pilot.current.face ? new Image() : null;
    if (photo) photo.src = pilot.current.face!;
    const measure = () => {
      if (!host.current || !hud.current || !panel.current) return;
      const box = host.current.getBoundingClientRect(), top = hud.current.getBoundingClientRect().bottom - box.top, floor = panel.current.getBoundingClientRect().top - box.top + 18;
      space = { top, floor: Math.max(top + 90, floor) };
      world?.setSpace(space.top, space.floor);
      Object.assign(rail.current!.style, { top: `${space.top + 22}px`, height: `${Math.max(40, space.floor - space.top - 44)}px` });
    };
    const watcher = new ResizeObserver(measure);
    [host, hud, panel].forEach((r) => r.current && watcher.observe(r.current));
    measure();
    const beat = (ms: number) => {
      frame = requestAnimationFrame(beat);
      // One last frame can still arrive while the game is being taken off the page.
      if (!host.current || !rail.current) return;
      // The first picture of a new sky is by far the slowest, so being built is not yet being ready.
      if (!told.current && (world || flat)) {
        smooth = ms - last < 100 ? smooth + 1 : 0;
        last = ms;
        if (smooth > 5) {
          told.current = true;
          tell.current?.();
        }
      }
      const now = ask.current(ms), next = now.gates.find((g) => !g.done) as Gate | undefined;
      if (world) {
        const { news, score, ...state } = now;
        Object.assign(world.state, state);
        if (news) world[news]();
        world.draw(ms);
      } else if (paper.current) {
        const { clientWidth: w, clientHeight: h } = host.current, sharp = Math.min(window.devicePixelRatio || 1, 2), page = paper.current;
        if (page.width !== Math.round(w * sharp) || page.height !== Math.round(h * sharp)) Object.assign(page, { width: Math.round(w * sharp), height: Math.round(h * sharp) });
        const c = page.getContext('2d')!;
        c.setTransform(sharp, 0, 0, sharp, 0, 0);
        drawFlat(c, w, h, space.top, space.floor, now, pilot.current, photo, ms);
      }
      const tall = rail.current.clientHeight;
      dot.current!.style.transform = `translateY(${onRail(now.y) * tall}px)`;
      const from = next ? onRail(next.top) : 0, to = next ? onRail(next.floor) : 0;
      Object.assign(band.current!.style, next ? { opacity: '1', top: `${from * 100}%`, height: `${(to - from) * 100}%`, background: INK[next.kind] } : { opacity: '0' });
      const score = String(now.score), far = `${Math.floor(now.distance / 10)} m`;
      if (points.current!.textContent !== score) points.current!.textContent = score;
      if (metres.current!.textContent !== far) metres.current!.textContent = far;
    };
    frame = requestAnimationFrame(beat);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
    };
  }, [world, flat]);

  return (
    <section className={`${s.world} ${fill ? s.fill : ''} ${words.className}`} style={{ '--deep': '#3c1236', '--glow': '#ffd98a', '--veil': '#04163399' } as React.CSSProperties}>
      <div ref={host} className={s.stage} role="img" aria-label={label}>
        {!world && <canvas ref={paper} />}
      </div>
      <div ref={hud} className={s.hud}>
        <div>
          <b ref={points} className={`${s.big} ${title.className}`}>0</b>
          <small ref={metres}>0 m</small>
        </div>
      </div>
      <div ref={rail} className={s.rail} aria-hidden>
        <i ref={band} />
        <b ref={dot} />
      </div>
      <div className={s.gap} />
      {extra}
      <div ref={panel} className={s.panel}>{children}</div>
    </section>
  );
}

/** The middle of the field, for a bird nobody is flying yet. */
export const RESTING: BirdPicture = { y: FIELD.h / 2, vy: 0, gates: [], distance: 0, voice: 0, hot: false, advice: 'free', down: false, score: 0, news: null };
