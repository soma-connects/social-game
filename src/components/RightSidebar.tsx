'use client';

import React from 'react';
import { PowerupItem, EventLog, Player } from '@/lib/types';
import { SHOP_ITEMS } from '@/lib/gameRules';
import PowerupCard from './PowerupCard';
import EventFeed from './EventFeed';
import s from './room/room.module.css';
import ui from './ui/ui.module.css';
import { title, words } from './worlds/fonts';

interface RightSidebarProps {
  /** Whose turn it is — powerups apply to this player. */
  activePlayer: Player;
  /** The player using this browser. */
  myPlayer: Player;
  events: EventLog[];
  onUsePowerup: (powerupId: string) => void;
}

export default function RightSidebar({ activePlayer, myPlayer, events, onUsePowerup }: RightSidebarProps) {
  const isMyTurn = activePlayer.id === myPlayer.id;

  // Read from MY inventory, not the active player's. The old version listed
  // whoever's turn it was, so on someone else's turn you were shown their
  // powerups — other people's hands are not yours to see, and it made your own
  // items vanish from the panel until your turn came round.
  const ownedPowerups: PowerupItem[] = SHOP_ITEMS.map((item) => ({
    id: item.id,
    name: item.name,
    icon: item.icon,
    description: item.description,
    count: myPlayer.inventory.filter((i) => i === item.id).length,
  })).filter((p) => p.count > 0);

  return (
    <aside className={`${ui.kit} ${s.panel} ${words.className} hidden w-80 shrink-0 self-start lg:block`}>
      <section>
        <h2 className={title.className}>Your power-ups</h2>
        <p className={`${ui.small} px-1.5 pt-1`}>
          {ownedPowerups.length === 0
            ? 'You have none yet. Buy one in the shop after your turn.'
            : isMyTurn
              ? 'It is your turn. Tap one to use it.'
              : `It is ${activePlayer.name}'s turn. Use them on yours.`}
        </p>
        {ownedPowerups.length > 0 && (
          <div className={s.items}>
            {ownedPowerups.map((p) => (
              <PowerupCard key={p.id} powerup={p} disabled={!isMyTurn} onUse={() => onUsePowerup(p.id)} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className={title.className}>What happened</h2>
        <div className="px-1.5">
          <EventFeed events={events} />
        </div>
      </section>
    </aside>
  );
}
