'use client';

import React, { useRef } from 'react';
import { audioSFX } from '@/lib/audioFeedback';
import CourtView, { GiveUp } from '../court/CourtView';
import { WordsScene, WordsView } from './WordsScene';

interface WordsTable3DProps {
  view: WordsView;
  label: string;
  onTile: (id: number) => void;
  onSquare: (square: number) => void;
  onCarried: (id: number, square: number | null) => void;
  onScene: (scene: WordsScene | null) => void;
  onGiveUp: GiveUp;
}

/** The Words table in space. */
export default function WordsTable3D(props: WordsTable3DProps) {
  const latest = useRef(props);
  latest.current = props;
  return (
    <CourtView
      make={(canvas, events, calm) =>
        new WordsScene(
          canvas,
          {
            ...events,
            onTile: (id) => latest.current.onTile(id),
            onSquare: (square) => latest.current.onSquare(square),
            onCarried: (id, square) => latest.current.onCarried(id, square),
            onSound: (what) => (what === 'tile' ? audioSFX.playPieceLand(false) : audioSFX.playCard(false)),
          },
          calm
        )
      }
      view={props.view}
      show={(scene, view) => scene.update(view)}
      label={props.label}
      onScene={(scene) => latest.current.onScene(scene)}
      onGiveUp={(reason) => latest.current.onGiveUp(reason)}
    />
  );
}
