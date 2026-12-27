'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { Crown, Heart, MoreVertical, VolumeX } from 'lucide-react';
import type { Player, RoomState } from '@/lib/types';
import { BOARD_LENGTH, STARTING_LIVES, boardProgress, getTeam } from '@/lib/gameRules';
import { isBlocked, isMuted, safetyServerVersion, safetyVersion, subscribeSafety } from '@/lib/safety';
import HeatBadge from '../HeatBadge';
import PlayerSafetyMenu from '../PlayerSafetyMenu';
import Face from '../ui/Face';
import s from './room.module.css';

export type RoomType = NonNullable<RoomState['roomType']>;

interface RosterProps {
  roomId: string;
  players: Player[];
  activePlayerId: string;
  leaderId: string;
  myPlayerId: string;
  roomType?: RoomType;
  /** False in the lobby, where there is no match for lives to belong to. */
  inMatch?: boolean;
  /** Only the host gets the remove control. */
  onKick?: (player: Player) => void;
}

/** The only modes that spend lives; everywhere else a heart bar never moves. */
const MODES_WITH_LIVES = new Set<RoomType>(['board_game', 'ai_master']);

/** Everybody here and how they are doing: beside the game on a computer, in a sheet on a phone. */
export default function Roster({ roomId, players, activePlayerId, leaderId, myPlayerId, roomType = 'board_game', inMatch = false, onKick }: RosterProps) {
  const [safetyTarget, setSafetyTarget] = useState<Player | null>(null);

  // Mute and block live outside React, in device storage, so the roster has to
  // be told when they change or a tap on Mute leaves the icon stale.
  useSyncExternalStore(subscribeSafety, safetyVersion, safetyServerVersion);

  return (
    <>
      <ul className={s.people}>
        {players.map((player) => {
          const isTurn = inMatch && player.id === activePlayerId;
          const isMe = player.id === myPlayerId;
          const away = player.connected === false;
          const crew = roomType === 'team_battle' && player.teamId ? getTeam(player.teamId) : null;
          const hushed = isBlocked(player.uid) ? 'Blocked' : isMuted(player.id) ? 'Muted' : null;
          const badge = (player.badges ?? []).slice(-1)[0];
          const about = [away && 'Lost connection', isTurn && 'Playing now', isMe && 'You', player.isHost && 'Host', crew?.name, badge].filter(Boolean).join(', ');
          const lives = player.lives ?? STARTING_LIVES;
          const road = boardProgress(player.boardPosition);
          // Where you are on the road. Only the board game has one.
          const onRoad = roomType === 'board_game' && inMatch;
          const spendsLives = inMatch && MODES_WITH_LIVES.has(roomType);
          const words = <small data-now={isTurn}>{about || `Level ${player.level ?? 1}`}</small>;
          return (
            <li key={player.id} data-turn={isTurn} data-away={away}>
              {player.id === leaderId && player.score > 0 && <Crown className={s.crown} aria-label="In the lead" />}
              <Face avatar={player.avatar} size={48} talking={isTurn} ink={crew?.color} />
              <div className={s.who}>
                {/* The name has the whole width to itself; the score and the menu stand under it. */}
                <b>
                  {player.name} {hushed && <VolumeX className={s.hushed} aria-label={hushed} />} <HeatBadge streak={player.streak} />
                </b>
                {(onRoad || spendsLives) && words}
                <div className={s.standing}>
                  <div>
                    {!onRoad && !spendsLives && words}
                    {onRoad && (
                      <span className={s.road} style={{ '--way': `${(road / BOARD_LENGTH) * 100}%`, '--ink': player.avatar.color ?? '#ffd166' } as React.CSSProperties}>
                        <i />
                        {road} of {BOARD_LENGTH}
                      </span>
                    )}
                    {spendsLives && (
                      <span className={s.hearts} role="img" aria-label={`${lives} of ${STARTING_LIVES} lives`}>
                        {Array.from({ length: STARTING_LIVES }, (_, i) => (
                          <Heart key={i} fill="currentColor" data-lost={i < lives ? undefined : true} />
                        ))}
                      </span>
                    )}
                  </div>
                  <span className={s.score} aria-label={`${player.score} points`}>
                    {player.score}
                  </span>
                  {/* Mute, block and report. Available to everyone about everyone else:
                      safety controls that only the host can reach are not safety controls. */}
                  {isMe ? (
                    <span className={s.more} />
                  ) : (
                    <button type="button" onClick={() => setSafetyTarget(player)} aria-label={`Mute, block or report ${player.name}`} title={`Mute, block or report ${player.name}`} className={s.more}>
                      <MoreVertical className="h-5 w-5" />
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {safetyTarget && (
        <PlayerSafetyMenu
          player={safetyTarget}
          roomId={roomId}
          onClose={() => setSafetyTarget(null)}
          onRemove={onKick && !safetyTarget.isHost ? () => onKick(safetyTarget) : undefined}
        />
      )}
    </>
  );
}
