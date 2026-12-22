import { NextResponse } from 'next/server';
import {
  BoardEvent,
  BoardEventKind,
  GamePhase,
  MiniGameId,
  Player,
  RoomState,
  SocialReactionId,
  SocialRound,
  TeamId,
} from '@/lib/types';
import { Chess } from 'chess.js';
import { ChessRoomState, ChessTimeControl, BotDifficulty, ChessPieceColor } from '@/lib/chess/chessTypes';
import { LudoRoomState, LudoColor, LudoPlayer, LudoToken } from '@/lib/ludo/ludoTypes';
import {
  canMoveLudoToken,
  getLudoNextPosition,
  chooseBestLudoMove,
  SAFE_POSITIONS,
  nextLudoColor,
} from '@/lib/ludo/ludoRules';
import { AVATARS, DARES, DUEL_TOPICS, GUESS_VOICE_LINES } from '@/lib/gameContent';
import {
  DEFAULT_TURN_SECONDS,
  JUDGE_PASS_BONUS,
  MAX_PLAYERS,
  ALL_MINI_GAMES,
  MINIGAME_ICONS,
  MINIGAME_LABELS,
  REACTION_POINTS,
  BOARD_GRAPH,
  BOMB_DAMAGE,
  FINISH_NODE,
  AWAY_GRACE_MS,
  MINIGAME_FAIL_THRESHOLD,
  MINE_PLANT_DISTANCE,
  MINE_SETBACK,
  STARTING_LIVES,
  STREAK_KEEP_THRESHOLD,
  DARE_BLOCKED_MESSAGE,
  personalDaresAllowed,
  TRUTH_OR_DARE_BLOCKED_MESSAGE,
  truthOrDareAllowed,
  isStrangerRoom,
  PRESENCE_TIMEOUT_MS,
  isPresent,
  leaderProgressOf,
  applyHeat,
  computeAwards,
  heatTier,
  slipstreamLabel,
  slipstreamSteps,
  loseLife,
  respawnToStart,
  TileOutcome,
  alternateByTeam,
  boardProgress,
  shuffleTeams,
  describePerformance,
  getShopItem,
  getTeam,
  miniGamePhase,
  performanceToSteps,
  pickMiniGame,
  rememberMiniGame,
  recordPlayedMiniGame,
  resolveTile,
  scoreToPerformance,
  sumReactionBonus,
  walkBack,
  walkForward,
} from '@/lib/gameRules';
import { isSittingOut, latecomerPass, latecomerWhen } from '@/lib/latecomers';
import {
  RoomConflictError,
  newToken,
  playerText,
  pushEvent,
  readRoom,
  readSecrets,
  writeRoom,
  setRoomClip,
  getRoomClip,
  clearRoomClip,
  writeSecrets,
  type RoomSecrets,
} from '@/lib/server/roomServer';
import { acceptedAnswers, pickTriviaQuestion, rememberTrivia } from '@/lib/triviaBank';
import { gradeSpokenAnswer } from '@/lib/triviaGrade';
import {
  PERFORMER_PHASES,
  clearPhaseDeadline,
  phaseHasStalled,
  syncPhaseDeadline,
} from '@/lib/server/phaseDeadline';
import { archiveMatch } from '@/lib/server/matchArchive';
import {
  newSessionId,
  recordSessionCompleted,
  recordSessionCreated,
  recordSessionStarted,
} from '@/lib/server/sessionArchive';
import { verifyUid } from '@/lib/firebase/server';
import { aiGameMaster } from '@/lib/aiGameMaster';
import { DEFAULT_ROOM_VIBE, ROOM_VIBES } from '@/lib/roomVibes';
import { askHost, coerceVibe, generateChallenge, judgeAnswer } from '@/lib/server/aiHost';
import { once } from '@/lib/server/hostMemo';
import { pickChallengeStyle, seededRandom } from '@/lib/challengeStyles';
import { AiMasterBribe, AiMasterCategory, AiMasterState } from '@/lib/types';
import { TruthOrDareCategoryId, TruthOrDareSelectionMode, TruthOrDareSettings, TruthOrDareState } from '@/lib/types';
import {
  DEFAULT_TRUTH_OR_DARE_SETTINGS,
  TRUTH_OR_DARE_CATEGORIES,
  isSpicyCategory,
  isTruthOrDarePromptSource,
  normalizeTruthOrDareSettings,
  pickTruthOrDarePrompt,
} from '@/lib/truthOrDareContent';
import { addIdea, countIdeas, ideasBy, removeIdea, withoutAuthors } from '@/lib/truthOrDareIdeas';
import { AI_MASTER_PASS_POINTS, AI_MASTER_STARTING_PURSE, AI_MASTER_VOTE_POINTS, AI_MASTER_VOTE_SWING, buyFromHost } from '@/lib/aiMasterShop';
import { fallbackLine, hostFacts, rememberHostLine, spokenAnswer, type LineKind } from '@/lib/aiMasterLines';

export const dynamic = 'force-dynamic';

/** The first avatar nobody in the room is wearing, so two people never match. */
function freeAvatarIndex(room: RoomState): number {
  const taken = new Set(room.players.map((p) => p.avatar?.id));
  const free = AVATARS.findIndex((a) => !taken.has(a.id));
  return free === -1 ? room.players.length : free;
}

function makePlayer(name: string, index: number, isHost: boolean): Player {
  return {
    // Random rather than timestamp-based. The old form —
    // `player_guest_<Date.now()>_<index>` — was guessable by anyone who knew
    // roughly when a room started, which is a poor thing for an identifier that
    // decides whose turn it is.
    id: `player_${isHost ? 'host' : 'guest'}_${newToken().slice(0, 16)}`,
    name: name || (isHost ? 'Chief Host' : `Guest Player ${index + 1}`),
    avatar: AVATARS[index % AVATARS.length],
    score: 0,
    level: 1,
    vibeScore: 0,
    badges: [],
    boardPosition: 0,
    lives: STARTING_LIVES,
    // Everyone starts empty-handed. The host used to get a free Rocket Nitro in
    // the first match only — a head start nobody else had.
    inventory: [],
    isHost,
    isReady: true,
  };
}

const REACTION_LABELS: Record<SocialReactionId, string> = {
  laugh: 'big laugh',
  fire: 'fire',
  almost: 'almost had it',
  drama: 'drama mode',
};

function isSocialReaction(value: unknown): value is SocialReactionId {
  return value === 'laugh' || value === 'fire' || value === 'almost' || value === 'drama';
}

function updatePlayerLevel(player: Player): void {
  const progress = player.score + (player.vibeScore ?? 0);
  player.level = Math.max(player.level ?? 1, 1 + Math.floor(progress / 500));
}

function addBadge(player: Player, badge: string): boolean {
  player.badges ??= [];
  if (player.badges.includes(badge)) return false;
  player.badges.push(badge);
  return true;
}

/**
 * Picks the badge for a round.
 *
 * Ordered most-specific first, and deliberately wide: badges dedupe per player,
 * so a narrow ladder means most rounds fall through to the same generic badge
 * and silently award nothing. The reaction *mix* is used, not just the count —
 * a room laughing is a different round from a room impressed.
 */
function pickSocialBadge(round: SocialRound | null, performance: number): string {
  const reactions = round?.reactions ?? [];
  const count = reactions.length;
  const of = (id: SocialReactionId) => reactions.filter((r) => r.reaction === id).length;
  const drama = of('drama');
  const laugh = of('laugh');
  const fire = of('fire');
  const passVotes = round?.judgeVotes.filter((v) => v.vote === 'pass').length ?? 0;
  const failVotes = round?.judgeVotes.filter((v) => v.vote === 'fail').length ?? 0;

  if (drama >= 2) return 'Nollywood Legend';
  if (count >= 4) return 'Room Favorite';
  if (laugh >= 2 && performance < 0.4) return 'Confidence Without Accuracy';
  if (fire >= 2 && performance >= 0.7) return 'Mic Destroyer';
  if (passVotes >= 2 && performance >= 0.6) return 'Crowd Certified';
  if (failVotes > passVotes && count >= 2) return 'Funny Failure';
  if (performance >= 0.9) return 'Voice Legend';
  if (performance >= 0.7) return 'Fastest Mouth';
  if (performance >= 0.4) return 'Almost There';
  if (count > 0) return 'Good Sport';
  return 'Voice Rookie';
}

// PRESENCE_TIMEOUT_MS now lives in gameRules: the board previews the bonuses a
// roll has already earned, so the client has to pick the same leader this file
// does, and two copies of the timeout would drift.

/**
 * Ceiling on a base64 Guess the Voice clip.
 *
 * Firestore caps a document at 1 MiB and the clip shares that with the players,
 * the event feed and every other mini-game's state, so this leaves plenty of
 * headroom. Roughly ten seconds of Opus.
 */
const MAX_CLIP_CHARS = 300_000;

/** Everyone still connected, whether or not they are playing this match. */
function presentPlayers(room: RoomState): Player[] {
  const now = Date.now();
  return room.players.filter((p) => isPresent(p, now));
}

/**
 * Players the game should still wait for.
 *
 * Anyone who closed the tab stops sending heartbeats. Without this the room
 * sits forever on a turn belonging to somebody who is not there. Latecomers
 * who are watching until the next round or match are left out too: they are
 * never handed a turn, never waited on in the shop and never picked as a target.
 */
function activePlayers(room: RoomState): Player[] {
  return presentPlayers(room).filter((p) => !isSittingOut(room, p));
}

/** Clears every latecomer's pass. Called wherever a match begins or ends. */
function seatLatecomers(room: RoomState): void {
  for (const player of room.players) delete player.latecomer;
}

/**
 * Lets the watchers play when nobody from the match itself is left.
 *
 * Without this a room whose original players had all gone would stall on a
 * round nobody can finish, with the newcomers watching an empty board.
 */
function admitWatchersIfAlone(room: RoomState): boolean {
  if (activePlayers(room).length > 0) return false;
  const watchers = presentPlayers(room).filter((p) => isSittingOut(room, p));
  if (watchers.length === 0) return false;
  for (const player of watchers) delete player.latecomer;
  pushEvent(room, `🙌 Everyone from the match has gone — ${watchers.map((p) => p.name).join(', ')} take over`, 'system');
  return true;
}

/** Drops players who have gone quiet, and hands the host role on if needed. */
function prunePresence(room: RoomState): boolean {
  const now = Date.now();
  let changed = false;

  // Lobby timeout is extended to 120 seconds (2 mins) so players aren't dropped
  // if they switch tabs, invite friends, or chat briefly in the lounge.
  const timeoutMs = room.phase === 'lobby' ? 120_000 : PRESENCE_TIMEOUT_MS;

  for (const player of room.players) {
    if (player.isLocal) continue; // Pass-and-play players are local and never time out
    // A tab that said goodbye and never came back. Now they count as gone, and
    // whatever was being held for them is handed on.
    if (player.awayAt !== undefined && now - player.awayAt >= AWAY_GRACE_MS) {
      delete player.awayAt;
      changed = true;
      pushEvent(room, `📴 ${player.name} dropped out`, 'system');
      continue;
    }
    const gone = now - (player.lastSeen ?? now) >= timeoutMs;
    if (gone && player.connected !== false) {
      // Two players were dropped within a minute or two of the AI Master
      // starting. Whether the tab was hidden or simply frozen decides the fix.
      console.warn('presence: dropped', {
        room: room.roomId,
        player: player.name,
        silentForMs: now - (player.lastSeen ?? now),
        lastSeenVisible: player.lastVisible,
        phase: room.phase,
      });
      player.connected = false;
      changed = true;
      pushEvent(room, `📴 ${player.name} dropped out`, 'system');
    }
  }

  // If the host vanished, promote someone so the room is not left unstartable.
  const host = room.players.find((p) => p.id === room.hostId);
  // Not while they might be reloading: a host who refreshed came back to find
  // somebody else running their room.
  if (host?.connected === false && host.awayAt === undefined) {
    // Someone playing the match first; a watcher only if nobody else is here.
    // Never a pass-and-play player: they have no device to host from.
    const heir =
      activePlayers(room).find((p) => !p.isLocal) ?? presentPlayers(room).find((p) => !p.isLocal);
    if (heir) {
      host.isHost = false;
      heir.isHost = true;
      room.hostId = heir.id;
      // Remembered so they get the room back if they return: a slow server
      // can drop a host whose tab never closed, and the role used to stay with
      // whoever had been handed it.
      room.formerHostId = host.id;
      changed = true;
      pushEvent(room, `👑 ${heir.name} is now the host`, 'system');
    }
  }

  if (changed) unstickPhase(room);
  return changed;
}

/** Whether a Ludo seat's human has gone — dropped, timed out, or left the room. */
function ludoSeatAbsent(room: RoomState): (playerId: string) => boolean {
  return (playerId) => {
    const player = room.players.find((p) => p.id === playerId);
    // Not while they might be reloading: a refresh on your turn passed it on
    // within a second. The board game already waits out AWAY_GRACE_MS.
    return !player || (player.connected === false && player.awayAt === undefined);
  };
}

/**
 * Passes the Ludo turn on from a human who is not there.
 *
 * Ludo had no answer to a player leaving on their turn: the match waited on
 * their roll for good. Bots are driven by the host's browser and humans by their
 * own, so nothing else would ever move it.
 */
function skipAbsentLudoSeat(room: RoomState): void {
  const ls = room.ludoState;
  if (!ls || ls.winner) return;
  const seat = ls.players.find((p) => p.color === ls.activeColor);
  if (!seat || seat.isAi || !ludoSeatAbsent(room)(seat.playerId)) return;

  const from = ls.activeColor;
  ls.seq = (ls.seq ?? 0) + 1;
  ls.hasRolled = false;
  ls.diceValue = null;
  ls.consecutiveSixes = 0;
  ls.activeColor = nextLudoColor(ls, from, ludoSeatAbsent(room));
  // Sixes count for one player's turn only.
  ls.consecutiveSixes = 0;
  ls.lastActionText = `${seat.name} is away — ${from.toUpperCase()} passes.`;
}

/**
 * Nudges the room forward if the phase is now waiting on somebody who left.
 * Called whenever the player set changes.
 */
function unstickPhase(room: RoomState): void {
  if (room.phase === 'lobby' || room.phase === 'game_over') return;
  admitWatchersIfAlone(room);
  const live = activePlayers(room);
  if (live.length === 0) return;

  if (room.phase === 'ludo_match') {
    skipAbsentLudoSeat(room);
    return;
  }

  // The player on the spot walked out: move on now, not when a timer notices.
  if (room.phase === 'truth_or_dare_round') {
    skipTruthOrDareWithoutTarget(room);
    return;
  }
  if (room.phase === 'ai_master_round' && room.aiMasterState) {
    if (!room.players.some((p) => p.id === room.aiMasterState!.targetId)) skipAiMasterRound(room);
    return;
  }

  // Mid mini-game: if the performer is gone, skip their turn.
  if (PERFORMER_PHASES.has(room.phase)) {
    const performer = room.players[room.activePlayerIndex];
    // Held through the grace period: a refresh mid-turn used to skip the turn.
    if (!performer || (performer.connected === false && performer.awayAt === undefined)) {
      advanceRoundOrOpenShop(room);
    }
    return;
  }

  // Shopping: a departed player can no longer press done.
  if (room.phase === 'powerup_shop') {
    const waiting = live.filter((p) => !(room.shopReady ?? []).includes(p.id));
    if (waiting.length === 0) openBoardPhase(room);
    return;
  }

  // Board: drop absentees out of the roll order.
  if (room.phase === 'roadmap_turn') {
    room.rollOrder = (room.rollOrder ?? []).filter(
      (id) =>
        live.some((p) => p.id === id) ||
        // Still within the grace period — keep their place in the queue.
        room.players.some((p) => p.id === id && p.awayAt !== undefined)
    );
    if ((room.rollIndex ?? 0) >= room.rollOrder.length) {
      startNextRound(room);
    } else {
      syncActiveToRollOrder(room);
    }
  }
}

/** Moves to the next player's mini-game, or opens the shop once all have played. */
/**
 * Whether a room vote may be revealed yet.
 *
 * The reveal could be sent the moment voting opened — by the performer, or by
 * any voter — so a bluffer could close their own vote with nobody in it and
 * score "nobody guessed right". It now waits for the clock the screens show
 * (15s), or for everybody entitled to vote to have voted.
 */
const VOTE_WINDOW_MS = 14_000;
function voteMayClose(
  room: RoomState,
  state: { votingOpenedAt?: number; votes?: Record<string, unknown> },
  nonVoters: string[]
): boolean {
  if (!state.votingOpenedAt || Date.now() - state.votingOpenedAt >= VOTE_WINDOW_MS) return true;
  const voters = presentPlayers(room).filter((p) => !nonVoters.includes(p.id) && !isSittingOut(room, p));
  return voters.length > 0 && voters.every((p) => p.id in (state.votes ?? {}));
}

/**
 * Gives the next performer a clean copy of a whole-room game.
 *
 * These four keep their own state on the room, and it used to be cleared only
 * between rounds. Inside a round — every turn of a Team Battle series, and any
 * board round where a game came back after a gap — the next player inherited
 * the last player's finished game: a reveal screen with a CONTINUE button on
 * it, which they pressed and were scored for a game they never played.
 */
function freshRoomGame(room: RoomState, game: MiniGameId, performer: Player): void {
  if (game === 'truth_or_bluff') {
    room.truthBluffState = null;
  } else if (game === 'trivia_showdown') {
    // Without this the next player was handed the last player's question —
    // already answered and revealed in front of the room — and the server
    // refused their buzz and answer, so even the right answer scored nothing.
    room.triviaState = null;
  } else if (game === 'story_builder') {
    room.storyBuilderState = { prompt: '', story: [], currentPlayerIndex: 0, phase: 'prompting', votes: {} };
  } else if (game === 'debate') {
    room.debateState = { player1Id: '', player2Id: '', topic: '', side1: '', side2: '', phase: 'intro', votes: {} };
  } else if (game === 'guess_the_voice') {
    // The performer used to be left blank and nothing ever filled it in, so
    // nobody was given the record button and every screen waited forever.
    clearRoomClip(room.roomId);
    room.guessTheVoiceState = {
      performerId: performer.id,
      prompt: GUESS_VOICE_LINES[Math.floor(Math.random() * GUESS_VOICE_LINES.length)],
      audioBlobUrl: null,
      clipAt: null,
      phase: 'prompting',
      votes: {},
    };
  }
}

function advanceRoundOrOpenShop(room: RoomState): void {
  const live = activePlayers(room);
  const played = new Set((room.roundResults ?? []).map((r) => r.playerId));
  const next = live.find((p) => !played.has(p.id));

  if (next) {
    room.activePlayerIndex = room.players.findIndex((p) => p.id === next.id);
    room.turnResult = null;
    // Team Battle plays one chosen game at a time, the same one for everybody,
    // so the series decides it. The board game rolls a fresh game per turn.
    const preferredGames = ROOM_VIBES[room.roomVibe ?? DEFAULT_ROOM_VIBE].preferredGames;
    const game =
      room.roomType === 'team_battle'
        ? currentSeriesGame(room) ??
          pickMiniGame(room.enabledMiniGames ?? ALL_MINI_GAMES, true, room.recentMiniGames, preferredGames)
        : pickMiniGame(room.enabledMiniGames ?? ALL_MINI_GAMES, true, room.recentMiniGames, preferredGames);

    // Only the board game's random picks feed the repeat rule. A Team Battle
    // series is a deliberate playlist — recording it here would make the board
    // game avoid whatever the host had just chosen on purpose.
    if (room.roomType !== 'team_battle') {
      room.recentMiniGames = rememberMiniGame(room.recentMiniGames, game);
    }

    // The permanent log, on the other hand, records every mode and never drops
    // the early rounds — it is what the archive reports as gamesPlayed.
    room.playedMiniGames = recordPlayedMiniGame(room.playedMiniGames, game);

    room.currentMiniGame = game;
    room.phase = miniGamePhase(game);
    room.socialRound = { targetPlayerId: next.id, reactions: [], judgeVotes: [] };
    room.liveState = null;
    freshRoomGame(room, game, next);
    pushEvent(
      room,
      // Guess the Voice is about not knowing who is speaking — no announcing it.
      game === 'guess_the_voice'
        ? `${MINIGAME_ICONS[game]} A mystery voice is up — ${MINIGAME_LABELS[game]}`
        : `${MINIGAME_ICONS[game]} ${next.name} is up — ${MINIGAME_LABELS[game]}`,
      'system'
    );
    return;
  }

  room.liveState = null;

  // Everyone has played this game.
  //
  // Team Battle has no board and no shop — the series is the whole structure,
  // so it goes straight on to the next game or to the final recap. The board
  // game sends the room shopping before it rolls.
  if (room.roomType === 'team_battle') {
    advanceSeries(room);
    return;
  }

  room.phase = 'powerup_shop';
  room.shopReady = [];
  pushEvent(room, `🛒 Round ${room.roundNumber ?? 1}: everyone to the buff shop`, 'system');
}

/**
 * Closes the roast and hands the mini-game to whoever has not taken it yet.
 *
 * Shared by the performer's own "roast over" tap and by the deadline that fires
 * when it never arrives, so a timed-out roast still awards the badge the room
 * spent the last half-minute earning them.
 */
function finishRoast(room: RoomState): void {
  // Re-pick the badge now the roast reactions are in. A round that only got
  // funny *after* the attempt should still be able to earn Room Favorite.
  const performer = room.players[room.activePlayerIndex];
  const round = room.socialRound?.targetPlayerId === performer?.id ? room.socialRound : null;
  if (performer && round) {
    const badge = pickSocialBadge(round, room.turnResult?.performance ?? 0);
    if (addBadge(performer, badge)) {
      pushEvent(room, `${performer.name} earned badge: ${badge}`, 'social');
    }
  }

  // Hand over to the next player who has not taken the mini-game yet. Only
  // once everybody has played does the room move on to shopping.
  advanceRoundOrOpenShop(room);
}

/** Copies a fresh set of team assignments onto the live player objects. */
function applyTeamAssignment(room: RoomState, assigned: { id: string; teamId?: TeamId }[]): void {
  const byId = new Map(assigned.map((p) => [p.id, p.teamId]));
  for (const player of room.players) {
    const teamId = byId.get(player.id);
    if (teamId) player.teamId = teamId;
  }
}

/** One line naming who ended up with whom, for the event feed. */
function describeCrews(room: RoomState): string {
  const names = (team: TeamId) =>
    room.players
      .filter((p) => p.teamId === team)
      .map((p) => p.name)
      .join(', ') || '—';
  return `${getTeam('red').icon} ${names('red')}  vs  ${getTeam('blue').icon} ${names('blue')}`;
}

/**
 * Puts anybody without a crew on the smaller side.
 *
 * `join` assigns a team, but `createRoom` never did — so the host of a Team
 * Battle room had no `teamId` at all, and since scoring is credited by team,
 * every point the host earned went nowhere. Also covers players who joined
 * before the room was switched into team mode.
 */
function ensureTeams(room: RoomState): void {
  if (room.roomType !== 'team_battle') return;

  for (const player of room.players) {
    if (player.teamId) continue;
    const red = room.players.filter((p) => p.teamId === 'red').length;
    const blue = room.players.filter((p) => p.teamId === 'blue').length;
    player.teamId = red <= blue ? 'red' : 'blue';
  }
}

/** The mini-game the series is currently on. */
function currentSeriesGame(room: RoomState): MiniGameId | null {
  const state = room.teamBattleState;
  if (!state) return null;
  return state.selectedGames[state.currentGameIndex] ?? null;
}

/**
 * Moves the series on once every player has performed the current game.
 *
 * This is the step that never existed: `team_battle_start_series` parked the
 * room in `team_battle_intro` and nothing was capable of moving it forward, so
 * the mode dead-ended on a blank screen the moment the host pressed start.
 */
function advanceSeries(room: RoomState): void {
  const state = room.teamBattleState;
  if (!state) return;

  const finished = currentSeriesGame(room);
  if (finished) {
    const red = room.teamScores?.red ?? 0;
    const blue = room.teamScores?.blue ?? 0;
    pushEvent(
      room,
      `🏁 ${MINIGAME_LABELS[finished]} done — Red ${red}, Blue ${blue}`,
      'system'
    );
  }

  state.currentGameIndex += 1;
  state.currentRound += 1;

  if (state.currentGameIndex >= state.seriesLength) {
    finishSeries(room);
    return;
  }

  room.roundResults = [];
  room.currentMiniGame = state.selectedGames[state.currentGameIndex];
  room.phase = 'team_battle_intro';
}

/** Ends the series and crowns the crew with the most points. */
function finishSeries(room: RoomState): void {
  const red = room.teamScores?.red ?? 0;
  const blue = room.teamScores?.blue ?? 0;

  room.winningTeam = red > blue ? 'red' : blue > red ? 'blue' : null;
  room.phase = 'team_battle_recap';

  if (room.winningTeam) {
    const team = getTeam(room.winningTeam);
    pushEvent(room, `🏆 ${team.name} takes the series ${Math.max(red, blue)}–${Math.min(red, blue)}!`, 'system');
  } else {
    // Prints the same today, since this branch only runs when the two are
    // equal — but it says the wrong thing the moment the tie test changes.
    pushEvent(room, `🤝 The series ends level at ${red}–${blue}`, 'system');
  }
}

/**
 * Credits a performance to the player's crew.
 *
 * Team Battle scoring used to depend on `team_battle_score`, which nothing
 * called and which awarded a flat 100 to a team the client named. Points now
 * come from what the player actually earned, which is the documented intent:
 * everyone still performs solo, the points just feed a shared total.
 */
function creditTeam(room: RoomState, player: Player, coins: number): void {
  if (room.roomType !== 'team_battle' || !player.teamId || coins <= 0) return;
  room.teamScores ??= { red: 0, blue: 0 };
  room.teamScores[player.teamId] += coins;
}

/** Opens the board, ordering rolls by this round's mini-game performance. */
function openBoardPhase(room: RoomState): void {
  const live = activePlayers(room);
  const results = (room.roundResults ?? []).filter((r) => live.some((p) => p.id === r.playerId));

  // Winner of the mini-game round rolls first.
  room.rollOrder = [...results]
    .sort((a, b) => b.performance - a.performance || b.pointsEarned - a.pointsEarned)
    .map((r) => r.playerId);

  // Anyone with no result (joined mid-round) still gets to roll, at the back.
  for (const p of live) {
    if (!room.rollOrder.includes(p.id)) room.rollOrder.push(p.id);
  }

  // In team mode the sides alternate, otherwise one crew rolls three times in a
  // row and the board swings wildly before the other side touches it.
  if (room.roomType === 'team_battle') {
    const byId = new Map(room.players.map((p) => [p.id, p]));
    room.rollOrder = alternateByTeam(
      room.rollOrder.map((id) => ({ id, teamId: byId.get(id)?.teamId }))
    ).map((entry) => entry.id);
  }

  room.rollIndex = 0;
  room.phase = 'roadmap_turn';
  syncActiveToRollOrder(room);

  // Named from the roll order itself. Re-sorting by performance alone picked a
  // different player on a tie than the order did, so the feed announced one
  // person and the dice went to another.
  const first = room.players.find((p) => p.id === room.rollOrder?.[0]);
  if (first && results.length > 0) {
    pushEvent(room, `🥇 ${first.name} won the mini-game round and rolls first`, 'buff');
  }
}

/**
 * Points the room at whoever is up in the roll order, skipping frozen players.
 *
 * Ice Freeze sets `skipNextTurn`, which nothing used to read — the powerup was
 * bought, spent and silently ignored. The flag is cleared as it is honoured, so
 * a freeze costs exactly one roll.
 */
function syncActiveToRollOrder(room: RoomState): void {
  const order = room.rollOrder ?? [];

  while ((room.rollIndex ?? 0) < order.length) {
    const id = order[room.rollIndex ?? 0];
    const player = room.players.find((p) => p.id === id);

    if (player?.skipNextTurn) {
      player.skipNextTurn = false;
      pushEvent(room, `❄️ ${player.name} is frozen and loses this roll`, 'debuff');
      pushBoardEvent(room, 'freeze', player, {
        banner: '❄️ FROZEN SOLID',
        message: `${player.name} sits this roll out.`,
      });
      room.rollIndex = (room.rollIndex ?? 0) + 1;
      continue;
    }

    const idx = room.players.findIndex((p) => p.id === id);
    if (idx !== -1) room.activePlayerIndex = idx;
    armRollDeadline(room);
    return;
  }

  // Everybody left in the order was frozen — the round is over.
  startNextRound(room);
}

// ─── who is allowed to do what ──────────────────────────────────────────────
//
// Actions used to act on `activePlayerIndex` regardless of who sent them, so
// any player could roll another player's dice, spend their powerups or end
// their turn. Each mutating request now carries the token issued when that
// browser joined, and the token decides which player the request *is*.
//
// The token is a bearer credential, not a password: it is kept in the room's
// private state, which firestore.rules hides from every client, and it never
// appears in the room document the room subscribes to.

/** Actions any visitor may send, because they are how you get a token at all. */
const UNAUTHENTICATED_ACTIONS = new Set(['create', 'join']);

/** Actions only the host may send. */
const HOST_ONLY_ACTIONS = new Set([
  'add_local_player',
  'update_settings',
  'set_theme',
  'update_minigames',
  'update_room_vibe',
  'set_visibility',
  'ai_master_start',
  'ai_master_verdict',
  'ai_master_next_round',
  'truth_or_dare_start',
  'truth_or_dare_next_round',
  'update_truth_or_dare_settings',
  'update_phase',
  'start_match',
  'end_match',
  'set_team_mode',
  'set_team',
  'switch_team',
  'balance_teams',
  'shuffle_teams',
  'team_battle_start_series',
  'team_battle_begin_game',
  'team_battle_next_game',
  'kick_player',
  'chess_start_match',
  'ludo_start_match',
]);

/** Actions only the player whose turn it is may send. */
const ACTIVE_PLAYER_ACTIONS = new Set([
  'roll_dice',
  'choose_branch',
  'advance_turn',
  'use_powerup',
  'push_live_state',
  'finish_roast',
  'complete_voice_turn',
  'complete_pitch_bird',
  'complete_solfege',
  'complete_truth_bluff',
  'complete_trap',
  // Banks the active player's turn, so somebody else sending it skipped them.
  'complete_team_battle',
  'trivia_answer',
  // Buzzing was open to anyone while answering was not, so a spectator who
  // buzzed moved the round to 'answering' and was then refused permission to
  // answer it — nobody could act and the round was stuck. The two now agree on
  // whose round it is.
  'trivia_buzz',
  // The wheel spin / card flip is turn-order-driven, same as the dice: only
  // whoever the round has called on may set it in motion.
  'truth_or_dare_select',
]);

/**
 * Actions whose `playerId` means "me".
 *
 * Everything here has its playerId replaced with the authenticated caller. The
 * actions deliberately left out — kick_player, set_team — use playerId to name
 * somebody *else*, and must keep whatever the body asked for.
 */
const SELF_PLAYER_ID_ACTIONS = new Set([
  'heartbeat',
  // Consent, so it can only ever be given for yourself. Without this the
  // playerId in the body is whatever the sender chose, and one player could
  // switch ANOTHER player's microphone on — the exact thing the public-room
  // default exists to prevent.
  'set_mic_opt_in',
  'mark_away',
  'leave_room',
  'set_avatar',
  'buy_powerup',
  'finish_shopping',
  'push_live_state',
  'trivia_buzz',
  'truth_bluff_submit_claims',
  'truth_bluff_vote',
  'truth_bluff_reveal',
  'story_builder_start',
  'story_builder_submit',
  'story_builder_submit_sentence',
  'story_builder_vote',
  'story_builder_reveal',
  'debate_start',
  'debate_submit',
  'debate_submit_argument',
  'debate_vote',
  'debate_reveal',
  'guess_voice_submit',
  'guess_voice_vote',
  'guess_voice_reveal',
  // A resignation or a 2v2 suggestion is the caller's own. Both read playerId,
  // and trusting the body let anyone resign the game for their opponent or
  // put a suggestion in somebody else's name.
  'chess_resign',
  'chess_propose_move',
  'add_trap',
  'ai_master_respond',
  'ai_master_vote',
  'ai_master_bribe',
  'ai_master_buy',
  'truth_or_dare_choose',
]);

type Caller = { player: Player; isHost: boolean };

/**
 * Resolves the caller from their token and checks they may run this action.
 *
 * Returns an error response to send back, or the caller on success.
 */
function authorize(
  room: RoomState,
  action: string,
  token: string,
  tokens: Record<string, string>
): { caller: Caller } | { error: NextResponse } {
  const playerId = Object.keys(tokens).find((id) => tokens[id] === token);
  const player = playerId ? room.players.find((p) => p.id === playerId) : undefined;

  if (!token || !player) {
    // Which of the three ways a session goes missing this was — never the token.
    console.warn('room auth: no_session', {
      room: room.roomId,
      action,
      sentToken: !!token,
      tokenKnown: !!playerId,
      playerInRoom: !!player,
      players: room.players.length,
    });
    return {
      error: NextResponse.json(
        { error: 'Rejoin the room — this browser is not signed in to it.', code: 'no_session' },
        { status: 401 }
      ),
    };
  }

  const isHost = player.id === room.hostId;

  if (HOST_ONLY_ACTIONS.has(action) && !isHost) {
    return { error: NextResponse.json({ error: 'Only the host can do that' }, { status: 403 }) };
  }

  if (ACTIVE_PLAYER_ACTIONS.has(action)) {
    const active = room.players[room.activePlayerIndex];
    const isLocalOnHost = active?.isLocal && isHost;
    if (!active || (active.id !== player.id && !isLocalOnHost)) {
      return {
        error: NextResponse.json({ error: 'It is not your turn' }, { status: 403 }),
      };
    }
  }

  return { caller: { player, isHost } };
}

/**
 * Records what the board just did, for the whole room to animate.
 *
 * Tile effects used to be drawn from the rolling client's local state, so the
 * other five players watched a token move for no visible reason. This is the
 * shared version of that moment.
 */
function pushBoardEvent(
  room: RoomState,
  kind: BoardEventKind,
  player: Player,
  fields: Partial<Omit<BoardEvent, 'id' | 'kind' | 'playerId' | 'playerName' | 'at'>> = {}
): void {
  room.boardEvent = {
    id: `be_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    kind,
    playerId: player.id,
    playerName: player.name,
    banner: '',
    message: '',
    at: Date.now(),
    ...fields,
  };
}

/** How long the active player has to roll before the room moves on without them. */
const ROLL_DEADLINE_MS = 60_000;

function armRollDeadline(room: RoomState): void {
  room.rollDeadline = Date.now() + ROLL_DEADLINE_MS;
}

/**
 * Moves the board on when the active player has stopped rolling.
 *
 * Presence pruning only catches players whose tab has gone. Somebody who is
 * still heartbeating but has put their phone down holds the dice forever, and
 * the other five have no way to reach the next round. Ridden on the heartbeat,
 * so it needs no timer of its own and no client to request it.
 */
async function expireStalledRoll(
  roomId: string,
  room: RoomState,
  now: number
): Promise<() => Promise<void>> {
  const noop = async () => {};
  // branch_choice counts too: a player who walks away at a fork stalls the room
  // exactly as hard as one who never rolls.
  if (room.phase !== 'roadmap_turn' && room.phase !== 'branch_choice') return noop;
  if (!room.rollDeadline || now < room.rollDeadline) return noop;

  let commitMine = noop;
  const stalled = room.players[room.activePlayerIndex];
  if (stalled) {
    const rolled = (room.roundResults ?? []).find((r) => r.playerId === stalled.id)?.rolled;
    pushEvent(
      room,
      rolled ? `⏳ ${stalled.name}'s turn timed out` : `⏳ ${stalled.name} ran out of time to roll`,
      'system'
    );
    // A fork left hanging is finished down the first branch rather than left
    // mid-move. It used to drop the player one node past the fork and throw
    // the rest of the roll away, and skip any mine buried where they stopped.
    if (room.phase === 'branch_choice') {
      let current = stalled.boardPosition;
      let remaining = stalled.remainingSteps ?? 1;
      while (remaining > 0) {
        const node = BOARD_GRAPH[current];
        if (!node || node.next.length === 0) break;
        current = node.next[0];
        remaining--;
      }
      delete stalled.remainingSteps;
      room.phase = 'roadmap_turn';
      applyLanding(room, stalled, current);
      commitMine = await resolveMineLanding(roomId, room, stalled);
      // The landing may have opened a dare or a duel, or ended the match. That
      // is what the room does next; passing the dice on would skip it.
      if (room.phase !== 'roadmap_turn') {
        room.rollDeadline = null;
        return commitMine;
      }
    }
  }
  advanceRoll(room);
  return commitMine;
}

/**
 * Moves the room on when whoever it was waiting for never showed up.
 *
 * Ridden on the heartbeat like `expireStalledRoll`, so it needs no timer of its
 * own and no client willing to send anything.
 */
function expireStalledPhase(room: RoomState, now: number): void {
  if (!phaseHasStalled(room, now)) return;
  clearPhaseDeadline(room);

  if (room.phase === 'powerup_shop') {
    // Anyone who never pressed done is treated as done. They keep their coins;
    // the alternative is the whole room waiting on one person's shopping.
    const waiting = activePlayers(room).filter((p) => !(room.shopReady ?? []).includes(p.id));
    if (waiting.length > 0) {
      pushEvent(room, `⏳ Shop closing — ${waiting.map((p) => p.name).join(', ')} ran out of time`, 'system');
    }
    openBoardPhase(room);
    return;
  }

  if (room.phase === 'roast_intermission') {
    // The result is already banked — only the performer's "roast over" tap is
    // missing, and finishRoast is exactly what that tap does.
    finishRoast(room);
    return;
  }

  if (room.phase === 'peer_dare') {
    // Nobody judged it. Waved through with nothing won or lost: the target may
    // well have performed to a room that never tapped, and punishing them for
    // the judges' silence would be the wrong way round.
    const dared = room.players.find((p) => p.id === room.currentDare?.targetPlayerId);
    pushEvent(room, `⏳ Nobody judged ${dared?.name ?? 'the'} dare — the board moves on`, 'system');
    room.currentDare = null;
    room.phase = 'roadmap_turn';
    armRollDeadline(room);
    return;
  }

  if (room.phase === 'debate' && room.roomType !== 'team_battle') {
    // Outside Team Battle a debate is never a qualifying round — it is a duel
    // or a sudden-death trap that interrupted somebody's move on the board.
    // Falling through to the forfeit below banked a zero over the result they
    // had already rolled on and reopened the shop in the middle of the round.
    // An abandoned duel just hands the board back.
    pushEvent(room, `⏳ The duel fizzled out — back to the board`, 'system');
    room.debateState = null;
    room.phase = 'roadmap_turn';
    armRollDeadline(room);
    return;
  }

  const performer = room.players[room.activePlayerIndex];
  if (!performer) {
    advanceRoundOrOpenShop(room);
    return;
  }

  pushEvent(room, `⏳ ${performer.name} ran out of time on ${MINIGAME_LABELS[room.currentMiniGame ?? 'voice_arena']}`, 'system');

  // A forfeit has to be banked, not just skipped. advanceRoundOrOpenShop hands
  // the turn to the first live player with no result this round — so leaving the
  // row empty would hand it straight back to the player who just timed out, and
  // the room would tick between the same two states forever.
  //
  // No life is charged. Losing one is for bombing an attempt you actually made;
  // this player made none, and taking a life for an absence would also let the
  // board punish somebody whose phone simply rang.
  room.roundResults = (room.roundResults ?? []).filter((r) => r.playerId !== performer.id);
  room.roundResults.push({
    playerId: performer.id,
    playerName: performer.name,
    game: room.currentMiniGame ?? 'voice_arena',
    pointsEarned: 0,
    performance: 0,
    steps: 0,
    rolled: false,
  });
  room.turnResult = null;
  advanceRoundOrOpenShop(room);
}

// ─── Buried Mines ───────────────────────────────────────────────────────────
//
// The shop has sold these from the start — 130 coins, with a description, and
// two constants written for how far ahead one is laid and how far back its
// blast throws you. None of it was ever wired up: there was no case for it in
// use_powerup and nothing ever read the `mines` field on the room's secrets, so
// a player bought a Buried Mine, used it, and nothing at all happened.
//
// Mines live in the room's secrets rather than on the room document, for the
// same reason the Truth or Bluff answer does: every browser in the room
// subscribes to the room, and a mine everyone can see is just a tile to walk
// around.

type PlantedMine = NonNullable<RoomSecrets['mines']>[number];

/**
 * Buries a mine up the road from the planter.
 *
 * Deliberately not aimed at a player. It sits on a space and takes a life from
 * whoever stands on it — which, on a board where a Rewind can send you
 * backwards, may well end up being the person who buried it.
 *
 * At a fork the first branch is followed, so a mine is only ever laid on one
 * road; laying it on both would make a 130-coin item a guaranteed hit.
 */
function plantMine(secrets: RoomSecrets, planter: Player): PlantedMine | null {
  const nodeId = walkForward(planter.boardPosition, MINE_PLANT_DISTANCE);
  if (nodeId === planter.boardPosition) return null; // ran out of road
  // walkForward stops *at* the finish, so close to the end this would bury one
  // on the winning space — where it would go off after the win was declared and
  // knock the winner back off it.
  if (nodeId === FINISH_NODE) return null;

  secrets.mines ??= [];
  // One mine to a space. Stacking them would take several lives from one step
  // and read as a bug rather than as bad luck.
  if (secrets.mines.some((m) => m.nodeId === nodeId)) return null;

  const mine = { nodeId, ownerId: planter.id, ownerName: planter.name };
  secrets.mines.push(mine);
  return mine;
}

/** Lifts the mine at a space, if one is buried there. */
function takeMineAt(secrets: RoomSecrets, nodeId: number): PlantedMine | null {
  const mines = secrets.mines ?? [];
  const index = mines.findIndex((m) => m.nodeId === nodeId);
  if (index === -1) return null;
  const [mine] = mines.splice(index, 1);
  secrets.mines = mines;
  return mine;
}

/**
 * Sets off a mine under whoever just landed on it.
 *
 * Costs a life and throws them back, and is announced to the whole room — the
 * blast is the payoff for the coins somebody spent, so it has to be seen.
 *
 * A shield does not stop it. The shield is sold as blocking "the next asteroid,
 * dare or freeze", and quietly having it swallow mines too would make the two
 * items impossible to reason about from their own descriptions.
 */
function detonateMine(room: RoomState, victim: Player, mine: PlantedMine): void {
  const from = victim.boardPosition;
  victim.boardPosition = walkBack(from, MINE_SETBACK);

  const { livesLeft, empty } = loseLife(victim);
  if (empty) respawnToStart(victim);

  const ownName = mine.ownerId === victim.id ? 'their own' : `${mine.ownerName}'s`;
  pushEvent(
    room,
    empty
      ? `💥 ${victim.name} walked into ${ownName} buried mine and ran out of lives — back to the launchpad!`
      : `💥 ${victim.name} walked into ${ownName} buried mine — ${livesLeft} ${livesLeft === 1 ? 'life' : 'lives'} left`,
    'debuff'
  );

  pushBoardEvent(room, 'bomb', victim, {
    banner: '💥 BURIED MINE!',
    message:
      mine.ownerId === victim.id
        ? `${victim.name} stepped on the mine they buried themselves.`
        : `${mine.ownerName} buried it. ${victim.name} found it.`,
    fromNode: from,
    toNode: victim.boardPosition,
  });
}

/**
 * Clears anything buried on the board.
 *
 * A mine outlives the round it was laid in by design, but not the match: a
 * blast from a game two matches ago, charged against a player who never saw it
 * bought, reads as the board being broken.
 */
async function clearMines(roomId: string): Promise<void> {
  const secrets = await readSecrets(roomId);
  if (!secrets.mines?.length) return;
  secrets.mines = [];
  await writeSecrets(roomId, secrets);
}

/**
 * Sets off any mine under a player's final resting place.
 *
 * Called after applyLanding rather than inside it, because the tile itself may
 * move you on again — a wormhole or an asteroid changes where you actually come
 * to rest, and a mine is triggered by standing on it, not by passing over it.
 *
 * Kept out of applyLanding for a second reason: mines live in the room's
 * secrets, which are async to read, and applyLanding is a synchronous helper
 * shared with the heartbeat.
 */
async function resolveMineLanding(
  roomId: string,
  room: RoomState,
  player: Player
): Promise<() => Promise<void>> {
  const noop = async () => {};
  // A win is final. applyLanding may have just declared one, and a mine going
  // off afterwards would take a life off the winner and shove them back down
  // the road they had already finished.
  if (room.phase === 'game_over') return noop;

  const secrets = await readSecrets(roomId);
  const mine = takeMineAt(secrets, player.boardPosition);
  if (!mine) return noop;
  detonateMine(room, player, mine);

  // Handed back rather than written here. This action can still lose its write
  // race and be replayed against fresh state, and a mine already lifted from
  // the secrets would not be there to find on the second run — the player would
  // walk over it and the coins that bought it would be gone for nothing.
  return () => writeSecrets(roomId, secrets);
}

/**
 * Applies everything that happens when a player comes to rest on a node.
 *
 * Shared by `roll_dice` and `choose_branch`, which had grown two near-identical
 * copies of this — and the copies had already drifted, so a tile effect fixed in
 * one path stayed broken in the other.
 */
function applyLanding(room: RoomState, player: Player, node: number): TileOutcome {
  const from = player.boardPosition;
  const outcome = resolveTile(node, player.hasShield);

  player.boardPosition = outcome.position;
  // Every board move lands here, so this is the one place the closing awards
  // need in order to see a deficit while it still exists.
  trackDeficits(room);
  if (outcome.grantsShield) player.hasShield = true;
  if (outcome.breaksShield) player.hasShield = false;
  if (outcome.coins) player.score = Math.max(0, player.score + outcome.coins);

  if (outcome.banner) {
    pushEvent(room, `${outcome.banner} (${player.name})`, outcome.setback ? 'debuff' : 'buff');
  }

  if (outcome.isFinish) {
    pushBoardEvent(room, 'finish', player, {
      banner: outcome.banner ?? '🏆 FINISH LINE REACHED!',
      message: outcome.message,
      fromNode: from,
      toNode: outcome.position,
    });
    declareWinner(room, player);
    return outcome;
  }

  // The kind drives which animation the room plays, so it is derived from what
  // the tile actually did rather than from parsing the banner text.
  const kind: BoardEventKind = outcome.grantsShield
    ? 'shield_gain'
    : outcome.breaksShield
    ? 'shield_block'
    : outcome.coins
    ? 'supply_drop'
    : outcome.triggersDuel
    ? 'duel'
    : outcome.triggersDare
    ? 'dare'
    : outcome.setback
    ? 'asteroid'
    : 'wormhole';

  if (outcome.banner) {
    pushBoardEvent(room, kind, player, {
      banner: outcome.banner,
      message: outcome.message,
      fromNode: from,
      toNode: outcome.position,
      coins: outcome.coins,
    });
  }

  if (outcome.triggersDare) {
    // A refused dare leaves the phase untouched, so the turn carries on as if
    // the tile were an ordinary one rather than hanging on a peer_dare screen
    // that will never be filled in.
    startDare(room, player);
  } else if (outcome.triggersDuel) {
    startDuel(room, player);
  } else if (outcome.triggersTrap) {
    startTrapDebate(room, player);
  }

  return outcome;
}

/**
 * Puts a dare on the table where the whole room can see it.
 *
 * The dare used to be invented inside the modal on the rolling player's screen,
 * which meant nobody else knew what had been asked, and refreshing lost it.
 */
function startDare(room: RoomState, target: Player, challenger?: Player): boolean {
  // The guard lives here rather than at each call site, so a third way to start
  // a dare cannot be added without inheriting it. A dare is one player ordering
  // another to perform while the room scores them — the single mechanic in this
  // game that does not survive contact with strangers.
  if (!personalDaresAllowed(room)) {
    pushEvent(room, `🔇 ${DARE_BLOCKED_MESSAGE}`, 'system');
    return false;
  }

  const rivals = activePlayers(room).filter((p) => p.id !== target.id);
  const picked = challenger ?? rivals[Math.floor(Math.random() * rivals.length)];
  if (!picked) return false;

  room.currentDare = {
    dareText: DARES[Math.floor(Math.random() * DARES.length)],
    targetPlayerId: target.id,
    challengerPlayerId: picked.id,
  };
  room.phase = 'peer_dare';
  pushEvent(room, `🎤 ${picked.name} dares ${target.name}!`, 'dare');
  return true;
}

/**
 * Pulls a rival into a head-to-head over the duel tile.
 *
 * Reuses the debate round rather than inventing a second head-to-head format:
 * it already pairs two players, gives them a topic and lets the rest of the
 * room vote, which is exactly what a duel wants to be.
 */
function startDuel(room: RoomState, challenger: Player): void {
  const pool = activePlayers(room).filter((p) => p.id !== challenger.id);
  if (pool.length === 0) return;

  // The player closest ahead on the road — a duel should threaten the person
  // you are actually racing, not a random bystander.
  const myDepth = boardProgress(challenger.boardPosition);
  const ahead = pool
    .filter((p) => boardProgress(p.boardPosition) >= myDepth)
    .sort((a, b) => boardProgress(a.boardPosition) - boardProgress(b.boardPosition));
  const rival = ahead[0] ?? pool.sort((a, b) => boardProgress(b.boardPosition) - boardProgress(a.boardPosition))[0];

  const topic = DUEL_TOPICS[Math.floor(Math.random() * DUEL_TOPICS.length)];
  room.debateState = {
    player1Id: challenger.id,
    player2Id: rival.id,
    topic,
    side1: 'For',
    side2: 'Against',
    phase: 'p1_speaking',
    votes: {},
  };
  room.phase = 'debate';
  pushEvent(room, `⚔️ DUEL: ${challenger.name} vs ${rival.name} — ${topic}`, 'system');
}

/** How many extra nodes losing a sudden-death trap debate costs. */
const TRAP_DEBATE_SETBACK = 2;

/** How far a failed dare drags you back — enough to undo a typical roll. */
const DARE_FAIL_SETBACK = 6;

/**
 * Clears the per-match record a player carries.
 *
 * Deliberately does NOT touch level, vibeScore or badges: those are progression
 * earned by the person and survive the match, while everything below describes
 * one match only and would otherwise leak a streak or a bomb count into the
 * next one.
 */
function resetMatchStats(player: Player): void {
  delete player.streak;
  delete player.bestStreak;
  delete player.roundsPlayed;
  delete player.performanceTotal;
  delete player.bombs;
  delete player.bestRound;
  delete player.worstDeficit;
}

/**
 * Books one finished mini-game round against the player.
 *
 * Both completion handlers ran the same half-dozen lines inline, and they had
 * already drifted from each other. Everything that has to happen exactly once
 * per round — the streak, the match-long stats the closing awards read, and the
 * heat multiplier on the coins — now happens here, so a new mini-game gets all
 * of it by calling one function.
 *
 * Returns the coins actually earned, which is the raw figure with the streak
 * multiplier applied.
 */
function recordRound(
  room: RoomState,
  player: Player,
  game: MiniGameId,
  rawCoins: number,
  performance: number
): { coins: number; streak: number; heatBonus: number; brokeStreak: boolean } {
  const previousStreak = player.streak ?? 0;
  const kept = performance >= STREAK_KEEP_THRESHOLD;

  // A streak is only worth having if it can be lost, so anything short of a
  // decent round drops it to zero rather than merely failing to extend it.
  const streak = kept ? previousStreak + 1 : 0;
  const brokeStreak = !kept && previousStreak >= 2;
  player.streak = streak;
  player.bestStreak = Math.max(player.bestStreak ?? 0, streak);

  const coins = applyHeat(rawCoins, streak);

  player.roundsPlayed = (player.roundsPlayed ?? 0) + 1;
  player.performanceTotal = (player.performanceTotal ?? 0) + performance;
  if (performance <= MINIGAME_FAIL_THRESHOLD) player.bombs = (player.bombs ?? 0) + 1;
  if (performance > (player.bestRound?.performance ?? -1)) {
    player.bestRound = { game, performance, points: coins };
  }

  if (brokeStreak) {
    pushEvent(room, `💧 ${player.name} lost a ${previousStreak}-round streak`, 'debuff');
  }

  const tier = heatTier(streak);
  if (tier.multiplier > 1) {
    pushEvent(
      room,
      `${tier.icon} ${player.name} is ${tier.label.toUpperCase()} — ${streak} in a row, x${tier.multiplier} coins`,
      'buff'
    );
  }

  return { coins, streak, heatBonus: tier.stepBonus, brokeStreak };
}

/** Board depth of whoever is furthest along, for the slipstream gap. */
function leaderProgress(room: RoomState): number {
  return leaderProgressOf(room.players);
}

/**
 * Records how far behind the leader everyone currently is, keeping the worst.
 *
 * The Comeback Kid award needs a deficit that was actually recovered, and by
 * the final whistle the deficit is gone — the board only stores where everyone
 * is now. Cheap enough to run after every board mutation.
 */
function trackDeficits(room: RoomState): void {
  const leader = leaderProgress(room);
  for (const player of room.players) {
    const deficit = Math.max(0, leader - boardProgress(player.boardPosition));
    player.worstDeficit = Math.max(player.worstDeficit ?? 0, deficit);
  }
}

/**
 * Opens the sudden-death debate a trap tile triggers.
 *
 * This used to only flip the phase and leave `debateState` untouched, so the
 * round ran on whatever the client happened to set up next — and the penalty
 * for losing was a coin figure the client computed itself and the server took
 * on trust. The trapped player is player 1, and losing costs them real ground.
 */
function startTrapDebate(room: RoomState, trapped: Player): void {
  const pool = activePlayers(room).filter((p) => p.id !== trapped.id);
  const rival = pool.sort((a, b) => boardProgress(b.boardPosition) - boardProgress(a.boardPosition))[0];
  if (!rival) return;

  const topic = DUEL_TOPICS[Math.floor(Math.random() * DUEL_TOPICS.length)];
  room.debateState = {
    player1Id: trapped.id,
    player2Id: rival.id,
    topic,
    side1: 'For',
    side2: 'Against',
    phase: 'p1_speaking',
    votes: {},
    source: 'trap',
  };
  room.phase = 'debate';
  pushEvent(room, `🚨 SUDDEN DEATH TRAP! ${trapped.name} must out-argue ${rival.name} — ${topic}`, 'system');
}

// ─── AI Master game ─────────────────────────────────────────────────────────

/** Players still holding lives in an AI Master match. */
function survivors(room: RoomState): Player[] {
  return activePlayers(room).filter((p) => !p.eliminated);
}

/** Which vibe this room is running, defaulted for rooms made before vibes existed. */
function roomVibeOf(room: RoomState) {
  const vibe = coerceVibe(room.roomVibe);
  // Strangers never get the adult vibes. The mild-mode rules only reached the
  // AI model's prompt, while the built-in challenges — which are all a room
  // gets without an AI key — still asked strangers for pickup lines and
  // gravestone roasts.
  if (isStrangerRoom(room) && (vibe === 'flirty_wild' || vibe === 'roast_room')) return DEFAULT_ROOM_VIBE;
  return vibe;
}

/**
 * Chooses who gets called out, letting the host's bias show.
 *
 * The grudge is entered twice and the favourite not at all, so the tilt is real
 * without being absolute — and the previous target is skipped so nobody gets
 * two in a row purely by chance.
 */
function pickTarget(
  room: RoomState,
  state: AiMasterState | null | undefined,
  random: () => number = Math.random
): Player | null {
  const pool = survivors(room);
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];

  const eligible = pool.filter((p) => p.id !== state?.targetId);
  const from = eligible.length > 0 ? eligible : pool;

  const weighted: Player[] = [];
  for (const p of from) {
    weighted.push(p);
    if (p.id === state?.grudgeId) weighted.push(p);
    if (p.id === state?.favorId && weighted.length > 1) weighted.pop();
  }
  const draw = weighted.length > 0 ? weighted : from;
  return draw[Math.floor(random() * draw.length)];
}

// ─── The AI Master's clock ──────────────────────────────────────────────────
//
// This game had no clock at all: nothing on the client, nothing on the server,
// and its phase sits outside the board's phase deadline. Every beat waits on
// somebody, so a player who put their phone down while still heartbeating
// stopped the match — and the only escape was the host forcing a verdict, which
// is no escape at all when the host is the one being asked.

/** Long enough to actually perform a challenge into a microphone. */
const AI_MASTER_RESPOND_MS = 90_000;
/**
 * The room voting. Short: a vote only moves points now, since the AI Master
 * decides who survives, so nothing hangs on waiting for everybody.
 */
const AI_MASTER_VOTE_MS = 20_000;
/** Reading the verdict before the next round is called. */
const AI_MASTER_VERDICT_MS = 25_000;

function aiMasterWaitMs(phase: AiMasterState['phase']): number {
  if (phase === 'voting') return AI_MASTER_VOTE_MS;
  if (phase === 'verdict') return AI_MASTER_VERDICT_MS;
  return AI_MASTER_RESPOND_MS;
}

/** Identifies one beat, so the next one never inherits a spent clock. */
function aiMasterBeat(state: AiMasterState): string {
  return `${state.round}:${state.phase}`;
}

/**
 * Arms the clock for whatever the round is waiting on.
 *
 * Lazy rather than set at each transition, for the same reason the board's is:
 * hand-listing transitions is how a case gets missed, and a missed case here is
 * a match that stops.
 */
function syncAiMasterDeadline(room: RoomState, now: number): void {
  const state = room.aiMasterState;
  if (!state || room.phase !== 'ai_master_round') return;

  const beat = aiMasterBeat(state);
  if (state.deadlineFor !== beat || !state.deadline) {
    state.deadline = now + aiMasterWaitMs(state.phase);
    state.deadlineFor = beat;
  }
}

function aiMasterHasStalled(room: RoomState, now: number): boolean {
  const state = room.aiMasterState;
  if (!state || room.phase !== 'ai_master_round') return false;
  if (state.deadlineFor !== aiMasterBeat(state)) return false;
  return !!state.deadline && now >= state.deadline;
}

/**
 * Moves the round on when whoever it was waiting for never showed up.
 *
 * Ridden on the heartbeat, like the board's, so it needs no timer of its own
 * and no client willing to send anything.
 */
async function expireStalledAiMaster(room: RoomState, now: number): Promise<void> {
  const state = room.aiMasterState;
  if (!state || !aiMasterHasStalled(room, now)) return;

  const target = room.players.find((p) => p.id === state.targetId);

  if (state.phase === 'announcing') {
    // Silence is an answer the room is entitled to judge, so this hands them
    // the vote rather than deciding it. Failing them outright here would take a
    // life for a dropped connection.
    state.response = '';
    state.phase = 'voting';
    hostSays(state, `${target?.name ?? 'They'} said nothing at all. Room — your call.`);
    pushEvent(room, `⏳ ${target?.name ?? 'The target'} ran out of time to answer`, 'system');
    return;
  }

  if (state.phase === 'voting') {
    // resolveAiMasterRound reads passes > fails, so an empty tally fails the
    // target — which would punish somebody for a room that had already gone
    // home. Nobody objecting counts as nobody objecting.
    pushEvent(
      room,
      Object.keys(state.votes ?? {}).length === 0
        ? `⏳ Nobody voted — ${target?.name ?? 'the target'} gets the benefit of the doubt`
        : `⏳ Voting closed with the votes that were in`,
      'system'
    );
    await resolveAiMasterRound(room);
    return;
  }

  if (state.phase === 'verdict') {
    await startAiMasterRound(room);
  }
}

/** Occasionally re-rolls who the host likes and who it is out to get. */
function rerollBias(room: RoomState, state: AiMasterState, random: () => number = Math.random): void {
  const pool = survivors(room);
  if (pool.length < 2) {
    state.favorId = null;
    state.grudgeId = null;
    return;
  }
  // Only sometimes, so the bias persists long enough for a room to notice it.
  if (state.round > 1 && random() > 0.34) return;

  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  state.favorId = shuffled[0]?.id ?? null;
  state.grudgeId = shuffled[1]?.id ?? null;
}

/** What the host is told alongside a task, so it can be specific instead of generic. */
function hostOptions(room: RoomState, state: AiMasterState | null | undefined, extra: string[] = []) {
  return { strangers: isStrangerRoom(room), facts: hostFacts(room.players, state, extra) };
}

/** Sets the line the room hears, and remembers it so the next one is not a rerun. */
function hostSays(state: AiMasterState, line: string): void {
  state.hostLine = line;
  rememberHostLine(state, line);
}

/**
 * One line from the model, asked once however many times the request replays.
 *
 * The key names what makes the question different (round, player, what
 * happened); see hostMemo.ts for why this matters.
 */
function sayOnce(room: RoomState, state: AiMasterState, key: string, task: string): Promise<string | null> {
  return once(`${room.roomId}|${key}`, () => askHost(roomVibeOf(room), task, hostOptions(room, state)));
}

/** Opens the next round: new target, new task, fresh votes. */
async function startAiMasterRound(room: RoomState): Promise<void> {
  const previous = room.aiMasterState ?? null;

  // The match is over when one player is left standing — counted from who is
  // still IN, not from who happens to be connected this second. It counted
  // present players, so a phone that had been in the background for a moment
  // left "one survivor" and the match ended before its first round.
  // Somebody watching until the next match was never in it, so is not standing.
  const alive = room.players.filter((p) => !p.eliminated && !isSittingOut(room, p));
  if (alive.length <= 1) {
    if (alive[0]) declareWinner(room, alive[0], 'last_standing');
    return;
  }
  // Nobody is here to be called on: leave the room where it is until somebody is.
  const here = survivors(room);
  if (here.length === 0) return;

  const round = (previous?.round ?? 0) + 1;
  // Every choice below comes from a stream seeded by room and round, so a
  // request that has to be replayed makes the same ones and the model's answer
  // for it is remembered rather than paid for again.
  const random = seededRandom(`${room.roomId}:${round}`);

  const draft: AiMasterState = {
    round,
    targetId: '',
    challenge: '',
    category: 'truth',
    phase: 'announcing',
    votes: {},
    favorId: previous?.favorId ?? null,
    grudgeId: previous?.grudgeId ?? null,
    bribes: [],
    hostHistory: previous?.hostHistory ?? [],
    dodgeStreak: previous?.dodgeStreak ?? {},
    spotlight: null,
  };
  rerollBias(room, draft, random);

  // A bought spotlight beats the draw. If the chosen player has left or been
  // knocked out in the meantime, the buyer gets their points back.
  let target: Player | null = null;
  const extra: string[] = [];
  const bought = previous?.spotlight ?? null;
  if (bought) {
    const chosen = here.find((p) => p.id === bought.target);
    if (chosen) {
      target = chosen;
      extra.push(`${bought.byName} paid ${bought.price} points to put ${chosen.name} on the spot this round. Say so, with relish.`);
    } else {
      const buyer = room.players.find((p) => p.id === bought.by);
      if (buyer) {
        buyer.score = (buyer.score ?? 0) + bought.price;
        pushEvent(room, `💸 ${bought.targetName} is not available — ${buyer.name} gets ${bought.price} points back`, 'system');
      }
    }
  }
  if (!target) target = pickTarget(room, previous, random);
  if (!target) return;

  // What to ask comes from the room's own menu, never the style just used.
  const style = pickChallengeStyle(roomVibeOf(room), previous?.styleId, random);
  const others = room.players
    .filter((p) => p.id !== target!.id && !p.eliminated && !isSittingOut(room, p))
    .map((p) => p.name);

  const { challenge, hostLine } = await once(
    `${room.roomId}|challenge|${round}|${target.id}|${style.id}|${extra.length}`,
    () => generateChallenge(roomVibeOf(room), style.category, target!.name, hostOptions(room, draft, extra), style, others)
  );

  draft.targetId = target.id;
  draft.category = style.category;
  draft.styleId = style.id;
  draft.styleLabel = style.label;
  draft.challenge = challenge;
  hostSays(draft, hostLine);

  room.aiMasterState = draft;
  room.phase = 'ai_master_round';
  room.activePlayerIndex = Math.max(0, room.players.findIndex((p) => p.id === target!.id));
  pushEvent(room, `🎙️ Round ${draft.round}: the AI Master calls out ${target.name}`, 'system');
}

/**
 * Closes a round: the AI Master's ruling decides who survives, and the room's
 * votes decide how much it was worth.
 *
 * The room used to decide this by vote, which left the host a spectator at its
 * own game show. Now the AI Master rules on what was actually said (see
 * judgeAnswer) and that ruling alone costs or spares a life. If it could not
 * rule — no key, a timeout — the room's vote decides, as before, so an outage
 * costs the AI's opinion and never the round.
 *
 * A round nobody answered is a dodge: no points, no praise, and no life the
 * first time, since it is as likely to be a dropped connection as a dodge. The
 * second silent round in a row is not forgiven; staying quiet is not a way to
 * stay in the game.
 */
/**
 * Closes a round whose target has left the room.
 *
 * Resolving used to bail out early when the target was gone, without ever
 * leaving the voting phase — NEXT ROUND refused because the round was "not
 * over", the timer re-announced the close on every heartbeat, and the whole
 * room was stuck until people left.
 */
function skipAiMasterRound(room: RoomState): void {
  const state = room.aiMasterState;
  if (!state || state.phase === 'verdict') return;
  state.phase = 'verdict';
  state.revealedAt = Date.now();
  state.passed = null;
  state.outcome = 'skipped';
  hostSays(state, 'They left the building. Next victim, please.');
  pushEvent(room, `👋 The target left — round skipped`, 'system');
}

async function resolveAiMasterRound(room: RoomState): Promise<void> {
  const state = room.aiMasterState;
  if (!state) return;

  const target = room.players.find((p) => p.id === state.targetId);
  if (!target) {
    skipAiMasterRound(room);
    return;
  }

  const verdicts = Object.values(state.votes ?? {});
  const passes = verdicts.filter((v) => v === 'pass').length;
  const fails = verdicts.filter((v) => v === 'fail').length;
  const said = spokenAnswer(state.response);
  // What the room thought it was worth, in points, whoever rules on surviving.
  const swing = (passes - fails) * AI_MASTER_VOTE_SWING;

  state.phase = 'verdict';
  state.revealedAt = Date.now();
  state.voteSwing = swing;

  const scene =
    `${target.name} was challenged: "${state.challenge}". ` +
    (said ? `They answered: "${said.slice(0, 300)}". ` : 'They gave no answer at all. ');

  if (!said) {
    const streak = (state.dodgeStreak?.[target.id] ?? 0) + 1;
    state.dodgeStreak = { ...(state.dodgeStreak ?? {}), [target.id]: streak };

    if (streak < 2) {
      state.passed = false;
      state.outcome = 'dodged';
      state.verdictBy = 'ai';
      pushEvent(room, `👻 ${target.name} said nothing — no points, no penalty (this time)`, 'system');
      hostSays(
        state,
        (await sayOnce(
          room,
          state,
          `dodge|${state.round}|${target.id}`,
          `${scene}${verdicts.length > 0 ? 'The room voted anyway. ' : ''}Roast them for ghosting the round. Do not congratulate them, and warn them that a second silent round in a row will cost a life.`
        )) ?? fallbackLine('dodged', target.name)
      );
      return;
    }
  } else {
    state.dodgeStreak = { ...(state.dodgeStreak ?? {}), [target.id]: 0 };
  }

  // Who rules. Silence twice running is not judged; it is simply a fail.
  let passed: boolean;
  let rulingLine: string | null = null;
  if (!said) {
    passed = false;
    state.verdictBy = 'ai';
  } else {
    const judgement = (await readSecrets(room.roomId)).aiMasterJudgement;
    if (judgement && judgement.round === state.round) {
      passed = judgement.pass;
      rulingLine = judgement.line;
      state.verdictBy = 'ai';
    } else {
      // The AI Master could not rule. Nobody objecting to somebody who did
      // speak counts as nobody objecting; a bare `passes > fails` failed the
      // target on an empty tally, taking a life because the room wandered off.
      passed = verdicts.length === 0 ? true : passes > fails;
      state.verdictBy = 'room';
    }
  }
  state.passed = passed;

  const swingText = swing === 0 ? '' : ` (votes ${swing > 0 ? '+' : ''}${swing})`;
  target.score = Math.max(0, (target.score ?? 0) + (passed ? AI_MASTER_PASS_POINTS : 0) + swing);

  if (passed) {
    state.outcome = 'survived';
    target.vibeScore = (target.vibeScore ?? 0) + passes * 10;
    updatePlayerLevel(target);
    pushEvent(
      room,
      `✅ ${target.name} survived, ${state.verdictBy === 'ai' ? 'the AI Master ruled' : 'the room ruled'} (+${AI_MASTER_PASS_POINTS} pts)${swingText}`,
      'buff'
    );
    hostSays(
      state,
      rulingLine ??
        (await sayOnce(
          room,
          state,
          `survive|${state.round}|${target.id}`,
          `${scene}The room voted ${passes} to ${fails} in their favour, so they survive. React to what they actually said: grudging respect at most, and a jab if the answer earned one. Do not just say well done.`
        )) ??
        fallbackLine('survived', target.name)
    );
    return;
  }

  state.outcome = 'bombed';
  const { livesLeft, empty } = loseLife(target);
  const lifeText = `${livesLeft} ${livesLeft === 1 ? 'life' : 'lives'} left`;
  const silentAgain = !said;
  if (empty) {
    target.eliminated = true;
    pushEvent(room, `☠️ ${target.name} is OUT — no lives left!${swingText}`, 'debuff');
    hostSays(
      state,
      rulingLine ??
        (await sayOnce(
          room,
          state,
          `out|${state.round}|${target.id}`,
          `${scene}${silentAgain ? 'That was their second silent round in a row, and ' : `The room voted ${fails} to ${passes} against them, and `}that was their last life: they are OUT of the game. Give them a send-off that roasts how they went out.`
        )) ??
        fallbackLine('eliminated', target.name)
    );
  } else {
    pushEvent(
      room,
      silentAgain
        ? `💔 ${target.name} went silent twice running — ${lifeText}`
        : `💔 ${target.name} bombed it, ${state.verdictBy === 'ai' ? 'the AI Master ruled' : 'the room ruled'} — ${lifeText}${swingText}`,
      'debuff'
    );
    hostSays(
      state,
      rulingLine ??
        (await sayOnce(
          room,
          state,
          `bomb|${state.round}|${target.id}`,
          silentAgain
            ? `${scene}That is their second silent round in a row and your patience has run out: they lose a life and now have ${lifeText}. Roast them for it.`
            : `${scene}The room voted ${fails} to ${passes} against them. They now have ${lifeText}. Roast what they actually said.`
        )) ??
        (silentAgain
          ? `Silence from ${target.name} again. Twice in a row costs a heart.`
          : fallbackLine('bombed', target.name))
    );
  }
}

/**
 * Decides whether the host takes a bribe.
 *
 * Deliberately not a straight price list: being the current favourite helps,
 * being the grudge hurts, and there is always a chance of a public refusal —
 * a host that always accepts is just a shop.
 */
function judgeBribe(state: AiMasterState, player: Player, amount: number): boolean {
  let odds = Math.min(0.75, amount / 400);
  if (player.id === state.favorId) odds += 0.2;
  if (player.id === state.grudgeId) odds -= 0.25;
  return Math.random() < Math.max(0.05, Math.min(0.9, odds));
}

// ─── Truth or Dare game ─────────────────────────────────────────────────────

/** Points a completed dare is worth. Higher than truth — it's the bolder ask. */
const TRUTH_OR_DARE_DARE_POINTS = 100;
const TRUTH_OR_DARE_TRUTH_POINTS = 60;

/** Settings default to the shipped library until the host changes them. */
function truthOrDareSettingsOf(room: RoomState): TruthOrDareSettings {
  return normalizeTruthOrDareSettings(room.truthOrDareSettings);
}

/**
 * Draws this turn's prompt, from wherever the host said prompts come from.
 *
 * The room's ideas are only read when the source can use them, so a room on the
 * built-in deck never touches the private state.
 */
async function drawTruthOrDarePrompt(
  room: RoomState,
  choice: 'truth' | 'dare',
  usedIds: string[]
): Promise<ReturnType<typeof pickTruthOrDarePrompt>> {
  const settings = truthOrDareSettingsOf(room);
  const source = settings.promptSource ?? 'both';
  const playerPrompts =
    source === 'library' ? [] : withoutAuthors((await readSecrets(room.roomId)).truthOrDareIdeas ?? []);
  return pickTruthOrDarePrompt(choice, settings.categories, settings.spicyEnabled, usedIds, {
    source,
    playerPrompts,
  });
}

/** A random player other than the spinner — the bottle-spin mechanic. */
function pickTruthOrDareTarget(room: RoomState, excludeId: string): Player | null {
  const pool = activePlayers(room).filter((p) => p.id !== excludeId);
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Round-robins the caller through the room's active players, same idea as the board's turn order. */
function advanceTruthOrDareCaller(room: RoomState): Player | null {
  const pool = activePlayers(room);
  if (pool.length === 0) return null;

  const order = room.players.filter((p) => pool.some((ap) => ap.id === p.id));
  const currentId = room.players[room.activePlayerIndex]?.id;
  const at = order.findIndex((p) => p.id === currentId);
  const next = order[(at + 1) % order.length] ?? order[0];
  room.activePlayerIndex = room.players.findIndex((p) => p.id === next.id);
  return next;
}

/**
 * Opens the next round: picks the caller, the mechanic, and — for a card flip
 * — the target too, since a card flip is the caller answering their own card
 * rather than picking somebody else.
 */
function startTruthOrDareTurn(room: RoomState): void {
  const previous = room.truthOrDareState ?? null;
  const caller = advanceTruthOrDareCaller(room);
  if (!caller) return;

  const settings = truthOrDareSettingsOf(room);
  const modes = settings.selectionModes.length > 0 ? settings.selectionModes : DEFAULT_TRUTH_OR_DARE_SETTINGS.selectionModes;
  const round = (previous?.round ?? 0) + 1;
  // Alternates when the room offers both, so a party gets some of each rather
  // than the host's first pick winning every round by default.
  const mode: TruthOrDareSelectionMode = modes.length > 1 ? (round % 2 === 1 ? 'wheel' : 'card') : modes[0];

  room.truthOrDareState = {
    round,
    selectionMode: mode,
    callerId: caller.id,
    targetId: mode === 'card' ? caller.id : '',
    phase: 'selecting',
    choice: null,
    category: null,
    promptId: null,
    promptText: null,
    promptOrigin: null,
    spicy: false,
    completed: null,
    usedPromptIds: previous?.usedPromptIds ?? [],
    forfeits: previous?.forfeits ?? {},
    selectedAt: null,
    revealedAt: null,
    deadline: null,
    deadlineFor: null,
  };
  room.phase = 'truth_or_dare_round';
  pushEvent(
    room,
    mode === 'wheel' ? `🎡 ${caller.name} spins the wheel!` : `🃏 ${caller.name} flips a card!`,
    'system'
  );
}

/** Books the target's own report of what happened — the app trusts the room, not a vote. */
function resolveTruthOrDareTurn(room: RoomState, target: Player, completed: boolean): void {
  const state = room.truthOrDareState;
  if (!state) return;

  state.completed = completed;
  state.phase = 'resolved';
  state.revealedAt = Date.now();

  if (completed) {
    const points = state.choice === 'dare' ? TRUTH_OR_DARE_DARE_POINTS : TRUTH_OR_DARE_TRUTH_POINTS;
    target.score += points;
    target.vibeScore = (target.vibeScore ?? 0) + 10;
    updatePlayerLevel(target);
    pushEvent(room, `✅ ${target.name} pulled it off (+${points} pts)`, 'buff');
  } else {
    state.forfeits = { ...state.forfeits, [target.id]: (state.forfeits[target.id] ?? 0) + 1 };
    pushEvent(room, `🙈 ${target.name} forfeited — settle it the old-fashioned way!`, 'debuff');
  }
}

// ── Truth or Dare's clock — same shape as the AI Master's, see its own
// section above for why this cannot just be the board's shared phaseDeadline:
// each beat waits on a different person (the caller to spin, the target to
// choose, the target to resolve), so one flat per-phase deadline cannot tell
// whose silence it is timing out.

const TRUTH_OR_DARE_SELECT_MS = 20_000;
const TRUTH_OR_DARE_CHOOSE_MS = 25_000;
const TRUTH_OR_DARE_PROMPT_MS = 120_000;
const TRUTH_OR_DARE_RESOLVED_MS = 20_000;

function truthOrDareWaitMs(phase: TruthOrDareState['phase']): number {
  if (phase === 'selecting') return TRUTH_OR_DARE_SELECT_MS;
  if (phase === 'choosing') return TRUTH_OR_DARE_CHOOSE_MS;
  if (phase === 'resolved') return TRUTH_OR_DARE_RESOLVED_MS;
  return TRUTH_OR_DARE_PROMPT_MS;
}

function truthOrDareBeat(state: TruthOrDareState): string {
  return `${state.round}:${state.phase}`;
}

function syncTruthOrDareDeadline(room: RoomState, now: number): void {
  const state = room.truthOrDareState;
  if (!state || room.phase !== 'truth_or_dare_round') return;

  const beat = truthOrDareBeat(state);
  if (state.deadlineFor !== beat || !state.deadline) {
    state.deadline = now + truthOrDareWaitMs(state.phase);
    state.deadlineFor = beat;
  }
}

function truthOrDareHasStalled(room: RoomState, now: number): boolean {
  const state = room.truthOrDareState;
  if (!state || room.phase !== 'truth_or_dare_round') return false;
  if (state.deadlineFor !== truthOrDareBeat(state)) return false;
  return !!state.deadline && now >= state.deadline;
}

/**
 * Moves a stalled round on without whoever it was waiting for — "if you
 * didn't flip on your own turn, it flips randomly for you" from the design,
 * and the same courtesy for choosing and for closing out a dare nobody ever
 * marked done. Ridden on the heartbeat, like the AI Master's own clock.
 */
/**
 * Moves past a Truth or Dare turn whose player has left.
 *
 * With the target gone, the timer re-announced the timeout on every heartbeat
 * without changing anything, and the host's COMPLETED and FORFEIT buttons were
 * refused — the room had no way forward.
 */
function skipTruthOrDareWithoutTarget(room: RoomState): boolean {
  const state = room.truthOrDareState;
  if (!state || (state.phase !== 'choosing' && state.phase !== 'prompt')) return false;
  if (room.players.some((p) => p.id === state.targetId)) return false;
  state.phase = 'resolved';
  state.completed = null;
  state.revealedAt = Date.now();
  pushEvent(room, `👋 They left — on to the next round`, 'system');
  return true;
}

async function expireStalledTruthOrDare(room: RoomState, now: number): Promise<void> {
  const state = room.truthOrDareState;
  if (!state || !truthOrDareHasStalled(room, now)) return;
  if (skipTruthOrDareWithoutTarget(room)) return;

  if (state.phase === 'selecting') {
    if (state.selectionMode === 'wheel') {
      const target = pickTruthOrDareTarget(room, state.callerId);
      if (target) state.targetId = target.id;
    }
    state.phase = 'choosing';
    state.selectedAt = now;
    pushEvent(room, `⏳ Time's up — it spins itself!`, 'system');
    return;
  }

  if (state.phase === 'choosing') {
    const target = room.players.find((p) => p.id === state.targetId);
    const choice: 'truth' | 'dare' = Math.random() < 0.5 ? 'truth' : 'dare';
    const prompt = await drawTruthOrDarePrompt(room, choice, state.usedPromptIds);
    if (!prompt) return;

    state.choice = choice;
    state.category = prompt.category;
    state.promptId = prompt.id;
    state.promptText = prompt.text;
    state.promptOrigin = prompt.origin;
    state.spicy = isSpicyCategory(prompt.category);
    state.usedPromptIds = [...state.usedPromptIds, prompt.id].slice(-200);
    state.phase = 'prompt';
    pushEvent(room, `⏳ ${target?.name ?? 'They'} took too long — the app picked ${choice.toUpperCase()} for them`, 'system');
    return;
  }

  if (state.phase === 'prompt') {
    const target = room.players.find((p) => p.id === state.targetId);
    if (target) resolveTruthOrDareTurn(room, target, false);
    pushEvent(room, `⏳ Time ran out before it was marked done`, 'system');
    return;
  }

  if (state.phase === 'resolved') {
    startTruthOrDareTurn(room);
  }
}

/** Ends the match. In team mode one player crossing wins it for their whole crew. */
function declareWinner(room: RoomState, player: Player, reason: 'finish' | 'last_standing' = 'finish'): void {
  room.winner = player;
  room.phase = 'game_over';

  // Worked out once, here, rather than in the client. Every player's stats are
  // about to stop changing, and the alternative — each of six clients deriving
  // its own award list from a snapshot — lets two people in the same room read
  // out different winners.
  trackDeficits(room);
  room.awards = computeAwards(room.players);
  if (room.roomType === 'team_battle' && player.teamId) {
    room.winningTeam = player.teamId;
    const team = getTeam(player.teamId);
    pushEvent(room, `🏆 ${player.name} took ${team.name} across the finish line!`, 'system');
  } else if (reason === 'last_standing') {
    pushEvent(room, `🏆 ${player.name} is the last one standing!`, 'system');
  } else {
    pushEvent(room, `🏆 ${player.name} won the roadmap!`, 'system');
  }
}

/** Hands the dice to the next player, or starts the next round if that was the last. */
function advanceRoll(room: RoomState): void {
  room.rollIndex = (room.rollIndex ?? 0) + 1;
  room.boardEvent = null;

  if (room.rollIndex >= (room.rollOrder ?? []).length) {
    startNextRound(room);
    return;
  }

  syncActiveToRollOrder(room);
  // syncActiveToRollOrder may have run off the end skipping frozen players and
  // started the next round, in which case there is nobody to announce.
  if (room.phase !== 'roadmap_turn') return;

  const next = room.players[room.activePlayerIndex];
  if (next) pushEvent(room, `🎲 ${next.name} is up to roll`, 'system');
}

/** Wipes round state and sends everyone back to the mini-game. */
function startNextRound(room: RoomState): void {
  room.roundNumber = (room.roundNumber ?? 0) + 1;
  room.roundResults = [];
  room.rollOrder = [];
  room.rollIndex = 0;
  room.shopReady = [];
  room.turnResult = null;
  room.rollDeadline = null;
  clearPhaseDeadline(room);
  room.boardEvent = null;
  room.truthBluffState = null;
  room.storyBuilderState = null;
  room.debateState = null;
  room.triviaState = null;
  room.guessTheVoiceState = null;
  clearRoomClip(room.roomId);
  pushEvent(room, `🔄 Round ${room.roundNumber} — back to the mini-games`, 'system');
  advanceRoundOrOpenShop(room);
}

async function createRoom(
  roomId: string,
  hostName: string,
  roomType: 'board_game' | 'team_battle' = 'board_game',
  hostUid?: string | null
): Promise<{ room: RoomState; playerId: string; token: string }> {
  const host = makePlayer(hostName, 0, true);
  if (hostUid) host.uid = hostUid;
  const createdAt = Date.now();
  const room: RoomState = {
    roomId,
    sessionId: newSessionId(roomId, createdAt),
    hostId: host.id,
    phase: 'lobby',
    roomType,
    roomVibe: DEFAULT_ROOM_VIBE,
    players: [host],
    activePlayerIndex: 0,
    // Hausa and Yoruba are parked until there is a recogniser that can hear
    // them; math rounds are gone — this is a voice game, not a quiz.
    selectedLanguages: ['english', 'spelling_bee'],
    mathEnabled: false,
    trapWords: [],
    turnTimeLimit: DEFAULT_TURN_SECONDS,
    currentDare: null,
    winner: null,
    theme: 'space',
    events: [],
    enabledMiniGames: ALL_MINI_GAMES,
    turnResult: null,
    socialRound: null,
    roundNumber: 0,
    roundResults: [],
    rollOrder: [],
    rollIndex: 0,
    shopReady: [],
  };
  pushEvent(room, `🎮 ${host.name} opened room ${roomId}`, 'system');
  await writeRoom(room);

  // Opens the funnel row. Awaited but never throws — a room that was created
  // and abandoned is the single most useful thing the dashboard can show, and
  // it is also the one case that will never report itself later.
  await recordSessionCreated(room, createdAt);

  const token = newToken();
  await writeSecrets(roomId, { tokens: { [host.id]: token } });

  return { room, playerId: host.id, token };
}

export async function GET(_request: Request, { params }: { params: { roomId: string } }) {
  const room = await readRoom(params.roomId.toUpperCase());
  if (!room) {
    return NextResponse.json({ error: 'Room not found' }, { status: 404 });
  }
  // Clients read the room from Firestore directly, so this is only a debugging
  // and health-check surface now. Presence pruning rides on the heartbeat.
  if (prunePresence(room)) await writeRoom(room);
  return NextResponse.json(room);
}

export async function POST(request: Request, { params }: { params: { roomId: string } }) {
  const roomId = params.roomId.toUpperCase();

  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  const { action } = body;

  if (action === 'create') {
    const existing = await readRoom(roomId);
    if (existing) {
      // Reopening an existing code must not wipe the players already in it, and
      // must not hand the caller the host's identity either — creating a room
      // that someone else already owns makes you a guest, not the host.
      return NextResponse.json({ room: existing });
    }
    try {
      const created = await createRoom(
        roomId,
        body.playerName,
        body.roomType || 'board_game',
        await verifyUid(body.idToken)
      );
      return NextResponse.json(created);
    } catch (error) {
      if (!(error instanceof RoomConflictError)) throw error;
      // Somebody claimed this code between our check and our write.
      const claimed = await readRoom(roomId);
      return claimed
        ? NextResponse.json({ room: claimed })
        : NextResponse.json({ error: 'Could not open that room' }, { status: 409 });
    }
  }

  // Read, mutate, write — retried when somebody else wrote in between.
  //
  // Every action is a pure function of (room, body), so a losing attempt is
  // discarded and simply replayed against the room it lost to. The alternative
  // is what this used to do: read outside any transaction and blind-overwrite
  // the whole document, so two players acting at once silently erased one
  // another. With six players heartbeating, reacting and voting, that is not a
  // rare race — it is the normal case.
  for (let attempt = 1; ; attempt++) {
    // Read side by side: each is a round trip to Firestore, and every
    // authenticated action needs both.
    const needsAuth = !UNAUTHENTICATED_ACTIONS.has(action);
    const [room, secrets] = await Promise.all([
      readRoom(roomId),
      needsAuth ? readSecrets(roomId) : null,
    ]);
    if (!room) {
      // Every other action needs a room that already exists. Silently creating
      // one here is what used to make a guest the host of an empty room.
      return NextResponse.json({ error: 'Room not found', roomId }, { status: 404 });
    }

    if (needsAuth && secrets) {
      const { tokens } = secrets;
      const auth = authorize(room, action, String(body.token ?? ''), tokens);
      if ('error' in auth) return refusal(roomId, action, auth.error);
      const callerId = auth.caller.player.id;

      // Overwrite the identity fields rather than trusting the body. Note this
      // is deliberately NOT a blanket `body.playerId = callerId`: for
      // kick_player and set_team, playerId is the *target*, and clobbering it
      // would have the host kicking themselves.
      if (SELF_PLAYER_ID_ACTIONS.has(action)) body.playerId = callerId;
      body.voterId = callerId;
      body.requesterId = callerId;
      body.callerId = callerId;
    }

    try {
      const response = await applyAction(room, action, body);
      if (response.status >= 400) return refusal(roomId, action, response);

      // Matches are won deep inside synchronous helpers (a tile landing, a
      // powerup shove), which cannot await a Firestore write. This is the one
      // point every one of those paths passes through with the room already
      // written and its final state in hand.
      //
      // After the response is built, so recording a match never delays the
      // game-over screen, and guarded by archiveMatch's own idempotency rather
      // than by anything this loop tracks.
      if (room.phase === 'game_over' && !room.matchArchived) {
        await archiveMatch(room, 'winner');
        await recordSessionCompleted(room, 'winner');
      }

      return response;
    } catch (error) {
      if (!(error instanceof RoomConflictError)) throw error;
      // Spectator detail is disposable — another frame is along in a moment, so
      // never spend retries (or make the performer wait) on it.
      if (action === 'push_live_state') return NextResponse.json({ ok: true });
      if (attempt >= MAX_WRITE_ATTEMPTS) {
        return NextResponse.json(
          { error: 'The room is busy right now — try that again.' },
          { status: 409 }
        );
      }
    }
  }
}

/**
 * Logs a refused request and hands it back unchanged.
 *
 * The request log records only a status, so a burst of 409s could not be told
 * apart — a double-tapped button, a stale screen and a genuinely stuck room all
 * looked the same. The action and the reason are enough to tell them apart, and
 * carry nothing private: no token, no body.
 */
function refusal(roomId: string, action: string, response: NextResponse): NextResponse {
  void response
    .clone()
    .json()
    .then((body: { error?: string; code?: string }) => {
      console.warn('room action refused', { room: roomId, action, status: response.status, error: body?.error, code: body?.code });
    })
    .catch(() => {});
  return response;
}

/** How many times a losing write is replayed before the caller is told to retry. */
const MAX_WRITE_ATTEMPTS = 5;

/**
 * Applies one action to a room and builds the response.
 *
 * Throws RoomConflictError if the room changed underneath it, which POST catches
 * and replays. Handlers must therefore stay free of side effects outside `room`.
 */
async function applyAction(
  room: RoomState,
  action: string,
  body: Record<string, any>
): Promise<NextResponse> {
  const roomId = room.roomId;

  switch (action) {
    case 'join': {
      const name = playerText(body.playerName, 24);

      // A refresh or a reconnect re-claims the seat this browser already holds.
      // Matching on the *name* instead — which is what this used to do — meant
      // two people who both typed "Mike" were handed the same player, sharing
      // one score, one inventory and one turn.
      // Re-claiming requires the token, not just the id: player ids are visible
      // to everyone in the room, so an id alone would let anybody take over any
      // seat simply by asking to join as them.
      const secrets = await readSecrets(roomId);
      const claimedId = String(body.playerId ?? '');
      const claimedToken = String(body.token ?? '');
      const mine =
        claimedId && claimedToken && secrets.tokens[claimedId] === claimedToken
          ? room.players.find((p) => p.id === claimedId)
          : undefined;
      // Verified, never taken on trust — a uid in a request body is just a
      // string the browser chose. Null when auth is off or the token is stale,
      // which costs the player their permanent record and nothing else.
      const uid = await verifyUid(body.idToken);

      if (mine) {
        mine.lastSeen = Date.now();
        if (mine.connected === false) mine.connected = true;
        // A reconnect is the second chance to attach identity: auth may have
        // still been resolving when they first joined.
        if (uid) mine.uid = uid;
        return NextResponse.json({
          room: await writeRoom(room),
          playerId: mine.id,
          token: claimedToken,
        });
      }

      // In the lobby a seat held by somebody who has gone is given to the
      // person at the door. Absent players were never removed, so a room could
      // turn away a real arrival while the public list advertised free seats.
      if (room.players.length >= MAX_PLAYERS && room.phase === 'lobby') {
        const gone = room.players.filter((p) => p.connected === false && !p.isLocal && p.id !== room.hostId);
        if (gone.length > 0) {
          const ids = new Set(gone.map((p) => p.id));
          room.players = room.players.filter((p) => !ids.has(p.id));
          for (const p of gone) pushEvent(room, `💨 ${p.name}'s seat was freed — they had left`, 'system');
        }
      }
      if (room.players.length >= MAX_PLAYERS) {
        return NextResponse.json({ error: `Room is full (max ${MAX_PLAYERS} players)` }, { status: 409 });
      }

      // Names are how the room tells people apart on screen, so keep them
      // distinct — but by numbering the duplicate, never by merging the seats.
      let displayName = name;
      for (let n = 2; room.players.some((p) => p.name.toLowerCase() === displayName.toLowerCase()); n++) {
        displayName = `${name} (${n})`;
      }

      const player = makePlayer(displayName, freeAvatarIndex(room), false);
      if (uid) player.uid = uid;
      if (room.roomType === 'team_battle') {
        // Drop them on the smaller crew so a late joiner does not lopside it.
        const red = room.players.filter((p) => p.teamId === 'red').length;
        const blue = room.players.filter((p) => p.teamId === 'blue').length;
        player.teamId = red <= blue ? 'red' : 'blue';
      }
      // Mid-match, they watch until the next round or match. See latecomers.ts.
      const pass = latecomerPass(room);
      if (pass) player.latecomer = pass;
      room.players.push(player);
      pushEvent(
        room,
        pass ? `👀 ${player.name} joined mid-match and plays ${latecomerWhen(pass)}` : `🎮 ${player.name} joined the room`,
        'system'
      );

      // The room is written first. If that loses a write race the whole action
      // is replayed, and issuing the token beforehand would leave a credential
      // behind for a player that never joined.
      const saved = await writeRoom(room);

      const token = newToken();
      secrets.tokens[player.id] = token;
      await writeSecrets(roomId, secrets);

      return NextResponse.json({ room: saved, playerId: player.id, token });
    }

    case 'add_local_player': {
      if (room.players.length >= MAX_PLAYERS) {
        return NextResponse.json({ error: `Room is full (max ${MAX_PLAYERS} players)` }, { status: 409 });
      }

      const rawName = playerText(body.playerName, 24);
      let displayName = rawName || `Local Player ${room.players.length + 1}`;
      for (let n = 2; room.players.some((p) => p.name.toLowerCase() === displayName.toLowerCase()); n++) {
        displayName = `${rawName || 'Local Player'} (${n})`;
      }

      const player = makePlayer(displayName, freeAvatarIndex(room), false);
      player.isLocal = true;
      player.lastSeen = Date.now();
      player.connected = true;

      if (room.roomType === 'team_battle') {
        const red = room.players.filter((p) => p.teamId === 'red').length;
        const blue = room.players.filter((p) => p.teamId === 'blue').length;
        player.teamId = red <= blue ? 'red' : 'blue';
      }

      // Same rule as someone joining on their own phone mid-match.
      const pass = latecomerPass(room);
      if (pass) player.latecomer = pass;
      room.players.push(player);
      pushEvent(
        room,
        pass
          ? `👀 ${player.name} added to pass & play — plays ${latecomerWhen(pass)}`
          : `🎮 ${player.name} added to pass & play`,
        'system'
      );

      // Room is saved, and no token is issued or returned so the host's credentials remain untouched.
      const saved = await writeRoom(room);
      return NextResponse.json({ room: saved, playerId: player.id });
    }

    case 'add_trap': {
      const word = playerText(body.trapWord, 80);
      if (!word) return NextResponse.json({ error: 'Trap word is required' }, { status: 400 });
      // Authorship comes from the authenticated caller, not from the body —
      // otherwise a trap can be planted in somebody else's name.
      const author = room.players.find((p) => p.id === body.callerId);
      room.trapWords.push({
        id: `trap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        word,
        authorId: author?.id ?? '',
        authorName: author?.name ?? 'Opponent Player',
        targetPlayerId: body.targetPlayerId,
        used: false,
      });
      pushEvent(room, `⚡ ${author?.name ?? 'Someone'} armed a trap word`, 'debuff');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'mark_trap_used': {
      const trap = room.trapWords.find((t) => t.id === body.trapId);
      if (trap) trap.used = true;
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'update_settings': {
      if (Array.isArray(body.languages) && body.languages.length > 0) {
        room.selectedLanguages = body.languages;
      }
      if (typeof body.mathEnabled === 'boolean') room.mathEnabled = body.mathEnabled;
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'set_theme': {
      if (body.theme) room.theme = body.theme;
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'set_avatar': {
      const player = room.players.find((p) => p.id === body.playerId);
      const avatar = AVATARS.find((a) => a.id === body.avatarId);
      if (!player || !avatar) {
        return NextResponse.json({ error: 'Player or avatar not found' }, { status: 404 });
      }

      player.avatar = avatar;
      pushEvent(room, `${player.name} switched avatar to ${avatar.name}`, 'social');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'update_phase': {
      if (!body.phase) return NextResponse.json({ error: 'Phase is required' }, { status: 400 });
      room.phase = body.phase as GamePhase;
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'add_social_reaction': {
      const voter = room.players.find((p) => p.id === body.voterId);
      const target = room.players.find((p) => p.id === body.targetPlayerId);
      if (!voter || !target) {
        return NextResponse.json({ error: 'Player not found' }, { status: 404 });
      }
      if (voter.id === target.id) {
        return NextResponse.json({ error: 'React to another player, not yourself' }, { status: 400 });
      }
      if (!isSocialReaction(body.reaction)) {
        return NextResponse.json({ error: 'Unknown reaction' }, { status: 400 });
      }

      if (!room.socialRound || room.socialRound.targetPlayerId !== target.id) {
        room.socialRound = { targetPlayerId: target.id, reactions: [], judgeVotes: [] };
      }

      const alreadyReacted = room.socialRound.reactions.some(
        (r) => r.voterId === voter.id && r.reaction === body.reaction
      );
      if (!alreadyReacted) {
        room.socialRound.reactions.push({
          id: `react_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          reaction: body.reaction,
          voterId: voter.id,
          voterName: voter.name,
          targetPlayerId: target.id,
          timestamp: new Date().toISOString(),
        });
        pushEvent(room, `${voter.name} gave ${target.name} a ${REACTION_LABELS[body.reaction]}`, 'social');

        // The roast intermission is the moment the room is actually watching and
        // reacting, but by then the turn is scored and the dice locked. Board
        // movement stays earned by accuracy — late reactions pay out in vibe,
        // which drives levels and badges. Without this the roast buttons record
        // a reaction and award nothing at all.
        if (room.phase === 'roast_intermission') {
          target.vibeScore = (target.vibeScore ?? 0) + REACTION_POINTS[body.reaction];
          updatePlayerLevel(target);
        }
      }

      return NextResponse.json({ room: await writeRoom(room) });
    }

    /** Live glimpse of the performer's attempt, for everyone else to watch. */
    case 'push_live_state': {
      const active = room.players[room.activePlayerIndex];
      // A pass-and-play player's turn runs on the host's phone, so the host
      // reports it — the caller id is the host's, never the local player's.
      const reportsForLocal = !!active?.isLocal && body.playerId === room.hostId;
      if (!active || (active.id !== body.playerId && !reportsForLocal)) {
        return NextResponse.json(
          { error: 'Only the active player reports live state' },
          { status: 403 }
        );
      }
      room.liveState = {
        ...(body.state ?? {}),
        playerId: active.id,
        game: room.currentMiniGame ?? 'voice_arena',
        at: Date.now(),
      };
      // Not an event-worthy change — write without pushing to the feed.
      await writeRoom(room);
      return NextResponse.json({ ok: true });
    }

    case 'add_judge_vote': {
      const voter = room.players.find((p) => p.id === body.voterId);
      const target = room.players.find((p) => p.id === body.targetPlayerId);
      const vote = body.vote === 'fail' ? 'fail' : body.vote === 'pass' ? 'pass' : null;
      if (!voter || !target || !vote) {
        return NextResponse.json({ error: 'Invalid judge vote' }, { status: 400 });
      }
      if (voter.id === target.id) {
        return NextResponse.json({ error: 'Players cannot judge their own round' }, { status: 400 });
      }
      // Teammates would simply wave each other through, so judging crosses the
      // divide. Reactions stay open to everyone — cheering your own crew on is
      // the point of having one.
      if (room.roomType === 'team_battle' && voter.teamId && voter.teamId === target.teamId) {
        return NextResponse.json(
          { error: 'Your own crew cannot judge you — the other side decides' },
          { status: 400 }
        );
      }

      if (!room.socialRound || room.socialRound.targetPlayerId !== target.id) {
        room.socialRound = { targetPlayerId: target.id, reactions: [], judgeVotes: [] };
      }

      const existing = room.socialRound.judgeVotes.find((v) => v.voterId === voter.id);
      if (existing) {
        existing.vote = vote;
      } else {
        room.socialRound.judgeVotes.push({
          voterId: voter.id,
          voterName: voter.name,
          targetPlayerId: target.id,
          vote,
        });
      }
      pushEvent(room, `${voter.name} judged ${target.name}: ${vote.toUpperCase()}`, vote === 'pass' ? 'buff' : 'debuff');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'truth_bluff_submit_claims': {
      // The player on turn, once, before the vote. Anyone could replace the
      // claims — after the reveal too — wiping the votes and taking over the round.
      const onTurn = room.players[room.activePlayerIndex];
      const forLocal = !!onTurn?.isLocal && body.playerId === room.hostId;
      if (room.phase !== 'truth_or_bluff' || !onTurn || (onTurn.id !== body.playerId && !forLocal)) {
        return NextResponse.json({ error: 'It is not your round' }, { status: 403 });
      }
      if (room.truthBluffState && room.truthBluffState.phase !== 'prompting' && room.truthBluffState.phase !== 'speaking') {
        return NextResponse.json({ error: 'Your claims are already in' }, { status: 409 });
      }
      const claims = Array.isArray(body.claims) ? body.claims.map(String) : [];
      const lieIndex = Number(body.lieIndex);
      if (claims.length < 2 || !Number.isInteger(lieIndex) || lieIndex < 0 || lieIndex >= claims.length) {
        return NextResponse.json({ error: 'Two claims and a valid lie are required' }, { status: 400 });
      }

      // The lie is held back, not published: everyone in the room subscribes to
      // this document, so putting it here would let anyone read the answer.
      const secrets = await readSecrets(roomId);
      secrets.lieIndex = lieIndex;
      await writeSecrets(roomId, secrets);

      room.truthBluffState = {
        performerId: onTurn.id,
        // `room.currentChallenge` used to be read here and was never assigned
        // anywhere — it was null for the life of every room, so this line only
        // ever produced its own fallback string.
        prompt: String(body.prompt ?? '').trim() || 'Truth or Bluff',
        claims,
        votes: {},
        phase: 'voting',
        votingOpenedAt: Date.now(),
      };
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'truth_bluff_vote': {
      const state = room.truthBluffState;
      // Only while the vote is open, never from the bluffer, and only for a
      // claim that exists. Votes used to land after the reveal too.
      if (!state || state.phase !== 'voting') {
        return NextResponse.json({ error: 'Voting is closed' }, { status: 409 });
      }
      if (body.playerId === state.performerId) {
        return NextResponse.json({ error: 'You cannot vote on your own claims' }, { status: 403 });
      }
      const voteIndex = Number(body.voteIndex);
      if (!Number.isInteger(voteIndex) || voteIndex < 0 || voteIndex >= state.claims.length) {
        return NextResponse.json({ error: 'Pick one of the statements' }, { status: 400 });
      }
      state.votes ??= {};
      state.votes[body.playerId] = voteIndex;
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /** Opens a Story Builder round with the prompt the active player drew. */
    case 'story_builder_start': {
      const prompt = playerText(body.prompt, 200);
      if (!prompt) return NextResponse.json({ error: 'A starting prompt is required' }, { status: 400 });

      room.storyBuilderState = {
        prompt,
        story: [],
        currentPlayerIndex: 0,
        phase: 'speaking',
        votes: {},
      };
      pushEvent(room, `📖 Story Builder: "${prompt}"`, 'system');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'story_builder_submit':
    case 'story_builder_submit_sentence': {
      const state = room.storyBuilderState;
      if (!state) return NextResponse.json({ error: 'No story in progress' }, { status: 409 });

      const sentence = playerText(body.sentence, 240);
      const author = room.players.find((p) => p.id === body.playerId);
      if (!sentence || !author) {
        return NextResponse.json({ error: 'A sentence and a known player are required' }, { status: 400 });
      }
      // The turn order is the player list, so only whoever is up may add a line
      // — or the host, for a pass-and-play player on their phone, whose line
      // used to be refused and deadlocked the round.
      const expected = room.players[state.currentPlayerIndex];
      const forLocal = !!expected?.isLocal && author.id === room.hostId;
      if (expected && expected.id !== author.id && !forLocal) {
        return NextResponse.json({ error: `It is ${expected.name}'s line` }, { status: 409 });
      }

      state.story.push({ playerId: expected?.id ?? author.id, sentence });
      state.currentPlayerIndex += 1;
      // Past anyone who has left or is only watching: waiting on their line
      // stalled the story until the round timed out.
      while (
        state.currentPlayerIndex < room.players.length &&
        (room.players[state.currentPlayerIndex].connected === false ||
          isSittingOut(room, room.players[state.currentPlayerIndex]))
      ) {
        state.currentPlayerIndex += 1;
      }

      // Everybody has added a line — put it to the room for the funniest vote.
      if (state.currentPlayerIndex >= room.players.length) {
        state.currentPlayerIndex = 0;
        state.phase = 'voting';
        state.votingOpenedAt = Date.now();
        pushEvent(room, `🗳️ Story complete — vote for the funniest line`, 'system');
      }
      // The phase is the server's to move; a client-sent one used to override it.
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'story_builder_vote': {
      const state = room.storyBuilderState;
      if (!state) return NextResponse.json({ error: 'No story in progress' }, { status: 409 });

      // Clients have sent these under two different names; accept both.
      const voterId = String(body.voterId ?? body.playerId ?? '');
      const votedForId = String(body.votedPlayerId ?? body.votePlayerId ?? '');
      const voter = room.players.find((p) => p.id === voterId);
      const votedFor = room.players.find((p) => p.id === votedForId);
      if (!voter || !votedFor) {
        return NextResponse.json({ error: 'Unknown voter or target' }, { status: 400 });
      }
      if (voter.id === votedFor.id) {
        return NextResponse.json({ error: 'Vote for someone else' }, { status: 400 });
      }

      state.votes ??= {};
      state.votes[voter.id] = votedFor.id;
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'story_builder_reveal': {
      const state = room.storyBuilderState;
      if (!state) return NextResponse.json({ error: 'No story in progress' }, { status: 409 });
      // Sent by every phone once the vote clock runs out, until one lands —
      // so a repeat is a no-op, not a second set of memories banked.
      if (state.phase === 'reveal') return NextResponse.json({ room });
      if (state.phase !== 'voting') return NextResponse.json({ error: 'Nothing to reveal yet' }, { status: 409 });
      if (!voteMayClose(room, state, [])) return NextResponse.json({ error: 'The vote is still open' }, { status: 409 });

      state.phase = 'reveal';
      state.revealedAt = Date.now();

      // Bank the story for Who Said It? callbacks later in the session.
      room.sessionMemory ??= [];
      for (const entry of state.story) {
        const author = room.players.find((p) => p.id === entry.playerId);
        room.sessionMemory.push({
          playerId: entry.playerId,
          playerName: author?.name ?? 'Player',
          category: 'story',
          text: entry.sentence,
          timestamp: Date.now(),
        });
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /** Pairs the active player against an opponent and opens the debate. */
    case 'debate_start': {
      const topic = playerText(body.topic, 120);
      if (!topic) return NextResponse.json({ error: 'A debate topic is required' }, { status: 400 });

      const starter = room.players.find((p) => p.id === body.playerId) ?? room.players[room.activePlayerIndex];
      if (!starter) return NextResponse.json({ error: 'No active player' }, { status: 409 });

      // In team mode the challenger comes from the other crew, so the debate is
      // actually a contest rather than two teammates agreeing with each other.
      const pool = activePlayers(room).filter((p) => p.id !== starter.id);
      const opponents =
        room.roomType === 'team_battle' && starter.teamId
          ? pool.filter((p) => p.teamId && p.teamId !== starter.teamId)
          : pool;
      const challenger = (opponents.length > 0 ? opponents : pool)[0];
      if (!challenger) {
        return NextResponse.json({ error: 'A debate needs a second player' }, { status: 409 });
      }

      room.debateState = {
        player1Id: starter.id,
        player2Id: challenger.id,
        topic,
        side1: String(body.side1 ?? 'Pro'),
        side2: String(body.side2 ?? 'Against'),
        phase: 'p1_speaking',
        votes: {},
      };
      pushEvent(room, `⚖️ ${starter.name} vs ${challenger.name} — ${topic}`, 'system');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'debate_submit':
    case 'debate_submit_argument': {
      const state = room.debateState;
      if (!state) return NextResponse.json({ error: 'No debate in progress' }, { status: 409 });

      // Only the debater whose turn it is, and the server decides what comes
      // next. A double tap from the first speaker used to skip the second, and
      // a client-chosen phase could rewind the debate and re-run its reveal.
      const speakerId =
        state.phase === 'p1_speaking' ? state.player1Id : state.phase === 'p2_speaking' ? state.player2Id : null;
      if (!speakerId) return NextResponse.json({ error: 'Nobody is arguing right now' }, { status: 409 });
      const speaker = room.players.find((p) => p.id === speakerId);
      if (body.playerId !== speakerId && !(speaker?.isLocal && body.playerId === room.hostId)) {
        return NextResponse.json({ error: 'It is not your turn to argue' }, { status: 403 });
      }
      if (state.phase === 'p1_speaking') {
        state.phase = 'p2_speaking';
      } else {
        state.phase = 'voting';
        state.votingOpenedAt = Date.now();
        pushEvent(room, `🗳️ Both sides have spoken — the room votes`, 'system');
      }

      const argument = playerText(body.argument, 400);
      if (argument) {
        const speaker = room.players.find((p) => p.id === body.playerId);
        room.sessionMemory ??= [];
        room.sessionMemory.push({
          playerId: String(body.playerId ?? ''),
          playerName: speaker?.name ?? 'Player',
          category: 'debate',
          text: argument,
          timestamp: Date.now(),
        });
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'debate_vote': {
      const state = room.debateState;
      if (!state) return NextResponse.json({ error: 'No debate in progress' }, { status: 409 });

      if (state.phase !== 'voting') {
        return NextResponse.json({ error: 'Voting is closed' }, { status: 409 });
      }
      const voterId = String(body.voterId ?? body.playerId ?? '');
      const voter = room.players.find((p) => p.id === voterId);
      const vote = Number(body.vote);
      if (!voter || (vote !== 1 && vote !== 2)) {
        return NextResponse.json({ error: 'Invalid debate vote' }, { status: 400 });
      }
      if (isSittingOut(room, voter)) {
        return NextResponse.json({ error: 'You are watching this round — the players vote' }, { status: 403 });
      }
      // The two debaters do not get to vote for themselves.
      if (voter.id === state.player1Id || voter.id === state.player2Id) {
        return NextResponse.json({ error: 'Debaters do not vote — the room decides' }, { status: 400 });
      }

      state.votes ??= {};
      state.votes[voter.id] = vote;
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'debate_reveal': {
      const state = room.debateState;
      if (!state) return NextResponse.json({ error: 'No debate in progress' }, { status: 409 });
      // Repeats are expected (see useRevealWhenDue) and must not apply a
      // sudden-death setback twice.
      if (state.phase === 'reveal') return NextResponse.json({ room });
      if (state.phase !== 'voting') return NextResponse.json({ error: 'Nothing to reveal yet' }, { status: 409 });
      if (!voteMayClose(room, state, [state.player1Id, state.player2Id])) {
        return NextResponse.json({ error: 'The vote is still open' }, { status: 409 });
      }

      state.phase = 'reveal';
      state.revealedAt = Date.now();

      const votes = Object.values(state.votes ?? {});
      const forOne = votes.filter((v) => v === 1).length;
      const forTwo = votes.filter((v) => v === 2).length;
      const winnerId = forOne > forTwo ? state.player1Id : forTwo > forOne ? state.player2Id : null;
      const winner = room.players.find((p) => p.id === winnerId);
      pushEvent(
        room,
        winner ? `⚖️ ${winner.name} won the debate ${Math.max(forOne, forTwo)}–${Math.min(forOne, forTwo)}` : `⚖️ The debate ended in a draw`,
        winner ? 'buff' : 'system'
      );

      // Sudden death means the trapped player has to be talked out of it. If the
      // room did not back them — including a two-player room where nobody is
      // eligible to vote at all — the trap takes its due. Decided here from the
      // stored votes rather than from a number the client sends.
      if (state.source === 'trap' && winnerId !== state.player1Id) {
        const trapped = room.players.find((p) => p.id === state.player1Id);
        if (trapped) {
          const from = trapped.boardPosition;
          trapped.boardPosition = walkBack(from, TRAP_DEBATE_SETBACK);
          pushEvent(room, `🚨 ${trapped.name} lost the sudden death — dragged back ${TRAP_DEBATE_SETBACK} spaces`, 'debuff');
          pushBoardEvent(room, 'asteroid', trapped, {
            banner: '🚨 SUDDEN DEATH LOST!',
            message: `${trapped.name} could not talk their way out of the trap.`,
            fromNode: from,
            toNode: trapped.boardPosition,
          });
        }
      }

      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'guess_voice_submit': {
      const state = room.guessTheVoiceState;
      if (!state) return NextResponse.json({ error: 'No round in progress' }, { status: 409 });
      // Only the mystery voice records. This used to accept a recording, and a
      // phase to jump to, from anyone in the room.
      if (body.playerId !== state.performerId) {
        return NextResponse.json({ error: 'You are not the mystery voice this round' }, { status: 403 });
      }

      const clip = typeof body.audioBlobUrl === 'string' ? body.audioBlobUrl : '';
      if (!clip) return NextResponse.json({ error: 'No recording came through — try again' }, { status: 400 });
      // Held in server memory for the round, so an unbounded take is memory
      // anyone in a room could fill. A party prompt is a few seconds.
      if (clip.length > MAX_CLIP_CHARS) {
        return NextResponse.json(
          { error: 'That take is too long — keep it under about 10 seconds' },
          { status: 413 }
        );
      }
      // Held in memory for this round only — never written into the room
      // document, which anyone with the code can read and nothing cleared.
      state.clipAt = setRoomClip(roomId, clip);
      state.audioBlobUrl = null;
      state.votes = {};
      // Straight to the vote. Nothing ever moved the round on from a separate
      // "playback" step, so the room listened to the clip and then sat there.
      state.phase = 'voting';
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /** Read-only: hands this round's clip to a player in the room. */
    case 'guess_voice_clip': {
      const clip = room.guessTheVoiceState ? getRoomClip(roomId) : null;
      if (!clip) return NextResponse.json({ error: 'No clip for this round' }, { status: 404 });
      return NextResponse.json({ clip }, { headers: { 'Cache-Control': 'no-store' } });
    }

    case 'guess_voice_vote': {
      const state = room.guessTheVoiceState;
      if (!state) return NextResponse.json({ error: 'No round in progress' }, { status: 409 });

      const voterId = String(body.voterId ?? body.playerId ?? '');
      const guessedId = String(body.guessedPlayerId ?? body.vote ?? '');
      const voter = room.players.find((p) => p.id === voterId);
      const guessed = room.players.find((p) => p.id === guessedId);
      if (!voter || !guessed) {
        return NextResponse.json({ error: 'Unknown voter or guess' }, { status: 400 });
      }
      if (voter.id === state.performerId) {
        return NextResponse.json({ error: 'The mystery voice does not guess' }, { status: 403 });
      }
      if (guessed.id === voter.id) {
        return NextResponse.json({ error: 'It was not you — guess somebody else' }, { status: 400 });
      }
      if (state.phase !== 'voting') {
        return NextResponse.json({ error: 'Guessing is closed' }, { status: 409 });
      }

      state.votes ??= {};
      state.votes[voter.id] = guessed.id;

      // Reveal once everybody who can guess has, so the room is not left
      // waiting on a tap nobody knows they have to make.
      const guessers = presentPlayers(room).filter((p) => p.id !== state.performerId);
      if (guessers.every((p) => p.id in state.votes!)) {
        state.phase = 'reveal';
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /** The mystery voice closes the guessing early — for a guesser who wandered off. */
    case 'guess_voice_reveal': {
      const state = room.guessTheVoiceState;
      if (!state) return NextResponse.json({ error: 'No round in progress' }, { status: 409 });
      if (body.playerId !== state.performerId) {
        return NextResponse.json({ error: 'Only the mystery voice can end the guessing' }, { status: 403 });
      }
      if (state.phase !== 'voting') {
        return NextResponse.json({ error: 'Nothing to reveal yet' }, { status: 409 });
      }
      state.phase = 'reveal';
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'truth_bluff_reveal': {
      if (room.truthBluffState?.phase === 'reveal') return NextResponse.json({ room });
      if (room.truthBluffState && room.truthBluffState.phase !== 'voting') {
        return NextResponse.json({ error: 'Nothing to reveal yet' }, { status: 409 });
      }
      if (room.truthBluffState && !voteMayClose(room, room.truthBluffState, [room.truthBluffState.performerId ?? ''])) {
        return NextResponse.json({ error: 'The vote is still open' }, { status: 409 });
      }
      if (room.truthBluffState) {
        const secrets = await readSecrets(roomId);
        const lieIndex = secrets.lieIndex ?? null;

        room.truthBluffState.phase = 'reveal';
        room.truthBluffState.revealedAt = Date.now();
        // Published only now that the round is over.
        room.truthBluffState.lieIndex = lieIndex;

        // Whichever claims were not the lie. Picking "index 0 or 1" only worked
        // while a round was hard-coded to exactly two claims.
        const { claims } = room.truthBluffState;
        const truthText = claims.filter((_, i) => i !== lieIndex).join(' · ');
        const event = {
          playerId: body.playerId,
          playerName: room.players.find((p) => p.id === body.playerId)?.name || 'Player',
          category: 'truth_bluff' as const,
          text: truthText,
          timestamp: Date.now(),
        };
        if (!room.sessionMemory) room.sessionMemory = [];
        room.sessionMemory.push(event);
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * Draws the next trivia question.
     *
     * Gemini first, the bank underneath. The bank never fails, costs nothing
     * and works with no key configured, so it is the floor rather than the
     * fallback of last resort; the model earns its place on the questions a
     * committed file cannot hold, which is anything current.
     *
     * This used to call a function with five questions hardcoded in it behind a
     * comment saying a real app would ask an AI, and a one-second sleep
     * pretending one had been asked.
     */
    case 'trivia_generate': {
      if (!room.triviaState) {
        // Always from the bank. This used to ask Gemini first, and the round sat on
        // "loading" for however long that took (five to ten seconds) before the
        // first question — for a mini-game that is one turn in a longer match. The
        // AI is the host of the AI Master mode; the board's trivia is just a quiz.
        const banked = pickTriviaQuestion(room.recentTrivia);
        const question = banked.question;
        const answer = banked.answer;
        const accepted = acceptedAnswers(banked);
        const funFact = banked.funFact ?? '';

        room.recentTrivia = rememberTrivia(room.recentTrivia, banked.id);

        // Only the question goes out. The answer stays server-side and grading
        // happens in `trivia_answer`, so it is never on the wire before the
        // reveal — it used to ride along in the same document as the question.
        const secrets = await readSecrets(roomId);
        secrets.triviaAnswer = answer;
        secrets.triviaAccepted = accepted;
        secrets.triviaFunFact = funFact;
        await writeSecrets(roomId, secrets);

        room.triviaState = {
          question,
          buzzedPlayerId: null,
          phase: 'asking',
          winnerId: null,
        };
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * Grades a spoken trivia answer.
     *
     * Server-side because the client cannot be given the answer to compare
     * against, and because a client that grades itself can simply claim it won.
     */
    case 'trivia_answer': {
      const state = room.triviaState;
      if (!state || state.phase === 'reveal') {
        return NextResponse.json({ error: 'No trivia round to answer' }, { status: 409 });
      }

      const secrets = await readSecrets(roomId);
      const target = secrets.triviaAnswer ?? '';
      // Older rooms stored only the one form; fall back to it.
      const accepted = secrets.triviaAccepted?.length ? secrets.triviaAccepted : [target];
      const spoken = playerText(body.answerText, 120);

      // Speech recognition hands back a whole sentence ("uh, I think it's Lagos")
      // and, with an accent, a near miss ("Legos"). See triviaGrade.ts.
      const isCorrect = gradeSpokenAnswer(spoken, accepted).correct;

      state.phase = 'reveal';
      state.revealedAt = Date.now();
      state.lastAnswerText = spoken;
      state.winnerId = isCorrect ? state.buzzedPlayerId ?? room.players[room.activePlayerIndex]?.id ?? null : null;
      // Safe to publish now.
      state.answer = target;
      state.funFact = secrets.triviaFunFact;

      const answerer = room.players.find((p) => p.id === state.winnerId) ?? room.players[room.activePlayerIndex];
      if (answerer) {
        pushEvent(
          room,
          `${answerer.name} answered: ${isCorrect ? 'CORRECT! ✅' : 'WRONG! ❌'}`,
          isCorrect ? 'buff' : 'debuff'
        );
      }

      return NextResponse.json({ room: await writeRoom(room), isCorrect, answer: target });
    }

    /**
     * Locks the performer in before they answer.
     *
     * The round used to let them read the question and answer at leisure. This
     * is the commitment step: buzz, and the clock drops to the short answer
     * window. Nothing sent this action at all before — the phase it moves the
     * round into was unreachable, which is why 'answering' was read by nothing.
     */
    case 'trivia_buzz': {
      const state = room.triviaState;
      if (!state || state.phase !== 'asking') {
        return NextResponse.json({ error: 'Nothing to buzz in on' }, { status: 409 });
      }

      state.buzzedPlayerId = body.playerId;
      state.phase = 'answering';
      const buzzer = room.players.find((p) => p.id === body.playerId);
      if (buzzer) pushEvent(room, `🚨 ${buzzer.name} buzzed in!`, 'system');

      return NextResponse.json({ room: await writeRoom(room) });
    }

    // `trivia_submit` used to take the client's word for whether it had answered
    // correctly. Grading now happens in `trivia_answer` against the stored
    // answer, so this only survives to keep an older client from erroring.
    case 'trivia_submit': {
      return NextResponse.json(
        { error: 'Send the spoken answer to trivia_answer instead' },
        { status: 410 }
      );
    }

    case 'complete_truth_bluff': {
      const active = room.players[room.activePlayerIndex];
      if (!active) return NextResponse.json({ error: 'No active player' }, { status: 409 });
      // After the reveal only: finishing straight after submitting the claims
      // scored "nobody guessed right" for maximum points before anyone voted.
      if (room.phase !== 'truth_or_bluff' || room.truthBluffState?.phase !== 'reveal') {
        return NextResponse.json({ error: 'The vote is not over yet' }, { status: 409 });
      }

      const game: MiniGameId = 'truth_or_bluff';
      const basePoints = 100;

      const lieIndex = (await readSecrets(roomId)).lieIndex;
      const votes = room.truthBluffState?.votes || {};
      let correctGuessersCount = 0;
      if (lieIndex !== undefined && lieIndex !== null) {
        for (const voterId in votes) {
          if (votes[voterId] === lieIndex) {
            correctGuessersCount++;
          }
        }
      }

      const bluffBonus = correctGuessersCount === 0 ? 80 : 0;
      const socialRound = room.socialRound?.targetPlayerId === active.id ? room.socialRound : null;
      const reactionBonus = sumReactionBonus(socialRound?.reactions ?? []);
      const passVotes = socialRound?.judgeVotes.filter((vote) => vote.vote === 'pass').length ?? 0;
      const failVotes = socialRound?.judgeVotes.filter((vote) => vote.vote === 'fail').length ?? 0;
      const judgeBonus = passVotes > failVotes ? JUDGE_PASS_BONUS : 0;
      const points = basePoints + bluffBonus + reactionBonus + judgeBonus;
      const performance = scoreToPerformance(game, points);
      const steps = performanceToSteps(performance);
      // Streak, match stats and the heat multiplier all land in one place, so
      // the coins banked below are already the boosted figure.
      const { coins: coinsEarned } = recordRound(
        room,
        active,
        game,
        Math.floor(performance * 100),
        performance
      );

      active.score += coinsEarned;
      // In Team Battle the same points also feed the crew total, which is what
      // the series is actually won on.
      creditTeam(room, active, coinsEarned);
      active.vibeScore = (active.vibeScore ?? 0) + reactionBonus + passVotes * 10;
      const badge = pickSocialBadge(socialRound, performance);
      const gotNewBadge = addBadge(active, badge);
      updatePlayerLevel(active);
      room.turnResult = { game, pointsEarned: coinsEarned, performance, steps };

      pushEvent(
        room,
        `${MINIGAME_ICONS[game]} ${active.name} earned ${coinsEarned} coins in ${MINIGAME_LABELS[game]}` +
          (room.roomType === 'team_battle' ? '' : ` → ${steps} step${steps === 1 ? '' : 's'}`),
        coinsEarned > 0 ? 'point' : 'debuff'
      );

      pushEvent(
        room,
        `${active.name}: ${basePoints + bluffBonus} performance + ${reactionBonus + judgeBonus} social bonus`,
        reactionBonus + judgeBonus > 0 ? 'social' : 'system'
      );
      if (gotNewBadge) {
        pushEvent(room, `${active.name} earned badge: ${badge}`, 'social');
      }

      room.roundResults = (room.roundResults ?? []).filter((r) => r.playerId !== active.id);
      room.roundResults.push({
        playerId: active.id,
        playerName: active.name,
        game,
        pointsEarned: coinsEarned,
        performance,
        steps,
        rolled: false,
      });

      // body.micFault says the microphone never opened this round; the cap on
      // how often that is honoured lives in forgiveMicFault. The recap needs
      // to know a life was waived, or it shows a bombed card for a round the
      // player never got to attempt.
      // A shaky round costs nothing but the steps it would have earned. Lives are
      // for attacks and mines. The flag is kept only so the recap can say the mic
      // never opened, instead of showing a bad round for one that was never played.
      if (performance <= MINIGAME_FAIL_THRESHOLD && body.micFault === true && room.turnResult) {
        room.turnResult.micFaultForgiven = true;
      }

      room.phase = 'roast_intermission';
      return NextResponse.json({
        room: await writeRoom(room),
        result: room.turnResult,
        summary: describePerformance(performance),
      });
    }

    case 'complete_trap': {
      const active = room.players[room.activePlayerIndex];
      if (!active) return NextResponse.json({ error: 'No active player' }, { status: 409 });
      // Closes a board duel or trap debate, and only once it has been decided —
      // sent mid-debate it let a trapped player walk out of sudden death.
      if (room.phase !== 'debate' || room.debateState?.phase !== 'reveal') {
        return NextResponse.json({ error: 'The duel is not over yet' }, { status: 409 });
      }

      const coinsLost = body.coinsLost || 0;
      if (coinsLost > 0) {
        active.score = Math.max(0, active.score - coinsLost);
        pushEvent(room, `💸 ${active.name} lost ${coinsLost} coins to the trap!`, 'debuff');
      }

      room.phase = 'roadmap_turn';
      // The duel ran on the clock the roll started, which has long since run
      // out — without a fresh one the next heartbeat announces that the player
      // "ran out of time to roll" the moment they are handed the board back.
      armRollDeadline(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * Kept for the debate round, which finishes through here in team mode.
     *
     * It used to jump straight to the final recap, ending the whole series on
     * the first game that used it. It now closes out the player's turn like any
     * other mini-game and lets the series decide whether anything follows.
     */
    case 'complete_team_battle': {
      if (room.roomType !== 'team_battle' || room.phase !== miniGamePhase(room.currentMiniGame ?? 'debate')) {
        return NextResponse.json({ error: 'There is no Team Battle game to finish' }, { status: 409 });
      }
      // Bank the turn before moving on. This never recorded one, so the series
      // looked for the first player without a result, found the same debater
      // again, and sent them straight back into the debate — forever. Debate
      // finishes through complete_voice_turn now; this stays for older clients.
      const active = room.players[room.activePlayerIndex];
      if (active && !(room.roundResults ?? []).some((r) => r.playerId === active.id)) {
        room.roundResults = [
          ...(room.roundResults ?? []),
          {
            playerId: active.id,
            playerName: active.name,
            game: room.currentMiniGame ?? 'debate',
            pointsEarned: 0,
            performance: 0,
            steps: 0,
            rolled: false,
          },
        ];
      }
      advanceRoundOrOpenShop(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    // Every mini-game finishes through here. The score is banked as points AND
    // converted into the movement the player earned for the board.
    case 'complete_voice_turn':
    case 'complete_pitch_bird':
    case 'complete_solfege': {
      const active = room.players[room.activePlayerIndex];
      if (!active) return NextResponse.json({ error: 'No active player' }, { status: 409 });
      // Only from the mini-game itself. With no phase check the player on turn
      // could send this again and again — from the shop, from the board — and
      // bank coins every time, then finish_roast back out and repeat.
      if (room.phase !== miniGamePhase(room.currentMiniGame ?? 'voice_arena')) {
        return NextResponse.json({ error: 'There is no mini-game to finish right now' }, { status: 409 });
      }
      // Truth or Bluff is scored from the votes by its own action; this one
      // takes a points figure from the client and would skip them.
      if (room.phase === 'truth_or_bluff') {
        return NextResponse.json({ error: 'Truth or Bluff finishes after the vote' }, { status: 409 });
      }
      // The room games finish from their reveal, not before the game is played.
      const roomGameState =
        room.phase === 'debate' ? room.debateState : room.phase === 'story_builder' ? room.storyBuilderState : room.phase === 'guess_the_voice' ? room.guessTheVoiceState : undefined;
      if (roomGameState !== undefined && roomGameState?.phase !== 'reveal') {
        return NextResponse.json({ error: 'Finish the round first' }, { status: 409 });
      }

      // Taken from room state, not from which action the client called. The two
      // mini-games normalise against different maxima (310 vs 1200), so trusting
      // the client here would let a PitchBird score be graded on the voice scale
      // and buy a full six-node move.
      const game: MiniGameId = room.currentMiniGame ?? 'voice_arena';
      // The round is banked, so its recording has served its purpose.
      if (game === 'guess_the_voice') clearRoomClip(roomId);
      // Trivia is graded here, on the server, so its score is too: the client's
      // figure used to be banked as sent, right answer or not.
      const basePoints =
        game === 'trivia_showdown'
          ? room.triviaState?.phase === 'reveal' && room.triviaState.winnerId === active.id
            ? 100
            : 0
          : Math.max(0, Number(body.pointsEarned) || 0);
      const socialRound = room.socialRound?.targetPlayerId === active.id ? room.socialRound : null;
      const reactionBonus = sumReactionBonus(socialRound?.reactions ?? []);
      const passVotes = socialRound?.judgeVotes.filter((vote) => vote.vote === 'pass').length ?? 0;
      const failVotes = socialRound?.judgeVotes.filter((vote) => vote.vote === 'fail').length ?? 0;
      const judgeBonus = passVotes > failVotes ? JUDGE_PASS_BONUS : 0;
      const points = basePoints + reactionBonus + judgeBonus;
      const performance = scoreToPerformance(game, points);
      const steps = performanceToSteps(performance);
      // Streak, match stats and the heat multiplier all land in one place, so
      // the coins banked below are already the boosted figure.
      const { coins: coinsEarned } = recordRound(
        room,
        active,
        game,
        Math.floor(performance * 100),
        performance
      );

      active.score += coinsEarned;
      // In Team Battle the same points also feed the crew total, which is what
      // the series is actually won on.
      creditTeam(room, active, coinsEarned);
      active.vibeScore = (active.vibeScore ?? 0) + reactionBonus + passVotes * 10;
      const badge = pickSocialBadge(socialRound, performance);
      const gotNewBadge = addBadge(active, badge);
      updatePlayerLevel(active);
      room.turnResult = { game, pointsEarned: coinsEarned, performance, steps };

      pushEvent(
        room,
        `${MINIGAME_ICONS[game]} ${active.name} earned ${coinsEarned} coins in ${MINIGAME_LABELS[game]}` +
          (room.roomType === 'team_battle' ? '' : ` → ${steps} step${steps === 1 ? '' : 's'}`),
        coinsEarned > 0 ? 'point' : 'debuff'
      );

      pushEvent(
        room,
        `${active.name}: ${basePoints} skill + ${reactionBonus + judgeBonus} social bonus`,
        reactionBonus + judgeBonus > 0 ? 'social' : 'system'
      );
      if (gotNewBadge) {
        pushEvent(room, `${active.name} earned badge: ${badge}`, 'social');
      }

      // Bank it against the round. Everyone plays the mini-game before anyone
      // shops or rolls, so results accumulate here rather than being spent
      // immediately.
      room.roundResults = (room.roundResults ?? []).filter((r) => r.playerId !== active.id);
      room.roundResults.push({
        playerId: active.id,
        playerName: active.name,
        game,
        pointsEarned: coinsEarned,
        performance,
        steps,
        rolled: false,
      });

      // body.micFault says the microphone never opened this round; the cap on
      // how often that is honoured lives in forgiveMicFault. The recap needs
      // to know a life was waived, or it shows a bombed card for a round the
      // player never got to attempt.
      // A shaky round costs nothing but the steps it would have earned. Lives are
      // for attacks and mines. The flag is kept only so the recap can say the mic
      // never opened, instead of showing a bad round for one that was never played.
      if (performance <= MINIGAME_FAIL_THRESHOLD && body.micFault === true && room.turnResult) {
        room.turnResult.micFaultForgiven = true;
      }

      // Open the roast so the room can laugh at what just happened.
      room.phase = 'roast_intermission';
      return NextResponse.json({
        room: await writeRoom(room),
        result: room.turnResult,
        summary: describePerformance(performance),
      });
    }

    case 'finish_roast': {
      if (room.phase !== 'roast_intermission') {
        return NextResponse.json({ error: 'The recap is already over' }, { status: 409 });
      }
      finishRoast(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'buy_powerup': {
      // Everyone shops at the same time now, so the buyer is whoever asked —
      // not whoever happens to be the active player.
      const buyer = room.players.find((p) => p.id === body.playerId);
      if (!buyer) return NextResponse.json({ error: 'Player not found' }, { status: 404 });

      const item = getShopItem(String(body.powerupId ?? ''));
      if (!item) return NextResponse.json({ error: 'Unknown item' }, { status: 400 });
      if (buyer.score < item.price) {
        return NextResponse.json({ error: `Not enough points for ${item.name}` }, { status: 409 });
      }

      buyer.score -= item.price;
      buyer.inventory.push(item.id);
      pushEvent(room, `🛒 ${buyer.name} bought ${item.name} (-${item.price} pts)`, 'buff');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'finish_shopping': {
      // A late DONE used to reopen the board mid-round: it reset the roll order
      // to the first player and threw away a dare in progress.
      if (room.phase !== 'powerup_shop') {
        return NextResponse.json({ error: 'The shop is closed' }, { status: 409 });
      }
      const playerId = String(body.playerId ?? '');
      if (!room.players.some((p) => p.id === playerId)) {
        return NextResponse.json({ error: 'Player not found' }, { status: 404 });
      }

      // The host's DONE covers the pass-and-play players on their phone too: the
      // shop otherwise waited two minutes on players with no device to tap on.
      const localOnHost =
        playerId === room.hostId ? room.players.filter((p) => p.isLocal).map((p) => p.id) : [];
      room.shopReady = [...new Set([...(room.shopReady ?? []), playerId, ...localOnHost])];

      // The board opens when everyone still connected has finished buying.
      const waitingOn = activePlayers(room).filter((p) => !room.shopReady!.includes(p.id));
      if (waitingOn.length === 0) {
        openBoardPhase(room);
      }
      return NextResponse.json({ room: await writeRoom(room), waitingOn: waitingOn.map((p) => p.name) });
    }

    case 'roll_dice': {
      const active = room.players[room.activePlayerIndex];
      if (!active) return NextResponse.json({ error: 'No active player' }, { status: 409 });

      // The mini-game decides both the roll order and the distance travelled.
      const entry = (room.roundResults ?? []).find((r) => r.playerId === active.id);
      if (entry) {
        if (entry.rolled) {
          return NextResponse.json({ error: 'Already rolled this round' }, { status: 409 });
        }
        entry.rolled = true;
      }

      // The dice reveals what the mini-game earned — it is not a fresh random
      // number. See the turn-loop note at the top of gameRules: "play badly and
      // you shuffle forward, play well and you get the full six."
      //
      // Rolling 2d6 here instead quietly severed the game's core loop. A player
      // could bomb every single mini-game and still outrun a player who aced
      // them, which left the voice rounds deciding nothing but coins and roll
      // order — and the `steps` figure the room was shown after every round was
      // never actually spent.
      //
      // A player with no banked result (joined mid-round, or their result was
      // dropped with them) falls back to a genuine roll rather than being stuck
      // on the spot.
      const earned = entry?.steps ?? Math.floor(Math.random() * 11) + 2;
      const heatBonus = heatTier(active.streak ?? 0).stepBonus;
      const slipstream = slipstreamSteps(boardProgress(active.boardPosition), leaderProgress(room));
      const roll = earned + heatBonus + slipstream;

      // Announced, never silent. A catch-up bonus the room cannot see reads as
      // the board being broken rather than as the game keeping somebody in it.
      if (heatBonus > 0) {
        pushEvent(room, `🔥 ${active.name}'s streak adds +${heatBonus} step`, 'buff');
      }
      if (slipstream > 0) {
        pushEvent(
          room,
          `${slipstreamLabel(slipstream)} — ${active.name} catches +${slipstream} step${slipstream === 1 ? '' : 's'}`,
          'buff'
        );
      }

      room.lastMove = {
        playerId: active.id,
        playerName: active.name,
        base: earned,
        heat: heatBonus,
        slipstream,
        total: roll,
        at: Date.now(),
      };

      let currentId = active.boardPosition;
      let remaining = roll;

      while (remaining > 0) {
        const node = BOARD_GRAPH[currentId];
        if (!node || node.next.length === 0) {
          break;
        }
        if (node.next.length > 1) {
          active.boardPosition = currentId;
          active.remainingSteps = remaining;
          room.phase = 'branch_choice';
          // A fresh clock for the choice. One 60s window used to have to cover
          // using an item, rolling, picking a path and pressing NEXT TURN.
          armRollDeadline(room);
          pushEvent(room, `🎲 ${active.name} earned ${roll} and reached a fork in the road!`, 'system');
          return NextResponse.json({ room: await writeRoom(room), roll, move: room.lastMove, waitingForBranch: true });
        }
        currentId = node.next[0];
        remaining--;
      }

      pushEvent(room, `🎲 ${active.name} moves ${roll} step${roll === 1 ? '' : 's'}`, 'system');
      const outcome = applyLanding(room, active, currentId);
      const commitMine = await resolveMineLanding(roomId, room, active);
      // Time to watch the landing and press NEXT TURN.
      if (room.phase === 'roadmap_turn') armRollDeadline(room);
      const rolled = await writeRoom(room);
      await commitMine();

      return NextResponse.json({ room: rolled, roll, move: room.lastMove, outcome });
    }

    case 'choose_branch': {
      const active = room.players[room.activePlayerIndex];
      if (!active || room.phase !== 'branch_choice') {
        return NextResponse.json({ error: 'Invalid branch choice state' }, { status: 400 });
      }

      const chosenNodeId = body.nodeId;
      const currentNode = BOARD_GRAPH[active.boardPosition];

      if (!currentNode || !currentNode.next.includes(chosenNodeId)) {
        return NextResponse.json({ error: 'Invalid branch selection' }, { status: 400 });
      }

      let currentId = chosenNodeId;
      let remaining = (active.remainingSteps ?? 1) - 1; // Consume one step for the chosen node

      while (remaining > 0) {
        const node = BOARD_GRAPH[currentId];
        if (!node || node.next.length === 0) {
          break; // Finish line
        }
        if (node.next.length > 1) {
          // Another fork!
          active.boardPosition = currentId;
          active.remainingSteps = remaining;
          pushEvent(room, `🧭 ${active.name} reached another fork!`, 'system');
          armRollDeadline(room);
          return NextResponse.json({ room: await writeRoom(room), waitingForBranch: true });
        }
        currentId = node.next[0];
        remaining--;
      }

      // Reached the end of remaining steps
      delete active.remainingSteps;
      // Back to the normal roadmap turn phase — applyLanding may move it on
      // again if the tile starts a dare, a duel or the sudden-death trap.
      room.phase = 'roadmap_turn';
      const outcome = applyLanding(room, active, currentId);
      const commitMine = await resolveMineLanding(roomId, room, active);
      if (room.phase === 'roadmap_turn') armRollDeadline(room);
      const branched = await writeRoom(room);
      await commitMine();

      return NextResponse.json({ room: branched, outcome });
    }

    case 'resolve_dare': {
      // One verdict per dare, from somebody other than the person dared. This
      // accepted any player, at any time, for any target, as often as they
      // liked: +100 coins on demand, or a 6-space setback for a rival, and two
      // judges tapping at once applied both the pass and the fail.
      const dare = room.currentDare;
      if (room.phase !== 'peer_dare' || !dare) {
        return NextResponse.json({ error: 'There is no dare to judge right now' }, { status: 409 });
      }
      if (body.targetPlayerId && body.targetPlayerId !== dare.targetPlayerId) {
        return NextResponse.json({ error: 'That is not the dare on the table' }, { status: 409 });
      }
      if (body.callerId === dare.targetPlayerId) {
        return NextResponse.json({ error: 'You cannot judge your own dare' }, { status: 403 });
      }
      const judge = room.players.find((p) => p.id === body.callerId);
      if (judge && isSittingOut(room, judge)) {
        return NextResponse.json({ error: 'You are watching this round — the players judge it' }, { status: 403 });
      }
      const target = room.players.find((p) => p.id === dare.targetPlayerId);
      if (target) {
        if (body.passed) {
          target.score += 100;
          pushEvent(room, `🎉 ${target.name} PASSED the dare (+100 pts)`, 'buff');
        } else {
          // Failing used to cost a single node, which a 2–12 roll swallows whole
          // — the dare read as having no consequence at all. Bombing it now
          // undoes the move that landed you here and holds you off the next
          // roll, so a failed dare actually stops you advancing.
          const from = target.boardPosition;
          target.boardPosition = walkBack(from, DARE_FAIL_SETBACK);
          target.skipNextTurn = true;
          pushEvent(
            room,
            `💥 ${target.name} FAILED the dare — back ${DARE_FAIL_SETBACK} spaces and loses the next roll!`,
            'debuff'
          );
          pushBoardEvent(room, 'asteroid', target, {
            banner: '💥 DARE FAILED!',
            message: `${target.name} could not pull it off — dragged back and benched for a turn.`,
            fromNode: from,
            toNode: target.boardPosition,
          });
        }
      }
      room.currentDare = null;
      // Hand the board back. startDare parks the room in `peer_dare`, so
      // without this the game would sit on a resolved dare forever.
      if (room.phase === 'peer_dare') {
        room.phase = 'roadmap_turn';
        armRollDeadline(room);
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * Spends a powerup.
     *
     * Four of the six used to fall through to a log line that changed nothing —
     * the shop sold shields, dare guns, freezes and bombs that did not exist.
     * Each now has a real effect, and the offensive ones require a target that
     * the server validates rather than trusting.
     */
    case 'use_powerup': {
      const active = room.players[room.activePlayerIndex];
      const powerupId = String(body.powerupId ?? '');
      if (!active) return NextResponse.json({ error: 'No active player' }, { status: 409 });

      const item = getShopItem(powerupId);
      if (!item) return NextResponse.json({ error: 'Unknown powerup' }, { status: 400 });
      // Items belong to your turn on the board. During the shop the "active"
      // player is just whoever played the last mini-game, so one player could
      // freeze or bomb the rest while nobody else could respond.
      if (room.phase !== 'roadmap_turn') {
        return NextResponse.json({ error: 'Items can only be used on your turn on the board' }, { status: 409 });
      }

      const owned = active.inventory.indexOf(powerupId);
      if (owned === -1) {
        return NextResponse.json({ error: 'Powerup not in inventory' }, { status: 409 });
      }

      // Checked before the item is consumed, so a blocked dare does not also
      // cost the player the Dare Gun they paid for.
      if (powerupId === 'dare_gun' && !personalDaresAllowed(room)) {
        return NextResponse.json({ error: DARE_BLOCKED_MESSAGE }, { status: 409 });
      }

      // Resolve the victim before spending anything, so a bad target does not
      // consume the item.
      let target: Player | undefined;
      if (item.target === 'opponent') {
        target = room.players.find((p) => p.id === String(body.targetPlayerId ?? ''));
        if (!target || target.id === active.id) {
          return NextResponse.json({ error: 'Choose an opponent to use that on' }, { status: 400 });
        }
        if (target.connected === false) {
          return NextResponse.json({ error: `${target.name} has dropped out` }, { status: 409 });
        }
        if (isSittingOut(room, target)) {
          return NextResponse.json(
            { error: `${target.name} is only watching this round — pick someone who is playing` },
            { status: 409 }
          );
        }
      } else if (item.target === 'leader') {
        // The richest rival. Including the user meant a leader who bombed paid
        // 150 coins to blow 50 off themselves.
        target = activePlayers(room)
          .filter((p) => p.id !== active.id)
          .sort((a, b) => b.score - a.score)[0];
        if (!target) return NextResponse.json({ error: 'Nobody to target' }, { status: 409 });
      }

      active.inventory.splice(owned, 1);

      // A shield on the victim eats the whole effect. This is the promise the
      // shop makes — "block the next asteroid, dare or freeze" — and it applies
      // to incoming powerups, not just to tiles.
      const shielded = !!target && target.id !== active.id && !!target.hasShield;
      if (shielded && target) {
        target.hasShield = false;
        pushEvent(room, `🛡️ ${target.name} blocked ${active.name}'s ${item.name}!`, 'buff');
        pushBoardEvent(room, 'shield_block', active, {
          targetPlayerId: target.id,
          targetPlayerName: target.name,
          banner: '🛡️ BLOCKED!',
          message: `${target.name}'s shield absorbed the ${item.name}.`,
        });
        return NextResponse.json({ room: await writeRoom(room), blocked: true });
      }

      switch (powerupId) {
        case 'boost': {
          const from = active.boardPosition;
          active.boardPosition = walkForward(from, 3);
          pushEvent(room, `🚀 ${active.name} used Rocket Nitro (+3 spaces)`, 'buff');
          pushBoardEvent(room, 'boost', active, {
            banner: '🚀 ROCKET NITRO!',
            message: `${active.name} burns 3 spaces further down the road.`,
            fromNode: from,
            toNode: active.boardPosition,
          });
          if (active.boardPosition === FINISH_NODE) declareWinner(room, active);
          break;
        }

        case 'rewind': {
          if (!target) break;
          const from = target.boardPosition;
          target.boardPosition = walkBack(from, 2);
          pushEvent(room, `⏪ ${active.name} shoved ${target.name} back 2 spaces`, 'debuff');
          pushBoardEvent(room, 'rewind', active, {
            targetPlayerId: target.id,
            targetPlayerName: target.name,
            banner: '⏪ REWIND TRAP!',
            message: `${active.name} shoved ${target.name} back 2 spaces.`,
            fromNode: from,
            toNode: target.boardPosition,
          });
          break;
        }

        case 'shield': {
          active.hasShield = true;
          pushEvent(room, `🛡️ ${active.name} raised a Magic Shield`, 'buff');
          pushBoardEvent(room, 'shield_up', active, {
            banner: '🛡️ SHIELD UP!',
            message: `${active.name} is protected from the next hit.`,
          });
          break;
        }

        case 'dare_gun': {
          if (!target) break;
          startDare(room, target, active);
          pushBoardEvent(room, 'dare', active, {
            targetPlayerId: target.id,
            targetPlayerName: target.name,
            banner: '🎤 DARE GUN!',
            message: `${active.name} put ${target.name} on the spot.`,
          });
          break;
        }

        case 'freeze': {
          if (!target) break;
          target.skipNextTurn = true;
          pushEvent(room, `❄️ ${active.name} froze ${target.name} — they miss their next roll`, 'debuff');
          pushBoardEvent(room, 'freeze', active, {
            targetPlayerId: target.id,
            targetPlayerName: target.name,
            banner: '❄️ ICE FREEZE!',
            message: `${target.name} misses their next roll.`,
          });
          break;
        }

        case 'bomb': {
          if (!target) break;
          const damage = Math.min(BOMB_DAMAGE, target.score);
          target.score -= damage;
          pushEvent(room, `💣 ${active.name} bombed ${target.name} for ${damage} coins`, 'debuff');
          pushBoardEvent(room, 'bomb', active, {
            targetPlayerId: target.id,
            targetPlayerName: target.name,
            banner: '💣 POINT BOMB!',
            message: `${target.name} lost ${damage} coins off the top.`,
            coins: -damage,
          });
          break;
        }

        case 'mine': {
          const secrets = await readSecrets(roomId);
          const mine = plantMine(secrets, active);
          if (!mine) {
            // Give the item back rather than charging for nothing — which is
            // exactly what this powerup did in every case before today.
            active.inventory.push(powerupId);
            return NextResponse.json(
              { error: 'No clear ground up the road to bury that in' },
              { status: 409 }
            );
          }
          await writeSecrets(roomId, secrets);

          // The room is told a mine exists but never where. Half the value of
          // the item is everyone walking the next few spaces nervously.
          pushEvent(room, `💥 ${active.name} buried something up the road…`, 'debuff');
          // The planter alone gets the space, in the response rather than in
          // room state — the room document is readable by every browser in it.
          if (room.phase === 'roadmap_turn') armRollDeadline(room);
          return NextResponse.json({ room: await writeRoom(room), minePlantedAt: mine.nodeId });
        }
      }

      // Picking a target eats into the turn; give the roll its time back.
      if (room.phase === 'roadmap_turn') armRollDeadline(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'set_team_mode': {
      if (room.phase !== 'lobby') {
        return NextResponse.json({ error: 'Team mode is chosen in the lobby' }, { status: 409 });
      }
      const on = body.teamMode === true || body.roomType === 'team_battle';
      room.roomType = on ? 'team_battle' : 'board_game';
      if (on) {
        // Drawn at random on the way in, so the room is looking at a real set of
        // crews the moment team mode turns on rather than sorting six people by
        // hand. The host can re-roll or swap individuals from there.
        applyTeamAssignment(room, shuffleTeams(room.players));
        pushEvent(room, `🤝 Team mode on — crews drawn at random`, 'system');
        pushEvent(room, describeCrews(room), 'system');
      } else {
        // Deleted rather than set to undefined: Firestore treats an explicit
        // undefined as an error, not as "no value".
        room.players.forEach((p) => {
          delete p.teamId;
        });
        room.winningTeam = null;
        pushEvent(room, `👤 Team mode off — every player for themselves`, 'system');
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'set_team': {
      const player = room.players.find((p) => p.id === body.playerId);
      const teamId = body.teamId === 'red' || body.teamId === 'blue' ? body.teamId : null;
      if (!player || !teamId) {
        return NextResponse.json({ error: 'Invalid team change' }, { status: 400 });
      }
      if (room.phase !== 'lobby' && room.phase !== 'team_battle_select') {
        return NextResponse.json({ error: 'Crews are locked once the battle starts' }, { status: 409 });
      }
      player.teamId = teamId;
      pushEvent(room, `${getTeam(teamId).icon} ${player.name} joined ${getTeam(teamId).name}`, 'system');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * Re-draws both crews at random.
     *
     * Named `balance_teams` for the clients that already call it. It used to
     * alternate by array index, which meant it produced the same two crews every
     * single time — pressing it twice did nothing at all.
     */
    case 'balance_teams':
    case 'shuffle_teams': {
      if (room.players.length < 2) {
        return NextResponse.json({ error: 'Need at least two players to make crews' }, { status: 409 });
      }
      // Only before the whistle. Re-drawing crews mid-series would move points
      // that have already been banked to a team.
      if (room.phase !== 'lobby' && room.phase !== 'team_battle_select') {
        return NextResponse.json(
          { error: 'Crews are locked once the battle has started' },
          { status: 409 }
        );
      }

      applyTeamAssignment(room, shuffleTeams(room.players));
      pushEvent(room, `🎲 Crews re-drawn at random`, 'system');
      pushEvent(room, describeCrews(room), 'system');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'switch_team': {
      const target = room.players.find((p) => p.id === body.targetPlayerId);
      const teamId = body.teamId === 'red' || body.teamId === 'blue' ? body.teamId : null;
      if (!target || !teamId) {
        return NextResponse.json({ error: 'Invalid team change' }, { status: 400 });
      }
      // Crews are set before the battle, like the shuffle — not mid-series.
      if (room.phase !== 'lobby' && room.phase !== 'team_battle_select') {
        return NextResponse.json({ error: 'Crews are locked once the battle starts' }, { status: 409 });
      }
      target.teamId = teamId;
      pushEvent(room, `${getTeam(teamId).icon} ${target.name} switched to ${getTeam(teamId).name}`, 'system');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'team_battle_start_series': {
      // From the draft screen only; mid-series it zeroed the crew scores.
      if (room.phase !== 'team_battle_select') {
        return NextResponse.json({ error: 'The series has already been drafted' }, { status: 409 });
      }
      const games = Array.isArray(body.selectedGames) ? (body.selectedGames as MiniGameId[]) : [];
      if (games.length === 0) {
        return NextResponse.json({ error: 'No games selected' }, { status: 400 });
      }
      // Nobody may sit the series out teamless — their points would vanish.
      ensureTeams(room);
      // A battle needs two sides. Everyone could be swapped onto one crew and
      // the series ran as Red against nobody.
      const crewed = activePlayers(room);
      if (!crewed.some((p) => p.teamId === 'red') || !crewed.some((p) => p.teamId === 'blue')) {
        return NextResponse.json({ error: 'Both crews need at least one player' }, { status: 409 });
      }
      // A new series is a new match: anyone who arrived during the last one plays.
      seatLatecomers(room);

      room.phase = 'team_battle_intro';
      room.teamBattleState = {
        selectedGames: games,
        currentGameIndex: 0,
        currentRound: 1,
        seriesLength: games.length,
      };
      room.teamScores = { red: 0, blue: 0 };
      room.roundResults = [];
      room.currentMiniGame = games[0];
      pushEvent(
        room,
        `⚔️ Team Battle: ${games.length} game${games.length === 1 ? '' : 's'}, Red Crew vs Blue Crew`,
        'system'
      );
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * Starts the game the series is currently sitting on.
     *
     * This is the missing link. `team_battle_start_series` left the room in
     * `team_battle_intro` and nothing existed to take it further, so the mode
     * stopped dead on the intro screen.
     */
    case 'team_battle_begin_game': {
      if (!room.teamBattleState) {
        return NextResponse.json({ error: 'Not in a team battle' }, { status: 400 });
      }
      if (room.phase !== 'team_battle_intro') {
        return NextResponse.json({ error: 'The game has already started' }, { status: 409 });
      }

      const game = currentSeriesGame(room);
      if (!game) return NextResponse.json({ error: 'The series is finished' }, { status: 409 });

      // Everyone performs this game once, one at a time.
      room.roundResults = [];
      room.currentMiniGame = game;
      pushEvent(
        room,
        `⚔️ Game ${room.teamBattleState.currentGameIndex + 1} of ${room.teamBattleState.seriesLength}: ${MINIGAME_LABELS[game]}`,
        'system'
      );
      advanceRoundOrOpenShop(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /** Host override to cut a game short and move the series on. */
    case 'team_battle_next_game': {
      if (!room.teamBattleState || room.roomType !== 'team_battle' || room.phase === 'team_battle_recap') {
        return NextResponse.json({ error: 'Not in a team battle' }, { status: 400 });
      }
      advanceSeries(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    // ── AI Master game ────────────────────────────────────────────────────
    case 'ai_master_start': {
      // Only from the lobby. Two starts at once — a retried request, a second
      // tab — used to restart a game already under way.
      if (room.phase !== 'lobby') {
        return NextResponse.json({ error: 'A game is already running — end it first' }, { status: 409 });
      }
      if (room.players.length < 2) {
        return NextResponse.json({ error: 'The AI Master needs at least 2 players' }, { status: 409 });
      }
      // Everybody has to be on the line to start. A player whose phone has been
      // in the background for half a minute (off copying the invite link, say)
      // counts as away, and starting anyway used to leave a single "survivor" —
      // the match was over before its first round.
      const away = room.players.filter((p) => !activePlayers(room).some((a) => a.id === p.id));
      if (activePlayers(room).length < 2) {
        return NextResponse.json(
          {
            error: `Everyone has to be connected to start — ${away.map((p) => p.name).join(', ')} ${
              away.length === 1 ? 'is' : 'are'
            } away right now. Give it a few seconds.`,
          },
          { status: 409 }
        );
      }
      room.roomType = 'ai_master';
      room.matchId = `${room.roomId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      room.matchStartedAt = Date.now();
      room.matchArchived = false;
      seatLatecomers(room);
      room.winner = null;
      room.aiMasterState = null;
      await recordSessionStarted(room);
      for (const player of room.players) {
        player.lives = STARTING_LIVES;
        delete player.eliminated;
        resetMatchStats(player);
        // Points are this mode's currency, so everyone starts with the same
        // purse rather than whatever the room happened to play before.
        player.score = AI_MASTER_STARTING_PURSE;
      }
      pushEvent(room, `🤖 The AI Master takes the stage — ${ROOM_VIBES[roomVibeOf(room)].label}`, 'system');
      await startAiMasterRound(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'ai_master_respond': {
      const state = room.aiMasterState;
      if (!state || state.phase !== 'announcing') {
        return NextResponse.json({ error: 'Nothing to answer right now' }, { status: 409 });
      }
      const responder = room.players.find((p) => p.id === body.playerId);
      if (!responder || responder.id !== state.targetId) {
        return NextResponse.json({ error: 'It is not your challenge' }, { status: 403 });
      }
      state.response = String(body.response ?? '').slice(0, 600);
      state.phase = 'voting';
      pushEvent(room, `🎤 ${responder.name} answered — the AI Master is weighing it up`, 'system');

      // The AI Master rules now, while the room votes on what the answer was
      // worth. The ruling is kept in the private state, not the room document:
      // everybody subscribes to that, and a ruling sitting in it would turn the
      // vote into a reaction to a verdict the room could already read.
      const said = spokenAnswer(state.response);
      if (said) {
        const judgement = await once(
          `${roomId}|judge|${state.round}|${responder.id}|${said.length}|${said.slice(0, 40)}`,
          () =>
            judgeAnswer(
              roomVibeOf(room),
              {
                playerName: responder.name,
                challenge: state.challenge,
                answer: said,
                styleLabel: state.styleLabel,
                livesLeft: responder.lives ?? STARTING_LIVES,
                leaning: state.grudgeId === responder.id ? 'hard' : state.favorId === responder.id ? 'soft' : null,
              },
              hostOptions(room, state)
            )
        );
        const secrets = await readSecrets(roomId);
        if (judgement) secrets.aiMasterJudgement = { round: state.round, ...judgement };
        else if (secrets.aiMasterJudgement?.round === state.round) delete secrets.aiMasterJudgement;
        await writeSecrets(roomId, secrets);
        state.judged = !!judgement;
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'ai_master_vote': {
      const state = room.aiMasterState;
      if (!state || state.phase !== 'voting') {
        return NextResponse.json({ error: 'No vote is open' }, { status: 409 });
      }
      // Eliminated players keep their vote on purpose — it is the only thing
      // that makes staying in the room after a knockout worth anything.
      const voter = room.players.find((p) => p.id === body.playerId);
      if (!voter) return NextResponse.json({ error: 'Unknown voter' }, { status: 403 });
      if (voter.id === state.targetId) {
        return NextResponse.json({ error: 'You cannot vote on your own round' }, { status: 403 });
      }
      const verdict = body.verdict === 'pass' ? 'pass' : 'fail';
      // Paid on the first vote only, so changing your mind is free and pointless.
      if (!(voter.id in (state.votes ?? {}))) voter.score = (voter.score ?? 0) + AI_MASTER_VOTE_POINTS;
      state.votes = { ...(state.votes ?? {}), [voter.id]: verdict };

      // Close automatically once everybody entitled to a say has had one.
      // Watchers who joined mid-match may vote like everyone else in the room,
      // so they are counted; leaving them out would let their votes close the
      // round before the players had voted.
      const eligible = presentPlayers(room).filter((p) => p.id !== state.targetId).length;
      if (Object.keys(state.votes).length >= eligible) await resolveAiMasterRound(room);

      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'ai_master_verdict': {
      const state = room.aiMasterState;
      if (!state || state.phase === 'verdict') {
        return NextResponse.json({ error: 'Round already resolved' }, { status: 409 });
      }
      await resolveAiMasterRound(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'ai_master_next_round': {
      if (!room.aiMasterState) {
        return NextResponse.json({ error: 'No AI Master game in progress' }, { status: 409 });
      }
      // Only once the round in front of the room is over. This used to start a
      // new round from any state, so the auto-advance timer and a tap on NEXT
      // ROUND (or two taps) each started one, and the first was thrown away
      // unfinished — rounds replaced five and thirteen seconds after they began.
      if (room.aiMasterState.phase !== 'verdict') {
        return NextResponse.json({ error: 'The round is not over yet' }, { status: 409 });
      }
      await startAiMasterRound(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'ai_master_bribe': {
      const state = room.aiMasterState;
      if (!state) return NextResponse.json({ error: 'No AI Master game in progress' }, { status: 409 });

      const player = room.players.find((p) => p.id === body.playerId);
      if (!player) return NextResponse.json({ error: 'Unknown player' }, { status: 403 });
      // The same rules as the price list: not after the match, not from a
      // player who is out, and only the target can bribe their way off it.
      if (room.phase !== 'ai_master_round') {
        return NextResponse.json({ error: 'The match is over' }, { status: 409 });
      }
      if (player.eliminated) {
        return NextResponse.json({ error: 'You are out — the host has no time for ghosts' }, { status: 409 });
      }
      const rawAmount = Number(body.amount);
      if (!Number.isFinite(rawAmount) || rawAmount < 1) {
        return NextResponse.json({ error: 'Offer at least 1 point' }, { status: 400 });
      }
      const amount = Math.floor(rawAmount);
      const ask: AiMasterBribe['ask'] =
        body.ask === 'life' || body.ask === 'redirect' ? body.ask : 'skip';
      if (ask !== 'life' && player.id !== state.targetId) {
        return NextResponse.json({ error: 'Only the player on the spot can buy their way out' }, { status: 403 });
      }

      if (player.score < amount) {
        return NextResponse.json({ error: 'You cannot afford that' }, { status: 409 });
      }
      if (ask === 'life' && (player.lives ?? STARTING_LIVES) >= STARTING_LIVES) {
        return NextResponse.json({ error: 'Your lives are already full' }, { status: 409 });
      }

      const accepted = judgeBribe(state, player, amount);
      // A refusal still costs something. Trying to buy the host and walking away
      // with your money back would make offering one a free roll.
      const cost = accepted ? amount : Math.ceil(amount / 3);
      player.score = Math.max(0, player.score - cost);

      const record: AiMasterBribe = { playerId: player.id, playerName: player.name, amount, ask, accepted };

      if (accepted) {
        if (ask === 'life') {
          player.lives = Math.min(STARTING_LIVES, (player.lives ?? STARTING_LIVES) + 1);
          if (player.lives > 0) delete player.eliminated;
        } else if (ask === 'skip' && state.targetId === player.id && state.phase !== 'verdict') {
          state.phase = 'verdict';
          state.passed = true;
          state.outcome = 'skipped';
          state.revealedAt = Date.now();
        } else if (ask === 'redirect' && state.targetId === player.id && state.phase === 'announcing') {
          const victim = survivors(room).filter((p) => p.id !== player.id)[
            Math.floor(Math.random() * Math.max(1, survivors(room).length - 1))
          ];
          if (victim) {
            state.targetId = victim.id;
            state.votes = {};
            room.activePlayerIndex = Math.max(0, room.players.findIndex((p) => p.id === victim.id));
            pushEvent(room, `🔀 ${player.name} paid to shove the challenge onto ${victim.name}!`, 'debuff');
          }
        }
        record.hostLine =
          (await once(`${roomId}|bribe-yes|${state.round}|${player.id}|${amount}|${(state.bribes ?? []).length}`, () => askHost(
            roomVibeOf(room),
            `${player.name} just slipped you ${amount} points to ${
              ask === 'life' ? 'buy a life back' : ask === 'redirect' ? 'dump their challenge on somebody else' : 'get out of their challenge'
            }. Accept it shamelessly and in character, and say what they were after.`,
            hostOptions(room, state)
          ))) ?? `${player.name}, your generosity has been noted. Consider it handled.`;
        pushEvent(room, `🤝 The AI Master took ${player.name}'s ${cost} points…`, 'social');
      } else {
        record.hostLine =
          (await once(`${roomId}|bribe-no|${state.round}|${player.id}|${amount}|${(state.bribes ?? []).length}`, () => askHost(
            roomVibeOf(room),
            `${player.name} offered you ${amount} points to ${
              ask === 'life' ? 'buy a life back' : ask === 'redirect' ? 'dump their challenge on somebody else' : 'get out of their challenge'
            }, and you are refusing. Refuse in public, and mock them for thinking that was enough.`,
            hostOptions(room, state)
          ))) ?? `${player.name} tried to buy me off. Adorable. Keep playing.`;
        pushEvent(room, `🚫 ${player.name} tried to bribe the AI Master and lost ${cost} points`, 'social');
      }

      state.bribes = [...(state.bribes ?? []), record].slice(-8);
      hostSays(state, record.hostLine ?? '');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * A purchase from the host's price list: a fixed price, and it always works.
     *
     * Kept apart from `ai_master_bribe`, which is a gamble — the host may take
     * the money and refuse. This is for the things a player is sure they want.
     */
    case 'ai_master_buy': {
      const state = room.aiMasterState;
      if (!state || room.phase !== 'ai_master_round') {
        return NextResponse.json({ error: 'No AI Master game in progress' }, { status: 409 });
      }
      const buyer = room.players.find((p) => p.id === body.playerId);
      if (!buyer) return NextResponse.json({ error: 'Unknown player' }, { status: 403 });

      const result = buyFromHost({
        state,
        buyer,
        players: room.players,
        standingIds: survivors(room).map((p) => p.id),
        itemId: body.item,
        targetId: body.targetId,
      });
      if (result.status === 'refused') {
        return NextResponse.json({ error: result.error }, { status: result.http });
      }

      const { item, victim } = result;
      const price = item.price;
      let scene = '';
      let kind: LineKind = 'skipped';
      let event = '';

      if (item.id === 'skip') {
        kind = 'skipped';
        scene = `${buyer.name} just paid ${price} points to get out of their own challenge ("${state.challenge}"). Announce it, and roast them for paying instead of answering.`;
        event = `💸 ${buyer.name} paid ${price} points to skip their challenge`;
      } else if (item.id === 'redirect' && victim) {
        kind = 'redirected';
        room.activePlayerIndex = Math.max(0, room.players.findIndex((p) => p.id === victim.id));
        scene = `${buyer.name} paid ${price} points to dump their challenge ("${state.challenge}") on ${victim.name}. Announce it and take neither side.`;
        event = `🔀 ${buyer.name} paid ${price} points to shove the challenge onto ${victim.name}`;
      } else if (item.id === 'spotlight' && victim) {
        kind = 'spotlight';
        scene = `${buyer.name} paid ${price} points to make ${victim.name} the next victim. Announce it and needle ${victim.name} about who is coming for them.`;
        event = `🎯 ${buyer.name} paid ${price} points — ${victim.name} is next`;
      } else {
        kind = 'life';
        scene = `${buyer.name} paid ${price} points to buy a heart back and now has ${buyer.lives} of ${STARTING_LIVES}. Mock the price.`;
        event = `❤️ ${buyer.name} paid ${price} points for a life`;
      }

      pushEvent(room, event, 'social');
      const hostLine =
        (await once(
          `${roomId}|buy|${state.round}|${buyer.id}|${item.id}|${victim?.id ?? ''}|${(state.bribes ?? []).length}`,
          () => askHost(roomVibeOf(room), scene, hostOptions(room, state))
        )) ?? fallbackLine(kind, buyer.name);

      const record: AiMasterBribe = {
        playerId: buyer.id,
        playerName: buyer.name,
        amount: price,
        ask: item.id,
        accepted: true,
        hostLine,
      };
      state.bribes = [...(state.bribes ?? []), record].slice(-8);
      hostSays(state, hostLine);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'update_truth_or_dare_settings': {
      const categoriesInput = Array.isArray(body.categories) ? body.categories : [];
      const validCategories = (categoriesInput as unknown[]).filter((c): c is TruthOrDareCategoryId =>
        TRUTH_OR_DARE_CATEGORIES.some((cat) => cat.id === c)
      );
      const categories = validCategories.length > 0 ? validCategories : DEFAULT_TRUTH_OR_DARE_SETTINGS.categories;

      const modesInput = Array.isArray(body.selectionModes) ? body.selectionModes : [];
      const validModes = (modesInput as unknown[]).filter(
        (m): m is TruthOrDareSelectionMode => m === 'wheel' || m === 'card'
      );
      const selectionModes = validModes.length > 0 ? validModes : DEFAULT_TRUTH_OR_DARE_SETTINGS.selectionModes;

      room.truthOrDareSettings = {
        categories,
        spicyEnabled: body.spicyEnabled === true,
        selectionModes,
        // This handler rebuilds the settings from scratch, so a field it does
        // not name is a field it deletes. A body that leaves the source out
        // (an older tab) keeps what the host had chosen rather than resetting it.
        promptSource: isTruthOrDarePromptSource(body.promptSource)
          ? body.promptSource
          : truthOrDareSettingsOf(room).promptSource,
      };
      return NextResponse.json({ room: await writeRoom(room) });
    }

    // ── The room's own truths and dares ──────────────────────────────────
    //
    // Any player, not just the host: the point is that everyone brings some. The
    // caller is whoever the token says they are — `callerId` is overwritten on
    // the way in, never read from the body.

    case 'truth_or_dare_my_ideas': {
      const { truthOrDareIdeas } = await readSecrets(roomId);
      return NextResponse.json({ ideas: ideasBy(truthOrDareIdeas ?? [], body.callerId) });
    }

    case 'truth_or_dare_add_idea': {
      if (!truthOrDareAllowed(room)) {
        return NextResponse.json({ error: TRUTH_OR_DARE_BLOCKED_MESSAGE }, { status: 409 });
      }
      if (room.phase !== 'lobby') {
        return NextResponse.json({ error: 'Ideas can only be added from the lobby.' }, { status: 409 });
      }

      const secrets = await readSecrets(roomId);
      const result = addIdea(secrets.truthOrDareIdeas ?? [], body.callerId, body.type, body.text);
      if (result.status === 'refused') return NextResponse.json({ error: result.error }, { status: 400 });

      // The private pool is the truth; the room only carries its headcount, and
      // recomputes it here so a replayed add cannot leave the two disagreeing.
      secrets.truthOrDareIdeas = result.pool;
      await writeSecrets(roomId, secrets);
      room.truthOrDareIdeas = countIdeas(result.pool);
      return NextResponse.json({ room: await writeRoom(room), ideas: ideasBy(result.pool, body.callerId) });
    }

    case 'truth_or_dare_remove_idea': {
      if (room.phase !== 'lobby') {
        return NextResponse.json({ error: 'Ideas can only be changed from the lobby.' }, { status: 409 });
      }

      const secrets = await readSecrets(roomId);
      const pool = removeIdea(secrets.truthOrDareIdeas ?? [], body.callerId, body.ideaId);
      secrets.truthOrDareIdeas = pool;
      await writeSecrets(roomId, secrets);
      room.truthOrDareIdeas = countIdeas(pool);
      return NextResponse.json({ room: await writeRoom(room), ideas: ideasBy(pool, body.callerId) });
    }

    case 'truth_or_dare_start': {
      // Only from the lobby. Two starts at once — a retried request, a second
      // tab — used to restart a game already under way.
      if (room.phase !== 'lobby') {
        return NextResponse.json({ error: 'A game is already running — end it first' }, { status: 409 });
      }
      // Checked first, so a public room with one player is told why it cannot
      // play rather than that it needs a friend.
      if (!truthOrDareAllowed(room)) {
        return NextResponse.json({ error: TRUTH_OR_DARE_BLOCKED_MESSAGE }, { status: 409 });
      }
      if (room.players.length < 2) {
        return NextResponse.json({ error: 'Truth or Dare needs at least 2 players' }, { status: 409 });
      }
      room.roomType = 'truth_or_dare';
      room.matchId = `${room.roomId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      room.matchStartedAt = Date.now();
      room.matchArchived = false;
      seatLatecomers(room);
      room.winner = null;
      room.truthOrDareState = null;
      if (!room.truthOrDareSettings) room.truthOrDareSettings = DEFAULT_TRUTH_OR_DARE_SETTINGS;
      await recordSessionStarted(room);
      for (const player of room.players) {
        resetMatchStats(player);
      }
      pushEvent(room, `🎯 Truth or Dare begins!`, 'system');
      startTruthOrDareTurn(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'truth_or_dare_select': {
      const state = room.truthOrDareState;
      if (!state || state.phase !== 'selecting') {
        return NextResponse.json({ error: 'Nothing to spin or flip right now' }, { status: 409 });
      }
      if (state.selectionMode === 'wheel') {
        const target = pickTruthOrDareTarget(room, state.callerId);
        if (!target) return NextResponse.json({ error: 'No one to challenge' }, { status: 409 });
        state.targetId = target.id;
      }
      state.phase = 'choosing';
      state.selectedAt = Date.now();
      const target = room.players.find((p) => p.id === state.targetId);
      pushEvent(
        room,
        `${state.selectionMode === 'wheel' ? '🎡' : '🃏'} ${target?.name ?? 'Someone'} is up!`,
        'system'
      );
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'truth_or_dare_choose': {
      const state = room.truthOrDareState;
      if (!state || state.phase !== 'choosing') {
        return NextResponse.json({ error: 'No choice to make right now' }, { status: 409 });
      }
      if (body.playerId !== state.targetId) {
        return NextResponse.json({ error: 'It is not your challenge' }, { status: 403 });
      }
      const choice: 'truth' | 'dare' = body.choice === 'dare' ? 'dare' : 'truth';
      const prompt = await drawTruthOrDarePrompt(room, choice, state.usedPromptIds);
      if (!prompt) {
        return NextResponse.json({ error: 'No prompts available for the categories in this room' }, { status: 409 });
      }
      state.choice = choice;
      state.category = prompt.category;
      state.promptId = prompt.id;
      state.promptText = prompt.text;
      state.promptOrigin = prompt.origin;
      state.spicy = isSpicyCategory(prompt.category);
      state.usedPromptIds = [...state.usedPromptIds, prompt.id].slice(-200);
      state.phase = 'prompt';
      const target = room.players.find((p) => p.id === state.targetId);
      pushEvent(room, `${choice === 'dare' ? '🎭' : '🤫'} ${target?.name ?? 'Someone'} picked ${choice.toUpperCase()}`, 'system');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'truth_or_dare_resolve': {
      const state = room.truthOrDareState;
      if (!state || state.phase !== 'prompt') {
        return NextResponse.json({ error: 'No challenge to resolve right now' }, { status: 409 });
      }
      const isHostCaller = body.callerId === room.hostId;
      if (body.callerId !== state.targetId && !isHostCaller) {
        return NextResponse.json({ error: 'Only they — or the host — can close this out' }, { status: 403 });
      }
      const target = room.players.find((p) => p.id === state.targetId);
      if (!target) {
        skipTruthOrDareWithoutTarget(room);
        return NextResponse.json({ room: await writeRoom(room) });
      }

      resolveTruthOrDareTurn(room, target, body.completed !== false);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'truth_or_dare_next_round': {
      if (!room.truthOrDareState) {
        return NextResponse.json({ error: 'No Truth or Dare game in progress' }, { status: 409 });
      }
      // Only once the round is over — a double tap on NEXT ROUND started two,
      // throwing the next player's turn away, and it worked from any phase.
      if (room.truthOrDareState.phase !== 'resolved') {
        return NextResponse.json({ error: 'The round is not over yet' }, { status: 409 });
      }
      startTruthOrDareTurn(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'update_room_vibe': {
      const vibe = body.roomVibe;
      if (typeof vibe !== 'string' || !(vibe in ROOM_VIBES)) {
        return NextResponse.json({ error: 'Unknown room vibe' }, { status: 400 });
      }
      room.roomVibe = vibe as keyof typeof ROOM_VIBES;
      pushEvent(room, `${ROOM_VIBES[room.roomVibe].emoji} Room vibe set to ${ROOM_VIBES[room.roomVibe].label}`, 'system');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'set_visibility': {
      const next = body.isPublic === true;

      // Only from the lobby. Publishing a match already in progress drops
      // strangers into the middle of somebody's game, and — worse — would flip
      // the safety rules underneath players who joined under the old ones.
      if (room.phase !== 'lobby') {
        return NextResponse.json(
          { error: 'The room can only be listed or delisted from the lobby.' },
          { status: 409 }
        );
      }

      room.isPublic = next;
      if (next) {
        // Latched, never cleared. Delisting must not silently re-enable dares
        // aimed at whoever already walked in off the browser.
        room.wasEverPublic = true;
        pushEvent(
          room,
          '🌍 Room listed publicly — anyone can find and join it. Mics start muted and dares are off.',
          'system'
        );
      } else {
        pushEvent(room, '🔒 Room delisted — invite only from here.', 'system');
      }

      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * The player's own microphone consent.
     *
     * Not host-only and deliberately not restricted to the active player: this
     * is the one control every person in the room must be able to reach at any
     * moment, including in the middle of somebody else's turn.
     */
    case 'set_mic_opt_in': {
      const player = room.players.find((p) => p.id === body.playerId);
      if (!player) return NextResponse.json({ error: 'Player not found' }, { status: 404 });

      player.micOptIn = body.micOptIn === true;
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'update_minigames': {
      const games = Array.isArray(body.miniGames) ? (body.miniGames as MiniGameId[]) : null;
      const valid = games?.filter((g) => ALL_MINI_GAMES.includes(g)) ?? [];
      if (valid.length === 0) {
        return NextResponse.json({ error: 'Enable at least one mini-game' }, { status: 400 });
      }
      room.enabledMiniGames = valid;
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'start_match': {
      // Only from the lobby. Two starts at once — a retried request, a second
      // tab — used to restart a game already under way.
      if (room.phase !== 'lobby') {
        return NextResponse.json({ error: 'A game is already running — end it first' }, { status: 409 });
      }
      await clearMines(roomId);
      // Identifies this match in the permanent `matches` collection. Minted
      // here rather than at archive time so every row is traceable back to the
      // room and the moment it started, and so a match that ends twice cannot
      // produce two rows.
      room.matchId = `${room.roomId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      room.matchStartedAt = Date.now();
      room.matchArchived = false;
      // Everyone in the room is in a match that starts now.
      seatLatecomers(room);

      // This action starts the board game and Team Battle only — chess, ludo
      // and AI Master each have their own. Without this a room that had just
      // played one of those would start a board match still labelled with the
      // old mode, and the game-over screen would read it back.
      if (room.roomType !== 'team_battle') room.roomType = 'board_game';

      room.roundNumber = 1;
      room.roundResults = [];
      room.rollOrder = [];
      room.rollIndex = 0;
      room.shopReady = [];
      room.turnResult = null;
      room.lastMove = null;
      room.awards = null;
      // Match-scoped, so cleared where the match begins rather than trusting
      // that end_match ran first — a second match in the same room would
      // otherwise archive the previous one's mini-games as its own.
      room.recentMiniGames = [];
      room.playedMiniGames = [];
      for (const player of room.players) {
        player.lives = STARTING_LIVES;
        delete player.eliminated;
        resetMatchStats(player);
      }

      // Moves the funnel row from "a room was opened" to "a match actually
      // began" — the step most rooms are expected to fall out of.
      await recordSessionStarted(room);

      if (room.enabledMiniGames?.includes('story_builder')) {
        room.storyBuilderState = { prompt: '', story: [], currentPlayerIndex: 0, phase: 'prompting', votes: {} };
      }
      if (room.enabledMiniGames?.includes('debate')) {
        room.debateState = { player1Id: '', player2Id: '', topic: '', side1: '', side2: '', phase: 'intro', votes: {} };
      }
      if (room.enabledMiniGames?.includes('guess_the_voice')) {
        room.guessTheVoiceState = { performerId: '', prompt: '', audioBlobUrl: null, clipAt: null, phase: 'prompting', votes: {} };
        clearRoomClip(room.roomId);
      }

      if (room.roomType === 'team_battle') {
        ensureTeams(room);
        room.phase = 'team_battle_select';
        pushEvent(room, `⚔️ Team Battle begins!`, 'system');
      } else {
        pushEvent(room, `🚀 Round 1 begins`, 'system');
        advanceRoundOrOpenShop(room);
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * Ends the current match and returns the room to the lobby.
     *
     * The only exit before this was "leave game", which removes you from the
     * room altogether — so a group who wanted to abandon a match and start a
     * different mode had to disband and re-share the code. This keeps everyone
     * where they are and just clears the board.
     *
     * Per-match state is wiped so the next match starts fresh; social
     * progression (level, vibe, badges) is earned by the person, not the match,
     * and survives.
     */
    case 'end_match': {
      if (room.phase === 'lobby') {
        return NextResponse.json({ error: 'Already in the lobby' }, { status: 409 });
      }
      // Scores are wiped below; say who was ahead before they go, or ending
      // early leaves nobody knowing who was winning.
      const leader =
        room.phase !== 'game_over' && room.phase !== 'team_battle_recap' && room.roomType !== 'team_battle'
          ? [...room.players].filter((p) => p.score > 0).sort((a, b) => b.score - a.score)[0]
          : undefined;
      // Copied, not referenced — the player's score is reset before the feed line.
      const leaderAtEnd = leader ? { name: leader.name, score: leader.score } : null;

      await clearMines(roomId);

      // Before the wipe below, not after — the reset clears scores, positions
      // and the winner, which is most of what the record is made of. If this
      // match already ended with a winner it was archived then, and
      // archiveMatch's create() makes the second call a no-op.
      await archiveMatch(room, room.winner ? 'winner' : 'ended_early');
      await recordSessionCompleted(room, room.winner ? 'winner' : 'ended_early');

      for (const player of room.players) {
        player.boardPosition = 0;
        player.score = 0;
        player.lives = STARTING_LIVES;
        player.inventory = [];
        delete player.hasShield;
        delete player.skipNextTurn;
        delete player.remainingSteps;
        delete player.eliminated;
        delete player.latecomer;
        resetMatchStats(player);
      }

      // Board games of their own, cleared too: a chess move sent after END MATCH
      // was still accepted and saved.
      room.chessState = null;
      room.ludoState = null;
      room.phase = 'lobby';
      room.matchId = null;
      room.matchStartedAt = null;
      room.matchArchived = false;
      room.winner = null;
      room.winningTeam = null;
      room.teamScores = room.roomType === 'team_battle' ? { red: 0, blue: 0 } : undefined;
      room.teamBattleState = null;
      room.roundNumber = 0;
      room.roundResults = [];
      room.rollOrder = [];
      room.rollIndex = 0;
      room.shopReady = [];
      room.turnResult = null;
      room.boardEvent = null;
      room.lastMove = null;
      room.awards = null;
      room.rollDeadline = null;
      clearPhaseDeadline(room);
      room.currentDare = null;
      room.socialRound = null;
      room.liveState = null;
      room.recentMiniGames = [];
      room.playedMiniGames = [];
      room.truthBluffState = null;
      room.storyBuilderState = null;
      room.debateState = null;
      room.triviaState = null;
      room.guessTheVoiceState = null;
      clearRoomClip(room.roomId);
      room.aiMasterState = null;
      room.truthOrDareState = null;

      pushEvent(
        room,
        `🏁 ${room.players.find((p) => p.id === body.callerId)?.name ?? 'The host'} ended the match — back to the lobby` +
          (leaderAtEnd ? ` (${leaderAtEnd.name} was leading with ${leaderAtEnd.score})` : ''),
        'system'
      );
      return NextResponse.json({ room: await writeRoom(room) });
    }

    /** Hands the dice to the next player in the round's roll order. */
    case 'advance_turn': {
      // Only from the board, and only once the move is finished. This used to
      // run from any phase, which broke the round in two ways. Passing the turn
      // while a fork was still waiting on a choice handed the next player a
      // "choose your path" screen for a node they were not standing on, with
      // no branch the server would accept — the room was stuck until the roll
      // timer rescued it. And a second tap on NEXT TURN landing after the first
      // had already started the next round was accepted whenever the tapper
      // also happened to be first up in it, which threw that round away and
      // skipped the room straight to the one after.
      if (room.phase !== 'roadmap_turn') {
        return NextResponse.json({ error: 'There is no turn to pass right now' }, { status: 409 });
      }
      advanceRoll(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    // ── Presence ─────────────────────────────────────────────────────────────

    /**
     * Called on a timer by every client, so the server can tell who is still here.
     *
     * This is also where absentees get pruned. It used to happen in GET, but
     * clients read the room straight from Firestore now and nothing calls GET —
     * which left the heartbeat timeout dead and rounds hanging on players who
     * had closed the tab.
     */
    case 'heartbeat': {
      const me = room.players.find((p) => p.id === body.playerId);
      if (!me) return NextResponse.json({ error: 'Player not found' }, { status: 404 });

      const now = Date.now();
      const wasAway = me.connected === false;
      // Only persist once the stored timestamp is going stale. Writing the whole
      // room document on every beat from every player pushes a snapshot to the
      // entire room several times a second to move one number.
      // Fixed rather than a share of the timeout, so lengthening the timeout
      // widens the margin instead of just spacing the writes out.
      const needsRefresh = now - (me.lastSeen ?? 0) > 12_000;
      // A blown roll deadline has to break out of the skip too, otherwise the
      // stall is only noticed on whichever heartbeat happens to also be due a
      // timestamp refresh — up to twice as long as the deadline the room was
      // shown on the clock.
      const rollStalled =
        (room.phase === 'roadmap_turn' || room.phase === 'branch_choice') &&
        !!room.rollDeadline &&
        now >= room.rollDeadline;
      // Same reasoning for the waits before the board: a blown deadline that is
      // only noticed on whichever beat happens to also be due a refresh leaves
      // the room sitting there for up to PRESENCE_TIMEOUT_MS/3 longer.
      const phaseStalled = phaseHasStalled(room, now);
      const aiStalled = aiMasterHasStalled(room, now);
      const truthOrDareStalled = truthOrDareHasStalled(room, now);

      if (!wasAway && !needsRefresh && !rollStalled && !phaseStalled && !aiStalled && !truthOrDareStalled) {
        return NextResponse.json({ ok: true });
      }

      me.lastSeen = now;
      // Recorded only so a later drop can say whether the tab was in the foreground.
      me.lastVisible = body.visible !== false;
      if (wasAway) {
        me.connected = true;
        delete me.awayAt;
        pushEvent(room, `🔌 ${me.name} reconnected`, 'system');
        // The host's own room, given back.
        if (room.formerHostId === me.id && room.hostId !== me.id) {
          const standIn = room.players.find((p) => p.id === room.hostId);
          if (standIn) standIn.isHost = false;
          me.isHost = true;
          room.hostId = me.id;
          pushEvent(room, `👑 ${me.name} is back as the host`, 'system');
        }
        if (room.formerHostId === me.id) delete room.formerHostId;
      }
      prunePresence(room);
      const commitMine = await expireStalledRoll(roomId, room, now);
      expireStalledPhase(room, now);
      await expireStalledAiMaster(room, now);
      await expireStalledTruthOrDare(room, now);
      // Arm the clock for whatever the room is waiting on now. Last, so it sees
      // the phase the expiries above may have just moved it into, and so a
      // fresh wait is never handed a deadline that has already passed.
      syncPhaseDeadline(room, now);
      syncAiMasterDeadline(room, now);
      syncTruthOrDareDeadline(room, now);
      const beat = await writeRoom(room);
      await commitMine();
      return NextResponse.json({ room: beat });
    }

    /**
     * "This tab is going away" — sent by the unload beacon.
     *
     * Deliberately does NOT remove the player: `pagehide` also fires on a plain
     * refresh, and ejecting someone from their own game because they reloaded
     * is far worse than waiting out the heartbeat. Marking them away skips their
     * turn immediately, and a reload re-registers them within a second.
     */
    case 'mark_away': {
      const me = room.players.find((p) => p.id === body.playerId);
      if (me && me.connected !== false) {
        me.connected = false;
        me.lastSeen = 0;
        // Sent on every page unload, a refresh included. The grace period is
        // what tells the two apart: the next heartbeat clears it, and if none
        // arrives prunePresence hands their turn on.
        me.awayAt = Date.now();
        unstickPhase(room);
      }
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'leave_room':
    case 'kick_player': {
      const targetId = String(body.playerId ?? '');
      const target = room.players.find((p) => p.id === targetId);
      if (!target) return NextResponse.json({ error: 'Player not found' }, { status: 404 });

      if (action === 'kick_player') {
        // Only the host removes other people.
        if (body.requesterId !== room.hostId) {
          return NextResponse.json({ error: 'Only the host can remove players' }, { status: 403 });
        }
        if (targetId === room.hostId) {
          return NextResponse.json({ error: 'The host cannot be removed' }, { status: 400 });
        }
      }

      // Pass-and-play players live on the host's phone. When the host goes they
      // go too — left behind they could inherit the room with no device to run
      // it from.
      const leaving = new Set([targetId]);
      if (room.formerHostId === targetId) delete room.formerHostId;
      if (targetId === room.hostId) for (const p of room.players) if (p.isLocal) leaving.add(p.id);

      // Keep the turn with whoever had it. Filtering the list shifted every
      // later seat down by one, so removing somebody seated before the current
      // player silently handed the turn to the player after them.
      const activeBefore = room.players[room.activePlayerIndex];
      const removedBefore = room.players
        .slice(0, room.activePlayerIndex)
        .filter((p) => leaving.has(p.id)).length;
      room.players = room.players.filter((p) => !leaving.has(p.id));
      room.roundResults = (room.roundResults ?? []).filter((r) => !leaving.has(r.playerId));
      room.rollOrder = (room.rollOrder ?? []).filter((id) => !leaving.has(id));
      room.shopReady = (room.shopReady ?? []).filter((id) => !leaving.has(id));
      const stillHere = activeBefore ? room.players.findIndex((p) => p.id === activeBefore.id) : -1;
      room.activePlayerIndex = stillHere !== -1 ? stillHere : room.activePlayerIndex - removedBefore;
      pushEvent(
        room,
        action === 'kick_player' ? `🚫 ${target.name} was removed` : `👋 ${target.name} left the game`,
        'system'
      );

      if (room.players.length === 0) {
        // Nobody left — park it back in the lobby rather than a broken turn.
        room.phase = 'lobby';
        return NextResponse.json({ room: await writeRoom(room) });
      }

      // Hand on the host badge if the host is the one who left.
      if (targetId === room.hostId) {
        // A real person, and one who is still here if anyone is.
        const heir =
          room.players.find((p) => !p.isLocal && p.connected !== false) ??
          room.players.find((p) => !p.isLocal) ??
          room.players[0];
        heir.isHost = true;
        room.hostId = heir.id;
        pushEvent(room, `👑 ${heir.name} is now the host`, 'system');
      }

      if (room.activePlayerIndex >= room.players.length || room.activePlayerIndex < 0) room.activePlayerIndex = 0;
      unstickPhase(room);
      return NextResponse.json({ room: await writeRoom(room) });
    }

    // ── Chess Game Actions ──────────────────────────────────────────────────
    case 'chess_start_match': {
      // Only from the lobby. Two starts at once — a retried request, a second
      // tab — used to restart a game already under way.
      if (room.phase !== 'lobby') {
        return NextResponse.json({ error: 'A game is already running — end it first' }, { status: 409 });
      }
      const mode = (body.mode as '1v1' | '2v2' | 'vs_ai') || '1v1';
      const timeControl = (body.timeControl as ChessTimeControl) || 'blitz_5m';
      const botDifficulty = (body.botDifficulty as BotDifficulty) || 'navigator';

      // Each format seats a fixed number of people, filled from the roster in
      // order, and only a seated player may move their side. One short leaves a
      // side nobody can move — 2v2 with two players puts both on white — so the
      // match would stall on black's first turn. The host now picks the format,
      // so this is checked here rather than trusted from the setup sheet.
      // Seats go to people who are actually here. A player who had left long
      // ago was put at the board, and nothing ever moved the game on for them.
      const seatable = room.players.filter((p) => p.connected !== false);
      const seatsNeeded = mode === '2v2' ? 4 : mode === '1v1' ? 2 : 1;
      if (seatable.length < seatsNeeded) {
        return NextResponse.json(
          { error: `${mode} needs ${seatsNeeded} players — this room has ${seatable.length}` },
          { status: 409 }
        );
      }

      let baseTimeMs = 300_000;
      let incMs = 0;
      if (timeControl === 'bullet_1m') { baseTimeMs = 60_000; incMs = 0; }
      else if (timeControl === 'blitz_3m') { baseTimeMs = 180_000; incMs = 2_000; }
      else if (timeControl === 'blitz_5m') { baseTimeMs = 300_000; incMs = 3_000; }
      else if (timeControl === 'rapid_10m') { baseTimeMs = 600_000; incMs = 5_000; }
      else if (timeControl === 'casual') { baseTimeMs = 86_400_000; incMs = 0; } // 24h

      const chess = new Chess();
      const whitePlayers: any[] = [];
      const blackPlayers: any[] = [];
      const spectators: string[] = [];

      if (mode === 'vs_ai') {
        const human = seatable[0] || makePlayer('Player', 0, true);
        whitePlayers.push({ playerId: human.id, name: human.name, avatar: human.avatar?.faceUrl, color: 'w', teamSlot: 1 });
        blackPlayers.push({ playerId: 'bot_ai', name: `Deep Star (${botDifficulty.toUpperCase()})`, avatar: '/avatars/robot_face.jpg', color: 'b', teamSlot: 1, isAi: true });
      } else if (mode === '1v1') {
        const p1 = seatable[0];
        const p2 = seatable[1] || { id: 'p2_temp', name: 'Opponent' };
        if (p1) whitePlayers.push({ playerId: p1.id, name: p1.name, avatar: p1.avatar?.faceUrl, color: 'w', teamSlot: 1 });
        if (p2) blackPlayers.push({ playerId: p2.id, name: p2.name, avatar: (p2 as any).avatar?.faceUrl, color: 'b', teamSlot: 1 });
        for (const p of room.players) if (![p1?.id, p2?.id].includes(p.id)) spectators.push(p.id);
      } else if (mode === '2v2') {
        // 2v2 consultation mode
        const p1 = seatable[0];
        const p2 = seatable[1];
        const p3 = seatable[2];
        const p4 = seatable[3];
        if (p1) whitePlayers.push({ playerId: p1.id, name: p1.name, avatar: p1.avatar?.faceUrl, color: 'w', teamSlot: 1 });
        if (p2) whitePlayers.push({ playerId: p2.id, name: p2.name, avatar: p2.avatar?.faceUrl, color: 'w', teamSlot: 2 });
        if (p3) blackPlayers.push({ playerId: p3.id, name: p3.name, avatar: p3.avatar?.faceUrl, color: 'b', teamSlot: 1 });
        if (p4) blackPlayers.push({ playerId: p4.id, name: p4.name, avatar: p4.avatar?.faceUrl, color: 'b', teamSlot: 2 });
        for (const p of room.players) if (![p1, p2, p3, p4].some((s) => s?.id === p.id)) spectators.push(p.id);
      }

      seatLatecomers(room);
      room.roomType = 'chess';
      room.phase = 'chess_match';
      room.chessState = {
        mode,
        timeControl,
        fen: chess.fen(),
        pgn: '',
        history: [],
        turn: 'w',
        isCheck: false,
        isCheckmate: false,
        isDraw: false,
        isStalemate: false,
        whitePlayers,
        blackPlayers,
        spectators,
        clocks: {
          whiteTimeMs: baseTimeMs,
          blackTimeMs: baseTimeMs,
          incrementMs: incMs,
          lastTickTimestamp: Date.now(),
          activeColor: 'w',
          isRunning: timeControl !== 'casual',
        },
        proposals: { w: null, b: null },
        botDifficulty,
        lastMove: null,
      };

      pushEvent(room, `♟️ Chess Match started! Mode: ${mode.toUpperCase()}`, 'system');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'chess_make_move': {
      if (!room.chessState) {
        return NextResponse.json({ error: 'No active chess match' }, { status: 400 });
      }

      const { from, to, promotion } = body;
      const cs = room.chessState;
      if (cs.winner) return NextResponse.json({ error: 'The game is over' }, { status: 409 });
      const chess = new Chess(cs.fen);

      // Verify the caller is on the side to move.
      //
      // `|| cs.mode === 'vs_ai'` used to short-circuit this entirely, so in a
      // match against the computer ANY caller — including a spectator — could
      // play moves for either colour. The bot is now allowed only on Black's
      // turn, and only from the client that drives it (the host).
      const callerId = body.callerId ?? body.playerId;
      const activeSlots = cs.turn === 'w' ? cs.whitePlayers : cs.blackPlayers;
      const isOnActiveSide = activeSlots.some((s) => s.playerId === callerId);
      const isBotMove = cs.mode === 'vs_ai' && cs.turn === 'b' && callerId === room.hostId;

      if (!isOnActiveSide && !isBotMove) {
        return NextResponse.json({ error: 'It is not your turn to move' }, { status: 403 });
      }

      try {
        const move = chess.move({ from, to, promotion: promotion || 'q' });
        if (!move) {
          return NextResponse.json({ error: 'Illegal move' }, { status: 400 });
        }

        // Update Clock
        const now = Date.now();
        const elapsed = now - cs.clocks.lastTickTimestamp;
        if (cs.clocks.isRunning) {
          if (cs.turn === 'w') {
            cs.clocks.whiteTimeMs = Math.max(0, cs.clocks.whiteTimeMs - elapsed + cs.clocks.incrementMs);
          } else {
            cs.clocks.blackTimeMs = Math.max(0, cs.clocks.blackTimeMs - elapsed + cs.clocks.incrementMs);
          }
        }
        cs.clocks.lastTickTimestamp = now;
        cs.clocks.activeColor = chess.turn();

        cs.fen = chess.fen();
        cs.pgn = chess.pgn();
        cs.history.push(move.san);
        cs.turn = chess.turn();
        cs.isCheck = chess.inCheck();
        cs.isCheckmate = chess.isCheckmate();
        cs.isDraw = chess.isDraw();
        cs.isStalemate = chess.isStalemate();
        cs.lastMove = { from: move.from, to: move.to, san: move.san };

        // Clear team proposals for the side that just moved
        if (move.color === 'w') cs.proposals.w = null;
        else cs.proposals.b = null;

        if (cs.isCheckmate) {
          cs.winner = move.color;
          cs.winReason = 'Checkmate';
          cs.clocks.isRunning = false;
          pushEvent(room, `👑 Checkmate! ${move.color === 'w' ? 'White' : 'Black'} wins!`, 'system');
        } else if (cs.isDraw || cs.isStalemate) {
          cs.winner = 'draw';
          cs.winReason = cs.isStalemate ? 'Stalemate' : 'Draw';
          cs.clocks.isRunning = false;
          pushEvent(room, `🤝 Game drawn (${cs.winReason})`, 'system');
        } else if (cs.isCheck) {
          pushEvent(room, `⚔️ ${move.san} - Check!`, 'system');
        }

        return NextResponse.json({ room: await writeRoom(room) });
      } catch (err: any) {
        // A lost write race is retried by POST like every other action. Caught
        // here, any heartbeat landing at the same moment ate the move.
        if (err instanceof RoomConflictError) throw err;
        return NextResponse.json({ error: err?.message || 'Invalid move' }, { status: 400 });
      }
    }

    case 'chess_propose_move': {
      if (!room.chessState || room.chessState.mode !== '2v2') {
        return NextResponse.json({ error: '2v2 consultation mode required' }, { status: 400 });
      }
      const { from, to, promotion, san } = body;
      const callerId = body.playerId;
      const cs = room.chessState;
      const player = room.players.find((p) => p.id === callerId);

      const isWhite = cs.whitePlayers.some((p) => p.playerId === callerId);
      const isBlack = cs.blackPlayers.some((p) => p.playerId === callerId);

      if (!isWhite && !isBlack) {
        return NextResponse.json({ error: 'Only active team members can propose moves' }, { status: 403 });
      }
      if (cs.winner) return NextResponse.json({ error: 'The game is over' }, { status: 409 });
      if ((cs.turn === 'w') !== isWhite) {
        return NextResponse.json({ error: 'It is not your side to move' }, { status: 409 });
      }
      // Checked now, so a teammate is never asked to approve a move that will
      // only fail when they press PLAY IT.
      try {
        if (!new Chess(cs.fen).move({ from, to, promotion: promotion || 'q' })) throw new Error('illegal');
      } catch {
        return NextResponse.json({ error: 'That move is not legal' }, { status: 400 });
      }

      const proposal = {
        proposerId: callerId,
        proposerName: player?.name || 'Teammate',
        from,
        to,
        promotion,
        san,
        timestamp: Date.now(),
      };

      if (isWhite) cs.proposals.w = proposal;
      else cs.proposals.b = proposal;

      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'chess_resign': {
      if (!room.chessState) return NextResponse.json({ error: 'No chess game active' }, { status: 400 });
      const cs = room.chessState;
      const callerId = body.playerId;
      const isWhite = cs.whitePlayers.some((p) => p.playerId === callerId);
      const isBlack = cs.blackPlayers.some((p) => p.playerId === callerId);

      if (!isWhite && !isBlack) return NextResponse.json({ error: 'Only players can resign' }, { status: 403 });
      // A finished game stays finished: the winner resigning afterwards used to
      // hand the result to the side that had already lost.
      if (cs.winner) return NextResponse.json({ error: 'The game is over' }, { status: 409 });

      cs.winner = isWhite ? 'b' : 'w';
      cs.winReason = 'Resignation';
      cs.clocks.isRunning = false;
      pushEvent(room, `🏳️ ${isWhite ? 'White' : 'Black'} resigned.`, 'system');

      return NextResponse.json({ room: await writeRoom(room) });
    }

    /**
     * Ends a match on time.
     *
     * The clock only ever moved when somebody made a move, so a player who ran
     * out simply sat at 0:00 forever and the game could not finish. The server
     * re-derives the remaining time rather than trusting the client that
     * noticed — a browser claiming "they flagged" is not evidence.
     */
    case 'chess_timeout': {
      const cs = room.chessState;
      if (!cs) return NextResponse.json({ error: 'No chess game active' }, { status: 400 });
      if (cs.winner) return NextResponse.json({ room, alreadyOver: true });
      if (!cs.clocks.isRunning) {
        return NextResponse.json({ error: 'The clock is not running' }, { status: 409 });
      }

      const elapsed = Date.now() - cs.clocks.lastTickTimestamp;
      const remaining =
        cs.turn === 'w' ? cs.clocks.whiteTimeMs - elapsed : cs.clocks.blackTimeMs - elapsed;

      if (remaining > 0) {
        return NextResponse.json({ error: 'That side still has time', remaining }, { status: 409 });
      }

      if (cs.turn === 'w') cs.clocks.whiteTimeMs = 0;
      else cs.clocks.blackTimeMs = 0;

      cs.winner = cs.turn === 'w' ? 'b' : 'w';
      cs.winReason = 'Timeout';
      cs.clocks.isRunning = false;
      pushEvent(room, `⏰ ${cs.turn === 'w' ? 'White' : 'Black'} ran out of time.`, 'system');

      return NextResponse.json({ room: await writeRoom(room) });
    }

    /** Withdraws a 2v2 move suggestion so the pair are not stuck with it. */
    case 'chess_clear_proposal': {
      const cs = room.chessState;
      if (!cs) return NextResponse.json({ error: 'No chess game active' }, { status: 400 });

      const callerId = body.callerId ?? body.playerId;
      const isWhite = cs.whitePlayers.some((p) => p.playerId === callerId);
      const isBlack = cs.blackPlayers.some((p) => p.playerId === callerId);
      if (!isWhite && !isBlack) {
        return NextResponse.json({ error: 'Only players on that side can clear it' }, { status: 403 });
      }

      if (isWhite) cs.proposals.w = null;
      else cs.proposals.b = null;

      return NextResponse.json({ room: await writeRoom(room) });
    }

    // ── Ludo Game Actions ───────────────────────────────────────────────────
    case 'ludo_start_match': {
      // Only from the lobby. Two starts at once — a retried request, a second
      // tab — used to restart a game already under way.
      if (room.phase !== 'lobby') {
        return NextResponse.json({ error: 'A game is already running — end it first' }, { status: 409 });
      }
      const colors: LudoColor[] = ['red', 'green', 'yellow', 'blue'];
      const players: LudoPlayer[] = [];

      // How many of the four seats are held for people. The host picks this in
      // the setup sheet; clamped here because the client is not the authority,
      // and never above the number of people actually in the room — an empty
      // held seat would stall the turn order waiting on nobody.
      // Seats go to people who are here. A player who had left could be seated
      // as red and hold the first turn for good, since nothing passed it on.
      const seatable = room.players.filter((p) => p.connected !== false);
      const requestedSeats = Number(body.humanSeats);
      const humanSeats = Math.max(
        1,
        Math.min(4, seatable.length, Number.isFinite(requestedSeats) ? requestedSeats : seatable.length)
      );

      // Assign existing human players to colors, fill remainder with bots
      for (let i = 0; i < 4; i++) {
        const color = colors[i];
        if (i < humanSeats && seatable[i]) {
          const human = seatable[i];
          players.push({
            playerId: human.id,
            name: human.name,
            avatar: human.avatar?.faceUrl,
            color,
            isAi: false,
          });
        } else {
          players.push({
            playerId: `bot_${color}`,
            name: `Bot ${color.toUpperCase()}`,
            avatar: '/avatars/robot_face.jpg',
            color,
            isAi: true,
          });
        }
      }

      const tokens: Record<LudoColor, LudoToken[]> = {
        red: [0, 1, 2, 3].map((id) => ({ id, color: 'red', position: -1 })),
        green: [0, 1, 2, 3].map((id) => ({ id, color: 'green', position: -1 })),
        yellow: [0, 1, 2, 3].map((id) => ({ id, color: 'yellow', position: -1 })),
        blue: [0, 1, 2, 3].map((id) => ({ id, color: 'blue', position: -1 })),
      };

      seatLatecomers(room);
      room.roomType = 'ludo';
      room.phase = 'ludo_match';
      room.ludoState = {
        players,
        activeColor: 'red',
        diceValue: null,
        hasRolled: false,
        consecutiveSixes: 0,
        tokens,
        winner: null,
        rankings: [],
        lastActionText: 'Game started! Red rolls first.',
        lastRoll: null,
        seq: 0,
      };

      pushEvent(room, `🎲 Ludo Match started! 4 Players ready.`, 'system');
      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'ludo_roll_dice': {
      if (!room.ludoState) return NextResponse.json({ error: 'No active Ludo match' }, { status: 400 });
      const ls = room.ludoState;
      if (ls.winner) return NextResponse.json({ error: 'The match is over' }, { status: 409 });
      if (ls.hasRolled) return NextResponse.json({ error: 'Already rolled this turn' }, { status: 400 });

      // Verify the caller owns the colour to move.
      //
      // Chess checks this; Ludo did not, so any player in the room could roll
      // and move on somebody else's turn — burning their roll from across the
      // table. The AI seats are the one exception, and only from the client
      // that drives them (the host), exactly as chess allows.
      {
        const seat = ls.players.find((p) => p.color === ls.activeColor);
        const callerId = body.callerId ?? body.playerId;
        const isBotTurn = seat?.isAi === true && callerId === room.hostId;
        if (seat && seat.playerId !== callerId && !isBotTurn) {
          return NextResponse.json({ error: 'It is not your turn' }, { status: 403 });
        }
      }

      const roll = Math.floor(Math.random() * 6) + 1;
      ls.seq = (ls.seq ?? 0) + 1;
      ls.diceValue = roll;
      ls.lastRoll = roll;
      ls.hasRolled = true;

      const activeColor = ls.activeColor;
      const myTokens = ls.tokens[activeColor];

      if (roll === 6) {
        ls.consecutiveSixes += 1;
      } else {
        ls.consecutiveSixes = 0;
      }

      // Three consecutive 6s penalty -> forfeit turn immediately
      if (ls.consecutiveSixes >= 3) {
        ls.consecutiveSixes = 0;
        ls.hasRolled = false;
        ls.diceValue = null;
        ls.lastActionText = `3 consecutive 6s! ${activeColor.toUpperCase()} forfeits turn.`;
        // Advance turn
        if (!ls.winner) ls.activeColor = nextLudoColor(ls, activeColor, ludoSeatAbsent(room));
        // Sixes count for one player's turn only.
        ls.consecutiveSixes = 0;
        return NextResponse.json({ room: await writeRoom(room) });
      }

      const validMoves = myTokens.filter((t) => canMoveLudoToken(t, roll));

      if (validMoves.length === 0) {
        // No legal moves: pass turn to next color
        ls.lastActionText = `${activeColor.toUpperCase()} rolled a ${roll} (no moves).`;
        ls.hasRolled = false;
        ls.diceValue = null;
        if (!ls.winner) ls.activeColor = nextLudoColor(ls, activeColor, ludoSeatAbsent(room));
        // Sixes count for one player's turn only.
        ls.consecutiveSixes = 0;
      } else if (validMoves.length === 1) {
        // Auto-move single option for speedy mobile play!
        const token = validMoves[0];
        const nextPos = getLudoNextPosition(token, roll);
        token.position = nextPos;

        // Check capture
        let captured = false;
        if (nextPos >= 0 && nextPos < 52 && !SAFE_POSITIONS.has(nextPos)) {
          for (const [color, enemyTokens] of Object.entries(ls.tokens)) {
            if (color === activeColor) continue;
            for (const enemy of enemyTokens) {
              if (enemy.position === nextPos) {
                enemy.position = -1; // Sent home!
                captured = true;
                pushEvent(room, `💥 ${activeColor.toUpperCase()} captured ${color.toUpperCase()}!`, 'debuff');
              }
            }
          }
        }

        // Check victory
        const isFinished = myTokens.every((t) => t.position === 999);
        if (isFinished && !ls.winner) {
          ls.winner = activeColor;
          ls.rankings.push(activeColor);
          pushEvent(room, `🏆 ${activeColor.toUpperCase()} won the Ludo Match!`, 'system');
        }

        ls.lastActionText = `${activeColor.toUpperCase()} moved token ${token.id + 1} with a ${roll}!`;

        // Grant bonus turn on 6 or capture
        if (roll === 6 || captured) {
          ls.hasRolled = false;
          ls.diceValue = null;
          ls.lastActionText += ' (Bonus Roll!)';
        } else {
          ls.hasRolled = false;
          ls.diceValue = null;
          if (!ls.winner) ls.activeColor = nextLudoColor(ls, activeColor, ludoSeatAbsent(room));
          // Sixes count for one player's turn only.
          ls.consecutiveSixes = 0;
        }
      }

      return NextResponse.json({ room: await writeRoom(room) });
    }

    case 'ludo_move_token': {
      if (!room.ludoState) return NextResponse.json({ error: 'No active Ludo match' }, { status: 400 });
      const ls = room.ludoState;
      if (ls.winner) return NextResponse.json({ error: 'The match is over' }, { status: 409 });
      const { tokenId } = body;
      const roll = ls.diceValue;

      if (!ls.hasRolled || !roll) {
        return NextResponse.json({ error: 'Must roll dice first' }, { status: 400 });
      }

      // Verify the caller owns the colour to move.
      //
      // Chess checks this; Ludo did not, so any player in the room could roll
      // and move on somebody else's turn — burning their roll from across the
      // table. The AI seats are the one exception, and only from the client
      // that drives them (the host), exactly as chess allows.
      {
        const seat = ls.players.find((p) => p.color === ls.activeColor);
        const callerId = body.callerId ?? body.playerId;
        const isBotTurn = seat?.isAi === true && callerId === room.hostId;
        if (seat && seat.playerId !== callerId && !isBotTurn) {
          return NextResponse.json({ error: 'It is not your turn' }, { status: 403 });
        }
      }

      ls.seq = (ls.seq ?? 0) + 1;
      const activeColor = ls.activeColor;
      const token = ls.tokens[activeColor].find((t) => t.id === tokenId);
      if (!token || !canMoveLudoToken(token, roll)) {
        return NextResponse.json({ error: 'Invalid token move' }, { status: 400 });
      }

      const nextPos = getLudoNextPosition(token, roll);
      token.position = nextPos;

      // Check capture
      let captured = false;
      if (nextPos >= 0 && nextPos < 52 && !SAFE_POSITIONS.has(nextPos)) {
        for (const [color, enemyTokens] of Object.entries(ls.tokens)) {
          if (color === activeColor) continue;
          for (const enemy of enemyTokens) {
            if (enemy.position === nextPos) {
              enemy.position = -1;
              captured = true;
              pushEvent(room, `💥 ${activeColor.toUpperCase()} captured ${color.toUpperCase()}!`, 'debuff');
            }
          }
        }
      }

      // Check victory
      const isFinished = ls.tokens[activeColor].every((t) => t.position === 999);
      if (isFinished && !ls.winner) {
        ls.winner = activeColor;
        ls.rankings.push(activeColor);
        pushEvent(room, `🏆 ${activeColor.toUpperCase()} won the Ludo Match!`, 'system');
      }

      ls.lastActionText = `${activeColor.toUpperCase()} moved token ${token.id + 1} with a ${roll}!`;

      // Bonus roll if 6 or capture
      if (roll === 6 || captured) {
        ls.hasRolled = false;
        ls.diceValue = null;
        ls.lastActionText += ' (Bonus Roll!)';
      } else {
        ls.hasRolled = false;
        ls.diceValue = null;
        if (!ls.winner) ls.activeColor = nextLudoColor(ls, activeColor, ludoSeatAbsent(room));
        // Sixes count for one player's turn only.
        ls.consecutiveSixes = 0;
      }

      return NextResponse.json({ room: await writeRoom(room) });
    }

    default:
      return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  }
}
