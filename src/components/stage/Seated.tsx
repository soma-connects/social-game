import React from 'react';
import type { RoomState } from '@/lib/types';
import Coin from '../ui/Coin';
import Face from '../ui/Face';

interface SeatedProps {
  room: RoomState;
  /** Seats keep a name and an id; the face lives with the player. */
  seats: { playerId: string; name: string; isAi?: boolean }[];
  size?: number;
  ink?: string;
}

/** The faces of whoever sits on one side of a table. The computer gets the robot. */
export default function Seated({ room, seats, size = 42, ink }: SeatedProps) {
  return (
    <>
      {seats.map((seat) => {
        const player = room.players.find((p) => p.id === seat.playerId);
        return player && !seat.isAi ? <Face key={seat.playerId} avatar={player.avatar} size={size} ink={ink} /> : <Coin key={seat.playerId} game="ai_master" size={size} />;
      })}
    </>
  );
}
