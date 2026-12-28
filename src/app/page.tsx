'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Mic } from 'lucide-react';
import { roomStore } from '@/lib/roomStore';
import { audioSFX } from '@/lib/audioFeedback';
import { AVATARS } from '@/lib/gameContent';
import PublicRoomBrowser from '@/components/PublicRoomBrowser';
import PublicRoomGate, { hasAcknowledged } from '@/components/PublicRoomGate';
import BlankNamePrompt from '@/components/BlankNamePrompt';
import { MAX_PLAYER_NAME } from '@/lib/playerNames';
import HowItWorks, { useHowItWorks } from '@/components/HowItWorks';
import ArcadeStage from '@/components/lobby/ArcadeStage';
import { GAMES, onRing } from '@/components/lobby/games';
import GameWall from '@/components/home/GameWall';
import { useSpace } from '@/components/home/useSpace';
import { dress } from '@/components/ui/looks';
import { title, words } from '@/components/worlds/fonts';
import ui from '@/components/ui/ui.module.css';
import s from '@/components/home/home.module.css';

/** How long each game stays in front while nobody has touched anything. */
const TURN_MS = 6_500;

/**
 * The front door.
 *
 * It is the lobby's own arcade, so walking into a room feels like stepping
 * closer rather than changing pages. Whoever is typing a name is already
 * floating in it, under that name.
 */
export default function HomePage() {
  const router = useRouter();
  // Opens by itself the first time this browser visits; the button reopens it.
  const guide = useHowItWorks(true);
  const [hostName, setHostName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The public room waiting on the safety acknowledgement, if one is pending.
  const [pendingPublicRoom, setPendingPublicRoom] = useState<string | null>(null);

  /** What they were doing when we noticed there was no name, to carry on with. */
  const [needsName, setNeedsName] = useState<((name: string) => void) | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  // On a slow phone people type before the page is awake. What they typed is
  // in the box but React never heard about it, so it told them it was blank.
  useEffect(() => {
    if (nameInput.current?.value) setHostName(nameInput.current.value);
    if (codeInput.current?.value) setJoinCode(codeInput.current.value);
  }, []);

  /** Nobody gets into a room nameless: runs `next` once there is a name. */
  const withName = (next: (name: string) => void) => {
    const name = hostName.trim();
    if (name) next(name);
    else setNeedsName(() => next);
  };

  // Both flows wait for the server before navigating, so the game page never
  // opens onto a room that was never actually created.
  const createRoom = async (name: string) => {
    setBusy(true);
    setError(null);
    const newCode = roomStore.generateRoomCode();
    const room = await roomStore.createRoom(newCode, name, 'board_game');
    setBusy(false);

    if (!room) {
      setError('Could not reach the game server. Check your connection and try again.');
      return;
    }
    audioSFX.playChoiSuccess();
    router.push(`/game/${newCode}`);
  };

  /** Shared by the code form and the public browser once any gate has passed. */
  const joinRoomById = async (code: string, name: string) => {
    setBusy(true);
    setError(null);
    const result = await roomStore.joinRoom(code, name);
    setBusy(false);

    if (result.error) {
      setError(result.error);
      return;
    }
    audioSFX.playStreetVendorBell();
    router.push(`/game/${code}`);
  };

  /**
   * Tapping a public room.
   *
   * The acknowledgement is asked once per browser and only here — a room a
   * friend sent you a link to does not need a warning about who is in it.
   */
  const handleJoinPublicRoom = (roomId: string) =>
    withName((name) => {
      if (hasAcknowledged()) void joinRoomById(roomId, name);
      else setPendingPublicRoom(roomId);
    });

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = joinCode.trim().toUpperCase();
    if (!cleanCode) return;
    withName((name) => void joinRoomById(cleanCode, name));
  };

  // ── The arcade ────────────────────────────────────────────────────────────

  const [here, setHere] = useState(0);
  /** Turns by itself until somebody turns it, or starts typing. */
  const [touched, setTouched] = useState(false);
  const [inView, setInView] = useState(true);
  const popup = guide.open || !!needsName || !!pendingPublicRoom;
  const game = GAMES[here];

  const turnTo = useCallback((pad: number) => {
    setTouched(true);
    setHere(onRing(pad));
    audioSFX.playTap();
  }, []);

  useEffect(() => {
    if (touched || popup || !inView || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => !document.hidden && setHere((pad) => onRing(pad + 1)), TURN_MS);
    return () => clearInterval(timer);
  }, [touched, popup, inView]);

  const { front, header, info, space } = useSpace();
  // It rests once it is scrolled away.
  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.12 });
    seen.observe(front.current!);
    return () => seen.disconnect();
  }, [front]);

  // The visitor, and four of the characters they could be. Waits for a pause in
  // the typing, because the 3D paints every new name onto a coin.
  const [tag, setTag] = useState('');
  useEffect(() => {
    const wait = setTimeout(() => setTag(hostName.trim()), 250);
    return () => clearTimeout(wait);
  }, [hostName]);
  const cast = [0, 1, 2, 3].map((i) => AVATARS[(here * 4 + i) % AVATARS.length]);
  const crew = [
    ...cast.slice(0, 2).map((a) => ({ id: a.id, name: a.name, color: a.color, face: a.faceUrl, team: null, away: false })),
    { id: 'visitor', name: tag || 'You', color: '#ffffff', team: null, away: false },
    ...cast.slice(2).map((a) => ({ id: a.id, name: a.name, color: a.color, face: a.faceUrl, team: null, away: false })),
  ];

  return (
    <main className={`${s.home} ${ui.kit} ${words.className}`} style={dress(game)}>
      <section ref={front} className={s.front}>
        <ArcadeStage
          here={here}
          onTurn={turnTo}
          friends={crew}
          talking={tag ? ['visitor'] : []}
          top={space.top}
          floor={space.floor}
          dive={busy ? 1 : 0}
          covered={(popup || !inView) && !busy}
          font={title.style.fontFamily}
        />
        <div className={s.edge} />
        <div className={s.shade} />

        <header ref={header} className={s.top}>
          <span className={`${s.brand} ${title.className}`}>
            <i>
              <Mic className="h-[18px] w-[18px]" strokeWidth={2.8} />
            </i>
            Voice Party
          </span>
          <button type="button" onClick={guide.show} className={s.help}>
            How it works
          </button>
        </header>

        <div className={s.view} />

        <div ref={info} className={s.info}>
          <h1 className={title.className}>Your voice is the controller</h1>
          <p className={s.lead}>Shout, sing and talk your way to the win. For 2 to 6 friends, with nothing to install.</p>

          <div className={s.enter} onFocus={() => setTouched(true)}>
            <label htmlFor="player-name" className={ui.label}>
              What do your friends call you?
            </label>
            <input
              ref={nameInput}
              id="player-name"
              type="text"
              maxLength={MAX_PLAYER_NAME}
              placeholder="Captain Comet, Night Owl..."
              autoComplete="nickname"
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
              className={ui.field}
            />
            <button
              type="button"
              onClick={() => withName((name) => void createRoom(name))}
              disabled={busy}
              className={`${ui.go} ${title.className}`}
            >
              {busy ? 'One moment' : 'Start a room'}
            </button>
            <form onSubmit={handleJoinRoom} className={s.code}>
              <input
                ref={codeInput}
                type="text"
                aria-label="Room code"
                placeholder="Got a room code?"
                autoComplete="off"
                autoCapitalize="characters"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
              />
              <button type="submit" disabled={busy || !joinCode.trim()} className={ui.soft}>
                Join
              </button>
            </form>
            {error && (
              <p role="alert" className={ui.alert}>
                {error}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className={s.more}>
        <PublicRoomBrowser onJoin={handleJoinPublicRoom} busy={busy} />
        <GameWall
          here={here}
          onPick={(pad) => {
            turnTo(pad);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      </div>

      <HowItWorks open={guide.open} onClose={guide.close} />

      {needsName && (
        <BlankNamePrompt
          onUse={(name) => {
            setHostName(name);
            setNeedsName(null);
            needsName(name);
          }}
          onCancel={() => {
            setNeedsName(null);
            nameInput.current?.focus();
          }}
        />
      )}

      {pendingPublicRoom && (
        <PublicRoomGate
          onAccept={() => {
            const roomId = pendingPublicRoom;
            setPendingPublicRoom(null);
            withName((name) => void joinRoomById(roomId, name));
          }}
          onCancel={() => setPendingPublicRoom(null)}
        />
      )}
    </main>
  );
}
