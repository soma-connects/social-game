'use client';

import React from 'react';
import { Crown, Mic, MicOff } from 'lucide-react';
import t from '../stage/tables.module.css';
import ui from '../ui/ui.module.css';

interface VoiceChessPanelProps {
  micOn: boolean;
  connected: boolean;
  isMyTurn: boolean;
  selectedName: string | null;
  /** The square numbered 1 for the raised piece, used as the worked example. */
  firstSquare: string | null;
  heard: string;
  /** Feedback on the last thing said, such as "Apollo cannot move right now". */
  hint: string | null;
  /** A spoken move about to be played, with a moment left to stop it. */
  pending: { key: string; label: string } | null;
  pendingMs: number;
  canName: boolean;
  onToggleMic: () => void;
  onCancelPending: () => void;
  onOpenNaming: () => void;
}

export default function VoiceChessPanel({
  micOn,
  connected,
  isMyTurn,
  selectedName,
  firstSquare,
  heard,
  hint,
  pending,
  pendingMs,
  canName,
  onToggleMic,
  onCancelPending,
  onOpenNaming,
}: VoiceChessPanelProps) {
  const status = !micOn
    ? 'Tap the mic to call your pieces by name.'
    : !isMyTurn
    ? 'Mic rests until your turn.'
    : !connected
    ? 'Starting the mic. You can already speak.'
    : selectedName && firstSquare
    ? `${selectedName} is ready. Say “go to 1” or “go to ${firstSquare.toUpperCase()}”.`
    : 'Listening. Call a piece by name.';

  // The height never changes: the board is right below, and a board that shifts
  // as the messages change is a board you tap the wrong square on.
  return (
    <div className={t.voice} role={pending ? 'status' : undefined}>
      {pending ? (
        <>
          <i key={pending.key} className={t.fuse} style={{ animationDuration: `${pendingMs}ms` }} />
          <div className="pl-3">
            <b>{pending.label}</b>
            <p>Say “no” to stop it.</p>
          </div>
          <button type="button" onClick={onCancelPending} className={ui.go} data-tone="stop">
            No
          </button>
        </>
      ) : (
        <>
          <button type="button" onClick={onToggleMic} aria-pressed={micOn} data-rest={micOn && !isMyTurn} aria-label={micOn ? 'Turn off voice moves' : 'Turn on voice moves'}>
            {micOn ? <Mic className="h-7 w-7" /> : <MicOff className="h-7 w-7" />}
          </button>
          <div aria-live="polite">
            <p data-hint={!!hint}>{hint || status}</p>
            {micOn && isMyTurn && heard && <p>Heard “{heard}”</p>}
          </div>
          {canName && (
            <button type="button" onClick={onOpenNaming} className={ui.soft}>
              <Crown className="h-5 w-5" aria-hidden="true" /> Names
            </button>
          )}
        </>
      )}
    </div>
  );
}
