'use client';

import React from 'react';
import { Eye } from 'lucide-react';
import { Player, RoomState } from '@/lib/types';
import { isSittingOut, latecomerWhen } from '@/lib/latecomers';
import s from './room/room.module.css';
import { words } from './worlds/fonts';

interface LatecomerBannerProps {
  room: Pick<RoomState, 'phase' | 'roomType' | 'roundNumber'>;
  player: Pick<Player, 'latecomer'>;
  /** `pill` is the one-line version that sits above the board's roll button. */
  variant?: 'bar' | 'pill';
}

/**
 * Tells someone who joined mid-match that they are watching, and until when.
 *
 * Without it a latecomer sees a game moving with no turn ever coming to them
 * and no way to tell whether that is on purpose or broken.
 */
export default function LatecomerBanner({ room, player, variant = 'bar' }: LatecomerBannerProps) {
  if (!isSittingOut(room, player)) return null;
  const when = latecomerWhen(player.latecomer);

  if (variant === 'pill') {
    // Short enough for one line above the roll button on a phone.
    const from = player.latecomer?.fromRound;
    return (
      <div className={`${s.late} ${words.className}`}>
        <Eye className="h-4 w-4" /> Watching. {from == null ? 'You play next match' : `You're in from round ${from}`}
      </div>
    );
  }

  return (
    <div className={`${s.note} ${words.className}`} data-quiet="true">
      <Eye className="h-6 w-6 flex-none" />
      <span>
        <b>You&apos;re watching for now</b>A match was already running when you joined, so you play {when}. The game brings you in by itself. Join the
        call and hang out until then.
      </span>
    </div>
  );
}
