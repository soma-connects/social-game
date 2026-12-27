'use client';

import React, { useRef } from 'react';
import { audioSFX } from '@/lib/audioFeedback';
import CourtView, { GiveUp } from '../court/CourtView';
import { WhotScene, WhotView } from './WhotScene';

interface WhotTable3DProps {
  view: WhotView;
  label: string;
  onCard: (id: number) => void;
  onMarket: () => void;
  onScene: (scene: WhotScene | null) => void;
  onGiveUp: GiveUp;
}

/** The Whot table in space. */
export default function WhotTable3D(props: WhotTable3DProps) {
  const latest = useRef(props);
  latest.current = props;
  return (
    <CourtView
      make={(canvas, events, calm) =>
        new WhotScene(
          canvas,
          {
            ...events,
            onCard: (id) => latest.current.onCard(id),
            onMarket: () => latest.current.onMarket(),
            onSound: (what) => audioSFX.playCard(what === 'card'),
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
