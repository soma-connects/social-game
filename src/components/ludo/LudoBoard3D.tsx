'use client';

import React, { useRef } from 'react';
import { audioSFX } from '@/lib/audioFeedback';
import CourtView, { GiveUp } from '../court/CourtView';
import { LudoScene, LudoView } from './three/LudoScene';

interface LudoBoard3DProps {
  view: LudoView;
  label: string;
  onDie: () => void;
  onPiece: (id: number) => void;
  /** Called when this device cannot show the table, so the flat board can take over. */
  onGiveUp: GiveUp;
}

/** The Ludo table in space, with a stable of running horses. */
export default function LudoBoard3D(props: LudoBoard3DProps) {
  const latest = useRef(props);
  latest.current = props;
  return (
    <CourtView
      make={(canvas, events, calm) =>
        new LudoScene(
          canvas,
          {
            ...events,
            onDie: () => latest.current.onDie(),
            onPiece: (id) => latest.current.onPiece(id),
            onSound: (what) => {
              if (what === 'roll') audioSFX.playDiceRoll();
              else if (what === 'home') audioSFX.playChoiSuccess();
              else audioSFX.playPieceLand(what === 'hit');
              if (what === 'hit' || what === 'die') navigator.vibrate?.(what === 'hit' ? 40 : 14);
            },
          },
          calm
        )
      }
      view={props.view}
      show={(scene, view) => scene.update(view)}
      label={props.label}
      onGiveUp={(reason) => latest.current.onGiveUp(reason)}
    />
  );
}
