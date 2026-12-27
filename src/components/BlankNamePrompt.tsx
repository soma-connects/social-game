'use client';

import React, { useState } from 'react';
import { Dices } from 'lucide-react';
import { generatePlayerName } from '@/lib/playerNames';
import Sheet from './ui/Sheet';
import ui from './ui/ui.module.css';
import s from './home/popups.module.css';
import { title } from './worlds/fonts';

interface BlankNamePromptProps {
  /** Names already in the room, so two people are not handed the same one. */
  taken?: string[];
  onUse: (name: string) => void;
  /** They would rather type one. */
  onCancel: () => void;
}

/** Asked when somebody tries to get into a room without a name. */
export default function BlankNamePrompt({ taken, onUse, onCancel }: BlankNamePromptProps) {
  const [name, setName] = useState(() => generatePlayerName(taken));

  return (
    <Sheet
      title="You left your name blank"
      sub="Want this one? Your friends will see it."
      onClose={onCancel}
      closeLabel="Type my own name"
      layer={60}
      foot={
        <>
          <button type="button" autoFocus onClick={() => onUse(name)} className={`${ui.go} ${ui.wide} ${title.className}`}>
            Yes, use this name
          </button>
          <button type="button" onClick={onCancel} className={ui.link}>
            No, I&apos;ll type my own
          </button>
        </>
      }
    >
      <div className={s.tag}>
        <p className={title.className} aria-live="polite">
          <span key={name}>{name}</span>
        </p>
        <button
          type="button"
          onClick={() => setName((current) => generatePlayerName([...(taken ?? []), current]))}
          className={ui.round}
          aria-label="Try another name"
        >
          <Dices className="h-6 w-6" />
        </button>
      </div>
    </Sheet>
  );
}
