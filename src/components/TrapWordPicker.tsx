'use client';

import React, { useState } from 'react';
import { roomStore } from '@/lib/roomStore';
import { Player } from '@/lib/types';
import { audioSFX } from '@/lib/audioFeedback';
import { PRESET_TRAPS } from '@/lib/gameContent';
import GameIcon from './GameIcon';
import s from './room/room.module.css';
import Sheet from './ui/Sheet';
import { LOOKS } from './ui/looks';
import ui from './ui/ui.module.css';

interface TrapWordPickerProps {
  roomId: string;
  /** Whose deck the trap gets injected into. */
  activePlayer: Player;
  /** The player setting the trap — recorded as the author. */
  myPlayer: Player;
  onClose: () => void;
}

export default function TrapWordPicker({ roomId, activePlayer, myPlayer, onClose }: TrapWordPickerProps) {
  const [trapText, setTrapText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmitTrap = async (wordToSubmit: string) => {
    const word = wordToSubmit.trim();
    if (!word) return;

    setError(null);
    const result = await roomStore.addTrapWord(roomId, word, myPlayer.id, myPlayer.name);
    if (result.error) {
      setError(result.error);
      return;
    }

    audioSFX.playNollywoodBrass();
    setSubmitted(true);
    setTimeout(onClose, 1500);
  };

  const lead = <GameIcon src="/events/bomb.png" emoji="💣" className="h-16 w-16 text-4xl" eager />;

  if (submitted) {
    return (
      <Sheet title="Trap set" sub={`${activePlayer.name} has to say it under pressure.`} lead={lead} onClose={onClose} look={LOOKS.team_battle}>
        <p className="pb-2">Trouble for {activePlayer.name}!</p>
      </Sheet>
    );
  }

  return (
    <Sheet title="Set a trap word" sub={`Slip something nasty into ${activePlayer.name}'s words.`} lead={lead} onClose={onClose} look={LOOKS.team_battle}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmitTrap(trapText);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          placeholder="A tongue twister"
          aria-label="Your trap word"
          value={trapText}
          onChange={(e) => setTrapText(e.target.value)}
          maxLength={45}
          className={ui.field}
        />
        <button type="submit" disabled={!trapText.trim()} className={ui.go}>
          <b>Set</b>
        </button>
      </form>
      {error && (
        <p role="alert" className={`${ui.alert} mt-2`}>
          {error}
        </p>
      )}

      <h3 className="mt-6 text-[17px] font-extrabold">Or use one of ours</h3>
      <div className={`${s.acts} mt-2.5`}>
        {PRESET_TRAPS.map((preset) => (
          <button key={preset.id} type="button" onClick={() => handleSubmitTrap(preset.word)} style={{ paddingLeft: 24 }}>
            <span>
              <b>{preset.word}</b>
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
