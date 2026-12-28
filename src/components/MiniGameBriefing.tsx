'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Lightbulb, Mic, Trophy } from 'lucide-react';
import { BriefingId, BRIEFINGS } from '@/lib/miniGameBriefings';
import { MINIGAME_LABELS } from '@/lib/gameRules';
import Scene from './stage/Scene';
import { stage, titleFont } from './stage/Stage';
import Coin from './ui/Coin';
import Sheet from './ui/Sheet';
import { LOOKS } from './ui/looks';
import ui from './ui/ui.module.css';

/** Games and modes a player has already been briefed on, across every room they join. */
const SEEN_KEY = 'voice_party_seen_briefings_v2';
/** Set once a player opts out entirely. */
const SKIP_KEY = 'voice_party_skip_briefings';

export const BRIEFING_ICONS: Record<BriefingId, string> = {
  voice_arena: '🎙️',
  pitch_bird: '🐦',
  solfege: '🎵',
  spelling_bee: '🐝',
  truth_or_bluff: '🎭',
  story_builder: '📖',
  debate: '⚖️',
  guess_the_voice: '🕵️',
  trivia_showdown: '🧠',
  asteroid_defense: '☄️',
  ai_master: '🤖',
  truth_or_dare: '🎲',
  chess: '♟️',
  ludo: '🎯',
  whot: '🃏',
  words: '🔤',
  team_battle: '⚔️',
  board: '🎲',
  shop: '🛒',
};

export const BRIEFING_LABELS: Record<BriefingId, string> = {
  voice_arena: 'Voice Arena',
  pitch_bird: 'Pitch Bird',
  solfege: 'Karaoke',
  spelling_bee: 'Spelling Bee',
  truth_or_bluff: 'Truth or Bluff',
  story_builder: 'Story Builder',
  debate: 'Debate',
  guess_the_voice: 'Guess the Voice',
  trivia_showdown: 'Trivia Showdown',
  asteroid_defense: 'Asteroid Defense',
  ai_master: 'AI Game Master',
  truth_or_dare: 'Truth or Dare',
  chess: 'Chess',
  ludo: 'Ludo',
  whot: 'Whot',
  words: 'Words',
  team_battle: 'Team Battle',
  board: 'The Board',
  shop: 'The power-up shop',
};

function readSeen(): Set<BriefingId> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return new Set(raw ? (JSON.parse(raw) as BriefingId[]) : []);
  } catch {
    return new Set();
  }
}

/**
 * Decides whether to brief a player on the game or mode in front of them.
 *
 * Stored per browser rather than in room state: whether you have had a game
 * explained is a fact about you, not about the room, and it should hold the
 * next time you play with different people.
 */
export function useMiniGameBriefing(game: BriefingId | null | undefined, enabled: boolean) {
  const [showing, setShowing] = useState<BriefingId | null>(null);
  // Read after mount, never during render — localStorage does not exist during
  // SSR and reading it in render would desync the first paint.
  const [seen, setSeen] = useState<Set<BriefingId>>(() => new Set());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setSeen(readSeen());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || !enabled || !game) return;
    if (typeof window !== 'undefined' && localStorage.getItem(SKIP_KEY) === '1') return;
    if (seen.has(game)) return;
    setShowing(game);
  }, [ready, enabled, game, seen]);

  const dismiss = useCallback(
    (options: { skipAll?: boolean } = {}) => {
      const current = showing;
      setShowing(null);
      if (!current) return;

      setSeen((prev) => {
        const next = new Set(prev).add(current);
        try {
          localStorage.setItem(SEEN_KEY, JSON.stringify([...next]));
          if (options.skipAll) localStorage.setItem(SKIP_KEY, '1');
        } catch {
          /* private mode — the briefing simply shows again next time */
        }
        return next;
      });
    },
    [showing]
  );

  /** Lets a player pull the rules back up mid-game. */
  const open = useCallback((id: BriefingId) => setShowing(id), []);

  /**
   * True while a first-time briefing is on screen or about to be.
   *
   * Several games start by themselves the moment they mount — PitchBird takes
   * off, the trivia clock runs, karaoke plays its note — and the briefing is
   * only an overlay, so a first-timer's turn used to play out and end
   * underneath the card explaining it. The page holds the game back while this
   * is true. A briefing re-opened from the "?" button is a review of a game
   * already seen, so it never holds anything.
   */
  const skipped =
    ready && typeof window !== 'undefined' && (() => {
      try {
        return localStorage.getItem(SKIP_KEY) === '1';
      } catch {
        return false;
      }
    })();
  const holding = !!game && (!ready || (enabled && !skipped && !seen.has(game)));

  return { showing, dismiss, open, holding };
}

interface MiniGameBriefingProps {
  game: BriefingId;
  /** Shown when re-opened deliberately rather than on first encounter. */
  isReview?: boolean;
  onDismiss: (options?: { skipAll?: boolean }) => void;
  /** Leads on to the walkthrough of everything, not only this game. */
  onWholeGuide?: () => void;
}

export default function MiniGameBriefing({ game, isReview = false, onDismiss, onWholeGuide }: MiniGameBriefingProps) {
  const brief = BRIEFINGS[game];
  if (!brief) return null;

  const label = BRIEFING_LABELS[game] || (MINIGAME_LABELS as Record<string, string>)[game] || game;

  return (
    <Sheet
      title={label}
      onClose={isReview ? () => onDismiss() : undefined}
      closeLabel="Close"
      look={LOOKS[game]}
      layer={95}
      foot={
        <>
          <button type="button" onClick={() => onDismiss()} className={`${ui.go} ${titleFont.className}`}>
            {isReview ? 'Back to the game' : 'Got it, let\'s go'}
          </button>
          {/* A group on their third session does not want this every time. */}
          {!isReview && (
            <button type="button" onClick={() => onDismiss({ skipAll: true })} className={ui.link}>
              Skip these cards from now on
            </button>
          )}
          {isReview && onWholeGuide && (
            <button type="button" onClick={onWholeGuide} className={ui.link}>
              How the whole game works
            </button>
          )}
        </>
      }
    >
      <div className={stage.banner}>
        {game !== 'ai_master' && <Scene game={game} />}
        {game === 'ai_master' ? (
          // Both of him, and the sky each of them brings along.
          <span className={stage.faces}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/host/showman.webp" alt="The Showman" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/host/overlord.webp" alt="The Overlord, his dark side" />
          </span>
        ) : (
          <Coin game={game} size={72} />
        )}
      </div>
      {/* The goal gets the most weight: it is the one thing a player must
          leave with if they read nothing else. */}
      <p className={stage.goal}>{brief.goal}</p>
      <ol className={stage.steps}>
        {brief.steps.map((step, i) => (
          <li key={i}>
            <i>{i + 1}</i>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className={stage.facts}>
        <p>
          <Trophy /> <span>{brief.scoring}</span>
        </p>
        {brief.tip && (
          <p>
            <Lightbulb /> <span>{brief.tip}</span>
          </p>
        )}
        {brief.usesMic && (
          <p>
            <Mic /> <span>You need your mic. Say yes when your browser asks.</span>
          </p>
        )}
      </div>
    </Sheet>
  );
}
