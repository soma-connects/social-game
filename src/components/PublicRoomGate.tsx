'use client';

import React, { useState } from 'react';
import { Ban, Flag, MicOff } from 'lucide-react';
import { PUBLIC_ROOM_MIN_AGE } from '@/lib/gameRules';
import Sheet from './ui/Sheet';
import { LOOKS } from './ui/looks';
import ui from './ui/ui.module.css';
import s from './home/popups.module.css';
import { title } from './worlds/fonts';

const ACK_KEY = 'vp_public_ack';

/** Whether this browser has already acknowledged the public-room terms. */
export function hasAcknowledged(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ACK_KEY) === '1';
  } catch {
    return false;
  }
}

function remember(): void {
  try {
    window.localStorage.setItem(ACK_KEY, '1');
  } catch {
    /* Storage unavailable — they will be asked again next time, which is fine. */
  }
}

/**
 * The one-time gate in front of playing with strangers.
 *
 * Shown before the first public join, never before a private one: a room you
 * were invited to by a friend does not need a warning about who is in it. It
 * asks rather than tells, and it says plainly what is different about a public
 * room, because the honest version of this screen is what makes the mic default
 * and the dare block legible instead of feeling like arbitrary missing features.
 */
export default function PublicRoomGate({
  onAccept,
  onCancel,
}: {
  onAccept: () => void;
  onCancel: () => void;
}) {
  const [ageOk, setAgeOk] = useState(false);
  const [rulesOk, setRulesOk] = useState(false);

  const accept = () => {
    remember();
    onAccept();
  };

  return (
    <Sheet
      title="Playing with strangers"
      sub="Public rooms put you with people you have never met. A few things work differently there, on purpose."
      onClose={onCancel}
      closeLabel="Cancel"
      look={LOOKS.chess}
      foot={
        <>
          <button onClick={accept} disabled={!ageOk || !rulesOk} className={`${ui.go} ${ui.wide} ${title.className}`}>
            Join public room
          </button>
          <button onClick={onCancel} className={ui.link}>
            Never mind, take me back
          </button>
        </>
      }
    >
      <ul className={s.facts}>
        <li>
          <MicOff />
          <p>
            <b>Your mic starts off.</b> Nobody hears you until you switch it on, and you can switch it back off at any point.
          </p>
        </li>
        <li>
          <Ban />
          <p>
            <b>Dares are disabled.</b> Nobody can order you to perform. The rest of the board plays normally.
          </p>
        </li>
        <li>
          <Flag />
          <p>
            <b>You can mute, block and report</b> anyone, from the player list, at any time. Blocking lasts beyond this room.
          </p>
        </li>
      </ul>

      <div className={s.ticks}>
        <label>
          <input type="checkbox" checked={ageOk} onChange={(event) => setAgeOk(event.target.checked)} />
          <span>I am {PUBLIC_ROOM_MIN_AGE} or older.</span>
        </label>
        <label>
          <input type="checkbox" checked={rulesOk} onChange={(event) => setRulesOk(event.target.checked)} />
          <span>I understand this is a live voice game with strangers, and I will not harass anyone.</span>
        </label>
      </div>
    </Sheet>
  );
}
