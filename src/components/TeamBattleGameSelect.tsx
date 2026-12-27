'use client';

import React, { useState } from 'react';
import { RoomState, MiniGameId } from '@/lib/types';
import { roomStore } from '@/lib/roomStore';
import { MINI_GAMES } from '@/lib/gameRules';
import Stage, { Hud, stage, titleFont } from './stage/Stage';
import { Waiting } from './stage/parts';
import w from './stage/shows.module.css';
import Coin from './ui/Coin';
import ui from './ui/ui.module.css';

interface TeamBattleGameSelectProps {
  room: RoomState;
  myPlayerId: string;
}

export default function TeamBattleGameSelect({ room, myPlayerId }: TeamBattleGameSelectProps) {
  const isHost = room.hostId === myPlayerId;
  const [selectedGames, setSelectedGames] = useState<MiniGameId[]>(MINI_GAMES.slice(0, 3).map((g) => g.id));

  const toggleGame = (gameId: MiniGameId) => {
    setSelectedGames(prev => 
      prev.includes(gameId) 
        ? prev.filter(g => g !== gameId)
        : [...prev, gameId]
    );
  };

  const handleStartBattle = () => {
    if (!isHost || selectedGames.length === 0) return;
    roomStore.teamBattleStartSeries(room.roomId, selectedGames);
  };

  // The picks live on the host's phone until the battle starts, so nobody else is shown a list that is not theirs.
  if (!isHost) {
    const host = room.players.find((p) => p.id === room.hostId);
    return (
      <Stage game="team_battle">
        <Hud heading="Team Battle" sub="Picking the games" />
        <div className={stage.middle}>
          <Waiting player={host} talking={false}>
            {host?.name ?? 'The host'} is picking the games
          </Waiting>
        </div>
      </Stage>
    );
  }

  const count = selectedGames.length;
  return (
    <Stage game="team_battle">
      <div className={w.gap} style={{ height: 214 }} />
      <div className={stage.middle}>
        <h2 className={`${stage.ask} ${titleFont.className}`}>Pick the games</h2>
        <p className={stage.say}>They are played in the order you tap them.</p>
        <div className={w.lineup}>
          {MINI_GAMES.map((game) => {
            const place = selectedGames.indexOf(game.id) + 1;
            return (
              <button key={game.id} type="button" onClick={() => toggleGame(game.id)} aria-pressed={place > 0}>
                <Coin game={game.id} size={58} />
                <b>{game.label}</b>
                <small>{game.blurb}</small>
                {place > 0 && <em>{place}</em>}
              </button>
            );
          })}
        </div>
      </div>
      <div className={stage.till}>
        <button type="button" onClick={handleStartBattle} disabled={count === 0} className={`${ui.go} ${titleFont.className}`}>
          {count === 0 ? 'Pick at least one game' : `Start the battle, ${count} ${count === 1 ? 'game' : 'games'}`}
        </button>
      </div>
    </Stage>
  );
}
