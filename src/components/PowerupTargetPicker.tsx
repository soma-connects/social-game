'use client';

import React from 'react';
import { Player } from '@/lib/types';
import { ShopItem } from '@/lib/gameRules';
import { powerupArt } from '@/lib/gameIcons';
import { ShieldCheck } from 'lucide-react';
import GameIcon from './GameIcon';
import s from './room/room.module.css';
import Face from './ui/Face';
import Sheet from './ui/Sheet';
import ui from './ui/ui.module.css';

interface PowerupTargetPickerProps {
  item: ShopItem;
  /** Everyone who could be hit. Already excludes the user. */
  candidates: Player[];
  onPick: (target: Player) => void;
  onCancel: () => void;
}

/**
 * Chooses who an offensive powerup lands on.
 *
 * Before this the shop sold a Dare Gun, an Ice Freeze and a Rewind Trap with no
 * way to say who they were aimed at — so the server had nothing to act on and
 * they did nothing at all.
 *
 * Shielded players are shown as shielded rather than hidden: spending a freeze
 * to strip somebody's shield is a legitimate play, and the player should be able
 * to make that call knowingly instead of wasting the item by accident.
 */
export default function PowerupTargetPicker({
  item,
  candidates,
  onPick,
  onCancel,
}: PowerupTargetPickerProps) {
  return (
    <Sheet
      title={item.targetPrompt ?? 'Choose a target'}
      sub={item.description}
      lead={<GameIcon src={powerupArt(item.id)} emoji={item.icon} className="h-16 w-16 text-4xl" eager />}
      onClose={onCancel}
      closeLabel="Cancel"
      layer={90}
      foot={
        <button type="button" onClick={onCancel} className={ui.soft}>
          Keep it for later
        </button>
      }
    >
      {candidates.length === 0 ? (
        <p className="py-4 text-center">Nobody else is in the game right now.</p>
      ) : (
        <div className={s.acts}>
          {candidates.map((player) => (
            <button key={player.id} type="button" onClick={() => onPick(player)}>
              <Face avatar={player.avatar} size={50} />
              <span>
                <b>{player.name}</b>
                <small>{player.hasShield ? 'Has a shield. This would only break it' : `${player.score} coins`}</small>
              </span>
              {player.hasShield && <ShieldCheck className="mr-1 h-6 w-6 flex-none text-[#2ee59d]" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
