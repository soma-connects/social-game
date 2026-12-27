'use client';

import { RefObject, useEffect, useRef, useState } from 'react';
import { useLostGraphics, whenSeen } from '@/hooks/useLostGraphics';
import { lettering } from '@/lib/lettering';
import { Place, markSlow, setLobbyLook, useLobbyLook, useWhyFlat } from '@/lib/lobbyLook';
import { title } from './fonts';
import type { WorldOptions } from './openWorld';

type Open<W> = (host: HTMLElement, options: WorldOptions, signal: AbortSignal) => Promise<W | null>;

/**
 * Puts a 3D world behind a game, and says when there will not be one.
 *
 * `flat` means this device has no 3D, cannot keep up, or the player asked for
 * the plain look: draw the game without it. Until `world` arrives the flat
 * version shows too, so nobody waits for a picture before they can play.
 * `without` calls the whole thing off, even half way through.
 *
 * `again` is for a button that asks for the 3D after all. `broken` says that
 * this browser could not show it, which is worth telling whoever pressed it.
 */
export function useWorld<W extends { dispose: () => void }>(host: RefObject<HTMLElement>, load: () => Promise<Open<W>>, without = false, place: Place = 'games') {
  const insist = useLobbyLook() === '3d', why = useWhyFlat(place);
  const [failed, setFailed] = useState(false);
  const [world, setWorld] = useState<W | null>(null);
  const flat = without || failed || !!why, graphics = useLostGraphics(), { again: reopen } = graphics;
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    if (flat || !host.current) return;
    const stop = new AbortController();
    let made: W | null = null;
    const font = title.style.fontFamily;
    const start = async () => {
      const [open] = await Promise.all([
        loader.current(),
        // Words are painted into the scene once, so the lettering has to be here first. Not for ever, though.
        lettering([font], 1500),
        whenSeen(stop.signal),
      ]);
      if (stop.signal.aborted || !host.current) return;
      made = await open(
        host.current,
        {
          font,
          calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          insist,
          patient: place === 'board',
          onGiveUp: (reason) => {
            // Slow stays slow for this visit. Lost graphics usually come back.
            if (reason === 'slow') markSlow(place);
            else if (graphics.lose()) setFailed(true);
          },
        },
        stop.signal
      );
      if (!made) return;
      graphics.hold();
      setWorld(made);
    };
    start().catch((error) => {
      if (stop.signal.aborted) return;
      console.warn('[world] no 3D here, playing flat', error);
      setFailed(true);
    });
    return () => {
      stop.abort();
      made?.dispose();
      setWorld(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat, insist, host, place, reopen]);

  const again = () => {
    setLobbyLook('3d');
    setFailed(false);
  };
  return { world, flat, again, broken: failed };
}

/**
 * Fetches the main board while the mini-games before it are still going on, so
 * that it opens at once. Not on a phone that would show the flat one anyway.
 */
export function useEarlyBoard(on: boolean) {
  const flat = !!useWhyFlat('board');
  useEffect(() => {
    if (!on || flat) return;
    const timer = setTimeout(() => {
      void import('./board/openBoard').then((board) => board.keepArt()).catch(() => undefined);
    }, 4000);
    return () => clearTimeout(timer);
  }, [on, flat]);
}

/** Keeps the scene in the clear space between the words along the top and the words along the bottom. */
export function useSpace(world: { setSpace: (top: number, floor: number) => void } | null, host: RefObject<HTMLElement>, hud: RefObject<HTMLElement>, panel: RefObject<HTMLElement>) {
  useEffect(() => {
    if (!world) return;
    const measure = () => {
      if (!host.current || !hud.current || !panel.current) return;
      const box = host.current.getBoundingClientRect(), top = hud.current.getBoundingClientRect().bottom - box.top;
      // The panel fades in from nothing, so the scene may reach a little way under it.
      world.setSpace(top, Math.max(top + 90, panel.current.getBoundingClientRect().top - box.top + 22));
    };
    const watcher = new ResizeObserver(measure);
    [host, hud, panel].forEach((r) => r.current && watcher.observe(r.current));
    measure();
    return () => watcher.disconnect();
  }, [world, host, hud, panel]);
}
