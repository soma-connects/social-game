'use client';

import React, { useEffect, useState } from 'react';
import { SHAPES, cardName } from '@/lib/whot/whotRules';
import t from '../table/table.module.css';
import type { WhotView } from './WhotScene';
import { cardPicture, outline, whenInked } from './art';

export const Shape = ({ shape }: { shape: number }) => (
  <svg viewBox="-1.2 -1.2 2.4 2.4" fill="currentColor" aria-hidden="true">
    <path d={outline(shape)} />
  </svg>
);

/** The Whot table for phones that cannot show the 3D one. The same cards, lying flat. */
export default function WhotFlat({ view, onCard, onMarket }: { view: WhotView; onCard: (id: number) => void; onMarket: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void whenInked().then(() => setReady(true));
  }, []);
  const top = view.pile[view.pile.length - 1];
  if (!ready) return null;
  return (
    <div className={t.flat}>
      <div className={t.middle}>
        <button type="button" className={t.market} disabled={!view.canMarket} onClick={onMarket} aria-label={`Market, ${view.market} cards left`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cardPicture(-1)} alt="" />
          <span aria-hidden="true">{view.market}</span>
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cardPicture(top)} alt={`On the pile: ${cardName(top)}`} />
        {view.call !== null && (
          <span className={t.called}>
            <Shape shape={view.call} />
            Play a {SHAPES[view.call]}
          </span>
        )}
      </div>
      {view.hand && (
        <div className={t.fan}>
          {view.hand.map((id) => (
            <button key={id} type="button" data-can={view.can.includes(id)} onClick={() => onCard(id)} aria-label={`${cardName(id)}${view.can.includes(id) ? ', can be played' : ''}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cardPicture(id)} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
