'use client';

import { RefObject, useEffect, useRef, useState } from 'react';
import { isLightDevice, setLobbyLook, useLobbyLook } from '@/lib/lobbyLook';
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
 */
export function useWorld<W extends { dispose: () => void }>(host: RefObject<HTMLElement>, load: () => Promise<Open<W>>, without = false) {
  const look = useLobbyLook();
  const [failed, setFailed] = useState(false);
  const [world, setWorld] = useState<W | null>(null);
  const flat = without || failed || look === 'pictures' || (look === 'auto' && typeof navigator !== 'undefined' && isLightDevice(navigator));
  const loader = useRef(load);
  loader.current = load;
  const insist = look === '3d';

  useEffect(() => {
    if (flat || !host.current) return;
    const stop = new AbortController();
    let made: W | null = null;
    const font = title.style.fontFamily;
    const start = async () => {
      const [open] = await Promise.all([
        loader.current(),
        // Words are painted into the scene once, so the lettering has to be here first. Not for ever, though.
        Promise.race([document.fonts?.load(`800 54px ${font}`), new Promise((next) => setTimeout(next, 1500))]),
      ]);
      if (stop.signal.aborted || !host.current) return;
      made = await open(
        host.current,
        {
          font,
          calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          insist,
          onGiveUp: (reason) => {
            // Slow stays slow for this visit. Lost graphics are usually a one-off.
            if (reason === 'slow') setLobbyLook('pictures', false);
            else setFailed(true);
          },
        },
        stop.signal
      );
      if (made) setWorld(made);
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
  }, [flat, insist, host]);

  return { world, flat };
}

/**
 * Fetches the main board while the mini-games before it are still going on, so
 * that it opens at once. Not on a phone that would show the flat one anyway.
 */
export function useEarlyBoard(on: boolean) {
  const look = useLobbyLook();
  useEffect(() => {
    if (!on || look === 'pictures' || (look === 'auto' && isLightDevice(navigator))) return;
    const timer = setTimeout(() => {
      void import('./board/openBoard').then((board) => board.keepArt()).catch(() => undefined);
    }, 4000);
    return () => clearTimeout(timer);
  }, [on, look]);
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
