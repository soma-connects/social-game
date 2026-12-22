'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Crown, Mic, Square as StopIcon, X } from 'lucide-react';
import { roomStore } from '@/lib/roomStore';
import { speechEngine } from '@/lib/speechService';
import { MAX_PIECE_NAME } from '@/lib/chess/voiceChess';
import { VoicePiece } from '@/lib/chess/chessTypes';
import { useUtteranceListener } from '@/hooks/useUtteranceListener';

type Royal = 'k' | 'q';
type Draft = { name: string; heard: string[] };

/** Your king and queen are yours, so they follow you from match to match. */
const STORAGE_KEY = 'voice_party_chess_royals_v1';
/** Times to say a name. Three catches most of the ways it gets misspelt. */
const TAKES = 3;

export function readSavedRoyals(): Partial<Record<Royal, Draft>> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Record<Royal, Draft>>;
    const ok = (d?: Draft) => (d && typeof d.name === 'string' && Array.isArray(d.heard) ? d : undefined);
    return { k: ok(raw?.k), q: ok(raw?.q) };
  } catch {
    return {};
  }
}

function saveRoyal(piece: Royal, draft: Draft) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readSavedRoyals(), [piece]: draft }));
  } catch {
    /* private mode: the name still works for this match */
  }
}

interface NameRoyalsProps {
  roomId: string;
  king: VoicePiece;
  queen: VoicePiece;
  onClose: () => void;
}

export default function NameRoyals({ roomId, king, queen, onClose }: NameRoyalsProps) {
  const [drafts, setDrafts] = useState<Record<Royal, Draft>>({
    k: { name: king.name, heard: king.heard },
    q: { name: queen.name, heard: queen.heard },
  });
  const [takes, setTakes] = useState(0);
  const [recording, setRecording] = useState<Royal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const recordingRef = useRef(recording);
  recordingRef.current = recording;

  const { connected } = useUtteranceListener({
    roomId,
    active: recording !== null,
    // Fixed while recording; typing cannot restart the microphone.
    keyterms: recording ? [drafts[recording].name].filter(Boolean) : [],
    onUtterance: (text, settled) => {
      const piece = recordingRef.current;
      if (!settled || !piece) return;
      setDrafts((d) => ({
        ...d,
        [piece]: { ...d[piece], heard: [...new Set([...d[piece].heard, text.toLowerCase()])].slice(-4) },
      }));
      setTakes((n) => n + 1);
    },
    onStopped: (err) => {
      setRecording(null);
      if (err) setError(err.message);
    },
  });

  useEffect(() => {
    if (takes >= TAKES) setRecording(null);
  }, [takes]);

  const toggleRecording = async (piece: Royal) => {
    if (recording) {
      setRecording(null);
      return;
    }
    setError(null);
    speechEngine.setMuted(false);
    const blocked = await speechEngine.probeMicPermission();
    if (blocked) {
      setError(blocked.message);
      return;
    }
    setTakes(0);
    setDrafts((d) => ({ ...d, [piece]: { ...d[piece], heard: [] } }));
    setRecording(piece);
  };

  const save = async () => {
    setSaving(true);
    setRecording(null);
    setError(null);
    for (const piece of ['k', 'q'] as const) {
      const current = piece === 'k' ? king : queen;
      const draft = { ...drafts[piece], name: drafts[piece].name.trim() };
      if (draft.name === current.name && draft.heard.join('|') === current.heard.join('|')) continue;
      const res = await roomStore.nameChessPiece(roomId, piece, draft.name, draft.heard);
      if (res.error) {
        setError(res.error);
        setSaving(false);
        return;
      }
      saveRoyal(piece, draft);
    }
    setSaving(false);
    onClose();
  };

  return (
    <div className="w-full rounded-2xl border border-amber-400/30 bg-slate-950/80 p-3 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-black text-white flex items-center gap-1.5">
            <Crown className="w-4 h-4 text-amber-300" /> Name your king and queen
          </h4>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Type a name, then say it {TAKES} times so the game learns how you pronounce it.
          </p>
        </div>
        <button onClick={onClose} aria-label="Close naming" className="p-1.5 text-slate-400 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>

      {(['k', 'q'] as const).map((piece) => (
        <div key={piece} className="space-y-1">
          <div className="flex items-center gap-2">
            <label htmlFor={`royal-${piece}`} className="w-12 text-xs font-bold text-slate-300">
              {piece === 'k' ? 'King' : 'Queen'}
            </label>
            <input
              id={`royal-${piece}`}
              value={drafts[piece].name}
              maxLength={MAX_PIECE_NAME}
              disabled={recording !== null}
              onChange={(e) => {
                const name = e.target.value;
                // What was heard belonged to the old name.
                setDrafts((d) => ({ ...d, [piece]: { name, heard: [] } }));
              }}
              className="flex-1 min-w-0 rounded-lg bg-slate-900 border border-white/15 px-3 py-2 text-base sm:text-sm text-white focus:border-amber-300 outline-none disabled:opacity-60"
            />
            <button
              onClick={() => void toggleRecording(piece)}
              disabled={(recording !== null && recording !== piece) || drafts[piece].name.trim().length < 2}
              className={`flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-black border transition active:scale-95 disabled:opacity-40 ${
                recording === piece
                  ? 'bg-red-500/20 border-red-400/60 text-red-200'
                  : 'bg-amber-400/15 border-amber-400/40 text-amber-200'
              }`}
            >
              {recording === piece ? <StopIcon className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {recording === piece ? 'Stop' : 'Say it'}
            </button>
          </div>
          <p className="text-[11px] text-slate-400 pl-14 min-h-[16px]" aria-live="polite">
            {recording === piece && (connected ? `Say it now (${Math.min(takes + 1, TAKES)} of ${TAKES}). ` : 'Starting the mic… ')}
            {drafts[piece].heard.length > 0 && `Heard: ${drafts[piece].heard.map((h) => `“${h}”`).join(', ')}`}
          </p>
        </div>
      ))}

      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      <button
        onClick={() => void save()}
        disabled={saving}
        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-black transition active:scale-95 disabled:opacity-50"
      >
        <Check className="w-4 h-4" /> {saving ? 'Saving…' : 'Save names'}
      </button>
    </div>
  );
}
