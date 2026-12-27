'use client';

import React, { useState } from 'react';
import { Ban, Flag, ShieldOff, UserMinus, Volume2, VolumeX } from 'lucide-react';
import type { Player } from '@/lib/types';
import { roomStore } from '@/lib/roomStore';
import { blockUid, isBlocked, isMuted, setMuted, unblockUid } from '@/lib/safety';
import s from './room/room.module.css';
import Face from './ui/Face';
import Sheet from './ui/Sheet';
import ui from './ui/ui.module.css';
import { title } from './worlds/fonts';

const REASONS: { id: string; label: string }[] = [
  { id: 'harassment', label: 'Harassment or bullying' },
  { id: 'hate_speech', label: 'Hate speech' },
  { id: 'sexual_content', label: 'Sexual content' },
  { id: 'threats', label: 'Threats or violence' },
  { id: 'underage', label: 'Appears to be a child' },
  { id: 'spam', label: 'Spam or disruption' },
  { id: 'other', label: 'Something else' },
];

/**
 * Mute, block and report for one player.
 *
 * Reachable from the roster rather than buried in a settings screen, because
 * the moment somebody needs it is the moment they are already uncomfortable and
 * every extra tap is a reason to just leave instead.
 *
 * Mute and block take effect locally and immediately — they do not wait for a
 * server round trip, and the person on the other end is never told.
 */
export default function PlayerSafetyMenu({
  player,
  roomId,
  onClose,
  onRemove,
}: {
  player: Player;
  roomId: string;
  onClose: () => void;
  /** Puts them out of the room. The host's alone. */
  onRemove?: () => void;
}) {
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const muted = isMuted(player.id);
  const blocked = isBlocked(player.uid);

  const submitReport = async () => {
    if (!reason) return;
    setBusy(true);
    setError(null);

    const result = await roomStore.reportPlayer({
      roomId,
      reportedPlayerId: player.id,
      reason,
      note,
    });

    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Could not file the report.');
      return;
    }

    // Reporting somebody and still having to listen to them is a bad ending, so
    // filing also mutes them. Reversible from this same menu.
    setMuted(player.id, true);
    setSent(true);
  };

  const face = <Face avatar={player.avatar} size={52} />;

  if (sent) {
    return (
      <Sheet
        title="Report sent"
        lead={face}
        onClose={onClose}
        layer={80}
        foot={
          <button type="button" onClick={onClose} className={`${ui.go} ${ui.wide} ${title.className}`}>
            Done
          </button>
        }
      >
        <p>{player.name} is now muted for you.</p>
        <p className={`${ui.small} mt-2`}>A person reviews every report. Nothing happens to them automatically, and they are not told who reported them.</p>
      </Sheet>
    );
  }

  if (reporting) {
    return (
      <Sheet
        title={`Report ${player.name}`}
        sub="What happened?"
        lead={face}
        onClose={onClose}
        layer={80}
        foot={
          <div className="flex gap-2">
            <button type="button" onClick={() => setReporting(false)} className={ui.soft} style={{ minHeight: 56, borderRadius: 28 }}>
              Back
            </button>
            <button type="button" onClick={submitReport} disabled={!reason || busy} data-tone="stop" className={`${ui.go} ${title.className} flex-1`}>
              {busy ? 'Sending' : 'Send report'}
            </button>
          </div>
        }
      >
        <div className={s.reasons}>
          {REASONS.map((option) => (
            <button key={option.id} type="button" onClick={() => setReason(option.id)} aria-pressed={reason === option.id}>
              {option.label}
            </button>
          ))}
        </div>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value.slice(0, 500))}
          placeholder="Anything else worth knowing? (optional)"
          aria-label="Anything else worth knowing"
          rows={2}
          className={s.words}
        />
        {error && (
          <p role="alert" className={`${ui.alert} mt-2`}>
            {error}
          </p>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet title={player.name} sub="Mutes, blocks and reports stay between us." lead={face} onClose={onClose} layer={80}>
      <div className={s.acts}>
        <button type="button" onClick={() => setMuted(player.id, !muted)} aria-pressed={muted}>
          <i>{muted ? <VolumeX className="h-6 w-6" /> : <Volume2 className="h-6 w-6" />}</i>
          <span>
            <b>{muted ? 'Unmute' : 'Mute'}</b>
            <small>{muted ? 'Hear them again' : 'Stop hearing them in this room'}</small>
          </span>
        </button>

        {player.uid ? (
          <button type="button" onClick={() => (blocked ? unblockUid(player.uid!) : blockUid(player.uid!))} aria-pressed={blocked}>
            <i>{blocked ? <ShieldOff className="h-6 w-6" /> : <Ban className="h-6 w-6" />}</i>
            <span>
              <b>{blocked ? 'Unblock' : 'Block'}</b>
              <small>{blocked ? 'Hear them again in future rooms' : 'Muted in every room, from now on'}</small>
            </span>
          </button>
        ) : (
          // Without a durable uid there is nothing to block that would still
          // mean anything tomorrow — a per-room id dies with the room.
          <p className={`${ui.small} px-4 py-2`}>They have not signed in, so they cannot be blocked for good. Mute still works in this room.</p>
        )}

        <button type="button" data-tone="stop" onClick={() => setReporting(true)}>
          <i>
            <Flag className="h-6 w-6" />
          </i>
          <span>
            <b>Report</b>
            <small>A person looks at it</small>
          </span>
        </button>

        {onRemove && (
          <button
            type="button"
            data-tone="stop"
            onClick={() => {
              onClose();
              onRemove();
            }}
          >
            <i>
              <UserMinus className="h-6 w-6" />
            </i>
            <span>
              <b>Remove from the room</b>
              <small>They drop out of the game</small>
            </span>
          </button>
        )}
      </div>
    </Sheet>
  );
}
