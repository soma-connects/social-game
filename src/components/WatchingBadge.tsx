'use client';

import React from 'react';
import { Eye } from 'lucide-react';
import { useAudience } from '@/hooks/useAudience';

/** Tells the players they have an audience. Shows nothing when they do not. */
export default function WatchingBadge({ roomId, floating }: { roomId: string; floating?: boolean }) {
  return <WatchingPill watching={useAudience(roomId, false)} floating={floating} />;
}

/** The same, for a screen that already knows how many there are. */
export function WatchingPill({ watching, floating = true }: { watching: number | null; /** Off where the screen has a place of its own for it. */ floating?: boolean }) {
  if (!watching) return null;
  return (
    <p
      role="status"
      className={`pointer-events-none flex items-center gap-1.5 rounded-full border border-red-400/50 bg-slate-950/90 px-3 py-1.5 text-xs font-bold text-white shadow-xl ${floating ? 'fixed bottom-4 left-1/2 z-30 -translate-x-1/2' : ''}`}
      style={floating ? { marginBottom: 'env(safe-area-inset-bottom)' } : undefined}
    >
      <Eye className="h-3.5 w-3.5 text-red-400" /> {watching} watching live
    </p>
  );
}
