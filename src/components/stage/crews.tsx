import React from 'react';
import type { Player, RoomState, TeamId } from '@/lib/types';
import { TEAMS } from '@/lib/gameRules';
import Face from '../ui/Face';
import type { Paint } from '../ui/looks';
import { titleFont } from './Stage';
import w from './shows.module.css';

/** Each crew's own light. TEAMS keeps the names, so every screen calls them the same thing. */
export const CREW_LOOK: Record<TeamId, Paint & { ink: string }> = {
  red: { room: '#8a1024', glow: '#ffa294', also: '#ffb347', ink: '#d02f45' },
  blue: { room: '#0d4a8a', glow: '#8ad8ff', also: '#7f8cff', ink: '#1668c4' },
};

interface CrewsProps {
  room: RoomState;
  /** Names what each player brought in, for the end of a series. */
  scores?: boolean;
  /** Dims the crew that lost. */
  winner?: TeamId | null;
}

/** The two crews side by side, faces and all. */
export default function Crews({ room, scores, winner }: CrewsProps) {
  const points = room.teamScores ?? { red: 0, blue: 0 };
  return (
    <div className={w.crews}>
      {TEAMS.map((team) => {
        const crew = room.players.filter((p: Player) => p.teamId === team.id);
        const { ink, glow } = CREW_LOOK[team.id];
        return (
          <section key={team.id} className={w.crew} data-lost={!!winner && winner !== team.id} style={{ '--ink': ink } as React.CSSProperties}>
            <h3 className={titleFont.className}>{team.name}</h3>
            <strong className={titleFont.className}>{points[team.id]}</strong>
            {crew.length === 0 ? (
              <p>Nobody here yet</p>
            ) : (
              <ul>
                {crew.map((p) => (
                  <li key={p.id}>
                    <Face avatar={p.avatar} size={54} ink={glow} />
                    <b>{p.name}</b>
                    {scores && p.score}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
