'use client';

import React from 'react';
import type { Player } from '@/lib/types';
import MicContentionNotice from '../MicContentionNotice';
import Face from '../ui/Face';
import ui from '../ui/ui.module.css';
import { MicButton, Stop, stage, titleFont } from './Stage';
import g from './games.module.css';

/** Somebody else is doing something. Their face, and what it is. */
export function Waiting({ player, children, talking = true }: { player?: Player | null; children: React.ReactNode; talking?: boolean }) {
  return (
    <div className={stage.onstage}>
      {player && <Face avatar={player.avatar} size={112} talking={talking} />}
      <p className={`${stage.ask} ${titleFont.className}`} data-long="true">
        {children}
      </p>
    </div>
  );
}

interface PickProps {
  players: Player[];
  /** Who this player chose, once they have. */
  chosen?: string | null;
  /** Nobody can press any more. */
  shut?: boolean;
  /** Cannot be chosen, such as yourself. */
  except?: string;
  onPick: (id: string) => void;
}

/** Tap a face to vote for it. */
export function PickPlayer({ players, chosen, shut, except, onPick }: PickProps) {
  return (
    <div className={g.pick}>
      {players.map((p) => (
        <button key={p.id} type="button" onClick={() => onPick(p.id)} disabled={shut || p.id === except} aria-pressed={chosen === p.id}>
          <Face avatar={p.avatar} size={62} />
          <span>{p.name}</span>
        </button>
      ))}
    </div>
  );
}

/** Small faces with names underneath, for who guessed what. */
export function People({ players }: { players: Player[] }) {
  return (
    <div className={g.row}>
      {players.map((p) => (
        <span key={p.id} data-who>
          <Face avatar={p.avatar} size={44} />
          {p.name}
        </span>
      ))}
    </div>
  );
}

interface SayItProps {
  value: string;
  onChange: (text: string) => void;
  recording: boolean;
  onMic: () => void;
  /** The keyboard, once somebody has asked for it. */
  typing: boolean;
  onType: () => void;
  /** Matches the server's cap, so a long line stops here rather than being cut short after it is sent. */
  max: number;
  ask: string;
  send: string;
  onSend: () => void;
  onClaimMic: () => void;
}

/**
 * Say a line, check it, send it.
 *
 * Speaking is the whole point, so the mic is the button and typing is the
 * escape hatch. A noisy room and an unfamiliar accent both defeat recognition,
 * and being stuck with no way to take your turn is worse than being slow.
 */
export function SayIt({ value, onChange, recording, onMic, typing, onType, max, ask, send, onSend, onClaimMic }: SayItProps) {
  return (
    <>
      <p className={g.said} data-empty={!value} aria-live="polite">
        {value || (recording ? 'Listening' : ask)}
      </p>
      <MicButton label={recording ? 'Stop listening' : value ? 'Say it again' : 'Start speaking'} on={recording} icon={Stop} onClick={onMic} />
      <MicContentionNotice active={recording} onClaimPriority={onClaimMic} />
      {typing ? (
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)} maxLength={max} autoFocus placeholder="Type it instead" aria-label="Type it instead" className={ui.field} />
      ) : (
        <button type="button" onClick={onType} className={ui.link}>
          Mic not catching it? Type instead
        </button>
      )}
      <button type="button" onClick={onSend} disabled={!value} className={`${ui.go} ${titleFont.className}`}>
        {send}
      </button>
    </>
  );
}
