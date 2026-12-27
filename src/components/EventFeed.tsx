'use client';

import React from 'react';
import { Coins, Info, Laugh, LucideIcon, Mic, Rocket, Zap } from 'lucide-react';
import { EventLog } from '@/lib/types';
import { plain } from './room/plain';
import s from './room/room.module.css';

interface EventFeedProps {
  events: EventLog[];
}

/** Good, bad, funny: told by a coloured mark rather than a coloured box. */
const MARKS: Record<EventLog['type'], [LucideIcon, string]> = {
  buff: [Rocket, '#2ee59d'],
  debuff: [Zap, '#ff8b80'],
  dare: [Mic, '#d6a8ff'],
  point: [Coins, '#ffd166'],
  social: [Laugh, '#5be7ff'],
  system: [Info, '#c3cbe6'],
};

/** The server stores ISO timestamps; show them in the player's local time. */
function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function EventFeed({ events }: EventFeedProps) {
  if (!events.length) return <p className="py-3 text-[15px] font-semibold">Nothing has happened yet. Wins, traps and dares show up here.</p>;

  return (
    <ul className={s.events}>
      {events.map((evt) => {
        const [Icon, ink] = MARKS[evt.type] ?? MARKS.system;
        return (
          <li key={evt.id}>
            <i style={{ '--ink': ink } as React.CSSProperties}>
              <Icon strokeWidth={2.6} />
            </i>
            <span>{plain(evt.text)}</span>
            <time>{evt.timestamp ? formatTimestamp(evt.timestamp) : ''}</time>
          </li>
        );
      })}
    </ul>
  );
}
