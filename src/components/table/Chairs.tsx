import React from 'react';
import type { RoomState } from '@/lib/types';
import type { TableSeat } from '@/lib/table/tableTypes';
import Seated from '../stage/Seated';
import t from './table.module.css';

export interface Chair {
  seat: TableSeat;
  name: string;
  up: boolean;
  /** The one number that matters most, on a badge: cards left, or points. */
  count: number;
  /** What the number means, read aloud. */
  means: string;
  note?: string;
  /** Shown under the name when there is no note. */
  sub?: string;
  /** Hands won, out of how many. */
  wins?: [number, number];
}

function One({ room, chair, size }: { room: RoomState; chair: Chair; size: number }) {
  const { seat, name, up, count, means, note, sub, wins } = chair;
  return (
    <div className={t.chair} data-up={up}>
      <span className={t.face}>
        <Seated room={room} seats={[seat]} size={size} />
        <i role="img" aria-label={`${count} ${means}`}>
          {count}
        </i>
      </span>
      <div>
        <b>{name}</b>
        {note ? <small data-loud="true">{note}</small> : wins ? null : <small>{sub ?? means}</small>}
        {!note && wins && (
          <span className={t.wins} role="img" aria-label={`${wins[0]} of ${wins[1]} hands won`}>
            {Array.from({ length: wins[1] }, (_, i) => (
              <i key={i} data-on={i < wins[0]} />
            ))}
          </span>
        )}
      </div>
    </div>
  );
}

/** Everybody across the table, in the order they sit there from left to right. */
export default function Chairs({ room, chairs }: { room: RoomState; chairs: Chair[] }) {
  const many = chairs.length > 2;
  return (
    <div className={t.chairs} data-many={many} style={{ gridTemplateColumns: `repeat(${chairs.length}, minmax(0, ${many ? '1fr' : '240px'}))` }}>
      {chairs.map((chair) => (
        <One key={chair.seat.playerId} room={room} chair={chair} size={many ? 36 : 40} />
      ))}
    </div>
  );
}

export { One as OneChair };
