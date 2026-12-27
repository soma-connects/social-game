'use client';

import React from 'react';
import { Crown } from 'lucide-react';
import { getTeam } from '@/lib/gameRules';
import { roomStore } from '@/lib/roomStore';
import type { Player, RoomState } from '@/lib/types';
import AwardsCeremony from '../AwardsCeremony';
import Face from '../ui/Face';
import ui from '../ui/ui.module.css';
import { CREW_LOOK } from './crews';
import Stage, { stage, titleFont } from './Stage';
import w from './shows.module.css';

/** Gold, silver and bronze, and how high each one stands. */
const STEPS = { 1: ['#ffc93c', 150], 2: ['#c3cde4', 104], 3: ['#e09a62', 74] } as const;

/** The end of a match: the winner up on the podium, then the prizes. */
export default function Ending({ room, myPlayer, onHome }: { room: RoomState; myPlayer: Player; onHome: () => void }) {
  const { winner } = room;
  if (!winner) return null;

  // In team mode the crew takes the win, with the player who crossed the line credited underneath.
  const team = room.roomType === 'team_battle' && room.winningTeam ? getTeam(room.winningTeam) : null;
  const crew = team ? room.players.filter((p) => p.teamId === team.id) : [];
  // Second and third stand either side of the winner, the way a podium is built.
  const [second, third] = room.players.filter((p) => p.id !== winner.id).sort((a, b) => b.score - a.score);
  const podium = [
    { place: 2 as const, who: second },
    { place: 1 as const, who: winner },
    { place: 3 as const, who: third },
  ].filter((step) => step.who);

  return (
    <Stage game="win" look={team ? CREW_LOOK[team.id] : undefined}>
      <div className={stage.middle}>
        <h2 className={`${stage.ask} ${titleFont.className}`}>{team ? `${team.name} wins` : winner.id === myPlayer.id ? 'You win' : `${winner.name} wins`}</h2>
        {team ? (
          <>
            <p className={stage.say}>
              {winner.name} crossed the finish line. The crew banked {crew.reduce((sum, m) => sum + m.score, 0)} between them.
            </p>
            <ul className={w.winners}>
              {crew.map((p) => (
                <li key={p.id}>
                  <Face avatar={p.avatar} size={96} ink={p.id === winner.id ? '#ffd166' : CREW_LOOK[team.id].glow} />
                  {p.name}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <ol className={w.podium}>
            {podium.map(({ place, who }) => (
              <li key={who.id} data-place={place}>
                {place === 1 && <Crown className={w.crown} aria-hidden="true" />}
                <Face avatar={who.avatar} size={place === 1 ? 112 : 76} ink={STEPS[place][0]} />
                <b>{who.name}</b>
                <small>
                  {who.score} {room.roomType === 'ai_master' ? 'points' : 'coins'}
                </small>
                <span className={`${w.step} ${titleFont.className}`} style={{ '--ink': STEPS[place][0], '--tall': `${STEPS[place][1]}px` } as React.CSSProperties}>
                  {place}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* The bit people stay for. Everything here was already being
          tracked during the match and used to be discarded at the
          whistle along with the reason to argue about it. */}
      <AwardsCeremony awards={room.awards ?? []} players={room.players} />

      <div className={stage.bottom} style={{ paddingTop: 22 }}>
        {myPlayer.isHost ? (
          <button type="button" onClick={() => roomStore.endMatch(room.roomId)} className={`${ui.go} ${titleFont.className}`}>
            Back to the lobby
          </button>
        ) : (
          <p className={stage.waiting}>The host takes everybody back to the lobby</p>
        )}
        <button type="button" onClick={onHome} className={ui.link}>
          Leave and go home
        </button>
      </div>
    </Stage>
  );
}
