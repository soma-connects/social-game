'use client';

import React, { useEffect, useState } from 'react';
import { BONUS, POINTS, TILES } from '@/lib/words/wordsRules';
import t from '../table/table.module.css';
import { whenInked } from '../whot/art';
import type { WordsView } from './WordsScene';
import { EDGE, LABEL, picture } from './art';

const bg = (face: string) => ({ backgroundImage: `url(${picture(face)})` });
const share = (squares: number) => `${(squares / (15 + EDGE * 2)) * 100}%`;

/** The Words board for phones that cannot show the 3D one. */
export default function WordsFlat({ view, onTile, onSquare }: { view: WordsView; onTile: (id: number) => void; onSquare: (square: number) => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void whenInked().then(() => setReady(true));
  }, []);
  if (!ready) return null;
  const trying = new Map(view.trying.map((p) => [p.square, p.letter ? `${p.letter}*` : TILES[p.tile]]));
  return (
    <div className={t.words}>
      <div className={t.board} style={{ ...bg('board'), padding: share(EDGE) }}>
        <div>
          {BONUS.map((bonus, square) => {
            const on = view.board[square];
            const face = trying.get(square) ?? (on === '.' ? null : on === on.toLowerCase() ? on : `${on.toLowerCase()}*`);
            const here = view.cursor?.square === square;
            return (
              <button
                key={square}
                type="button"
                tabIndex={-1}
                disabled={!view.mine}
                onClick={() => onSquare(square)}
                data-tile={face ? (trying.has(square) ? 'trying' : view.last.includes(square) ? 'last' : 'set') : undefined}
                data-here={here}
                style={face ? bg(face) : undefined}
                aria-label={`${face ? face[0].toUpperCase() : LABEL[bonus] ?? 'empty'}, row ${Math.floor(square / 15) + 1}, column ${(square % 15) + 1}`}
              >
                {here ? (view.cursor!.across ? '→' : '↓') : null}
              </button>
            );
          })}
        </div>
      </div>
      {view.rack && (
        <div className={t.rack}>
          {view.rack.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onTile(id)}
              aria-pressed={view.picked === id || view.swapping.includes(id)}
              style={bg(TILES[id])}
              aria-label={TILES[id] === '?' ? 'Blank tile' : `${TILES[id].toUpperCase()}, ${POINTS[TILES[id]]}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
