import React from 'react';
import { title } from '../worlds/fonts';
import c from './cup.module.css';

const INKS = ['#ffc629', '#ff6a3d', '#4aa3ff', '#ffffff', '#ff8fb8', '#37c978', '#ffa12e', '#35c4c9'];

/** Somebody in a tournament. They sign in with a name and no character, so they get its first letter in a colour of its own. */
export default function Disc({ name, seat = 0, size }: { name?: string; seat?: number; size?: number }) {
  return (
    <span className={`${c.disc} ${title.className}`} data-free={!name} aria-hidden="true" style={{ '--ink': INKS[seat % INKS.length], ...(size && { '--size': `${size}px` }) } as React.CSSProperties}>
      {name ? name.trim().charAt(0).toUpperCase() : ''}
    </span>
  );
}
