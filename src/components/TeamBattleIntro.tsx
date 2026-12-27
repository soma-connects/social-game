'use client';

import React from 'react';
import { RoomState, Player } from '@/lib/types';
import { MINIGAME_LABELS, getTeam } from '@/lib/gameRules';
import { roomStore } from '@/lib/roomStore';
import BackgroundMusic from './BackgroundMusic';
import Crews from './stage/crews';
import Stage, { stage, titleFont } from './stage/Stage';
import Coin from './ui/Coin';
import { LOOKS } from './ui/looks';
import ui from './ui/ui.module.css';

interface TeamBattleIntroProps {
  room: RoomState;
  myPlayer: Player;
}

/**
 * The card between games in a Team Battle series.
 *
 * This phase existed in the state machine but had no screen at all — starting a
 * series dropped the room onto a blank page with no way forward. It is also the
 * only moment the two crews are shown side by side, which is the whole point of
 * the mode.
 */
export default function TeamBattleIntro({ room, myPlayer }: TeamBattleIntroProps) {
  const state = room.teamBattleState;
  const isHost = room.hostId === myPlayer.id;
  if (!state) return null;

  const game = state.selectedGames[state.currentGameIndex];
  const myTeam = myPlayer.teamId ? getTeam(myPlayer.teamId) : null;

  return (
    <Stage game={game} look={LOOKS[game]}>
      {/* The most competitive screen in the app gets the most aggressive track. */}
      <BackgroundMusic screen="team_battle" />

      <div className={stage.middle}>
        <div className={stage.pips} aria-hidden="true">
          {state.selectedGames.map((id, i) => (
            <i key={`${id}-${i}`} data-on={i < state.currentGameIndex} data-now={i === state.currentGameIndex} />
          ))}
        </div>
        <p className={stage.say}>
          Game {state.currentGameIndex + 1} of {state.seriesLength}
        </p>
        <Coin game={game} size={104} />
        <h2 className={`${stage.ask} ${titleFont.className}`}>{MINIGAME_LABELS[game]}</h2>
        <p className={stage.say}>Everybody plays once. Your points go to your crew{myTeam ? `, the ${myTeam.name}` : ''}.</p>
        <Crews room={room} />
      </div>

      <div className={stage.bottom}>
        {isHost ? (
          <button type="button" onClick={() => roomStore.teamBattleBeginGame(room.roomId)} className={`${ui.go} ${titleFont.className}`}>
            Start {MINIGAME_LABELS[game]}
          </button>
        ) : (
          <p className={stage.waiting}>Waiting for the host to start</p>
        )}
      </div>
    </Stage>
  );
}
