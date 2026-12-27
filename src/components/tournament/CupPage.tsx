import React from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { dress } from '../ui/looks';
import ui from '../ui/ui.module.css';
import { words } from '../worlds/fonts';
import c from './cup.module.css';

/** The arcade's gold corner. */
export const CUP = { room: '#86500a', glow: '#ffd55e', also: '#ff7a3d' };

interface CupPageProps {
  /** The first page shows the cup itself. The others only stand in its light. */
  front?: boolean;
  back: { href: string; label: string };
  children: React.ReactNode;
}

/** The room every tournament page is in. */
export default function CupPage({ front = false, back, children }: CupPageProps) {
  return (
    <main className={`${ui.kit} ${words.className} ${c.cup}`} data-front={front} data-tree={!front} style={dress(CUP)}>
      <div className={c.art} data-small={!front} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- plain img throughout this app */}
        <img src="/posters/cup.webp" alt="" />
      </div>
      <Link href={back.href} className={c.back}>
        <ChevronLeft className="h-5 w-5" aria-hidden="true" /> {back.label}
      </Link>
      {children}
    </main>
  );
}
