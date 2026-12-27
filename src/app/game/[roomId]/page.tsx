'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Ending from '@/components/stage/Ending';
import SettingUp from '@/components/stage/SettingUp';
import GameHeader from '@/components/GameHeader';
import LeftSidebar from '@/components/LeftSidebar';
import RightSidebar from '@/components/RightSidebar';
import MapRenderer from '@/components/MapRenderer';
import RoomLobby from '@/components/RoomLobby';
import VoiceGameController from '@/components/VoiceGameController';
import PitchBirdCanvas from '@/components/PitchBirdCanvas';
import SolfegeGame from '@/components/SolfegeGame';
import SpellingBeeGame from '@/components/SpellingBeeGame';
import TruthOrBluffGame from '@/components/TruthOrBluffGame';
import StoryBuilderGame from '@/components/StoryBuilderGame';
import DebateGame from '@/components/DebateGame';
import GuessTheVoiceGame from '@/components/GuessTheVoiceGame';
import TriviaShowdownGame from '@/components/TriviaShowdownGame';
import AsteroidDefenseGame from '@/components/AsteroidDefenseGame';
import dynamic from 'next/dynamic';

const ChessGame = dynamic(() => import('@/components/chess/ChessGame'), {
  loading: () => <SettingUp game="chess" />,
});

const WhotGame = dynamic(() => import('@/components/whot/WhotGame'), {
  ssr: false,
  loading: () => <SettingUp game="whot" />,
});
const WordsGame = dynamic(() => import('@/components/words/WordsGame'), {
  ssr: false,
  loading: () => <SettingUp game="words" />,
});
const LudoGame = dynamic(() => import('@/components/ludo/LudoGame'), {
  loading: () => <SettingUp game="ludo" />,
});
import PowerupShop from '@/components/PowerupShop';
import RoadmapBoard from '@/components/RoadmapBoard';
import MobileBoardActions from '@/components/MobileBoardActions';
import TrapWordPicker from '@/components/TrapWordPicker';
import PeerReviewDareModal from '@/components/PeerReviewDareModal';
import AvatarIllustration from '@/components/AvatarIllustration';
import VoiceCallBar from '@/components/VoiceCallBar';
import AiGameMasterBanner from '@/components/AiGameMasterBanner';
import GeminiAiMasterStage from '@/components/GeminiAiMasterStage';
import AiMasterGame from '@/components/AiMasterGame';
import TruthOrDareGame from '@/components/TruthOrDareGame';
import SpectatorView from '@/components/SpectatorView';
import BirdWatch from '@/components/worlds/bird/BirdWatch';
import QuizWatch from '@/components/worlds/quiz/QuizWatch';
import RoastIntermission from '@/components/RoastIntermission';
import BattleScoreboard from '@/components/BattleScoreboard';
import TeamBattleGameSelect from '@/components/TeamBattleGameSelect';
import TeamBattleIntro from '@/components/TeamBattleIntro';
import TeamBattleRecap from '@/components/TeamBattleRecap';
import { aiGameMaster, AiHostPrompt } from '@/lib/aiGameMaster';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { useAttemptOpen } from '@/hooks/useAttemptWindow';
import { roomStore, RoomSnapshot } from '@/lib/roomStore';
import { MapTheme, MiniGameId, Player } from '@/lib/types';
import { MAX_PLAYERS, BOARD_LENGTH, MINE_PLANT_DISTANCE, boardProgress, SHOP_ITEMS, ShopItem, getShopItem, micIsLive, isStrangerRoom, getPhaseChrome } from '@/lib/gameRules';
import { GameModeId, ModeLaunchOptions } from '@/components/ModeSetupModal';
import PowerupTargetPicker from '@/components/PowerupTargetPicker';
import LatecomerBanner from '@/components/LatecomerBanner';
import { WatchingPill } from '@/components/WatchingBadge';
import { useEarlyBoard } from '@/components/worlds/useWorld';
import { useAudience } from '@/hooks/useAudience';
import { useBoardFirst } from '@/hooks/useBoardFirst';
import { isBoardPhase } from '@/lib/boardFirst';
import VoicePill from '@/components/VoicePill';
import HowItWorks, { useHowItWorks } from '@/components/HowItWorks';
import { isSittingOut, latecomerPass, latecomerWhen, matchInProgress } from '@/lib/latecomers';
import BlankNamePrompt from '@/components/BlankNamePrompt';
import Doorway from '@/components/home/Doorway';
import ui from '@/components/ui/ui.module.css';
import Sheet from '@/components/ui/Sheet';
import EventFeed from '@/components/EventFeed';
import Roster from '@/components/room/Roster';
import { plain } from '@/components/room/plain';
import roomStyles from '@/components/room/room.module.css';
import { title, words } from '@/components/worlds/fonts';
import { MAX_PLAYER_NAME } from '@/lib/playerNames';
import MiniGameBriefing, { useMiniGameBriefing } from '@/components/MiniGameBriefing';
import { BRIEFINGS, PHASE_TO_BRIEFING, BriefingId } from '@/lib/miniGameBriefings';
import { audioSFX } from '@/lib/audioFeedback';
import { speechEngine } from '@/lib/speechService';
import { voiceChat } from '@/lib/voiceChat';
import { useVoiceState } from '@/lib/voiceCallActions';
import { keepScreenAwake } from '@/lib/wakeLock';
import { micStream } from '@/lib/micStream';
import { AlertTriangle, ChevronDown, EyeOff, HelpCircle, Map, MoreVertical } from 'lucide-react';

export default function GameRoomPage() {
  const params = useParams();
  const router = useRouter();
  const roomId = ((params?.roomId as string) || 'NJA-ROOM').toUpperCase();

  const [snapshot, setSnapshot] = useState<RoomSnapshot>({ room: null, status: 'connecting', error: null });
  const [showTrapPicker, setShowTrapPicker] = useState(false);
  const [showMobilePlayers, setShowMobilePlayers] = useState(false);
  const [showRoomSheet, setShowRoomSheet] = useState(false);
  const [showMobileFeed, setShowMobileFeed] = useState(false);
  const [showBoardActions, setShowBoardActions] = useState(false);
  const [boardMicMuted, setBoardMicMuted] = useState(() => speechEngine.getIsMicMuted());
  const [boardSoundMuted, setBoardSoundMuted] = useState(() => audioSFX.getMuted());
  const [showGeminiMode, setShowGeminiMode] = useState(false);
  const [comingSoonTitle, setComingSoonTitle] = useState<string | null>(null);
  const [activeDareTarget, setActiveDareTarget] = useState<Player | null>(null);
  /** Set while an offensive powerup is waiting for a target to be chosen. */
  const [pendingPowerup, setPendingPowerup] = useState<ShopItem | null>(null);
  /**
   * Something only this player is allowed to know — currently where their mine
   * went. Kept out of room state on purpose: everyone in the room subscribes to
   * that document, so anything put there is public by definition.
   */
  const [privateNotice, setPrivateNotice] = useState<string | null>(null);
  const [guestNameInput, setGuestNameInput] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = roomStore.subscribe(setSnapshot);
    roomStore.startPolling(roomId);
    return () => {
      unsubscribe();
      roomStore.stopPolling();
      speechEngine.release();
      voiceChat.leave();
      micStream.stop();
    };
  }, [roomId]);

  const { status, error } = snapshot;
  // The board shows where a roll ends before the room moves on to the dare, the
  // debate or the winner that came of it.
  const { room, holding, onShown } = useBoardFirst(snapshot.room);
  const onBoard = room?.phase === 'roadmap_turn' || room?.phase === 'branch_choice';
  const playingBoard = !!room && room.phase !== 'lobby' && room.phase !== 'game_over' && (room.roomType === 'board_game' || room.roomType == null);
  useEarlyBoard(playingBoard);
  const watching = useAudience(room && room.phase !== 'lobby' ? roomId : null, false);

  useEffect(() => {
    if (!onBoard) setShowBoardActions(false);
  }, [onBoard]);

  // ── Voice replay ──────────────────────────────────────────────────────────
  // Passed explicitly: identity is stored per room, and this reads during the
  // first render, before the effect below tells the store which room we watch.
  const myPlayerId = roomStore.getMyPlayerId(roomId);
  const myPlayerEarly = room?.players.find((p) => p.id === myPlayerId) ?? null;
  const performer = room?.players[room.activePlayerIndex] ?? null;
  const isPerformer = !!performer && (performer.id === myPlayerId || Boolean(performer.isLocal && myPlayerEarly?.isHost));
  const isAttemptPhase =
    room?.phase === 'qualifying_voice' || room?.phase === 'pitch_bird' || room?.phase === 'solfege';

  const [captureStream, setCaptureStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    if (!isAttemptPhase || !performer) {
      setCaptureStream(null);
      return;
    }
    const resolve = () =>
      setCaptureStream(isPerformer ? micStream.getStream() : voiceChat.getRemoteStream(performer.id));
    resolve();
    const timer = setInterval(resolve, 600);
    return () => clearInterval(timer);
  }, [isAttemptPhase, isPerformer, performer?.id]);

  /**
   * The replay is of the attempt, not of the phase.
   *
   * It is the performer's turn from the moment the phase starts, but nothing has
   * been attempted until they tap START, or the mic has calibrated, or the
   * reference note has played -- and with the first-time briefing on screen that
   * is a minute, not a moment. Recording for the whole phase put that minute at
   * the front of the clip and, capped at fifteen seconds, could stop before the
   * attempt began. See attemptWindow.ts.
   */
  const attemptOpen = useAttemptOpen({
    isPerformer,
    performerId: performer?.id,
    game: room?.currentMiniGame,
    liveState: room?.liveState,
  });

  const { clip: replayClip, isRecording: isCapturing } = useVoiceRecorder({
    stream: captureStream,
    active: isAttemptPhase && attemptOpen && !!captureStream,
    /**
     * A clip belongs to exactly one attempt: this performer, this round, this
     * game. Any of those changing discards it.
     *
     * The game id matters as much as the performer. Keying on performer and
     * round alone left the clip alive when the same player moved to a different
     * mini-game — which is the common case in a Team Battle series, and the one
     * where the wrong audio is most confusing.
     */
    sessionKey: `${room?.roundNumber ?? 0}:${performer?.id ?? 'none'}:${room?.currentMiniGame ?? 'none'}`,
  });

  /**
   * A fresh round starts with a clean microphone record.
   *
   * Keyed on the same round/performer/game triple the clip uses, so a fault
   * from the previous attempt cannot follow a player into the next one and
   * excuse a round where the mic was working fine.
   */
  const roundKey = `${room?.roundNumber ?? 0}:${performer?.id ?? 'none'}:${room?.currentMiniGame ?? 'none'}`;
  useEffect(() => {
    speechEngine.clearMicFault();
  }, [roundKey]);

  // ── Presence ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!myPlayerId) return;

    void roomStore.heartbeat(roomId, myPlayerId);
    const timer = setInterval(() => void roomStore.heartbeat(roomId, myPlayerId), 8000);

    const onUnload = () => roomStore.markAwayOnUnload(roomId, myPlayerId);
    window.addEventListener('pagehide', onUnload);

    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', onUnload);
    };
  }, [roomId, myPlayerId]);

  /**
   * The screen stays on during a match, and any time this player is on the call.
   * A lobby or a finished match left open is allowed to sleep, to save battery.
   */
  const onCall = useVoiceState().status === 'live';
  const inMatch = !!room && room.phase !== 'lobby' && room.phase !== 'game_over';
  const stayAwake = !!myPlayerEarly && (inMatch || onCall);
  useEffect(() => {
    if (stayAwake) return keepScreenAwake(navigator, document);
  }, [stayAwake]);

  /**
   * The whole-game walkthrough, opened by itself on a first visit.
   *
   * Only once this browser has a seat, and only in the lobby or while watching
   * a match it joined late: never over the join form, never over a live turn.
   */
  const guide = useHowItWorks(
    !!room && !!myPlayerEarly && (room.phase === 'lobby' || isSittingOut(room, myPlayerEarly))
  );

  /**
   * First-time explanation for whichever mini-game or mode is on screen.
   *
   * Spectators get it too — they are about to play the same game next turn, and
   * watching something you do not understand is worse than playing it.
   *
   * Only active when the room is in a game or mode phase, or on the board game's
   * board and shop; never in the lobby. Held back while the walkthrough is open.
   */
  const activeBriefing: BriefingId | null =
    room?.phase ? (PHASE_TO_BRIEFING[room.phase] ?? null) : null;
  const inGameOrMode = !!activeBriefing && !!BRIEFINGS[activeBriefing];
  const {
    showing: briefingGame,
    dismiss: dismissBriefing,
    open: openBriefing,
    holding: briefingHolding,
  } = useMiniGameBriefing(activeBriefing, inGameOrMode && guide.settled && !guide.open);
  /**
   * Keeps a self-starting mini-game from running under its own rules card.
   * See `holding` in useMiniGameBriefing.
   */
  const holdForBriefing = inGameOrMode && (briefingHolding || !guide.settled);
  const [reviewingBriefing, setReviewingBriefing] = useState(false);
  const reviewBriefing = () => {
    if (!activeBriefing) return;
    setReviewingBriefing(true);
    openBriefing(activeBriefing);
  };

  const handleLeaveGame = useCallback(async () => {
    if (myPlayerId) await roomStore.leaveRoom(roomId, myPlayerId);
    voiceChat.leave();
    micStream.stop();
    router.push('/');
  }, [roomId, myPlayerId, router]);

  const [askGuestName, setAskGuestName] = useState(false);
  const guestNameRef = useRef<HTMLInputElement>(null);

  const joinAsGuest = useCallback(
    async (name: string) => {
      setIsJoining(true);
      setJoinError(null);
      const result = await roomStore.joinRoom(roomId, name);
      setIsJoining(false);

      if (result.error) {
        setJoinError(result.error);
        return;
      }
      audioSFX.playChoiSuccess();
    },
    [roomId]
  );

  const handleJoinAsGuest = (e: React.FormEvent) => {
    e.preventDefault();
    const name = guestNameInput.trim();
    if (name) void joinAsGuest(name);
    else setAskGuestName(true);
  };

  // ------------------------------------------------------------- connecting

  if (!room && status === 'connecting') {
    return <Doorway title={`Finding room ${roomId}`} searching />;
  }

  if (!room || status === 'missing') {
    return (
      <Doorway
        title="This room is not open"
        sub={`The host of ${roomId} may have closed it, or everybody left. Ask for a fresh link, or start your own room.`}
      >
        <button onClick={() => router.push('/')} className={`${ui.go} ${ui.wide} ${title.className}`}>
          Start my own room
        </button>
      </Doorway>
    );
  }

  const myPlayer = room.players.find((p) => p.id === myPlayerId);

  // ------------------------------------------------------------- guest join

  if (!myPlayer) {
    const isFull = room.players.length >= MAX_PLAYERS;
    const hostName = room.players.find((p) => p.isHost)?.name || room.players[0]?.name || 'The host';
    // Said before they join, not discovered after: someone arriving mid-match
    // watches until the next round or match. See latecomers.ts.
    const lateTicket = matchInProgress(room) ? latecomerPass(room) : null;
    const closed = isFull || !!room.tournament;
    return (
      <Doorway
        players={room.players}
        game={room.roomType}
        typed={closed ? undefined : guestNameInput.trim()}
        covered={guide.open || askGuestName}
        title={room.tournament ? 'This is a tournament match' : isFull ? 'This room is full' : `${hostName} saved you a seat`}
        sub={
          closed
            ? `${isFull && !room.tournament ? `All ${MAX_PLAYERS} places are taken. ` : ''}You can still watch the game live.`
            : lateTicket
            ? `A match is already on. Join now and watch, and you get your first turn ${latecomerWhen(lateTicket)}. The game brings you in by itself.`
            : `Room ${roomId}. Pick a name and you are in.`
        }
      >
        {closed ? (
          <button onClick={() => router.push(`/watch/${roomId}`)} className={`${ui.go} ${ui.wide} ${title.className}`}>
            Watch live
          </button>
        ) : (
          <form onSubmit={handleJoinAsGuest} className="grid gap-2.5 text-left">
            <label htmlFor="guest-name" className={ui.label}>
              What do your friends call you?
            </label>
            <input
              ref={guestNameRef}
              id="guest-name"
              type="text"
              placeholder="Sisi Vibe, Sharp Guy..."
              autoComplete="nickname"
              value={guestNameInput}
              onChange={(e) => setGuestNameInput(e.target.value)}
              maxLength={MAX_PLAYER_NAME}
              className={ui.field}
            />
            <button type="submit" disabled={isJoining} data-tone="call" className={`${ui.go} ${title.className}`}>
              {isJoining ? 'Joining' : lateTicket ? 'Join and watch' : 'Join the room'}
            </button>
            {joinError && (
              <p role="alert" className={ui.alert}>
                {joinError}
              </p>
            )}
          </form>
        )}

        {/* People arriving from a WhatsApp link never see the home page, so
            the walkthrough is offered here too. */}
        <button type="button" onClick={guide.show} className={ui.link}>
          New here? See how it works
        </button>
        <HowItWorks open={guide.open} onClose={guide.close} />
        {askGuestName && (
          <BlankNamePrompt
            taken={room.players.map((p) => p.name)}
            onUse={(name) => {
              setGuestNameInput(name);
              setAskGuestName(false);
              void joinAsGuest(name);
            }}
            onCancel={() => {
              setAskGuestName(false);
              guestNameRef.current?.focus();
            }}
          />
        )}
      </Doorway>
    );
  }

  // ------------------------------------------------------------------- game

  const activePlayer = room.players[room.activePlayerIndex] || room.players[0];
  const leaderPlayer = [...room.players].sort((a, b) => b.score - a.score)[0] || room.players[0];
  const currentTheme: MapTheme = room.theme || 'forest';
  const isMyTurn = activePlayer?.id === myPlayer.id || Boolean(activePlayer?.isLocal && myPlayer.isHost);
  /** Which of the roadmap's controls this phase actually has a use for. */
  const chrome = getPhaseChrome(room.phase, room.roomType);
  const isImmersiveBoard = isBoardPhase(room.phase) && (room.roomType === 'board_game' || room.roomType == null);

  /**
   * Chess and Ludo fill a phone: the header and call bar give way to one slim
   * row. Unlike the roadmap these still scroll, for phones too short to fit.
   */
  const isFullScreenMatch = room.phase === 'chess_match' || room.phase === 'ludo_match' || room.phase === 'whot_match' || room.phase === 'words_match';
  /**
   * Games with a world of their own. On a phone it is the whole screen, with the
   * same slim row floating on top; on a computer it fills the space beside the
   * players.
   */
  const inWorld = room.phase === 'pitch_bird' || room.phase === 'truth_or_dare_round' || room.phase === 'trivia_showdown';
  const slimRow = isFullScreenMatch || inWorld;
  /** What the room still has to say while a world fills the screen. Each takes one line, and the world makes room for them. */
  const worldNotes = !inWorld
    ? []
    : [
        room.roomType === 'team_battle' && <BattleScoreboard key="score" room={room} slim />,
        isSittingOut(room, myPlayer) && <LatecomerBanner key="late" room={room} player={myPlayer} variant="pill" />,
        !!watching && <WatchingPill key="watching" watching={watching} floating={false} />,
      ].filter(Boolean);
  const inLobby = room.phase === 'lobby';
  /** The arcade fills every screen and has its own way to the call, the menu and the players. */
  const hideOnPhone = inLobby ? 'hidden' : isImmersiveBoard || slimRow ? 'hidden lg:block' : '';
  const openMenu = () => {
    // Both can be switched from elsewhere, so read them as the menu opens.
    setBoardMicMuted(speechEngine.getIsMicMuted());
    setBoardSoundMuted(audioSFX.getMuted());
    setShowBoardActions(true);
  };

  const handleStartMatch = () => {
    audioSFX.playNollywoodBrass();
    roomStore.startMatch(roomId);
  };

  const handleSelectMode = async (mode: GameModeId, options?: ModeLaunchOptions) => {
    if (mode === 'board') {
      // The server starts whichever of the two the room is set to, so a room
      // with its crews drawn would get a Team Battle instead of the board.
      if (room.roomType === 'team_battle' && (await roomStore.setTeamMode(roomId, false)).error) return;
      handleStartMatch();
    } else if (mode === 'chess') {
      audioSFX.playChoiSuccess();
      // The host picks these in the setup sheet now. The fallback is the old
      // guess-from-the-roster behaviour, for any caller that launches without one.
      const numPlayers = room.players.length;
      const chess = options?.chess ?? {
        mode: numPlayers >= 4 ? ('2v2' as const) : numPlayers === 1 ? ('vs_ai' as const) : ('1v1' as const),
        timeControl: 'blitz_5m' as const,
        botDifficulty: 'navigator' as const,
        voiceNames: null,
      };
      await roomStore.startChessMatch(roomId, chess.mode, chess.timeControl, chess.botDifficulty, chess.voiceNames);
    } else if (mode === 'ludo') {
      audioSFX.playChoiSuccess();
      await roomStore.startLudoMatch(roomId, options?.ludo?.humanSeats);
    } else if (mode === 'whot' || mode === 'words') {
      audioSFX.playChoiSuccess();
      const { bots, level, target } = options?.table ?? { bots: 0, level: 'medium', target: 1 };
      await (mode === 'whot' ? roomStore.startWhot(roomId, { bots, level, target }) : roomStore.startWords(roomId, { bots, level }));
    } else if (mode === 'team_battle') {
      // Two steps. Switching the room into team mode reveals the crew roster in
      // the lobby; starting immediately would skip past the one chance anybody
      // has to arrange sides.
      if (room.roomType !== 'team_battle') {
        await roomStore.setTeamMode(roomId, true);
        return;
      }
      handleStartMatch();
    } else if (mode === 'ai_master') {
      audioSFX.playNollywoodBrass();
      await roomStore.startAiMaster(roomId);
    } else if (mode === 'truth_or_dare') {
      audioSFX.playNollywoodBrass();
      await roomStore.startTruthOrDare(roomId);
    } else if (mode === 'karaoke') {
      setComingSoonTitle('🎤 Karaoke & Pitch Arcade Mode');
    } else if (mode === 'hangout') {
      setComingSoonTitle('🍻 15s Roast & Open-Mic Lounge Mode');
    }
  };

  /**
   * Banks the round, and says whether the microphone ever opened for it.
   *
   * Reading the fault here rather than in each game means every voice round
   * gets the same treatment without ten components having to remember to pass
   * it. `clearMicFault` runs when a round starts, so this only ever reports
   * what went wrong during the attempt just finished.
   */
  const handleMiniGameComplete = (game: MiniGameId) => (pointsEarned: number) => {
    roomStore.completeMiniGame(roomId, game, pointsEarned, speechEngine.getMicFault() !== null);
  };

  const handleFinishRoast = () => {
    roomStore.finishRoast(roomId);
  };

  const handleFinishShopping = () => {
    roomStore.finishShopping(roomId, myPlayer.id);
  };

  const handleFinishRoadmapTurn = () => {
    roomStore.advanceTurn(roomId);
  };

  /**
   * Spends a powerup, asking who it hits when the item needs a victim.
   *
   * Self items fire straight away; the offensive ones open the picker, because
   * the server now requires a target and rejects the request without one.
   */
  const handleUsePowerup = (powerupId: string) => {
    const item = getShopItem(powerupId);
    if (!item) return;

    if (item.target === 'opponent') {
      setPendingPowerup(item);
      return;
    }
    audioSFX.playPowerUpZap();
    // What it does is shown on the board, which the menu would be covering.
    setShowBoardActions(false);
    roomStore
      .usePowerup(roomId, powerupId)
      .then((res) => {
        if (res?.error) return setPrivateNotice(res.error);
        // Where a mine went is told to the planter alone, in the response —
        // it is deliberately absent from room state, which every browser in the
        // room can read. Without this the player who paid 130 coins would have
        // no idea anything had happened.
        if (typeof res?.minePlantedAt === 'number') {
          setPrivateNotice(`💥 Mine buried ${MINE_PLANT_DISTANCE} spaces ahead of you. Only you know.`);
        }
      })
      .catch((err) => setPrivateNotice(err?.message ?? 'That powerup did not work'));
  };

  const handlePickTarget = (target: Player) => {
    if (!pendingPowerup) return;
    audioSFX.playPowerUpZap();
    setShowBoardActions(false);
    void roomStore.usePowerup(roomId, pendingPowerup.id, target.id).then((res) => {
      if (res?.error) setPrivateNotice(res.error);
    });
    setPendingPowerup(null);
  };

  const handleResolveDare = (passed: boolean) => {
    if (room.currentDare) {
      roomStore.resolveDare(roomId, room.currentDare.targetPlayerId, passed);
    }
  };

  return (
    <div className={isImmersiveBoard
      ? 'relative flex h-[100dvh] min-h-[100dvh] flex-col overflow-hidden text-white lg:min-h-screen lg:h-auto lg:overflow-visible'
      : inLobby
        ? 'flex h-[100dvh] flex-col overflow-hidden text-white'
        : inWorld
          ? 'flex h-[100dvh] flex-col overflow-hidden text-white lg:h-auto lg:min-h-screen lg:overflow-visible'
          : 'min-h-screen flex flex-col text-white'}>
      <div className={hideOnPhone}>
        <GameHeader
          roomId={roomId}
          currentTheme={currentTheme}
          onSelectTheme={(t) => roomStore.setTheme(roomId, t)}
          onGoHome={() => router.push('/')}
          onLeaveGame={handleLeaveGame}
          onOpenMenu={openMenu}
          menuBadge={chrome.inventory && myPlayer.inventory.length > 0}
          showThemeSelector={chrome.themes}
          onOpenGuide={inGameOrMode && activeBriefing ? reviewBriefing : guide.show}
        />
      </div>

      {status === 'error' && error && (
        <div className={`${isImmersiveBoard ? 'hidden lg:flex' : 'flex'} ${ui.alert} ${words.className} mx-auto mt-3 w-fit max-w-[calc(100%-32px)] items-center gap-3`}>
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> {error}
        </div>
      )}

      <div className={isImmersiveBoard
        ? 'mx-auto flex h-full min-h-0 w-full flex-1 flex-col gap-0 overflow-hidden p-0 lg:h-auto lg:min-h-0 lg:max-w-[1700px] lg:flex-row lg:gap-6 lg:p-6 lg:overflow-visible'
        : inLobby
          ? 'flex min-h-0 w-full flex-1'
          : `max-w-[1700px] mx-auto w-full flex flex-col lg:flex-row lg:gap-5 xl:gap-6 flex-1 lg:p-6 ${
            inWorld ? 'min-h-0 gap-0' : isFullScreenMatch ? 'p-2 gap-0' : `p-4 sm:p-6 gap-5 ${inGameOrMode ? 'pb-20' : ''}`
          }`}>
        <div className={inLobby ? 'hidden' : isImmersiveBoard ? 'hidden lg:block' : ''}>
          <LeftSidebar
            roomId={roomId}
            players={room.players}
            activePlayerId={activePlayer.id}
            leaderId={leaderPlayer.id}
            myPlayerId={myPlayer.id}
            canManage={myPlayer.isHost}
            roomType={room.roomType}
            inMatch={room.phase !== 'lobby'}
            onKickPlayer={(p) => roomStore.kickPlayer(roomId, p.id, myPlayer.id)}
          />
        </div>

        <main className={isImmersiveBoard
          ? 'relative flex min-h-0 w-full flex-1 flex-col space-y-0 overflow-hidden lg:block lg:min-w-0 lg:space-y-6 lg:overflow-visible'
          : inLobby
            ? 'relative min-w-0 flex-1'
            : inWorld
              ? 'relative min-h-0 min-w-0 flex-1 lg:space-y-6'
              : `flex-1 lg:space-y-6 ${isFullScreenMatch ? 'space-y-2' : 'space-y-6'}`}
          style={{ '--over': `${worldNotes.length * 40}px` } as React.CSSProperties}>
          {slimRow && (
            <div
              className={`flex items-center justify-between gap-2 lg:hidden ${inWorld ? 'relative z-10 px-3' : 'px-2'}`}
              style={{ paddingTop: inWorld ? 'max(8px, env(safe-area-inset-top))' : 'env(safe-area-inset-top)' }}
            >
              <VoicePill
                roomId={roomId}
                players={room.players}
                myPlayer={myPlayer}
                micLive={micIsLive(room, myPlayer)}
                isStranger={isStrangerRoom(room)}
                onMicOptIn={(optIn) => void roomStore.setMicOptIn(roomId, optIn)}
                iconWhenLive
              />
              <div className="flex items-center gap-2">
                {activeBriefing && (
                  <button
                    onClick={reviewBriefing}
                    aria-label="How does this game work?"
                    className={`${roomStyles.pill} ${words.className}`}
                    data-round="true"
                  >
                    <HelpCircle />
                  </button>
                )}
                <button
                  onClick={openMenu}
                  aria-label="Open menu"
                  className={`${roomStyles.pill} ${words.className}`}
                  data-round="true"
                >
                  <MoreVertical />
                </button>
              </div>
            </div>
          )}
          {worldNotes.length > 0 && <div className="relative z-10 flex flex-col items-center gap-2 px-3 pt-2 lg:flex-row lg:justify-center lg:pt-0">{worldNotes}</div>}
          <div className={hideOnPhone}>
            <VoiceCallBar
              roomId={roomId}
              players={room.players}
              myPlayer={myPlayer}
              duckRemote={isAttemptPhase && isMyTurn}
              autoMute={isAttemptPhase && !isMyTurn}
              micLive={micIsLive(room, myPlayer)}
              isStranger={isStrangerRoom(room)}
              onMicOptIn={(optIn) => void roomStore.setMicOptIn(roomId, optIn)}
              compact={isAttemptPhase}
              autoJoin={room.players.length >= 2}
            />
          </div>

          {/* On the board the same notice sits above the roll button instead. */}
          {!isImmersiveBoard && !inWorld && <LatecomerBanner room={room} player={myPlayer} />}

          {showGeminiMode && (
            <GeminiAiMasterStage
              room={room}
              activePlayer={activePlayer}
              myPlayer={myPlayer}
              onExit={() => setShowGeminiMode(false)}
            />
          )}

          {comingSoonTitle && (
            <Sheet
              title={comingSoonTitle}
              sub="This one is still being built. Start the Board Game or AI Master to play right now."
              onClose={() => setComingSoonTitle(null)}
              foot={
                <button onClick={() => setComingSoonTitle(null)} className={`${ui.go} ${ui.wide} ${title.className}`}>
                  Back to the lobby
                </button>
              }
            />
          )}

          {inLobby && (
            <RoomLobby
              room={room}
              myPlayer={myPlayer}
              onStartGame={handleStartMatch}
              onSelectMode={handleSelectMode}
              onOpenGuide={guide.show}
              onOpenMenu={openMenu}
              sheetOpen={showRoomSheet}
              onSheet={setShowRoomSheet}
              covered={guide.open || showBoardActions || showMobileFeed}
            />
          )}

          {/* The intro and the recap both carry their own, larger scoreboard,
              so the compact bar would just be a second copy on those screens. */}
          {room.roomType === 'team_battle' &&
            room.phase !== 'lobby' &&
            room.phase !== 'game_over' &&
            room.phase !== 'team_battle_intro' &&
            room.phase !== 'team_battle_recap' &&
            !inWorld && <BattleScoreboard room={room} />}

          {room.phase === 'team_battle_select' && (
            <TeamBattleGameSelect room={room} myPlayerId={myPlayer.id} />
          )}

          {room.phase === 'team_battle_intro' && (
            <TeamBattleIntro room={room} myPlayer={myPlayer} />
          )}

          {room.phase === 'team_battle_recap' && (
            <TeamBattleRecap room={room} myPlayer={myPlayer} onGoHome={() => router.push('/')} />
          )}

          {room.phase === 'qualifying_voice' && (
            <div className="space-y-6">
              {isMyTurn ? (
                holdForBriefing ? (
                  <BriefingHold />
                ) : (
                  <VoiceGameController
                    room={room}
                    activePlayer={activePlayer}
                    onCompleteTurn={handleMiniGameComplete('voice_arena')}
                  />
                )
              ) : (
                <SpectatorView
                  activePlayer={activePlayer}
                  live={room.liveState ?? null}
                  movingOnAt={room.phaseDeadline ?? null}
                  game="voice_arena"
                  label="is up next. Get ready to laugh"
                />
              )}
              {room.roomType !== 'team_battle' && <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />}
            </div>
          )}

          {room.phase === 'pitch_bird' && (
            <div className="space-y-6">
              {isMyTurn ? (
                holdForBriefing ? (
                  <BriefingHold />
                ) : (
                  <PitchBirdCanvas
                    player={activePlayer}
                    roomId={roomId}
                    onComplete={handleMiniGameComplete('pitch_bird')}
                  />
                )
              ) : (
                <BirdWatch activePlayer={activePlayer} live={room.liveState ?? null} movingOnAt={room.phaseDeadline ?? null} fill />
              )}
              {room.roomType !== 'team_battle' && (
                <div className="hidden lg:block">
                  <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />
                </div>
              )}
            </div>
          )}

          {room.phase === 'roast_intermission' && (
            <div className="space-y-6">
              <RoastIntermission
                room={room}
                activePlayer={activePlayer}
                myPlayer={myPlayer}
                replayClip={replayClip}
                onFinishRoast={handleFinishRoast}
              />
              {room.roomType !== 'team_battle' && <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />}
            </div>
          )}

          {room.phase === 'solfege' && (
            <div className="space-y-6">
              {isMyTurn ? (
                holdForBriefing ? (
                  <BriefingHold />
                ) : (
                  <SolfegeGame
                    player={activePlayer}
                    roomId={roomId}
                    onComplete={handleMiniGameComplete('solfege')}
                  />
                )
              ) : (
                <SpectatorView
                  activePlayer={activePlayer}
                  live={room.liveState ?? null}
                  movingOnAt={room.phaseDeadline ?? null}
                  game="solfege"
                  label="is on the karaoke mic"
                />
              )}
              {room.roomType !== 'team_battle' && <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />}
            </div>
          )}

          {room.phase === 'spelling_bee' && (
            <div className="space-y-6">
              {isMyTurn ? (
                holdForBriefing ? (
                  <BriefingHold />
                ) : (
                  <SpellingBeeGame
                    room={room}
                    activePlayer={activePlayer}
                    onCompleteTurn={handleMiniGameComplete('spelling_bee')}
                  />
                )
              ) : (
                <SpectatorView
                  activePlayer={activePlayer}
                  live={room.liveState ?? null}
                  movingOnAt={room.phaseDeadline ?? null}
                  game="spelling_bee"
                  label="has a word to spell"
                />
              )}
              {room.roomType !== 'team_battle' && <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />}
            </div>
          )}

          {room.phase === 'truth_or_bluff' && (
            <div className="space-y-6">
              <TruthOrBluffGame
                room={room}
                activePlayer={activePlayer}
                myPlayer={myPlayer}
                isMyTurn={isMyTurn}
                roomId={roomId}
              />
              {room.roomType !== 'team_battle' && <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />}
            </div>
          )}

          {room.phase === 'story_builder' && (
            <div className="space-y-6">
              <StoryBuilderGame
                room={room}
                activePlayer={activePlayer}
                myPlayer={myPlayer}
                isMyTurn={isMyTurn}
                roomId={roomId}
              />
            </div>
          )}

          {room.phase === 'debate' && (
            <div className="space-y-6">
              <DebateGame
                room={room}
                activePlayer={activePlayer}
                myPlayer={myPlayer}
                isMyTurn={isMyTurn}
                roomId={roomId}
              />
            </div>
          )}

          {room.phase === 'guess_the_voice' && (
            <div className="space-y-6">
              <GuessTheVoiceGame
                room={room}
                activePlayer={activePlayer}
                myPlayer={myPlayer}
                isMyTurn={isMyTurn}
                roomId={roomId}
              />
            </div>
          )}

          {room.phase === 'trivia_showdown' && (
            <div className="space-y-6">
              {isMyTurn ? (
                holdForBriefing ? (
                  <BriefingHold />
                ) : (
                  <TriviaShowdownGame
                    room={room}
                    activePlayer={activePlayer}
                    onCompleteTurn={handleMiniGameComplete('trivia_showdown')}
                  />
                )
              ) : (
                <QuizWatch room={room} activePlayer={activePlayer} live={room.liveState ?? null} movingOnAt={room.phaseDeadline ?? null} fill />
              )}
              {room.roomType !== 'team_battle' && (
                <div className="hidden lg:block">
                  <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />
                </div>
              )}
            </div>
          )}

          {room.phase === 'asteroid_defense' && (
            <div className="space-y-6">
              {isMyTurn ? (
                holdForBriefing ? (
                  <BriefingHold />
                ) : (
                  <AsteroidDefenseGame
                    room={room}
                    activePlayer={activePlayer}
                    onCompleteTurn={handleMiniGameComplete('asteroid_defense')}
                  />
                )
              ) : (
                <SpectatorView
                  activePlayer={activePlayer}
                  live={room.liveState ?? null}
                  movingOnAt={room.phaseDeadline ?? null}
                  game="asteroid_defense"
                  label="is guarding the station"
                />
              )}
              {room.roomType !== 'team_battle' && <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />}
            </div>
          )}

          {room.phase === 'chess_match' && (
            <div className="space-y-6">
              <ChessGame room={room} myPlayer={myPlayer} roomId={roomId} />
            </div>
          )}

          {room.phase === 'ludo_match' && (
            <div className="space-y-6">
              <LudoGame room={room} myPlayer={myPlayer} roomId={roomId} />
            </div>
          )}

          {room.phase === 'whot_match' && <WhotGame room={room} myPlayer={myPlayer} />}
          {room.phase === 'words_match' && <WordsGame room={room} myPlayer={myPlayer} />}

          {room.phase === 'ai_master_round' && (
            <div className="space-y-6">
              <AiMasterGame room={room} myPlayer={myPlayer} roomId={roomId} />
            </div>
          )}

          {room.phase === 'truth_or_dare_round' && (
            <TruthOrDareGame room={room} myPlayer={myPlayer} roomId={roomId} fill />
          )}

          {room.phase === 'powerup_shop' && (
            <div className="space-y-6">
              <PowerupShop
                roomId={roomId}
                myPlayer={myPlayer}
                myResult={(room.roundResults ?? []).find((r) => r.playerId === myPlayer.id) ?? null}
                closingAt={room.phaseDeadline ?? null}
                ready={(room.shopReady ?? []).includes(myPlayer.id)}
                waitingOn={room.players
                  .filter((p) => !(room.shopReady ?? []).includes(p.id) && p.id !== myPlayer.id)
                  .map((p) => p.name)}
                onDone={handleFinishShopping}
              />
              <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />
            </div>
          )}

          {/* Step 3 — move on the main board */}
          {isBoardPhase(room.phase) && (
            <RoadmapBoard
              room={room}
              activePlayer={activePlayer}
              meId={myPlayer.id}
              canPlay={isMyTurn}
              onNextTurn={handleFinishRoadmapTurn}
              immersive={isImmersiveBoard}
              onOpenActions={openMenu}
              notice={
                <>
                  <LatecomerBanner room={room} player={myPlayer} variant="pill" />
                  <WatchingPill watching={watching} floating={false} />
                </>
              }
              cornerControls={
                <VoicePill
                  roomId={roomId}
                  players={room.players}
                  myPlayer={myPlayer}
                  micLive={micIsLive(room, myPlayer)}
                  isStranger={isStrangerRoom(room)}
                  onMicOptIn={(optIn) => void roomStore.setMicOptIn(roomId, optIn)}
                />
              }
              holding={holding}
              onShown={onShown}
            />
          )}

          {room.phase === 'game_over' && <Ending room={room} myPlayer={myPlayer} onHome={() => router.push('/')} />}
        </main>

        {chrome.inventory && !inWorld && (
          <div className={isImmersiveBoard ? 'hidden lg:block' : ''}>
            <RightSidebar
              activePlayer={activePlayer}
              myPlayer={myPlayer}
              events={room.events ?? []}
              onUsePowerup={handleUsePowerup}
            />
          </div>
        )}
      </div>

      {!inLobby && !inWorld && !isImmersiveBoard && <WatchingPill watching={watching} />}

      <MobileBoardActions
        open={showBoardActions}
        roomId={roomId}
        currentTheme={currentTheme}
        showThemeSelector={chrome.themes}
        showInventory={chrome.inventory}
        inventory={myPlayer.inventory}
        isMyTurn={isMyTurn}
        canEndMatch={myPlayer.isHost && room.phase !== 'lobby'}
        micMuted={boardMicMuted}
        soundMuted={boardSoundMuted}
        onClose={() => setShowBoardActions(false)}
        onSelectTheme={(theme) => roomStore.setTheme(roomId, theme)}
        onOpenRoster={() => (inLobby ? setShowRoomSheet(true) : setShowMobilePlayers(true))}
        onOpenFeed={() => setShowMobileFeed(true)}
        onUsePowerup={handleUsePowerup}
        onOpenTrapPicker={() => setShowTrapPicker(true)}
        onToggleMic={() => setBoardMicMuted(speechEngine.toggleMicMute())}
        onToggleSound={() => setBoardSoundMuted(audioSFX.toggleMute())}
        onGoHome={() => router.push('/')}
        onLeave={handleLeaveGame}
        onEndMatch={() => roomStore.endMatch(roomId)}
        onOpenGuide={guide.show}
      />

      {/* Who is here, where there is no room beside the game to show it */}
      {showMobilePlayers && (
        <Sheet title="Players" sub={`${room.players.length} of ${MAX_PLAYERS} here`} onClose={() => setShowMobilePlayers(false)}>
          <div className="-mx-2.5">
            <Roster
              roomId={roomId}
              players={room.players}
              activePlayerId={activePlayer.id}
              leaderId={leaderPlayer.id}
              myPlayerId={myPlayer.id}
              roomType={room.roomType}
              inMatch={!inLobby}
              onKick={myPlayer.isHost ? (p) => roomStore.kickPlayer(roomId, p.id, myPlayer.id) : undefined}
            />
          </div>
        </Sheet>
      )}

      {showMobileFeed && (
        <Sheet title="What happened" onClose={() => setShowMobileFeed(false)}>
          <EventFeed events={room.events ?? []} />
        </Sheet>
      )}

      {showTrapPicker && (
        <TrapWordPicker
          roomId={roomId}
          activePlayer={activePlayer}
          myPlayer={myPlayer}
          onClose={() => setShowTrapPicker(false)}
        />
      )}

      {/* Driven by room.currentDare so the whole room sees the same dare, and a
          refresh mid-dare does not lose it. */}
      {room.currentDare && (() => {
        const target = room.players.find((p) => p.id === room.currentDare!.targetPlayerId);
        const challenger = room.players.find((p) => p.id === room.currentDare!.challengerPlayerId);
        if (!target || !challenger) return null;
        return (
          <PeerReviewDareModal
            dareText={room.currentDare!.dareText}
            targetPlayer={target}
            challengerPlayer={challenger}
            canJudge={myPlayer.id !== target.id}
            onResolveDare={handleResolveDare}
          />
        );
      })()}

      {briefingGame && (
        <MiniGameBriefing
          game={briefingGame}
          isReview={reviewingBriefing}
          onDismiss={(opts) => {
            setReviewingBriefing(false);
            dismissBriefing(opts);
          }}
          onWholeGuide={() => {
            setReviewingBriefing(false);
            dismissBriefing();
            guide.show();
          }}
        />
      )}

      <HowItWorks open={guide.open} onClose={guide.close} />

      {privateNotice && (
        <button onClick={() => setPrivateNotice(null)} className={`${roomStyles.secret} ${words.className}`}>
          <small>
            <EyeOff className="h-4 w-4" /> Only you can see this
          </small>
          <b>{plain(privateNotice)}</b>
          <small>Tap to put it away</small>
        </button>
      )}

      {pendingPowerup && (
        <PowerupTargetPicker
          item={pendingPowerup}
          candidates={room.players.filter(
            (p) => p.id !== myPlayer.id && p.connected !== false && !isSittingOut(room, p)
          )}
          onPick={handlePickTarget}
          onCancel={() => setPendingPowerup(null)}
        />
      )}
    </div>
  );
}

/**
 * The board, collapsed by default outside the board phase.
 *
 * It is ~600px tall — on a phone that pushed the actual mini-game controls off
 * screen during a round nobody spends looking at the map. Still one tap away
 * for anyone who wants to check positions.
 */
function BoardPeek({
  theme,
  players,
  activePlayerId,
}: {
  theme: MapTheme;
  players: Player[];
  activePlayerId: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`${roomStyles.peek} ${words.className}`}
      >
        <Map className="w-5 h-5" />
        <span>{open ? 'Hide the board' : 'Peek at the board'}</span>
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="animate-fadeIn">
          <MapRenderer theme={theme} players={players} activePlayerId={activePlayerId} defaultFollow="me" />
        </div>
      )}
    </div>
  );
}

/** Stands in for a mini-game while its first-time rules card is being read. */
function BriefingHold() {
  return (
    <div className={`${ui.kit} ${roomStyles.hold} ${words.className}`}>
      <b className={title.className}>Read the rules first</b>
      <p>Your turn starts when you close the card.</p>
    </div>
  );
}

function WaitingPanel({ activePlayer, label }: { activePlayer: Player; label: string }) {
  return (
    <div className="glass-card rounded-3xl p-8 border border-white/15 text-center space-y-4">
      <div className="flex justify-center">
        <AvatarIllustration avatar={activePlayer.avatar} size="xl" isSpeaking />
      </div>
      <h3 className="text-xl font-black text-white">
        {activePlayer.name} {label}
      </h3>
      <p className="text-xs text-gray-400">Hang tight, your turn is coming up.</p>
    </div>
  );
}

