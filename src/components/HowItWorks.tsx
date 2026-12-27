'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, PanInfo } from 'framer-motion';
import { ChevronLeft } from 'lucide-react';
import Coin from './ui/Coin';
import Sheet from './ui/Sheet';
import { Paint, LOOKS } from './ui/looks';
import ui from './ui/ui.module.css';
import s from './home/popups.module.css';
import { title } from './worlds/fonts';

/** Set once a player has been through the walkthrough (or skipped it) in this browser. */
const SEEN_KEY = 'voice_party_how_it_works_seen_v1';

type Card = { title: string; body: string; points: string[]; look: Paint; scene: React.ReactNode };

/**
 * The whole game in five cards.
 *
 * Playtest: people on the call did not know how to join the voice call, who
 * starts the game, or what to press. The rules were only ever explained one
 * mini-game at a time, after it had already started. This is the overview a
 * first-timer needs before any of that. Each card shows the button it is
 * talking about, looking just as it will in the room.
 */
const CARDS: Card[] = [
  {
    title: 'It is a voice party game',
    body: 'You play by talking. On your turn you get a quick challenge, and your phone’s mic is the judge.',
    points: ['Say a tricky word fast', 'Answer trivia out loud', 'Hum to fly a bird, shout to blast asteroids'],
    look: LOOKS.team_battle,
    scene: <Poster art="team" />,
  },
  {
    title: 'First, get on the call',
    body: 'Inside a room, tap the green button so everyone can hear each other.',
    points: ['Allow the microphone when your browser asks', 'Tap Check my mic and say hello: the bar should jump'],
    look: LOOKS.ludo,
    scene: <Pressed tone="call" label="Join the call" />,
  },
  {
    title: 'The host starts the game',
    body: 'Whoever made the room is the host. They send the invite, turn to a game and press Play.',
    points: ['Everyone else can look around while they wait', 'Your screen changes by itself when it starts'],
    look: LOOKS.board,
    scene: <Pressed label="Play" art="board" />,
  },
  {
    title: 'How a round goes',
    body: 'In the Board Game every round has three parts:',
    points: [
      'Everyone plays a mini-game, one at a time',
      'Everyone spends their coins in the shop, then taps Done',
      'Everyone rolls: the better you did, the further you move. First to the finish wins',
    ],
    look: LOOKS.shop,
    scene: (
      <div className={s.steps}>
        <Coin game="voice_arena" size={74} />
        <Coin game="shop" size={74} />
        <Coin game="ludo" size={74} />
      </div>
    ),
  },
  {
    title: 'Not your turn?',
    body: 'Watch and listen on the call. Before each new mini-game you get a short card with the rules.',
    points: ['Joined late? You watch until the next round, then you are in', 'Lost? Tap the ? button any time to see the rules again'],
    look: LOOKS.guess_the_voice,
    scene: <span className={`${s.ask} ${title.className}`}>?</span>,
  },
];

function Poster({ art }: { art: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- already the right size
  return <img src={`/posters/${art}.webp`} alt="" className={s.poster} draggable={false} />;
}

/** The real button, over the game it belongs to. Only a picture of it here. */
function Pressed({ label, tone, art }: { label: string; tone?: 'call'; art?: string }) {
  return (
    <>
      {art ? <Poster art={art} /> : <i className={s.rings} />}
      <span className={`${ui.go} ${s.shown} ${title.className}`} data-tone={tone}>
        {label}
      </span>
    </>
  );
}

/**
 * Opens the walkthrough on a player's first visit, and on demand after that.
 *
 * `autoOpen` lets the caller hold it back until the moment is right — not over
 * a join form, not on top of a mini-game in progress.
 */
export function useHowItWorks(autoOpen: boolean) {
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (checked || !autoOpen) return;
    setChecked(true);
    try {
      if (localStorage.getItem(SEEN_KEY) !== '1') setOpen(true);
    } catch {
      /* storage blocked: never auto-open rather than open every visit */
    }
  }, [autoOpen, checked]);

  const close = useCallback(() => {
    setOpen(false);
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* private mode: it may show again next visit */
    }
  }, []);

  const show = useCallback(() => setOpen(true), []);

  /**
   * False only in the moment between being allowed to open and having checked
   * whether to. Anything else that pops up on arrival (the mini-game rules
   * card) waits for this, or both open at once on a first visit.
   */
  const settled = !autoOpen || checked;

  return { open, show, close, settled };
}

export default function HowItWorks({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  const go = (next: number) => {
    if (next < 0 || next >= CARDS.length) return;
    setDirection(next > index ? 1 : -1);
    setIndex(next);
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -60) go(index + 1);
    else if (info.offset.x > 60) go(index - 1);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(index + 1);
      if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;
  const card = CARDS[index];
  const last = index === CARDS.length - 1;

  return (
    <Sheet
      title={card.title}
      onClose={onClose}
      closeLabel="Skip"
      look={card.look}
      layer={96}
      foot={
        <div className={s.steer}>
          <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous card" className={ui.round}>
            <ChevronLeft className="h-6 w-6" strokeWidth={3} />
          </button>
          <button type="button" onClick={() => (last ? onClose() : go(index + 1))} className={`${ui.go} ${title.className}`}>
            {last ? 'Let’s play' : 'Next'}
          </button>
          <p aria-label={`Card ${index + 1} of ${CARDS.length}`}>
            {index + 1}/{CARDS.length}
          </p>
        </div>
      }
    >
      <AnimatePresence mode="wait" custom={direction} initial={false}>
        <motion.div
          key={index}
          initial={{ opacity: 0, x: direction * 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: direction * -40 }}
          transition={{ duration: 0.18 }}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.4}
          onDragEnd={onDragEnd}
          className={s.card}
        >
          <div className={s.scene} aria-hidden="true">
            {card.scene}
          </div>
          <p>{card.body}</p>
          <ol data-numbered={index === 3}>
            {card.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ol>
        </motion.div>
      </AnimatePresence>
    </Sheet>
  );
}
