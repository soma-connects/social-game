'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square as StopIcon } from 'lucide-react';
import { roomStore } from '@/lib/roomStore';
import { speechEngine } from '@/lib/speechService';
import { MAX_PIECE_NAME } from '@/lib/chess/voiceChess';
import { VoicePiece } from '@/lib/chess/chessTypes';
import { useUtteranceListener } from '@/hooks/useUtteranceListener';
import t from '../stage/tables.module.css';
import { LOOKS } from '../ui/looks';
import Sheet from '../ui/Sheet';
import ui from '../ui/ui.module.css';
import { title } from '../worlds/fonts';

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
    <Sheet
      title="Name your king and queen"
      sub={`Type a name, then say it ${TAKES} times so the game learns how you say it.`}
      look={LOOKS.chess}
      onClose={onClose}
      foot={
        <button type="button" onClick={() => void save()} disabled={saving} className={`${ui.go} ${ui.wide} ${title.className}`}>
          {saving ? 'Saving' : 'Save the names'}
        </button>
      }
    >
      {(['k', 'q'] as const).map((piece) => (
        <div key={piece} className={t.royal}>
          <label htmlFor={`royal-${piece}`}>{piece === 'k' ? 'King' : 'Queen'}</label>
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
            className={ui.field}
          />
          <button type="button" onClick={() => void toggleRecording(piece)} disabled={(recording !== null && recording !== piece) || drafts[piece].name.trim().length < 2} data-on={recording === piece}>
            {recording === piece ? <StopIcon className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            {recording === piece ? 'Stop' : 'Say it'}
          </button>
          <p aria-live="polite">
            {recording === piece && (connected ? `Say it now, ${Math.min(takes + 1, TAKES)} of ${TAKES}. ` : 'Starting the mic. ')}
            {drafts[piece].heard.length > 0 && `Heard ${drafts[piece].heard.map((h) => `“${h}”`).join(', ')}`}
          </p>
        </div>
      ))}
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
    </Sheet>
  );
}
