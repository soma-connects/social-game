'use client';

import React from 'react';
import { Player } from '@/lib/types';
import { MAX_PLAYERS, TEAMS } from '@/lib/gameRules';
import Roster, { type RoomType } from './room/Roster';
import s from './room/room.module.css';
import ui from './ui/ui.module.css';
import { title, words } from './worlds/fonts';

interface LeftSidebarProps {
  roomId: string;
  players: Player[];
  activePlayerId: string;
  leaderId: string;
  myPlayerId: string;
  /** Only the host gets the remove control. */
  canManage?: boolean;
  onKickPlayer?: (player: Player) => void;
  roomType?: RoomType;
  /** False in the lobby, where there is no match for lives to belong to. */
  inMatch?: boolean;
}

export default function LeftSidebar({
  roomId,
  players,
  activePlayerId,
  leaderId,
  myPlayerId,
  canManage = false,
  onKickPlayer,
  roomType = 'board_game',
  inMatch = false,
}: LeftSidebarProps) {
  return (
    <aside className={`${ui.kit} ${s.panel} ${words.className} hidden w-72 shrink-0 self-start lg:block`}>
      <h2 className={title.className}>
        Players{' '}
        <small className={words.className}>
          {players.length} of {MAX_PLAYERS}
        </small>
      </h2>

      {/* Crew scoreboard — the number that actually matters in team mode */}
      {roomType === 'team_battle' && (
        <div className={s.crews}>
          {TEAMS.map((team) => (
            <p key={team.id} style={{ '--ink': team.color } as React.CSSProperties}>
              {team.name}
              <b>{players.filter((p) => p.teamId === team.id).reduce((sum, m) => sum + m.score, 0)}</b>
            </p>
          ))}
        </div>
      )}

      <Roster
        roomId={roomId}
        players={players}
        activePlayerId={activePlayerId}
        leaderId={leaderId}
        myPlayerId={myPlayerId}
        roomType={roomType}
        inMatch={inMatch}
        onKick={canManage ? onKickPlayer : undefined}
      />
    </aside>
  );
}
