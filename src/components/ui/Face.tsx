'use client';

import React, { useState } from 'react';
import type { AvatarStyle } from '@/lib/types';
import { AVATARS } from '@/lib/gameContent';
import s from './ui.module.css';

interface FaceProps {
  avatar: AvatarStyle;
  size?: number;
  /** Rings of sound round whoever is speaking. */
  talking?: boolean;
  /** Overrides the character's own colour, such as a crew's. */
  ink?: string;
  className?: string;
}

/** Somebody's face in a ring of their own colour, as they appear in the lobby. */
export default function Face({ avatar, size = 44, talking = false, ink, className = '' }: FaceProps) {
  const [failed, setFailed] = useState(false);
  // A room keeps a copy of the avatar from when they joined, and its picture may have moved since.
  const now = AVATARS.find((a) => a.id === avatar.id) ?? avatar;
  const src = now.faceUrl ?? now.cardUrl;
  return (
    <span className={`${s.face} ${className}`} data-talking={talking} style={{ '--size': `${size}px`, '--ink': ink ?? now.color ?? '#ffd166' } as React.CSSProperties}>
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- plain img throughout this app
        <img src={src} alt="" decoding="async" onError={() => setFailed(true)} />
      ) : (
        now.name.charAt(0).toUpperCase()
      )}
    </span>
  );
}
