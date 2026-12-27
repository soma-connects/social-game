'use client';

import React from 'react';
import { title } from '../fonts';
import b from './board.module.css';
import { HUE, SAYS, forkFacts } from './road';

/** The two ways out of a fork, side by side: where each one goes, how long it is, and what waits on it. */
export default function ForkCards({ at, onChoose, busy = false }: { at: number; onChoose: (node: number) => void; busy?: boolean }) {
  return (
    <div className={b.ways}>
      {forkFacts(at).map((way) => (
        <button key={way.node} type="button" onClick={() => onChoose(way.node)} disabled={busy} style={{ '--ink': way.ink } as React.CSSProperties}>
          <b className={title.className}>{way.through}</b>
          <span>
            {way.steps} steps{way.way === 'short' ? ', shorter' : ''}
          </span>
          <ul aria-label="On this way">
            {way.spaces.map((kind) => (
              <li key={kind} aria-label={SAYS[kind].name} style={{ '--ink': HUE[kind] } as React.CSSProperties}>
                {SAYS[kind].badge}
              </li>
            ))}
          </ul>
        </button>
      ))}
    </div>
  );
}
