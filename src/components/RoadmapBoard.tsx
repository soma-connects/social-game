'use client';

import React, { useRef } from 'react';
import type { GamePhase, Player, RoomState } from '@/lib/types';
import GalaxyBoard, { type Hears } from './worlds/board/GalaxyBoard';
import type { BoardWorld } from './worlds/board/openBoard';
import { useWorld } from './worlds/useWorld';

export interface RoadmapBoardProps {
  room: RoomState;
  activePlayer: Player;
  /** Who is looking. Left out for the audience, which is not in the room. */
  meId?: string;
  /** This screen throws the dice and picks the way: for its own player, or for somebody sharing the phone. */
  canPlay: boolean;
  onNextTurn: () => void;
  /** Fills a phone's screen, and on a computer everything beside the players. */
  immersive?: boolean;
  /** Opens the room's menu from the board, because an immersive one hides the header. */
  onOpenActions?: () => void;
  /** Something this viewer has to know, such as "you're watching". */
  notice?: React.ReactNode;
  /** The voice call, on phones. */
  cornerControls?: React.ReactNode;
  /** What the room has already moved on to, while it waits for the board to show why. */
  holding?: GamePhase | null;
  onShown?: () => void;
}

/** The main board: a road through the galaxy in 3D, or a picture of it until that is here and where it cannot be had. */
export default function RoadmapBoard(props: RoadmapBoardProps) {
  const host = useRef<HTMLDivElement>(null), hears = useRef<Hears>({ news: () => {}, tap: () => {} });
  const { immersive = false } = props;
  const { world, flat, again, broken } = useWorld<BoardWorld>(host, async () => {
    const { openBoard } = await import('./worlds/board/openBoard');
    // In the middle of a page a finger has to be able to scroll past it.
    return (at, options, signal) => openBoard(at, { ...options, grab: immersive, onNews: (news) => hears.current.news(news), onTap: (what) => hears.current.tap(what) }, signal);
  }, false, 'board');
  return <GalaxyBoard {...props} host={host} world={world} hears={hears} on3D={flat ? again : undefined} broken={broken} />;
}
