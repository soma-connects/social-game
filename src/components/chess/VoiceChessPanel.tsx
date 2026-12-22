'use client';

import React from 'react';
import { Crown, Mic, MicOff, X } from 'lucide-react';

interface VoiceChessPanelProps {
  micOn: boolean;
  connected: boolean;
  isMyTurn: boolean;
  selectedName: string | null;
  /** The square numbered 1 for the raised piece, used as the worked example. */
  firstSquare: string | null;
  heard: string;
  /** Feedback on the last thing said, such as "Emeka cannot move right now". */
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
    ? 'Starting the mic… you can already speak.'
    : selectedName && firstSquare
    ? `${selectedName} is ready. Say “go to 1” or “go to ${firstSquare.toUpperCase()}”.`
    : 'Listening. Call a piece by name.';

  // The height never changes: the board is right below, and a board that shifts
  // as the messages change is a board you tap the wrong square on.
  return (
    <div className="w-full h-20 rounded-2xl border border-cyan-500/25 bg-slate-950/70 px-3 flex flex-col justify-center overflow-hidden">
      {pending ? (
        <div className="space-y-2" role="status">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-black text-white">
              {pending.label}
              <span className="block text-[11px] font-bold text-slate-400">Say “no” to stop it</span>
            </p>
            <button
              onClick={onCancelPending}
              className="flex items-center gap-1 px-3 py-2 rounded-lg border border-red-400/50 bg-red-500/15 text-red-200 text-xs font-black active:scale-95"
            >
              <X className="w-3.5 h-3.5" /> No
            </button>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              key={pending.key}
              className="h-full bg-amber-300 origin-left"
              style={{ animation: `voiceChessCountdown ${pendingMs}ms linear forwards` }}
            />
          </div>
          <style>{`@keyframes voiceChessCountdown { from { transform: scaleX(1) } to { transform: scaleX(0) } }`}</style>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleMic}
            aria-pressed={micOn}
            aria-label={micOn ? 'Turn off voice moves' : 'Turn on voice moves'}
            className={`shrink-0 w-12 h-12 rounded-full border flex items-center justify-center transition active:scale-95 ${
              micOn && isMyTurn
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.35)]'
                : micOn
                ? 'bg-slate-900 border-emerald-400/40 text-emerald-400/70'
                : 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
            }`}
          >
            {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>
          <div className="min-w-0 flex-1" aria-live="polite">
            {hint ? (
              <p className="text-xs font-bold text-amber-300 line-clamp-2">{hint}</p>
            ) : (
              <p className="text-xs font-bold text-slate-200 line-clamp-2">{status}</p>
            )}
            {micOn && isMyTurn && heard && <p className="text-xs text-slate-400 truncate">Heard: “{heard}”</p>}
          </div>
          {canName && (
            <button
              onClick={onOpenNaming}
              className="shrink-0 flex items-center gap-1 px-2.5 py-2 rounded-lg border border-amber-400/40 bg-amber-400/10 text-amber-200 text-[11px] font-black active:scale-95"
            >
              <Crown className="w-3.5 h-3.5" /> Names
            </button>
          )}
        </div>
      )}
    </div>
  );
}
