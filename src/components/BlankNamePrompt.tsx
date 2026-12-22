'use client';

import React, { useState } from 'react';
import { Dices } from 'lucide-react';
import { generatePlayerName } from '@/lib/playerNames';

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
    <div
      className="fixed inset-0 !mt-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fadeIn"
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="blank-name-title"
        className="glass-card w-full max-w-sm space-y-4 rounded-3xl border border-partyYellow/50 bg-slate-900/95 p-6 text-center shadow-2xl"
      >
        <div className="space-y-1">
          <h2 id="blank-name-title" className="text-xl font-black text-white">
            YOU LEFT YOUR NAME BLANK
          </h2>
          <p className="text-sm text-gray-300">Do you want us to generate a name for you?</p>
        </div>

        <div className="space-y-1 rounded-2xl border border-white/15 bg-partyDark/80 px-4 py-3">
          <p className="text-2xl font-black text-partyYellow" aria-live="polite">
            {name}
          </p>
          <button
            type="button"
            onClick={() => setName((current) => generatePlayerName([...(taken ?? []), current]))}
            className="mx-auto flex items-center gap-1.5 px-3 text-xs font-black text-partyCyan hover:text-white transition"
          >
            <Dices className="h-4 w-4" /> TRY ANOTHER
          </button>
        </div>

        <button
          type="button"
          autoFocus
          onClick={() => onUse(name)}
          className="w-full rounded-2xl bg-emerald-500 py-3.5 text-base font-black text-partyDark hover:bg-emerald-400 active:scale-95 transition"
        >
          YES, USE THIS NAME
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="w-full rounded-2xl border border-white/20 py-3 text-sm font-bold text-white hover:bg-white/10 transition"
        >
          NO, I&apos;LL TYPE MY OWN
        </button>
      </div>
    </div>
  );
}
