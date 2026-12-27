'use client';

import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { RoomState, Player } from '@/lib/types';
import { MINIGAME_LABELS, getTeam } from '@/lib/gameRules';
import { roomStore } from '@/lib/roomStore';
import Crews, { CREW_LOOK } from './stage/crews';
import Stage, { stage, titleFont } from './stage/Stage';
import w from './stage/shows.module.css';
import Coin from './ui/Coin';
import ui from './ui/ui.module.css';

interface TeamBattleRecapProps {
  room: RoomState;
  myPlayer: Player;
  onGoHome: () => void;
}

/** Nobody won, so the stage is in neither crew's colour. */
const LEVEL = { room: '#33285f', glow: '#ffd166', also: '#7f8cff' };

/**
 * End of a Team Battle series.
 *
 * The phase existed with no screen behind it, so a finished series showed
 * nothing at all. A draw is a real outcome here — the series is won on points,
 * not on a finish line — so it gets its own treatment rather than being forced
 * into a winner shape.
 */
export default function TeamBattleRecap({ room, myPlayer, onGoHome }: TeamBattleRecapProps) {
  const winningTeam = room.winningTeam ? getTeam(room.winningTeam) : null;
  const iWon = !!room.winningTeam && myPlayer.teamId === room.winningTeam;
  const onACrew = !!myPlayer.teamId;

  useEffect(() => {
    if (!winningTeam) return;
    confetti({
      particleCount: 180,
      spread: 100,
      origin: { y: 0.6 },
      colors: [winningTeam.color, '#FFD000', '#ffffff'],
      disableForReducedMotion: true,
    });
  }, [winningTeam?.id]);

  // Top scorer overall — the mode is won by a crew, but somebody carried it.
  const mvp = [...room.players].sort((a, b) => b.score - a.score)[0] ?? null;

  return (
    <Stage game="win" look={winningTeam ? CREW_LOOK[winningTeam.id] : LEVEL}>
      <div className={stage.middle}>
        <h2 className={`${stage.ask} ${titleFont.className}`}>{winningTeam ? `${winningTeam.name} wins` : 'Dead level'}</h2>
        <p className={stage.say}>
          {!winningTeam ? 'Nobody is living that down.' : iWon ? 'That is your crew.' : onACrew ? 'Your crew gets the next one.' : 'What a series.'}
        </p>
        <Crews room={room} scores winner={room.winningTeam} />
        {mvp && (
          <p className={stage.say}>
            {mvp.name} brought in the most, {mvp.score}.
          </p>
        )}
        {room.teamBattleState && (
          <div className={w.coins}>
            {room.teamBattleState.selectedGames.map((g, i) => (
              <span key={`${g}-${i}`}>
                <Coin game={g} size={36} />
                {MINIGAME_LABELS[g]}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={stage.bottom}>
        {myPlayer.isHost ? (
          <button type="button" onClick={() => roomStore.endMatch(room.roomId)} className={`${ui.go} ${titleFont.className}`}>
            Back to the lobby
          </button>
        ) : (
          <p className={stage.waiting}>The host takes everybody back to the lobby</p>
        )}
        <button type="button" onClick={onGoHome} className={ui.link}>
          Leave and go home
        </button>
      </div>
    </Stage>
  );
}
