'use client';

import React, { MutableRefObject, RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Dices, Map as MapIcon, MoreVertical, Package, Rocket, Star } from 'lucide-react';
import { useBoardTurn } from '@/hooks/useBoardTurn';
import { useCountdown } from '@/hooks/useCountdown';
import { audioSFX } from '@/lib/audioFeedback';
import { playBoardEvent } from '@/lib/boardSounds';
import { eventArt } from '@/lib/gameIcons';
import { BOARD_LENGTH, STARTING_LIVES, boardProgress } from '@/lib/gameRules';
import { roomStore } from '@/lib/roomStore';
import type { BoardEvent, Player, RoomState } from '@/lib/types';
import AvatarIllustration from '@/components/AvatarIllustration';
import BackgroundMusic from '@/components/BackgroundMusic';
import type { RoadmapBoardProps } from '@/components/RoadmapBoard';
import { title, words } from '../fonts';
import { useSpace } from '../useWorld';
import s from '../worlds.module.css';
import b from './board.module.css';
import BoardStill, { Face, PACE } from './BoardStill';
import ForkCards from './ForkCards';
import type { BoardNews, BoardPicture, BoardWorld } from './openBoard';
import { DEEP, colorsOf, isNews, openingOf, outcomeOf, spread, storyOf, titleOf, toPicture } from './picture';
import { SAYS, forkFacts, kindOf } from './road';

/** What the scene has to say. It is opened before there is anybody to say it to, so this is looked up each time. */
export interface Hears {
  news: (news: BoardNews) => void;
  tap: (what: { space?: number; player?: string }) => void;
}

interface GalaxyBoardProps extends RoadmapBoardProps {
  host: RefObject<HTMLDivElement>;
  world: BoardWorld | null;
  hears: MutableRefObject<Hears>;
  /** There is no 3D here, only the picture. This asks for it after all. */
  on3D?: () => void;
  /** It was tried, and this browser could not do it. */
  broken?: boolean;
}

const ink = (color: string) => ({ '--ink': color }) as React.CSSProperties;

/** Whose turn comes when, for somebody who is waiting. */
const waitingLine = (room: RoomState, me: Player | undefined): string => {
  const order = room.rollOrder ?? [], now = room.rollIndex ?? 0, mine = me ? order.indexOf(me.id) : -1;
  if (mine < 0 || mine === now) return '';
  if (mine < now) return 'You have had your roll this round.';
  if (me!.skipNextTurn) return 'You are frozen, and miss your roll.';
  return mine === now + 1 ? 'You are next.' : `You roll after ${room.players.find((p) => p.id === order[mine - 1])?.name ?? 'them'}.`;
};

/**
 * The main board, out among the galaxies.
 *
 * The room knows where a roll ends the moment it is thrown. The scene plays it
 * from the dice to the landing, and nothing here may run ahead of that: not the
 * words, not the faces along the top, not the button for the next turn. Until
 * the scene has arrived there is nothing to wait for, so everything is said at
 * once and the board can be played from the first moment.
 */
export default function GalaxyBoard({ room, activePlayer, meId = '', canPlay, onNextTurn, immersive = false, onOpenActions, notice, cornerControls, holding = null, onShown, host, world, hears, on3D, broken = false }: GalaxyBoardProps) {
  const hud = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const turn = useBoardTurn(room, activePlayer, canPlay && room.phase === 'roadmap_turn');
  const [view, setView] = useState<BoardPicture['view']>('turn');
  const picture = useMemo(() => toPicture(room, activePlayer.id, meId, view, turn.throwing), [room, activePlayer.id, meId, view, turn.throwing]);
  const colors = useMemo(() => colorsOf(room.players), [room.players]);
  const me = room.players.find((p) => p.id === meId), mine = activePlayer.id === meId;

  // ---- What has been seen, which can be a little behind what has happened ----
  const [seen, setSeen] = useState(picture);
  const [replaying, setReplaying] = useState(false);
  const [landed, setLanded] = useState<RoomState['lastMove']>(null);
  const [told, setTold] = useState<BoardEvent | null>(null);
  const playing = !!world && isNews(seen, picture);
  const first = useRef(picture), given = useRef<BoardPicture | null>(null), latest = useRef(room), events = useRef(new Map<string, BoardEvent>());
  const steps = useRef(0), threw = useRef(false), heard = useRef(new Set<string>());
  latest.current = room;
  if (room.boardEvent) events.current.set(room.boardEvent.id, room.boardEvent);

  /** Once, however often the same event comes by. */
  const sound = (event: BoardEvent) => {
    if (heard.current.has(event.id)) return;
    heard.current.add(event.id);
    playBoardEvent(event.kind);
  };

  const [asked, setAsked] = useState<{ space?: number; player?: string } | null>(null);
  hears.current = {
    news: (news) => {
      if (news.kind === 'busy') {
        setLanded(null);
        setTold(null);
      } else if (news.kind === 'landed') {
        steps.current = 0;
        threw.current = false;
        setLanded(latest.current.lastMove ?? null);
        setTold(null);
        audioSFX.playPop();
        navigator.vibrate?.(14);
      } else if (news.kind === 'step') audioSFX.playStep(steps.current++);
      else if (news.kind === 'boom') {
        audioSFX.playCrashBoom();
        navigator.vibrate?.(60);
      } else if (news.kind === 'event') {
        const event = events.current.get(news.id);
        if (!event) return;
        setTold(event);
        sound(event);
      } else {
        steps.current = 0;
        setReplaying(false);
        if (given.current) setSeen(given.current);
      }
    },
    tap: (what) => {
      audioSFX.playTap();
      setAsked((was) => (was && was.space === what.space && was.player === what.player ? null : what));
      if (what.player) setView(what.player);
    },
  };

  const key = JSON.stringify(picture);
  // Before the screen is painted, or "Next turn" would flash up between the answer and the dice.
  useLayoutEffect(() => {
    if (!world) {
      // Not there yet, or gone in the middle of something: then nobody is going to say that it is over.
      given.current = null;
      return setReplaying(false);
    }
    const before = given.current;
    given.current = picture;
    if (before) {
      if (picture.move && picture.move.at !== before.move?.at && !threw.current) audioSFX.playDiceRoll();
      return world.show(picture);
    }
    const start = openingOf(first.current, picture, room.boardEvent, Date.now());
    if (start) {
      world.show(start);
      setReplaying(true);
    }
    world.show(picture);
    // All of it has already been said in words.
    setSeen(picture);
    world.run(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, key]);
  // The picture keeps clear of the words just as the scene does.
  const [clear, setClear] = useState({ top: 0, height: 0 });
  const still = useMemo(() => ({ setSpace: (top: number, floor: number) => setClear((was) => (was.top === top && was.height === floor - top ? was : { top, height: floor - top })) }), []);
  useSpace(world ?? still, host, hud, panel);

  // Something is happening, or it is somebody else's turn: back to where the game is. Unless the whole road is on show.
  const moveAt = room.lastMove?.at, eventId = room.boardEvent?.id;
  useEffect(() => {
    setView((v) => (v === 'all' ? v : 'turn'));
    setAsked(null);
  }, [turn.turnKey, moveAt, eventId]);
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => setAsked(null), 6000);
    return () => clearTimeout(timer);
  }, [asked]);

  // Before there is a scene to play it in, an event is only words and a sound.
  useEffect(() => {
    const event = latest.current.boardEvent;
    if (!world && event && event.id !== first.current.event?.id) sound(event);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, eventId]);

  // The room is waiting for this. A moment to read what happened, and then on.
  const over = !!holding && !playing && !replaying;
  useEffect(() => {
    if (!over || !onShown) return;
    // On the picture nobody says when a face has arrived, so allow for the longest walk.
    const timer = setTimeout(onShown, world ? 1100 : Math.max(2600, 1000 + PACE * Math.min(18, latest.current.lastMove?.total ?? 0)));
    return () => clearTimeout(timer);
  }, [over, onShown, world]);

  // ---- What there is to do ----
  const [picked, setPicked] = useState<{ at: string; node: number } | null>(null);
  const [refused, setRefused] = useState<{ at: string; why: string } | null>(null);
  const fork = `${turn.turnKey}:${activePlayer.boardPosition}`;
  const choose = async (node: number) => {
    if (picked?.at === fork) return;
    setPicked({ at: fork, node });
    setRefused(null);
    audioSFX.playPowerUpZap();
    const answer = await roomStore.send(room.roomId, { action: 'choose_branch', nodeId: node });
    if (!answer?.error) return;
    setPicked(null);
    setRefused({ at: fork, why: answer.error });
  };
  const roll = () => {
    threw.current = true;
    audioSFX.playDiceRoll();
    void turn.roll();
  };

  const atFork = room.phase === 'branch_choice' && !playing, waiting = !playing && !turn.throwing && (atFork || !turn.rolled);
  const secondsLeft = useCountdown(waiting ? room.rollDeadline : null, 30_000);
  const at = (p: Player) => (playing ? seen : picture).pieces.find((x) => x.friend.id === p.id)?.at ?? p.boardPosition;
  const toGo = (p: Player) => BOARD_LENGTH - boardProgress(at(p));
  const move = playing ? landed : turn.rolled && room.lastMove?.playerId === activePlayer.id ? room.lastMove : null;
  /** The board only stands behind what is happening: a dare, or whatever is about to open. */
  const behind = !!holding || room.phase === 'peer_dare';
  const event = playing ? told : (turn.rolled || behind) && !atFork ? room.boardEvent ?? null : null;
  const after = event && !playing && !behind ? outcomeOf(room, event, meId) : null;
  const here = kindOf(at(activePlayer));
  /** Whose turn is on show. The room may already be one further than what is still being played. */
  const shown = (playing && room.players.find((p) => p.id === seen.turn)) || activePlayer, left = toGo(shown);
  const items = mine ? me?.inventory?.length ?? 0 : 0;

  const sum = move && (
    <>
      <h2 className={title.className}>
        {move.total} {move.total === 1 ? 'step' : 'steps'}
      </h2>
      {(move.heat > 0 || move.slipstream > 0) && (
        <ul className={b.sum}>
          <li>{move.base} on the dice</li>
          {move.heat > 0 && <li data-kind="heat">+{move.heat} hot streak</li>}
          {move.slipstream > 0 && <li data-kind="wind">+{move.slipstream} catching up</li>}
        </ul>
      )}
    </>
  );
  const story = event && (
    <div className={b.event} key={event.id}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={eventArt(event.kind)} alt="" />
      <div>
        <h2 className={title.className}>{after?.title ?? titleOf(event)}</h2>
        <p>
          {after?.story ?? storyOf(event, meId)}
          {holding === 'debate' && event.kind !== 'duel' && ' Now for a sudden debate!'}
        </p>
      </div>
    </div>
  );

  const about = asked?.player ? room.players.find((p) => p.id === asked.player) : undefined;
  const places = spread(room.players.map((p) => (100 * boardProgress(at(p))) / BOARD_LENGTH), 7.5);

  return (
    <section className={`${s.world} ${immersive ? s.fill : ''} ${b.board} ${words.className}`} style={{ '--deep': DEEP[room.theme ?? 'space'] ?? DEEP.space } as React.CSSProperties} aria-label="The board">
      <div ref={host} className={s.stage} aria-hidden>
        <div className={b.sky} data-gone={!!world}>
          <div style={clear}>{clear.height > 0 && <BoardStill players={room.players} turn={activePlayer.id} meId={meId} />}</div>
        </div>
      </div>
      <BackgroundMusic screen="board" />

      <div ref={hud} className={b.top}>
        {immersive && cornerControls && <div className={b.call}>{cornerControls}</div>}
        <div className={b.card}>
          <span className={b.face} style={ink(colors[shown.id])}>
            <AvatarIllustration avatar={shown.avatar} size="sm" />
          </span>
          <div className={b.about}>
            <p>
              <b className={title.className}>{shown.id === meId ? 'Your turn' : `${shown.name}’s turn`}</b>
              <span>{left > 0 ? `${left} to go` : 'Home!'}</span>
            </p>
            <ol className={b.race} aria-label="How far everybody is">
              {room.players.map((p, i) => (
                <li key={p.id} style={{ left: `${places[i]}%`, zIndex: p === shown ? 3 : p.id === meId ? 2 : 1 }}>
                  <button type="button" style={ink(colors[p.id])} data-turn={p === shown} data-away={p.connected === false} onClick={() => hears.current.tap({ player: p.id })} aria-label={`${p.id === meId ? 'You' : p.name}, ${toGo(p)} to go. Go and look`}>
                    <Face player={p} />
                  </button>
                </li>
              ))}
              <li className={b.goal} aria-hidden>
                <Star fill="currentColor" />
              </li>
            </ol>
          </div>
        </div>
        <div className={b.tools}>
          {secondsLeft !== null && (
            <span className={s.timer} data-hurry={secondsLeft <= 10} aria-label={`${secondsLeft} seconds left`}>
              {secondsLeft}s
            </span>
          )}
          {world && (
            <button type="button" onClick={() => setView(view === 'turn' ? 'all' : 'turn')} aria-label={view === 'turn' ? 'See the whole road' : 'Back to whose turn it is'}>
              {view === 'turn' ? <MapIcon /> : <Rocket />}
            </button>
          )}
          {on3D && (
            <button type="button" className={title.className} onClick={on3D} aria-label="Show the board in 3D">
              3D
            </button>
          )}
          {onOpenActions && (
            <button type="button" className={b.menu} onClick={onOpenActions} aria-label="Open menu">
              <MoreVertical />
              {items > 0 && <i />}
            </button>
          )}
        </div>
        {(notice || (on3D && broken)) && (
          <div className={b.note}>
            {notice}
            {on3D && broken && <p>This browser could not start the 3D board. Turning on graphics acceleration in its settings, or another browser, usually helps.</p>}
          </div>
        )}
      </div>

      <div className={`${s.gap} ${b.gap}`}>
        {asked && (
          <div className={b.asked} role="status">
            {about ? (
              <>
                <b>{about.id === meId ? 'You' : about.name}</b>
                <span>
                  {toGo(about)} to go, {about.lives ?? STARTING_LIVES} {(about.lives ?? STARTING_LIVES) === 1 ? 'life' : 'lives'} left
                  {about.hasShield && ', shield on'}
                  {about.skipNextTurn && ', misses the next roll'}
                </span>
              </>
            ) : (
              <>
                <b>{SAYS[kindOf(asked.space ?? 0)].name}</b>
                <span>{SAYS[kindOf(asked.space ?? 0)].does}</span>
              </>
            )}
          </div>
        )}
      </div>

      <div ref={panel} className={`${s.panel} ${b.panel}`} aria-live="polite">
        {playing || behind ? (
          story ||
          sum ||
          (playing &&
            (picture.move?.at !== seen.move?.at ? (
              <h2 className={title.className}>Rolling…</h2>
            ) : seen.fork ? (
              // Past a fork there are no dice, only the rest of the way.
              <h2 className={title.className}>
                {seen.fork.left} more {seen.fork.left === 1 ? 'step' : 'steps'}
              </h2>
            ) : null))
        ) : atFork ? (
          canPlay ? (
            <>
              <h2 className={title.className}>Which way?</h2>
              {refused?.at === fork && <p className={s.warn}>{refused.why}</p>}
              <ForkCards at={activePlayer.boardPosition} onChoose={choose} busy={picked?.at === fork} />
            </>
          ) : (
            <>
              <h2 className={title.className}>{activePlayer.name} picks a way</h2>
              <ul className={b.either}>
                {forkFacts(activePlayer.boardPosition).map((way) => (
                  <li key={way.node} style={ink(way.ink)}>
                    {way.through}
                  </li>
                ))}
              </ul>
            </>
          )
        ) : !turn.rolled ? (
          canPlay ? (
            <>
              {turn.error ? (
                <p className={s.warn}>{turn.error}</p>
              ) : (
                (turn.bonus.heat > 0 || turn.bonus.slipstream > 0) && (
                  <ul className={b.sum}>
                    {turn.bonus.heat > 0 && <li data-kind="heat">+{turn.bonus.heat} for your hot streak</li>}
                    {turn.bonus.slipstream > 0 && <li data-kind="wind">+{turn.bonus.slipstream} to catch up</li>}
                  </ul>
                )
              )}
              <button type="button" className={`${s.go} ${b.go} ${title.className}`} onClick={roll} disabled={turn.throwing}>
                <Dices /> {turn.throwing ? 'Rolling…' : 'Roll the dice'}
              </button>
              {items > 0 && onOpenActions && (
                <button type="button" className={b.more} onClick={onOpenActions} disabled={turn.throwing}>
                  <Package /> Use an item first ({items})
                </button>
              )}
            </>
          ) : (
            <>
              <h2 className={title.className}>Waiting for {activePlayer.name}</h2>
              <p>{waitingLine(room, me) || 'The dice are in their hands.'}</p>
            </>
          )
        ) : (
          <>
            {story ||
              (here === 'step' ? (
                sum
              ) : (
                <>
                  <h2 className={title.className}>{SAYS[here].name}</h2>
                  <p>{SAYS[here].does}</p>
                </>
              ))}
            {canPlay ? (
              <button type="button" className={`${s.go} ${b.go} ${title.className}`} onClick={onNextTurn}>
                Next turn <ArrowRight />
              </button>
            ) : (
              <p className={s.quiet}>{activePlayer.name} passes the dice on.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
