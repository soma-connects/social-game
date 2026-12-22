'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import AwardsCeremony from '@/components/AwardsCeremony';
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
  loading: () => <div className="p-8 text-center text-cyan-400 font-bold animate-pulse">Loading Chess Arena...</div>,
});

const LudoGame = dynamic(() => import('@/components/ludo/LudoGame'), {
  loading: () => <div className="p-8 text-center text-amber-400 font-bold animate-pulse">Loading Ludo Arena...</div>,
});
import PowerupShop from '@/components/PowerupShop';
import RoadmapBoard from '@/components/RoadmapBoard';
import MobileBoardActions from '@/components/MobileBoardActions';
import TrapWordPicker from '@/components/TrapWordPicker';
import PeerReviewDareModal from '@/components/PeerReviewDareModal';
import AvatarIllustration from '@/components/AvatarIllustration';
import PlayerSafetyMenu from '@/components/PlayerSafetyMenu';
import VoiceCallBar from '@/components/VoiceCallBar';
import AiGameMasterBanner from '@/components/AiGameMasterBanner';
import GeminiAiMasterStage from '@/components/GeminiAiMasterStage';
import AiMasterGame from '@/components/AiMasterGame';
import BackgroundMusic from '@/components/BackgroundMusic';
import TruthOrDareGame from '@/components/TruthOrDareGame';
import SpectatorView from '@/components/SpectatorView';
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
import { MAX_PLAYERS, BOARD_GRAPH, BOARD_LENGTH, boardProgress, SHOP_ITEMS, ShopItem, getShopItem, getTeam, micIsLive, isStrangerRoom, getPhaseChrome } from '@/lib/gameRules';
import { GameModeId, ModeLaunchOptions } from '@/components/ModeSetupModal';
import PowerupTargetPicker from '@/components/PowerupTargetPicker';
import LatecomerBanner from '@/components/LatecomerBanner';
import VoicePill from '@/components/VoicePill';
import HowItWorks, { useHowItWorks } from '@/components/HowItWorks';
import { isSittingOut, latecomerPass, latecomerWhen, matchInProgress } from '@/lib/latecomers';
import MiniGameBriefing, { useMiniGameBriefing } from '@/components/MiniGameBriefing';
import { BRIEFINGS, PHASE_TO_BRIEFING, BriefingId } from '@/lib/miniGameBriefings';
import { audioSFX } from '@/lib/audioFeedback';
import { speechEngine } from '@/lib/speechService';
import { voiceChat } from '@/lib/voiceChat';
import { micStream } from '@/lib/micStream';
import {
  UserPlus,
  Sparkles,
  AlertTriangle,
  Trophy,
  RotateCcw,
  Users,
  ScrollText,
  Zap,
  X,
  Map,
  Package,
  ChevronDown,
  ShieldAlert,
} from 'lucide-react';

/** What each kind of tile is called on the board, for the fork choice. */
const FORK_TILE_NAMES: Record<string, string> = {
  normal: 'Safe zone',
  buff: 'Nitro Boost',
  debuff: 'Malfunction',
  dare: 'Dare',
  duel: 'Voice Duel',
  trap: 'Asteroid Field',
  bonus: 'Gold Mine',
  mystery: 'Mystery',
};

export default function GameRoomPage() {
  const params = useParams();
  const router = useRouter();
  const roomId = ((params?.roomId as string) || 'NJA-ROOM').toUpperCase();

  const [snapshot, setSnapshot] = useState<RoomSnapshot>({ room: null, status: 'connecting', error: null });
  const [showTrapPicker, setShowTrapPicker] = useState(false);
  const [showMobilePlayers, setShowMobilePlayers] = useState(false);
  /** Mute/report target opened from the phone roster, the only player list a phone has. */
  const [rosterSafetyTarget, setRosterSafetyTarget] = useState<Player | null>(null);
  const [showMobileFeed, setShowMobileFeed] = useState(false);
  const [showMobileInventory, setShowMobileInventory] = useState(false);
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
  // A private note is for the moment it is about. It had no timeout and
  // followed its owner into the next game, covering the Truth or Dare wheel.
  useEffect(() => {
    if (!privateNotice) return;
    const timer = setTimeout(() => setPrivateNotice(null), 10_000);
    return () => clearTimeout(timer);
  }, [privateNotice]);
  useEffect(() => {
    setPrivateNotice(null);
  }, [snapshot.room?.phase]);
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

  const { room, status, error } = snapshot;

  useEffect(() => {
    if (snapshot.room?.phase !== 'roadmap_turn' && snapshot.room?.phase !== 'branch_choice') {
      setShowBoardActions(false);
    }
  }, [snapshot.room?.phase]);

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

  const handleLeaveGame = useCallback(async () => {
    if (myPlayerId) await roomStore.leaveRoom(roomId, myPlayerId);
    voiceChat.leave();
    micStream.stop();
    router.push('/');
  }, [roomId, myPlayerId, router]);

  const handleJoinAsGuest = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const name = guestNameInput.trim();
      if (!name) return;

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
    [guestNameInput, roomId]
  );

  // ------------------------------------------------------------- connecting

  if (!room && status === 'connecting') {
    return (
      <div className="min-h-screen flex items-center justify-center text-white bg-partyDark">
        <div className="text-center space-y-3">
          <div className="animate-spin text-5xl">🎙️</div>
          <p className="text-sm font-mono text-partyYellow">CONNECTING TO ROOM {roomId}…</p>
        </div>
      </div>
    );
  }

  if (!room || status === 'missing') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-partyDark">
        <div className="glass-card max-w-md w-full rounded-3xl p-8 border border-amber-500/50 space-y-5 text-center">
          <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto" />
          <h2 className="text-2xl font-black text-white">ROOM {roomId} IS NOT OPEN</h2>
          <p className="text-sm text-gray-300">
            The host may have closed it, or the server restarted. Ask for a fresh link, or start your own room.
          </p>
          <button
            onClick={() => router.push('/')}
            className="w-full bg-partyYellow hover:bg-yellow-400 text-partyDark font-black text-base py-3.5 rounded-2xl flex items-center justify-center gap-2 transition-all"
          >
            <RotateCcw className="w-5 h-5" />
            <span>BACK TO HOME</span>
          </button>
        </div>
      </div>
    );
  }

  const myPlayer = room.players.find((p) => p.id === myPlayerId);

  // ------------------------------------------------------------- guest join

  if (!myPlayer) {
    // In the lobby the server hands a departed player's seat to whoever is at
    // the door, so count only the people still here — counting everyone said
    // "full" to a newcomer the server would have let in.
    const isFull =
      room.phase === 'lobby'
        ? room.players.filter((p) => p.connected !== false || p.isLocal).length >= MAX_PLAYERS
        : room.players.length >= MAX_PLAYERS;
    const hostName = room.players.find((p) => p.isHost)?.name || room.players[0]?.name || 'The host';
    // Said before they join, not discovered after: someone arriving mid-match
    // watches until the next round or match. See latecomers.ts.
    const lateTicket = matchInProgress(room) ? latecomerPass(room) : null;
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-partyDark relative overflow-hidden">
        <div className="glass-card max-w-md w-full rounded-3xl p-6 sm:p-8 border border-partyYellow/40 space-y-6 text-center shadow-2xl relative z-10 backdrop-blur-xl bg-slate-900/80">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 bg-partyYellow/20 text-partyYellow px-3 py-1 rounded-full text-xs font-black tracking-wider border border-partyYellow/30">
              <Sparkles className="w-3.5 h-3.5" /> JOINING ROOM: {roomId}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white">JOIN AS GUEST PLAYER</h2>
            <p className="text-xs text-gray-300">
              {hostName} invited you to the Voice Party Roadmap Game.
            </p>
          </div>

          {lateTicket && !isFull && (
            <div className="p-4 rounded-2xl bg-partyCyan/10 border border-partyCyan/40 text-left space-y-1">
              <p className="text-sm font-black text-white">⏳ A MATCH IS ALREADY ON</p>
              <p className="text-xs text-cyan-100/85 leading-snug">
                You can join now and watch. You&apos;ll get your first turn {latecomerWhen(lateTicket)} — the
                game brings you in by itself.
              </p>
            </div>
          )}

          {isFull ? (
            <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/50 text-sm text-amber-200">
              This room is full ({MAX_PLAYERS} players). Ask the host to start a new one.
            </div>
          ) : (
            <form onSubmit={handleJoinAsGuest} className="space-y-4 text-left">
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-gray-300 uppercase tracking-wider block">
                  ENTER YOUR PLAYER NAME:
                </label>
                <input
                  type="text"
                  placeholder="e.g. Sisi Vibe, Sharp Guy…"
                  value={guestNameInput}
                  onChange={(e) => setGuestNameInput(e.target.value)}
                  maxLength={20}
                  required
                  className="w-full bg-partyDark/90 border border-white/25 rounded-2xl px-5 py-3.5 text-base text-white placeholder-gray-500 focus:outline-none focus:border-emerald-400 font-bold"
                />
              </div>

              {joinError && (
                <p className="text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-xl px-3 py-2">
                  {joinError}
                </p>
              )}

              <button
                type="submit"
                disabled={isJoining || !guestNameInput.trim()}
                className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-partyDark font-black text-base py-4 rounded-2xl flex items-center justify-center gap-2 transition-all shadow-xl glow-emerald"
              >
                <UserPlus className="w-5 h-5" />
                <span>
                  {isJoining ? 'JOINING…' : lateTicket ? 'JOIN & WATCH' : `JOIN AS PLAYER ${room.players.length + 1}`}
                </span>
              </button>
            </form>
          )}

          {/* People arriving from a WhatsApp link never see the home page, so
              the walkthrough is offered here too. */}
          <button
            type="button"
            onClick={guide.show}
            className="w-full text-xs font-black text-partyCyan hover:text-white transition"
          >
            ❓ NEW HERE? SEE HOW IT WORKS (30 SEC)
          </button>
        </div>
        <HowItWorks open={guide.open} onClose={guide.close} />
      </div>
    );
  }

  // ------------------------------------------------------------------- game

  const activePlayer = room.players[room.activePlayerIndex] || room.players[0];
  const leaderPlayer = [...room.players].sort((a, b) => b.score - a.score)[0] || room.players[0];
  const currentTheme: MapTheme = room.theme || 'forest';
  const isMyTurn = activePlayer?.id === myPlayer.id || Boolean(activePlayer?.isLocal && myPlayer.isHost);
  /** Items are spent on your own turn on the board, nowhere else — the server agrees. */
  const itemsUsable = isMyTurn && room.phase === 'roadmap_turn';
  /** Which of the roadmap's controls this phase actually has a use for. */
  const chrome = getPhaseChrome(room.phase, room.roomType);
  const isImmersiveBoard =
    (room.phase === 'roadmap_turn' || room.phase === 'branch_choice') &&
    (room.roomType === 'board_game' || room.roomType == null);

  // ── Music between the big screens ─────────────────────────────────────────
  //
  // The lobby, board, Ludo, Chess and the Team Battle intro carry their own
  // tracks. Everything in between used to be silent, because the mini-game
  // track was listed in soundtrack.ts and never played anywhere.
  //
  // The rule is: nobody's mic is judged over music. PitchBird and Karaoke read
  // the pitch of the voice and speech recognition reads the words, and a phone
  // speaker playing a beat right next to its own mic gets into both. So the
  // track is silent for whoever is performing, very low for the people
  // watching them, and at its normal (already quiet) level on screens where
  // nobody is being judged at all.
  const debate = room.debateState;
  const story = room.storyBuilderState;
  const onTheMic = (() => {
    switch (room.phase) {
      case 'story_builder':
        // Everyone adds a line in turn, and the line is transcribed.
        return story?.phase === 'speaking' && room.players[story.currentPlayerIndex]?.id === myPlayer.id;
      case 'debate':
        return (
          (debate?.phase === 'p1_speaking' && debate.player1Id === myPlayer.id) ||
          (debate?.phase === 'p2_speaking' && debate.player2Id === myPlayer.id)
        );
      default:
        return isMyTurn;
    }
  })();
  const WATCHING_LEVEL = 0.5;
  const music: { screen: 'mini_game' | 'asteroid_defense' | 'team_battle'; level: number } | null = (() => {
    switch (room.phase) {
      // The Team Battle intro plays the crew track itself; the draft and the
      // final recap carry it on rather than going silent.
      case 'team_battle_select':
      case 'team_battle_recap':
        return { screen: 'team_battle', level: 1 };
      case 'powerup_shop':
      case 'roast_intermission':
      case 'truth_or_dare_round':
        return { screen: 'mini_game', level: 1 };
      case 'qualifying_voice':
      case 'pitch_bird':
      case 'solfege':
      case 'spelling_bee':
      case 'trivia_showdown':
      case 'truth_or_bluff':
      case 'story_builder':
      case 'debate':
        return { screen: 'mini_game', level: onTheMic ? 0 : WATCHING_LEVEL };
      case 'asteroid_defense':
        // The performer's screen plays this track itself; the room gets it low.
        return isMyTurn ? null : { screen: 'asteroid_defense', level: WATCHING_LEVEL };
      // Guess the Voice is played on a disguised recording, and music under it
      // makes the one thing the room is listening to harder to hear. The AI
      // Master talks through every round. Both stay silent.
      default:
        return null;
    }
  })();

  const handleStartMatch = () => {
    audioSFX.playNollywoodBrass();
    roomStore.startMatch(roomId);
  };

  const handleSelectMode = async (mode: GameModeId, options?: ModeLaunchOptions) => {
    if (mode === 'board') {
      // Team mode is a room setting, and nothing used to switch it back off:
      // picking the Board Game after setting up crews launched Team Battle.
      if (room.roomType === 'team_battle') await roomStore.setTeamMode(roomId, false);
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
      };
      await roomStore.startChessMatch(roomId, chess.mode, chess.timeControl, chess.botDifficulty);
    } else if (mode === 'ludo') {
      audioSFX.playChoiSuccess();
      await roomStore.startLudoMatch(roomId, options?.ludo?.humanSeats);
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
    roomStore
      .usePowerup(roomId, powerupId)
      .then((res) => {
        // Where a mine went is told to the planter alone, in the response —
        // it is deliberately absent from room state, which every browser in the
        // room can read. Without this the player who paid 130 coins would have
        // no idea anything had happened.
        if (typeof res?.minePlantedAt === 'number') {
          // In spaces from where you stand: the space's id is not a number
          // printed anywhere on the board.
          // From whoever planted it — on a pass-and-play turn that is not the host.
          const ahead = boardProgress(res.minePlantedAt) - boardProgress(activePlayer.boardPosition);
          setPrivateNotice(`💥 Mine buried ${ahead} space${ahead === 1 ? '' : 's'} ahead of you. Only you know.`);
        }
      })
      .catch((err) => setPrivateNotice(err?.message ?? 'That powerup did not work'));
  };

  const handlePickTarget = (target: Player) => {
    if (!pendingPowerup) return;
    audioSFX.playPowerUpZap();
    roomStore.usePowerup(roomId, pendingPowerup.id, target.id);
    setPendingPowerup(null);
  };

  const handleResolveDare = (passed: boolean) => {
    if (room.currentDare) {
      roomStore.resolveDare(roomId, room.currentDare.targetPlayerId, passed);
    }
  };

  return (
    <div className={isImmersiveBoard
      ? 'relative flex h-[100dvh] min-h-[100dvh] flex-col overflow-hidden bg-partyDark text-white lg:min-h-screen lg:h-auto lg:overflow-visible'
      : 'min-h-screen flex flex-col bg-partyDark text-white'}>
      <div className={isImmersiveBoard ? 'hidden lg:block' : ''}>
        <GameHeader
          roomId={roomId}
          currentTheme={currentTheme}
          onSelectTheme={(t) => roomStore.setTheme(roomId, t)}
          onOpenTrapPicker={() => setShowTrapPicker(true)}
          onGoHome={() => router.push('/')}
          onLeaveGame={handleLeaveGame}
          onEndMatch={() => roomStore.endMatch(roomId)}
          canEndMatch={myPlayer.isHost && room.phase !== 'lobby'}
          showThemeSelector={chrome.themes && myPlayer.isHost}
          onOpenGuide={guide.show}
        />
      </div>

      {status === 'error' && error && (
        <div className={`${isImmersiveBoard ? 'hidden lg:flex' : 'flex'} bg-amber-500/20 border-b border-amber-500/50 text-amber-200 text-xs font-bold px-4 py-2 text-center items-center justify-center gap-2`}>
          <AlertTriangle className="w-3.5 h-3.5" /> {error}
        </div>
      )}

      <div className={isImmersiveBoard
        ? 'mx-auto flex h-full min-h-0 w-full flex-1 flex-col gap-0 overflow-hidden p-0 lg:h-auto lg:min-h-0 lg:max-w-[1700px] lg:flex-row lg:gap-6 lg:p-6 lg:overflow-visible'
        : 'max-w-[1700px] mx-auto w-full p-4 sm:p-6 pb-28 sm:pb-28 lg:pb-6 flex flex-col lg:flex-row gap-5 xl:gap-6 flex-1'}>
        <div className={isImmersiveBoard ? 'hidden lg:block' : ''}>
          <LeftSidebar
            roomId={roomId}
            players={room.players}
            activePlayerId={activePlayer.id}
            leaderId={leaderPlayer.id}
            myPlayerId={myPlayer.id}
            canManage={myPlayer.isHost}
            roomType={room.roomType}
            inMatch={room.phase !== 'lobby'}
            onKickPlayer={(p) => {
              // One tap used to remove somebody, right next to SWAP.
              if (window.confirm(`Remove ${p.name} from the room?`)) void roomStore.kickPlayer(roomId, p.id, myPlayer.id);
            }}
          />
        </div>

        <main className={isImmersiveBoard
          ? 'flex min-h-0 w-full flex-1 flex-col space-y-0 overflow-hidden lg:block lg:flex-1 lg:min-w-0 lg:space-y-6 lg:overflow-visible'
          : 'flex-1 space-y-6'}>
          <div className={isImmersiveBoard ? 'hidden lg:block' : ''}>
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
          {!isImmersiveBoard && <LatecomerBanner room={room} player={myPlayer} />}

          {showGeminiMode && (
            <GeminiAiMasterStage
              room={room}
              activePlayer={activePlayer}
              myPlayer={myPlayer}
              onExit={() => setShowGeminiMode(false)}
            />
          )}

          {comingSoonTitle && (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
              <div className="glass-card rounded-3xl p-6 sm:p-8 max-w-md w-full border border-partyYellow text-center space-y-4">
                <div className="text-4xl">🚀</div>
                <h3 className="text-xl font-black text-white">{comingSoonTitle}</h3>
                <p className="text-xs text-gray-300">
                  This dedicated mode feature is currently in active development for the next update. Launch Board Game or AI Master Mode to play right now!
                </p>
                <button
                  onClick={() => setComingSoonTitle(null)}
                  className="w-full bg-partyYellow text-partyDark font-black text-sm py-3.5 rounded-xl hover:bg-yellow-400 transition-all shadow-lg"
                >
                  BACK TO LOBBY
                </button>
              </div>
            </div>
          )}

          {room.phase === 'lobby' && (
            <RoomLobby
              room={room}
              myPlayer={myPlayer}
              onStartGame={handleStartMatch}
              onSelectMode={handleSelectMode}
              onOpenGuide={guide.show}
            />
          )}

          {/* The intro and the recap both carry their own, larger scoreboard,
              so the compact bar would just be a second copy on those screens. */}
          {room.roomType === 'team_battle' &&
            room.phase !== 'lobby' &&
            room.phase !== 'game_over' &&
            room.phase !== 'team_battle_intro' &&
            room.phase !== 'team_battle_recap' && <BattleScoreboard room={room} />}

          {room.phase === 'team_battle_select' && (
            <TeamBattleGameSelect room={room} myPlayerId={myPlayer.id} />
          )}

          {room.phase === 'team_battle_intro' && (
            <TeamBattleIntro room={room} myPlayer={myPlayer} />
          )}

          {room.phase === 'team_battle_recap' && (
            <TeamBattleRecap
              room={room}
              myPlayer={myPlayer}
              onGoHome={() => router.push('/')}
              onBackToLobby={() => void roomStore.endMatch(roomId)}
            />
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
                  label="is in the Voice Arena"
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
                <SpectatorView
                  activePlayer={activePlayer}
                  live={room.liveState ?? null}
                  movingOnAt={room.phaseDeadline ?? null}
                  label="is flying in PitchBird 🐦"
                />
              )}
              {room.roomType !== 'team_battle' && <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />}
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
                  label="is on the karaoke mic 🎵"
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
                  label="is spelling in the Spelling Bee 🐝"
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
                <SpectatorView
                  activePlayer={activePlayer}
                  live={room.liveState ?? null}
                  movingOnAt={room.phaseDeadline ?? null}
                  label="is answering Trivia in Trivia Showdown 🧠"
                />
              )}
              {room.roomType !== 'team_battle' && <BoardPeek theme={currentTheme} players={room.players} activePlayerId={activePlayer.id} />}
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
                  label="is defending the station from ASTEROIDS ☄️"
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

          {room.phase === 'ai_master_round' && (
            <div className="space-y-6">
              <AiMasterGame room={room} myPlayer={myPlayer} roomId={roomId} />
            </div>
          )}

          {room.phase === 'truth_or_dare_round' && (
            <div className="space-y-6">
              <TruthOrDareGame room={room} myPlayer={myPlayer} roomId={roomId} />
            </div>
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
          {(room.phase === 'roadmap_turn' || room.phase === 'branch_choice') && (
            <>
              <RoadmapBoard
                room={room}
                activePlayer={activePlayer}
                canRoll={isMyTurn && room.phase === 'roadmap_turn'}
                onNextTurn={handleFinishRoadmapTurn}
                immersive={isImmersiveBoard}
                onOpenActions={() => setShowBoardActions(true)}
                notice={<LatecomerBanner room={room} player={myPlayer} variant="pill" />}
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
              />
              {room.phase === 'branch_choice' && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
                  <div className="bg-slate-900 border border-partyYellow rounded-3xl p-6 max-w-md w-full text-center space-y-6 shadow-2xl">
                    <Map className="w-12 h-12 text-partyYellow mx-auto animate-bounce" />
                    <h2 className="text-2xl font-black text-white">FORK IN THE ROAD!</h2>
                    {/* This card covers the board's own clock. */}
                    <ForkClock deadline={room.rollDeadline ?? null} />
                    {isMyTurn ? (
                      <>
                        <p className="text-gray-300">Choose your path wisely to proceed.</p>
                        <div className="flex flex-col gap-3">
                          {BOARD_GRAPH[activePlayer.boardPosition]?.next.map((nextId) => {
                            if (!BOARD_GRAPH[nextId]) return null;
                            // The space right after a fork is always an unmarked
                            // filler, so judging the path by it called every
                            // path safe. Look down the road to the first real
                            // tile, and name it the way the board does.
                            let landmark = nextId;
                            let steps = 1;
                            while (BOARD_GRAPH[landmark]?.type === 'empty' && BOARD_GRAPH[landmark].next.length === 1 && steps < 12) {
                              landmark = BOARD_GRAPH[landmark].next[0];
                              steps++;
                            }
                            const node = BOARD_GRAPH[landmark];
                            const isRisky = node.type === 'debuff' || node.type === 'trap' || node.type === 'duel';
                            return (
                              <button
                                key={nextId}
                                onClick={() => {
                                  audioSFX.playPop();
                                  void roomStore.send(roomId, { action: 'choose_branch', nodeId: nextId });
                                }}
                                className={`w-full py-4 px-6 rounded-2xl font-black text-white transition-all transform hover:scale-105 active:scale-95 border-2 flex justify-between items-center gap-3 ${
                                  isRisky
                                    ? 'bg-red-500/20 border-red-500 hover:bg-red-500/40 text-red-200'
                                    : 'bg-emerald-500/20 border-emerald-500 hover:bg-emerald-500/40 text-emerald-200'
                                }`}
                              >
                                <span>{isRisky ? '💀 RISKY PATH' : '🌱 SAFER PATH'}</span>
                                <span className="opacity-80 text-xs text-right">
                                  {FORK_TILE_NAMES[node.type] ?? 'Tile'} #{landmark}
                                  <span className="block opacity-70">{steps} space{steps === 1 ? '' : 's'} away</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    ) : (
                      <p className="text-gray-300">Waiting for {activePlayer.name} to choose a path...</p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {room.phase === 'game_over' && room.winner && (() => {
            // In team mode the crew takes the win, with the player who crossed
            // the line credited underneath.
            const team = room.roomType === 'team_battle' && room.winningTeam ? getTeam(room.winningTeam) : null;
            const crew = team ? room.players.filter((p) => p.teamId === team.id) : [];

            return (
              <div
                className="glass-card rounded-3xl p-8 border text-center space-y-5 glow-yellow"
                style={{ borderColor: team ? team.color : undefined }}
              >
                <Trophy
                  className="w-16 h-16 mx-auto animate-bounce"
                  style={{ color: team ? team.color : '#FFD000' }}
                />
                <h2 className="text-4xl font-black text-white">
                  {team ? `${team.icon} ${team.name.toUpperCase()} WINS!` : `${room.winner.name} WINS!`}
                </h2>

                {team ? (
                  <>
                    <div className="flex justify-center flex-wrap gap-3">
                      {crew.map((member) => (
                        <div key={member.id} className="text-center">
                          <AvatarIllustration avatar={member.avatar} variant="card" size="sm" />
                          <p className="text-[11px] font-black text-white mt-1">{member.name}</p>
                        </div>
                      ))}
                    </div>
                    <p className="text-sm font-bold" style={{ color: team.color }}>
                      Crew total: {crew.reduce((sum, m) => sum + m.score, 0)} points
                    </p>
                    <p className="text-xs text-gray-300">
                      {room.winner.name} crossed the finish line
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex justify-center">
                      <AvatarIllustration avatar={room.winner.avatar} variant="card" size="md" />
                    </div>
                    <p className="text-sm text-partyCyan font-bold">
                      Final score: {room.winner.score} points
                    </p>
                  </>
                )}

                {/* The bit people stay for. Everything here was already being
                    tracked during the match and used to be discarded at the
                    whistle along with the reason to argue about it. */}
                {(room.awards ?? []).length > 0 && (
                  <div className="pt-2 border-t border-white/10">
                    <AwardsCeremony awards={room.awards ?? []} players={room.players} />
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  {myPlayer.isHost ? (
                    <button
                      onClick={() => roomStore.endMatch(roomId)}
                      className="w-full sm:w-auto bg-partyYellow hover:bg-yellow-400 text-partyDark font-black text-base px-8 py-3.5 rounded-2xl transition-all"
                    >
                      BACK TO LOBBY
                    </button>
                  ) : (
                    <p className="text-xs text-gray-300 font-bold">
                      Waiting for the host to take everyone back to the lobby…
                    </p>
                  )}

                  <button
                    onClick={() => router.push('/')}
                    className={`w-full sm:w-auto font-black text-base px-8 py-3.5 rounded-2xl transition-all ${
                      myPlayer.isHost
                        ? 'glass-pill hover:bg-white/15 text-gray-200 border border-white/20'
                        : 'bg-partyYellow hover:bg-yellow-400 text-partyDark'
                    }`}
                  >
                    BACK TO HOME
                  </button>
                </div>
              </div>
            );
          })()}
        </main>

        {chrome.inventory && (
          <div className={isImmersiveBoard ? 'hidden lg:block' : ''}>
            <RightSidebar
              activePlayer={activePlayer}
              myPlayer={myPlayer}
              events={room.events ?? []}
              onUsePowerup={handleUsePowerup}
              itemsUsable={itemsUsable}
            />
          </div>
        )}
      </div>

      <MobileBoardActions
        open={showBoardActions && isImmersiveBoard}
        roomId={roomId}
        currentTheme={currentTheme}
        showThemeSelector={chrome.themes && myPlayer.isHost}
        showInventory={chrome.inventory}
        inventory={myPlayer.inventory}
        isMyTurn={itemsUsable}
        canEndMatch={myPlayer.isHost && room.phase !== 'lobby'}
        micMuted={boardMicMuted}
        soundMuted={boardSoundMuted}
        onClose={() => setShowBoardActions(false)}
        onSelectTheme={(theme) => roomStore.setTheme(roomId, theme)}
        onOpenRoster={() => setShowMobilePlayers(true)}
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

      {/* Mobile-Only Bottom Action Bar (Keeps mobile game view 100% clean & decluttered!) */}
      {!isImmersiveBoard && <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-900/95 border-t border-white/15 p-2 px-4 flex items-center justify-around backdrop-blur-xl shadow-2xl">
        <button
          onClick={() => setShowMobilePlayers(true)}
          className="flex flex-col items-center gap-0.5 text-gray-300 hover:text-partyYellow active:scale-95 transition-all"
        >
          <Users className="w-5 h-5 text-partyYellow" />
          <span className="text-[10px] font-black uppercase">ROSTER ({room.players.length})</span>
        </button>

        <button
          onClick={() => setShowMobileFeed(true)}
          className="flex flex-col items-center gap-0.5 text-gray-300 hover:text-partyCyan active:scale-95 transition-all"
        >
          <ScrollText className="w-5 h-5 text-partyCyan" />
          <span className="text-[10px] font-black uppercase">FEED ({room.events?.length ?? 0})</span>
        </button>

        {/* Replaces the old TRAPS shortcut. Traps are armed from the header and
            almost nobody used the button, while the inventory — which decides
            whether you can act on your turn — had no route at all on a phone:
            RightSidebar is `hidden lg:block`, so below 1024px it never renders.

            Hidden on the standalone boards, which have no powerups to hold. */}
        {chrome.inventory && (
        <button
          onClick={() => setShowMobileInventory(true)}
          className="flex flex-col items-center gap-0.5 text-gray-300 hover:text-partyPink active:scale-95 transition-all relative"
        >
          <Package className="w-5 h-5 text-partyPink" />
          <span className="text-[10px] font-black uppercase">ITEMS ({myPlayer.inventory.length})</span>
          {myPlayer.inventory.length > 0 && (
            <span className="absolute -top-1 right-1 w-2 h-2 rounded-full bg-partyPink animate-pulse" />
          )}
        </button>
        )}
      </div>}

      {/* Mobile inventory. Same powerups and the same rules as the desktop
          sidebar, including the target picker for the offensive items. */}
      {showMobileInventory && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md animate-fadeIn lg:hidden">
          <div className="glass-card rounded-t-3xl sm:rounded-3xl p-5 border border-partyPink/50 w-full sm:max-w-md space-y-4 bg-slate-900/95 shadow-2xl max-h-[80vh] overflow-y-auto pb-8">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Package className="w-5 h-5 text-partyPink" /> YOUR ITEMS
              </h3>
              <button
                onClick={() => setShowMobileInventory(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-[11px] text-gray-400">
              {itemsUsable ? 'Your turn — items can be used now.' : 'Items can be used on your own turn on the board.'}
            </p>

            {(() => {
              const owned = SHOP_ITEMS.map((item) => ({
                item,
                count: myPlayer.inventory.filter((i) => i === item.id).length,
              })).filter((entry) => entry.count > 0);

              if (owned.length === 0) {
                return (
                  <div className="p-5 rounded-2xl bg-white/5 border border-white/10 text-center space-y-1">
                    <p className="text-xs font-bold text-gray-300">Nothing yet</p>
                    <p className="text-[10px] text-gray-400">Buy powerups in the shop between rounds.</p>
                  </div>
                );
              }

              return (
                <div className="space-y-2">
                  {owned.map(({ item, count }) => (
                    <button
                      key={item.id}
                      disabled={!itemsUsable}
                      onClick={() => {
                        setShowMobileInventory(false);
                        handleUsePowerup(item.id);
                      }}
                      className="w-full flex items-center gap-3 p-3 rounded-2xl border border-white/15 bg-white/5 enabled:hover:border-partyPink enabled:active:scale-[0.98] disabled:opacity-40 transition text-left"
                    >
                      <span className="text-2xl shrink-0">{item.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-black text-sm text-white truncate">
                          {item.name} {count > 1 && <span className="text-partyPink">x{count}</span>}
                        </span>
                        <span className="block text-[10px] text-gray-400 leading-snug">{item.description}</span>
                      </span>
                      {item.target === 'opponent' && (
                        <span className="text-[9px] font-black text-partyYellow border border-partyYellow/40 rounded-full px-1.5 py-0.5 shrink-0">
                          PICK
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Mobile Player Roster Pop-up Modal */}
      {showMobilePlayers && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn lg:hidden">
          <div className="glass-card rounded-3xl p-5 border border-partyYellow/50 max-w-md w-full space-y-4 bg-slate-900/95 relative shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-partyYellow" /> PLAYERS ({room.players.length}/{MAX_PLAYERS})
              </h3>
              <button
                onClick={() => setShowMobilePlayers(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {room.players.map((player) => {
                const isTurn = player.id === activePlayer.id;
                const isLeader = player.id === leaderPlayer.id && player.score > 0;
                const isMe = player.id === myPlayer.id;

                return (
                  <div
                    key={player.id}
                    className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                      isTurn
                        ? 'bg-partyPurple/40 border-partyCyan shadow-lg'
                        : 'bg-white/5 border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <AvatarIllustration avatar={player.avatar} size="sm" isSpeaking={isTurn} />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="font-extrabold text-xs text-white">{player.name}</h4>
                          {isMe && <span className="bg-partyCyan text-partyDark text-[8px] px-1 rounded font-black">YOU</span>}
                          {isLeader && <span>👑</span>}
                        </div>
                        {chrome.inventory && (
                          <p className="text-[10px] text-partyYellow font-mono">
                            {boardProgress(player.boardPosition)}/{BOARD_LENGTH} on the road
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-black text-partyYellow font-mono">{player.score} pts</span>
                      {!isMe && (
                        <button
                          onClick={() => setRosterSafetyTarget(player)}
                          aria-label={`Mute or report ${player.name}`}
                          className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 active:scale-95"
                        >
                          <ShieldAlert className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              onClick={() => setShowMobilePlayers(false)}
              className="w-full bg-partyYellow text-partyDark font-black text-sm py-3 rounded-xl"
            >
              CLOSE
            </button>
          </div>
        </div>
      )}

      {rosterSafetyTarget && (
        <PlayerSafetyMenu player={rosterSafetyTarget} roomId={roomId} onClose={() => setRosterSafetyTarget(null)} />
      )}

      {/* Mobile Event Feed Pop-up Modal */}
      {showMobileFeed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn lg:hidden">
          <div className="glass-card rounded-3xl p-5 border border-partyCyan/50 max-w-md w-full space-y-4 bg-slate-900/95 relative shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <ScrollText className="w-5 h-5 text-partyCyan" /> LIVE GAME FEED
              </h3>
              <button
                onClick={() => setShowMobileFeed(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
              {(room.events ?? []).length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-4">No game events yet.</p>
              ) : (
                (room.events ?? []).map((ev) => (
                  <div
                    key={ev.id}
                    className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-200 font-bold flex items-start gap-2"
                  >
                    <span>{ev.type === 'buff' ? '🚀' : ev.type === 'debuff' ? '💥' : ev.type === 'social' ? '🤣' : '🎮'}</span>
                    <span>{ev.text}</span>
                  </div>
                ))
              )}
            </div>

            <button
              onClick={() => setShowMobileFeed(false)}
              className="w-full bg-partyCyan text-partyDark font-black text-sm py-3 rounded-xl"
            >
              CLOSE
            </button>
          </div>
        </div>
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
            // Watchers who joined mid-match do not judge; the server agrees.
            canJudge={myPlayer.id !== target.id && !isSittingOut(room, myPlayer)}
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
        />
      )}

      <HowItWorks open={guide.open} onClose={guide.close} />

      {/* Kept at one place in the tree so it stays mounted from screen to
          screen: going from a mini-game to the recap to the shop carries on the
          same track instead of restarting it each time. */}
      {music && <BackgroundMusic screen={music.screen} level={music.level} raised />}

      {privateNotice && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[60] w-full max-w-xs px-4">
          <button
            onClick={() => setPrivateNotice(null)}
            className="w-full text-left glass-card rounded-2xl border border-amber-400/50 bg-slate-900/95 px-4 py-3 shadow-2xl animate-fadeIn"
          >
            <p className="text-[10px] font-black uppercase tracking-wider text-amber-300">
              For your eyes only
            </p>
            <p className="text-sm font-bold text-white mt-0.5">{privateNotice}</p>
            <p className="text-[10px] text-gray-400 mt-1">Tap to dismiss</p>
          </button>
        </div>
      )}

      {/* Lets anyone pull the rules back up without waiting for the game to
          come round again. Hidden once the briefing itself is open, and on the
          phone board, where it would sit on the roll button's stack; the
          board's ⋮ menu has the guide instead. */}
      {inGameOrMode && !briefingGame && activeBriefing && (
        <button
          onClick={() => {
            setReviewingBriefing(true);
            openBriefing(activeBriefing);
          }}
          aria-label="How does this game work?"
          title="How does this game work?"
          className={`${isImmersiveBoard ? 'hidden lg:block' : ''} fixed bottom-24 right-4 lg:bottom-6 z-40 w-11 h-11 rounded-full bg-slate-900/90 border border-partyYellow/50 text-partyYellow font-black text-lg shadow-xl backdrop-blur-md hover:bg-slate-800 active:scale-95 transition`}
        >
          ?
        </button>
      )}

      {/* Closes itself when the turn moves on: picking from a stale one only
          got a refusal from the server. */}
      {pendingPowerup && itemsUsable && (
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
        className="w-full glass-pill hover:bg-white/15 text-gray-200 font-bold text-xs py-2.5 rounded-2xl border border-white/15 flex items-center justify-center gap-2 transition-all"
      >
        <Map className="w-4 h-4 text-partyCyan" />
        <span>{open ? 'HIDE BOARD' : 'PEEK AT THE BOARD'}</span>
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

/** Seconds left to choose a path, shown on the fork card. */
function ForkClock({ deadline }: { deadline: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!deadline) return null;
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  return (
    <p className={`text-sm font-black font-mono ${left <= 10 ? 'text-red-300 animate-pulse' : 'text-gray-300'}`}>
      {left}s to choose — then the first path is taken for you
    </p>
  );
}

/** Stands in for a mini-game while its first-time rules card is being read. */
function BriefingHold() {
  return (
    <div className="glass-card rounded-3xl p-8 border border-white/15 text-center space-y-2">
      <p className="text-sm font-black text-white">Read the rules first</p>
      <p className="text-xs text-gray-400">Your turn starts when you close the card.</p>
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
      <p className="text-xs text-gray-400">Hang tight — your turn is coming up.</p>
    </div>
  );
}

