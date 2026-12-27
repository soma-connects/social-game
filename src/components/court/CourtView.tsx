'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { Court, CourtEvents } from './Court';
import c from './court.module.css';

export type GiveUp = (reason: 'slow' | 'lost' | 'unsupported') => void;

interface CourtViewProps<S extends Court, V> {
  /** Builds the scene once, on this canvas. */
  make: (canvas: HTMLCanvasElement, events: CourtEvents, calm: boolean) => S;
  view: V;
  show: (scene: S, view: V) => void;
  /** Read aloud in place of the picture. */
  label: string;
  /** Called when this device cannot show it, so a flat board can take over. */
  onGiveUp: GiveUp;
  onScene?: (scene: S | null) => void;
  /** Laid over the board, such as a question that needs an answer. */
  children?: React.ReactNode;
}

/** The 3D picture behind a whole table, and the gap in the page where its board goes. */
export default function CourtView<S extends Court, V>({ make, view, show, label, onGiveUp, onScene, children }: CourtViewProps<S, V>) {
  const gap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<S | null>(null);
  const latest = useRef({ make, show, onGiveUp, onScene });
  latest.current = { make, show, onGiveUp, onScene };
  const [turned, setTurned] = useState(false);
  const [top, setTop] = useState(0);

  useEffect(() => {
    let court: S;
    try {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      court = latest.current.make(canvas.current!, { onTurned: setTurned, onGiveUp: (reason) => latest.current.onGiveUp(reason) }, calm);
    } catch (error) {
      console.warn('The 3D table could not start:', error);
      latest.current.onGiveUp('unsupported');
      return;
    }
    scene.current = court;
    latest.current.onScene?.(court);
    const hall = canvas.current!.parentElement!;
    const fit = () => {
      if (!gap.current) return;
      const [all, free] = [hall.getBoundingClientRect(), gap.current.getBoundingClientRect()];
      setTop(free.top - all.top);
      court.resize({ width: all.width, height: all.height, left: free.left - all.left, right: free.right - all.left, top: free.top - all.top, bottom: free.bottom - all.top });
    };
    const watcher = new ResizeObserver(fit);
    watcher.observe(hall);
    watcher.observe(gap.current!);
    fit();
    return () => {
      watcher.disconnect();
      latest.current.onScene?.(null);
      court.dispose();
      scene.current = null;
    };
  }, []);

  // Compared by content: the game page re-renders often, for things that are not on the table.
  const shown = JSON.stringify(view);
  useEffect(() => {
    if (scene.current) latest.current.show(scene.current, JSON.parse(shown));
  }, [shown]);

  return (
    <>
      <canvas ref={canvas} role="img" aria-label={label} className={c.canvas} style={{ touchAction: 'pan-y' }} />
      <div ref={gap} className={c.window} />
      {turned && (
        <button type="button" onClick={() => scene.current?.resetView()} className={c.back} style={{ top: top + 6 }}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset the view
        </button>
      )}
      {children}
    </>
  );
}
