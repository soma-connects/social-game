'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { title as titleFont, words } from '../worlds/fonts';
import { Paint, LOOKS, dress } from './looks';
import s from './ui.module.css';

/** Open sheets, oldest first, so Escape and Tab only ever belong to the one on top. */
const open: symbol[] = [];

interface SheetProps {
  title: React.ReactNode;
  /** One line under the title. */
  sub?: React.ReactNode;
  /** Goes before the title, such as a game's coin or a face. */
  lead?: React.ReactNode;
  /** Leave out when it has to be answered and cannot simply be closed. */
  onClose?: () => void;
  closeLabel?: string;
  /** Whose colours it wears. */
  look?: Paint;
  /** Stays in reach under whatever scrolls. */
  foot?: React.ReactNode;
  wide?: boolean;
  /** Slides in from the right on a computer. */
  side?: boolean;
  /** Above the game's other layers. */
  layer?: number;
  children?: React.ReactNode;
}

/**
 * The one pop-up everything uses.
 *
 * It comes up from the bottom on a phone, where thumbs are, and opens in the
 * middle on a computer. It is drawn straight onto the page, so whatever opened
 * it cannot clip it.
 */
export default function Sheet({ title, sub, lead, onClose, closeLabel = 'Close', look = LOOKS.board, foot, wide, side, layer = 50, children }: SheetProps) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // There is no page to draw on until the browser has it.
  const [ready, setReady] = useState(false);
  /** What to go back to afterwards. Read before anything in here can take the focus. */
  const before = useRef<HTMLElement | null>(null);
  useEffect(() => {
    before.current = document.activeElement as HTMLElement | null;
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const me = Symbol('sheet');
    open.push(me);
    const inside = panel.current!;
    if (!inside.contains(document.activeElement)) inside.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== me) return;
      if (e.key === 'Escape') close.current?.();
      if (e.key !== 'Tab') return;
      const stops = [...inside.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), textarea, select, summary')].filter((el) => el.offsetParent);
      if (!stops.length) return;
      const [first, last] = [stops[0], stops[stops.length - 1]];
      const now = document.activeElement;
      if (!inside.contains(now) || (e.shiftKey ? now === first || now === inside : now === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(me), 1);
      // Unless whoever closed it has already sent the focus somewhere better.
      const now = document.activeElement;
      if (!now || now === document.body || inside.contains(now)) before.current?.focus?.({ preventScroll: true });
    };
  }, [ready]);

  if (!ready) return null;
  return createPortal(
    <div
      className={`${s.kit} ${s.over} ${words.className}`}
      data-side={side}
      style={{ ...dress(look), zIndex: layer }}
      // React passes clicks up to whatever opened the sheet, which would take them for its own.
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <section ref={panel} className={s.sheet} data-wide={wide} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} style={{ outline: 'none' }}>
        <header className={s.head}>
          {lead}
          <div>
            <h2 id={id} className={titleFont.className}>
              {title}
            </h2>
            {sub && <p>{sub}</p>}
          </div>
          {onClose && (
            <button type="button" className={s.round} onClick={onClose} aria-label={closeLabel}>
              <X className="h-5 w-5" />
            </button>
          )}
        </header>
        <div className={s.body}>{children}</div>
        {foot && <div className={s.foot}>{foot}</div>}
      </section>
    </div>,
    document.body
  );
}
