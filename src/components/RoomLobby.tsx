'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, MoreVertical, Send } from 'lucide-react';
import { AVATARS } from '@/lib/gameContent';
import { roomStore } from '@/lib/roomStore';
import {
  LanguageCode,
  MiniGameId,
  Player,
  RoomState,
  TruthOrDareCategoryId,
  TruthOrDarePromptSource,
  TruthOrDareSelectionMode,
} from '@/lib/types';
import { isStrangerRoom, micIsLive, truthOrDareAllowed } from '@/lib/gameRules';
import { DEFAULT_ROOM_VIBE, RoomVibeId } from '@/lib/roomVibes';
import type { HostChoice } from '@/lib/hostBeing';
import { normalizeTruthOrDareSettings } from '@/lib/truthOrDareContent';
import { audioSFX } from '@/lib/audioFeedback';
import { voiceChat } from '@/lib/voiceChat';
import { joinVoiceCall, nobodyHearsMe, useVoiceState } from '@/lib/voiceCallActions';
import BackgroundMusic from './BackgroundMusic';
import ModeSetupModal, { GameModeId, ModeLaunchOptions } from './ModeSetupModal';
import VoicePill from './VoicePill';
import WatchingBadge from './WatchingBadge';
import ArcadeStage from './lobby/ArcadeStage';
import RoomSheet from './lobby/RoomSheet';
import { GAMES, firstPad, onRing } from './lobby/games';
import type { Friend } from './lobby/arcade/studio';
import s from './lobby/lobby.module.css';
import { title, words } from './worlds/fonts';

const TEAM_PAD = GAMES.findIndex((game) => game.id === 'team');

interface RoomLobbyProps {
  room: RoomState;
  myPlayer: Player;
  onStartGame: () => void;
  onSelectMode?: (mode: GameModeId, options?: ModeLaunchOptions) => void | Promise<void>;
  /** Opens the "How it works" walkthrough. */
  onOpenGuide?: () => void;
  onOpenMenu: () => void;
  /** The room panel: people, invites, avatars and crews. Also opened from the menu. */
  sheetOpen: boolean;
  onSheet: (open: boolean) => void;
  /** Something of the page's own is on top. */
  covered: boolean;
}

/**
 * The lobby: an arcade in space, with a pad for every game and everybody in
 * the room floating round the one in front.
 *
 * Everyone may look around. Only the host can start a game, which the server
 * insists on too, so for the others the big button joins the call instead.
 */
export default function RoomLobby(props: RoomLobbyProps) {
  const { room, myPlayer, onStartGame, onSelectMode, onOpenGuide, onOpenMenu, sheetOpen, onSheet, covered } = props;
  const router = useRouter();
  const [here, setHere] = useState(() => firstPad(room.roomType));
  /** The game whose setup sheet is open. */
  const [setupMode, setSetupMode] = useState<GameModeId | null>(null);
  const [launching, setLaunching] = useState(false);
  const [toMic, setToMic] = useState(false);
  const [joining, setJoining] = useState(false);
  const [selectedLangs, setSelectedLangs] = useState<LanguageCode[]>(room.selectedLanguages);
  const [selectedGames, setSelectedGames] = useState<MiniGameId[]>(room.enabledMiniGames ?? ['voice_arena', 'pitch_bird']);
  const voice = useVoiceState();

  const { isHost } = myPlayer;
  const game = GAMES[here];
  const host = room.players.find((p) => p.isHost);
  const alone = room.players.length < 2;
  const onCall = voice.status === 'live';
  const connecting = joining || voice.status === 'connecting';
  const micLive = micIsLive(room, myPlayer);
  const crewsOn = room.roomType === 'team_battle';
  const short = room.players.length < game.needs;
  const busy = !!setupMode || sheetOpen || covered;

  // ── Looking around ────────────────────────────────────────────────────────

  const turnTo = useCallback((pad: number) => {
    setHere(onRing(pad));
    audioSFX.playTap();
  }, []);

  // The arcade hides the starry page background, which would go on being drawn underneath.
  useEffect(() => {
    (window as any).pauseStarfield = true;
    return () => {
      (window as any).pauseStarfield = false;
    };
  }, []);

  // Turning on the crews is news for the whole room, so everybody's arcade goes there.
  useEffect(() => {
    if (crewsOn) setHere(TEAM_PAD);
  }, [crewsOn]);

  useEffect(() => {
    if (busy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') turnTo(here - 1);
      if (e.key === 'ArrowRight') turnTo(here + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, here, turnTo]);

  // The chosen name stays in view.
  const names = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = names.current, chosen = row?.children[here] as HTMLElement | undefined;
    if (row && chosen) row.scrollTo({ left: chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2, behavior: 'smooth' });
  }, [here]);

  // The arcade stands between the header and the words, however tall those are.
  const header = useRef<HTMLElement>(null);
  const info = useRef<HTMLElement>(null);
  const [space, setSpace] = useState({ top: 66, floor: 0 });
  useEffect(() => {
    const measure = () => setSpace({ top: header.current?.offsetHeight ?? 66, floor: info.current?.offsetTop ?? 0 });
    const watcher = new ResizeObserver(measure);
    for (const part of [header.current, info.current, info.current?.parentElement]) if (part) watcher.observe(part);
    measure();
    return () => watcher.disconnect();
  }, []);

  // ── People ────────────────────────────────────────────────────────────────

  const showCrews = crewsOn && here === TEAM_PAD;
  const friends: Friend[] = room.players.map((p) => ({
    id: p.id,
    name: p.id === myPlayer.id ? 'You' : p.name,
    color: p.avatar.color || '#ffd166',
    face: (AVATARS.find((a) => a.id === p.avatar.id) ?? p.avatar).faceUrl,
    team: showCrews ? p.teamId ?? null : null,
    away: p.connected === false,
  }));
  const talking = voice.peers.filter((p) => p.speaking).map((p) => p.playerId);
  if (voice.speaking) talking.push(myPlayer.id);

  const invite = () => {
    audioSFX.playStreetVendorBell();
    const url = `${window.location.origin}/game/${room.roomId}`;
    const text = `🔥 Come and play Voice Party with me. I bet I win! Room ${room.roomId}\nTap to join: ${url}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  const joinCall = async () => {
    setJoining(true);
    try {
      await joinVoiceCall(room.roomId, myPlayer.id, room.players.map((p) => p.id), micLive);
    } finally {
      setJoining(false);
    }
  };

  // ── Starting a game ───────────────────────────────────────────────────────

  const play = () => {
    if (!game.mode) return;
    audioSFX.playChoiSuccess();
    setSetupMode(game.mode);
  };

  const launch = async (options: ModeLaunchOptions) => {
    const mode = setupMode!;
    setSetupMode(null);
    // Team Battle takes two goes: the first one only draws the crews.
    const drawingCrews = mode === 'team_battle' && !crewsOn;
    setLaunching(!drawingCrews);
    if (onSelectMode) await onSelectMode(mode, options);
    else onStartGame();
    if (drawingCrews) onSheet(true);
  };

  // The match replaces this screen when it starts. If it never does, step back out.
  useEffect(() => {
    if (!launching) return;
    const giveUp = setTimeout(() => setLaunching(false), 5000);
    return () => clearTimeout(giveUp);
  }, [launching]);

  // ── What the setup sheet changes ──────────────────────────────────────────

  const roomVibe: RoomVibeId = room.roomVibe ?? DEFAULT_ROOM_VIBE;
  const selectVibe = (id: RoomVibeId) => {
    if (!isHost || id === roomVibe) return;
    roomStore.setRoomVibe(room.roomId, id);
    audioSFX.playChoiSuccess();
  };

  const hostChoice: HostChoice = room.hostChoice ?? 'surprise';
  const selectHost = (id: HostChoice) => {
    if (!isHost || id === hostChoice) return;
    roomStore.setHostChoice(room.roomId, id);
    audioSFX.playChoiSuccess();
  };

  const truthOrDare = normalizeTruthOrDareSettings(room.truthOrDareSettings);
  const saveTruthOrDare = (change: Partial<typeof truthOrDare>) => {
    if (!isHost) return;
    audioSFX.playChoiSuccess();
    roomStore.updateTruthOrDareSettings(room.roomId, { ...truthOrDare, ...change });
  };
  const flip = <T,>(list: T[], id: T) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const toggleCategory = (id: TruthOrDareCategoryId) => {
    const categories = flip(truthOrDare.categories, id);
    if (categories.length) saveTruthOrDare({ categories }); // at least one stays on
  };
  const toggleSelection = (mode: TruthOrDareSelectionMode) => {
    const selectionModes = flip(truthOrDare.selectionModes, mode);
    if (selectionModes.length) saveTruthOrDare({ selectionModes }); // at least one stays on
  };
  const setPromptSource = (promptSource: TruthOrDarePromptSource) => {
    if (promptSource !== truthOrDare.promptSource) saveTruthOrDare({ promptSource });
  };

  const toggleMiniGame = (id: MiniGameId) => {
    // At least one has to stay on, otherwise a turn has nothing to play.
    const updated = flip(selectedGames, id);
    if (!updated.length) return;
    setSelectedGames(updated);
    roomStore.updateMiniGames(room.roomId, updated);
  };
  const toggleLang = (id: LanguageCode) => {
    const updated = flip(selectedLangs, id);
    if (!updated.length) return;
    setSelectedLangs(updated);
    roomStore.updateLanguages(room.roomId, updated, room.mathEnabled);
  };

  // ── The big button, and the line under it ─────────────────────────────────

  const hostName = host && host.id !== myPlayer.id ? host.name : 'the host';
  const main = (label: string, onClick: () => void, extra = '', disabled = false) => (
    <button className={`${s.play} ${extra} ${title.className}`} onClick={onClick} disabled={disabled}>
      {label}
    </button>
  );
  const bigButton = () => {
    if (!game.mode) return main('See tournaments', () => router.push('/tournament'));
    if (isHost) return short ? main('Invite a friend', invite) : main(launching ? 'Starting' : showCrews ? 'Start battle' : 'Play', play, '', launching);
    if (!onCall && !alone) return main(connecting ? 'Connecting' : voice.status === 'error' ? 'Try the call again' : 'Join the call', () => void joinCall(), s.join, connecting);
    return <p className={s.waiting}>Waiting for {hostName} to start</p>;
  };
  const tip = () => {
    if (!game.mode) return 'It opens on its own page and takes you out of this room.';
    if (game.id === 'dare' && !truthOrDareAllowed(room)) return 'Friends only: it stays closed in rooms that are open to anyone.';
    if (!isHost) return onCall || alone ? 'Your screen changes by itself. Look around!' : `${hostName === 'the host' ? 'The host' : hostName} picks the game. Talk while you wait.`;
    if (short) return `This one needs ${game.needs} players.`;
    if (showCrews) return 'Crews ready?';
    if (alone) return ['chess', 'ludo', 'whot', 'words'].includes(game.id) ? 'Nobody here yet? Play the computer.' : 'Send the invite first. It is more fun with friends.';
    if (!onCall) return 'Join the call at the top so you can all talk.';
    return 'Everyone here? Press Play.';
  };

  return (
    <div className={`${s.lobby} ${words.className}`} style={{ '--room': game.room, '--glow': game.glow } as React.CSSProperties}>
      <BackgroundMusic screen="lobby" showToggle={false} />
      <ArcadeStage
        here={here}
        onTurn={turnTo}
        friends={friends}
        talking={talking}
        top={space.top}
        floor={space.floor}
        dive={launching ? 1 : setupMode ? 0.4 : 0}
        covered={busy && !launching}
        font={title.style.fontFamily}
      />
      <div className={s.edge} />
      <div className={s.shade} />

      <header ref={header} className={`${s.header} ${alone ? '' : s.tight}`}>
        <button className={s.roomButton} onClick={() => onSheet(true)} aria-label={`Room ${room.roomId}, ${room.players.length} here. Open the room`}>
          <span>{room.players.length}</span>
          <span>
            <b>{room.roomId}</b>
            <small>{alone ? 'Only you so far' : `${room.players.length} here`}</small>
          </span>
        </button>
        {/* A guest off the call has the big button for this. */}
        {!alone && (isHost || onCall) && (
          <VoicePill
            roomId={room.roomId}
            players={room.players}
            myPlayer={myPlayer}
            micLive={micLive}
            isStranger={isStrangerRoom(room)}
            onMicOptIn={(optIn) => void roomStore.setMicOptIn(room.roomId, optIn)}
          />
        )}
        <button className={s.invite} onClick={invite} aria-label="Invite friends on WhatsApp">
          <Send className="h-4 w-4" /> <span>Invite</span>
        </button>
        <button className={s.menu} onClick={onOpenMenu} aria-label="Open menu">
          <MoreVertical className="h-5 w-5" />
        </button>
      </header>

      <div className={s.notices} style={{ top: space.top + 4 }}>
        <WatchingBadge roomId={room.roomId} floating={false} />
        {voice.error ? (
          <p className={s.notice} role="alert">
            {voice.error}
          </p>
        ) : onCall && !micLive ? (
          <p className={s.notice}>
            Your mic is off. Nobody can hear you.
            <button
              onClick={() => {
                // Here first, then on the server: the mic should open on the tap.
                voiceChat.setMicConsent(true);
                voiceChat.setMuted(false);
                void roomStore.setMicOptIn(room.roomId, true);
              }}
            >
              Turn on
            </button>
          </p>
        ) : nobodyHearsMe(voice) ? (
          <p className={s.notice} role="alert">
            Nobody is getting your voice. Allow the mic for this site, close other apps that use it, then leave the call and join again.
          </p>
        ) : null}
      </div>

      <section ref={info} className={s.info}>
        <h1 key={game.id} className={`${s.name} ${s.nameIn} ${title.className}`} aria-live="polite">
          {game.name}
        </h1>
        <p className={s.line}>{game.line}</p>
        <p className={s.fact}>{game.fact}</p>
        <div className={s.go}>
          <button className={s.turn} onClick={() => turnTo(here - 1)} aria-label="Previous game">
            <ChevronLeft className="h-6 w-6" strokeWidth={3} />
          </button>
          {bigButton()}
          <button className={s.turn} onClick={() => turnTo(here + 1)} aria-label="Next game">
            <ChevronRight className="h-6 w-6" strokeWidth={3} />
          </button>
        </div>
        <p className={s.tip}>
          {tip()}{' '}
          <button
            onClick={() => {
              setToMic(!showCrews);
              onSheet(true);
            }}
          >
            {showCrews ? (isHost ? 'Arrange the crews' : 'See the crews') : 'Check my mic'}
          </button>
        </p>
        <nav ref={names} className={s.names} aria-label="All games">
          {GAMES.map((g, i) => (
            <button key={g.id} aria-current={i === here} onClick={() => turnTo(i)}>
              {g.name}
            </button>
          ))}
        </nav>
      </section>

      {sheetOpen && (
        <RoomSheet room={room} myPlayer={myPlayer} onInvite={invite} onOpenGuide={onOpenGuide} toMic={toMic} onClose={() => { setToMic(false); onSheet(false); }} titleClass={title.className} />
      )}

      {setupMode && (
        <ModeSetupModal
          mode={setupMode}
          room={room}
          isHost={isHost}
          selectedLangs={selectedLangs}
          onToggleLang={toggleLang}
          selectedGames={selectedGames}
          onToggleMiniGame={toggleMiniGame}
          roomVibe={roomVibe}
          onSelectVibe={selectVibe}
          hostChoice={hostChoice}
          onSelectHost={selectHost}
          truthOrDareSettings={truthOrDare}
          onToggleTruthOrDareCategory={toggleCategory}
          onToggleTruthOrDareSpicy={() => saveTruthOrDare({ spicyEnabled: !truthOrDare.spicyEnabled })}
          onToggleTruthOrDareSelectionMode={toggleSelection}
          onSetTruthOrDarePromptSource={setPromptSource}
          onClose={() => setSetupMode(null)}
          onLaunch={(options) => void launch(options)}
        />
      )}
    </div>
  );
}
