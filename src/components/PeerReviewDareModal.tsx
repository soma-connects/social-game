'use client';

import React, { useState } from 'react';
import { Mic } from 'lucide-react';
import { Player } from '@/lib/types';
import { audioSFX } from '@/lib/audioFeedback';
import { dareBody, dareCategory } from '@/lib/gameContent';
import { dareArt, socialArt } from '@/lib/gameIcons';
import GameIcon from './GameIcon';
import { stage, titleFont } from './stage/Stage';
import Face from './ui/Face';
import Sheet from './ui/Sheet';
import { LOOKS } from './ui/looks';
import ui from './ui/ui.module.css';
import { words } from './worlds/fonts';

interface PeerReviewDareModalProps {
  /**
   * The dare itself, from room state.
   *
   * This used to be picked locally with `DARES[Math.random()]`, which meant
   * every browser in the room rolled its own — the performer was reading one
   * dare while the people judging them were looking at a different one.
   */
  dareText: string;
  targetPlayer: Player;
  challengerPlayer: Player;
  /** The person performing does not get to mark their own attempt. */
  canJudge: boolean;
  onResolveDare: (passed: boolean) => void;
}

export default function PeerReviewDareModal({
  dareText,
  targetPlayer,
  challengerPlayer,
  canJudge,
  onResolveDare,
}: PeerReviewDareModalProps) {
  const [isPerforming, setIsPerforming] = useState(false);
  const category = dareCategory(dareText);

  const handleJudgement = (passed: boolean) => {
    if (passed) {
      audioSFX.playChoiSuccess();
    } else {
      audioSFX.playWhaalaFailure();
    }
    onResolveDare(passed);
  };

  return (
    <Sheet
      title={canJudge ? `${targetPlayer.name} has a dare` : 'You have a dare'}
      sub={`From ${challengerPlayer.name}`}
      lead={<Face avatar={targetPlayer.avatar} size={52} talking={isPerforming} />}
      look={LOOKS.truth_or_dare}
      foot={
        /* The performer sees the verdict, not the buttons — marking your own
           dare was the obvious way to farm 100 coins a turn. */
        canJudge ? (
          <>
            <p className="pb-1 text-center text-[15px] font-bold">Did they do it?</p>
            <div className={stage.verdict}>
              <button type="button" onClick={() => handleJudgement(false)} className={titleFont.className} style={{ background: '#ff7a6e' }}>
                No
                <small className={words.className}>Not even close</small>
              </button>
              <button type="button" onClick={() => handleJudgement(true)} className={titleFont.className} style={{ background: '#2ee59d' }}>
                Yes
                <small className={words.className}>100 coins</small>
              </button>
            </div>
          </>
        ) : !isPerforming ? (
          <button
            type="button"
            onClick={() => {
              setIsPerforming(true);
              audioSFX.playNollywoodBrass();
            }}
            className={`${ui.go} ${titleFont.className}`}
          >
            <Mic className="h-5 w-5" /> I&apos;m ready
          </button>
        ) : (
          <p className="py-3 text-center text-[17px] font-extrabold">Go! The room is judging you.</p>
        )
      }
    >
      <div className={stage.dare}>
        {/* Every dare carries its own kind, so the card shows which one it is
            rather than the same mask for all eight. */}
        <span data-art>
          <GameIcon src={category ? dareArt(category.id) : socialArt('dare')} emoji={category?.icon ?? '🎭'} className="h-full w-full" eager />
        </span>
        {category && <small>{category.name}</small>}
        <b>{dareBody(dareText)}</b>
      </div>
    </Sheet>
  );
}
