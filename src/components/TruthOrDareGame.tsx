'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { Player, RoomState } from '@/lib/types';
import { TRUTH_OR_DARE_CATEGORIES } from '@/lib/truthOrDareContent';
import { useCountdown } from '@/hooks/useCountdown';
import { audioSFX } from '@/lib/audioFeedback';
import { roomStore } from '@/lib/roomStore';
import AvatarIllustration from './AvatarIllustration';
import TruthOrDareCardFlip from './TruthOrDareCardFlip';
import TruthOrDareWheel from './TruthOrDareWheel';
import { title, words } from './worlds/fonts';
import { toFriends } from './worlds/friends';
import type { FireIce, Scene } from './worlds/tod/openFireIce';
import { useSpace, useWorld } from './worlds/useWorld';
import s from './worlds/worlds.module.css';

interface TruthOrDareGameProps {
  room: RoomState;
  myPlayer: Player;
  roomId: string;
  /** Fills the room's screen, rather than sitting in a page. */
  fill?: boolean;
}

/** How long the name stays secret while the wheel turns or the card flips. The 3D ones take this long to stop. */
const LANDING = { wheel: 3600, card: 1300 };

/**
 * Truth or Dare, in a world that is half ice and half fire.
 *
 * The room knows who was picked the moment somebody spins, long before the
 * wheel stops. Nothing here may say who until it has: not the words, not the
 * buttons. Only a screen that saw the round begin waits, though. Someone who
 * reloads halfway through is told at once.
 */
export default function TruthOrDareGame({ room, myPlayer, roomId, fill = false }: TruthOrDareGameProps) {
  const state = room.truthOrDareState ?? null;
  const caller = room.players.find((p) => p.id === state?.callerId) ?? null;
  const target = room.players.find((p) => p.id === state?.targetId) ?? null;
  const amCaller = !!state && myPlayer.id === state.callerId, amTarget = !!state && myPlayer.id === state.targetId;
  const secondsLeft = useCountdown(state?.deadline, 20_000);

  const round = state?.round ?? 0, phase = state?.phase, mode = state?.selectionMode === 'card' ? 'card' : 'wheel';
  const sawStart = useRef(0);
  const [landed, setLanded] = useState(0);
  if (phase === 'selecting') sawStart.current = round;
  const turning = phase === 'choosing' && sawStart.current === round && landed !== round;
  useEffect(() => {
    if (!turning) return;
    const timer = setTimeout(() => {
      setLanded(round);
      audioSFX.playGatePassed();
    }, LANDING[mode]);
    return () => clearTimeout(timer);
  }, [turning, round, mode]);

  const [busy, setBusy] = useState(false);
  // One tap, one answer: a second press would be refused by the room anyway.
  const act = async (sound: () => void, send: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    sound();
    try {
      await send();
    } finally {
      setBusy(false);
    }
  };
  const spin = () => act(() => audioSFX.playDiceRoll(), () => roomStore.truthOrDareSelect(roomId));
  const choose = (choice: 'truth' | 'dare') => act(() => (choice === 'dare' ? audioSFX.playPowerUpZap() : audioSFX.playPop()), () => roomStore.truthOrDareChoose(roomId, choice));
  const resolve = (completed: boolean) => act(() => (completed ? audioSFX.playChoiSuccess() : audioSFX.playWhaalaFailure()), () => roomStore.truthOrDareResolve(roomId, completed));
  const nextRound = () => act(() => audioSFX.playNollywoodBrass(), () => roomStore.truthOrDareNextRound(roomId));

  // ---- The world behind it ----
  const host = useRef<HTMLDivElement>(null), hud = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const tap = useRef(() => {});
  tap.current = () => amCaller && phase === 'selecting' && spin();
  const { world } = useWorld<FireIce>(host, async () => {
    const { openFireIce } = await import('./worlds/tod/openFireIce');
    return (at, options, signal) => openFireIce(at, { ...options, onTap: () => tap.current(), onClick: () => audioSFX.playTap() }, signal);
  });
  const side = phase === 'prompt' || phase === 'resolved' ? state?.choice ?? null : null;
  const scene: Scene | null = state && {
    friends: toFriends(room.players, myPlayer.id),
    mode,
    beat: phase === 'selecting' ? 'waiting' : turning ? 'turning' : phase === 'choosing' ? 'choosing' : phase === 'prompt' ? 'prompt' : state.completed ? 'done' : 'forfeit',
    callerId: state.callerId,
    targetId: turning || phase !== 'selecting' ? state.targetId : '',
    choice: side,
    luck: ((state.selectedAt ?? 0) % 97) / 97,
  };
  const picture = JSON.stringify(scene);
  useEffect(() => {
    if (!world || picture === 'null') return;
    world.show(JSON.parse(picture));
    world.run(true);
  }, [world, picture]);
  useSpace(world, host, hud, panel);

  const who = target?.name ?? 'Somebody', category = TRUTH_OR_DARE_CATEGORIES.find((c) => c.id === state?.category);
  const forfeits = Object.entries(state?.forfeits ?? {}).filter(([, count]) => count > 0).map(([id, count]) => `${room.players.find((p) => p.id === id)?.name ?? 'Somebody'} ${count}`);
  const look = { '--deep': side === 'truth' ? '#08214f' : side === 'dare' ? '#43081c' : '#2c0a3a', '--glow': side === 'truth' ? '#a5e6ff' : side === 'dare' ? '#ffc26b' : '#ffb3d9', '--veil': '#0a041ab0' } as React.CSSProperties;

  return (
    <section className={`${s.world} ${fill ? s.fill : ''} ${words.className}`} style={look} aria-label="Truth or Dare">
      <div ref={host} className={s.stage} aria-hidden>
        {!world && state && (
          <div className={s.plain} data-side={side ?? undefined}>
            {phase !== 'selecting' && !turning ? (
              target && <AvatarIllustration avatar={target.avatar} size="xl" isSpeaking={phase === 'prompt'} />
            ) : mode === 'wheel' ? (
              <TruthOrDareWheel players={room.players} callerId={state.callerId} targetId={turning ? state.targetId : null} spinKey={state.selectedAt ?? 0} />
            ) : (
              <TruthOrDareCardFlip caller={caller} flipped={turning} flipKey={state.selectedAt ?? 0} />
            )}
          </div>
        )}
      </div>
      <div ref={hud} className={s.hud}>
        <div>
          <b className={`${s.big} ${title.className}`}>Round {round || 1}</b>
          {forfeits.length > 0 && <small>Forfeits: {forfeits.join(', ')}</small>}
        </div>
        {secondsLeft !== null && !turning && (
          <span className={s.timer} data-hurry={secondsLeft <= 8}>
            {secondsLeft}s
          </span>
        )}
      </div>
      <div className={s.gap} />

      <div ref={panel} className={s.panel} aria-live="polite">
        {!state && <h2 className={title.className}>Getting the first round ready…</h2>}

        {phase === 'selecting' &&
          (amCaller ? (
            <>
              <h2 className={title.className}>{mode === 'wheel' ? 'Your spin' : 'Your card'}</h2>
              <p>{mode === 'wheel' ? 'Put somebody on the spot.' : 'Flip it, then face it yourself.'}</p>
              <button className={`${s.go} ${title.className}`} onClick={spin} disabled={busy}>
                {mode === 'wheel' ? 'Spin the wheel' : 'Flip your card'}
              </button>
            </>
          ) : (
            <>
              <h2 className={title.className}>{caller?.name ?? 'Somebody'} {mode === 'wheel' ? 'has the wheel' : 'has the card'}</h2>
              <p>{mode === 'wheel' ? 'It could stop on you.' : 'Truth or dare is waiting on the other side.'}</p>
            </>
          ))}

        {turning && <h2 className={title.className}>{mode === 'wheel' ? 'Who will it be?' : 'Here it comes…'}</h2>}

        {phase === 'choosing' &&
          !turning &&
          (amTarget ? (
            <>
              <h2 className={title.className}>It’s you. Pick one</h2>
              <div className={s.sides}>
                <button className={`${s.ice} ${title.className}`} onClick={() => choose('truth')} disabled={busy}>
                  Truth <span className={words.className}>Say it out loud</span>
                </button>
                <button className={`${s.fire} ${title.className}`} onClick={() => choose('dare')} disabled={busy}>
                  Dare <span className={words.className}>Do it right now</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className={title.className}>It’s {who}!</h2>
              <p>Truth or dare? They are making up their mind.</p>
            </>
          ))}

        {phase === 'prompt' && (
          <>
            <div className={s.kind}>
              <b>{side === 'dare' ? 'Dare' : 'Truth'} for {amTarget ? 'you' : who}</b>
              {category && <span>{category.label}</span>}
              {/* Says that it is one of the room's own ideas, and nothing about whose. */}
              {state.promptOrigin === 'player' && <span>From somebody in this room</span>}
              {state.spicy && <span>Spicy</span>}
            </div>
            <h2 className={`${s.ask} ${title.className}`} data-long={(state.promptText?.length ?? 0) > 110}>{state.promptText}</h2>
            {amTarget || myPlayer.isHost ? (
              <div className={s.sides}>
                <button className={`${s.yes} ${title.className}`} onClick={() => resolve(true)} disabled={busy}>
                  {amTarget ? 'I did it' : 'They did it'}
                </button>
                <button className={`${s.no} ${title.className}`} onClick={() => resolve(false)} disabled={busy}>
                  Forfeit
                </button>
              </div>
            ) : (
              <p>{who} is on the spot. Listen well.</p>
            )}
          </>
        )}

        {phase === 'resolved' && (
          <>
            <h2 className={title.className}>{amTarget ? (state.completed ? 'You did it!' : 'You took the forfeit') : `${who} ${state.completed ? 'did it!' : 'took the forfeit'}`}</h2>
            <p>{state.completed ? 'Give them a big cheer.' : 'The room decides what that costs.'}</p>
            {myPlayer.isHost ? (
              <button className={`${s.go} ${title.className}`} onClick={nextRound} disabled={busy}>
                Next round
              </button>
            ) : (
              <p className={s.quiet}>The host starts the next round.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
