'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ArrowRight, Dices, MoreVertical } from 'lucide-react';
import { MapTheme, RoomState } from '@/lib/types';
import { audioSFX } from '@/lib/audioFeedback';
import { playBoardEvent } from '@/lib/boardSounds';
import { roomStore } from '@/lib/roomStore';
import { useBoardTurn } from '@/hooks/useBoardTurn';
import confetti from 'canvas-confetti';
import MapRenderer from './MapRenderer';
import BackgroundMusic from './BackgroundMusic';
import DiceRoller, { type RollBonus } from './DiceRoller';
import type { RoadmapBoardProps } from './RoadmapBoard';
import TileEventOverlay from './TileEventOverlay';
import ForkCards from './worlds/board/ForkCards';
import { TOTAL_TILES, BOARD_LENGTH, boardProgress } from '@/lib/gameRules';

/** The board as a drawing, for devices without the 3D one, and for players who asked for still pictures. */
export default function FlatBoard({ room, activePlayer, canPlay, onNextTurn, immersive = false, onOpenActions, notice, cornerControls, holding = null, onShown }: RoadmapBoardProps) {
  const canRoll = canPlay && room.phase === 'roadmap_turn';
  const turn = useBoardTurn(room, activePlayer, canRoll);
  const [diceValue, setDiceValue] = useState<number | null>(null);
  const [rollSequence, setRollSequence] = useState(0);
  // The breakdown behind the current dice overlay. Held in state rather than
  // read from the room so the faces and the chips always describe one roll.
  const [rollMove, setRollMove] = useState<RoomState['lastMove']>(null);
  /** Our own dice are still tumbling, or our own token is still on its way. The room is ahead of both. */
  const [isRolling, setIsRolling] = useState(false);
  const [walking, setWalking] = useState(false);
  const hasRolled = turn.rolled && !walking;

  const [tileMessage, setTileMessage] = useState('');
  const [preRollPosition, setPreRollPosition] = useState<number | null>(null);
  const rollTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // ── shared board events ───────────────────────────────────────────────────
  //
  // The server records what the board just did; every client plays it. Tracking
  // the last id we finished means a repeated snapshot never replays the same
  // wormhole, and a genuinely new event always fires.
  const [seenEventId, setSeenEventId] = useState<string | null>(null);
  const boardEvent = room.boardEvent ?? null;
  const liveEvent = boardEvent && boardEvent.id !== seenEventId ? boardEvent : null;

  useEffect(() => {
    if (!liveEvent) return;
    playBoardEvent(liveEvent.kind);
    if (liveEvent.kind === 'finish') confetti({ particleCount: 160, spread: 90, origin: { y: 0.6 } });
  }, [liveEvent?.id]);

  // ── roll deadline ─────────────────────────────────────────────────────────
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!room.rollDeadline || room.phase !== 'roadmap_turn') {
      setSecondsLeft(null);
      return;
    }
    const tick = () =>
      setSecondsLeft(Math.max(0, Math.ceil((room.rollDeadline! - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [room.rollDeadline, room.phase]);

  // A new turn puts the dice away.
  useEffect(() => {
    const clear = () => {
      rollTimersRef.current.forEach(clearTimeout);
      rollTimersRef.current = [];
    };
    clear();
    setDiceValue(null);
    setIsRolling(false);
    setWalking(false);
    setTileMessage('');
    setPreRollPosition(null);
    return clear;
  }, [turn.turnKey]);

  const rollDice = async () => {
    if (isRolling || hasRolled || !canRoll) return;
    setIsRolling(true);
    setWalking(true);
    setPreRollPosition(activePlayer.boardPosition);
    audioSFX.playDiceRoll();

    const result = await turn.roll();
    if (!result) {
      setIsRolling(false);
      setWalking(false);
      setPreRollPosition(null);
      return;
    }

    // The faces can only show 2-12, and the total may exceed that once streak
    // and slipstream steps are added — so the faces get the base and the chips
    // get the rest. Passing the total here would both overflow the faces and
    // double-count the bonuses the overlay adds back on.
    setRollMove(result.move ?? null);
    setDiceValue(result.move?.base ?? result.roll);
    setRollSequence((sequence) => sequence + 1);

    // Hold the token in place while the dice lands, then let the map animate.
    rollTimersRef.current.push(
      setTimeout(() => {
        setIsRolling(false);
        setPreRollPosition(null);
      }, 1600),
      setTimeout(() => {
        setWalking(false);
        if (!result.waitingForBranch && result.outcome) setTileMessage(result.outcome.message);
      }, 1700 + result.roll * 500)
    );
  };

  // The room is waiting for this board before it opens the debate or the dare.
  useEffect(() => {
    if (!holding || !onShown) return;
    const timer = setTimeout(onShown, Math.max(3900, 2200 + Math.min(16, room.lastMove?.total ?? 0) * 500));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding, onShown]);

  // ── a fork in the road ────────────────────────────────────────────────────
  const fork = `${turn.turnKey}:${activePlayer.boardPosition}`;
  const [picked, setPicked] = useState<string | null>(null);
  const chooseWay = async (nodeId: number) => {
    setPicked(fork);
    audioSFX.playPop();
    const answer = await roomStore.send(room.roomId, { action: 'choose_branch', nodeId });
    if (answer?.error) setPicked(null);
  };

  const currentTheme: MapTheme = room.theme || 'forest';
  // The shared version of the breakdown, so the whole room sees the arithmetic
  // and not just whoever rolled. Hidden once it goes stale, otherwise the strip
  // keeps announcing a move that happened several turns ago.
  const roomMove =
    room.lastMove && Date.now() - room.lastMove.at < 20000 ? room.lastMove : null;

  // What this player's roll is already worth, before it is thrown.
  const { heat: pendingHeat, slipstream: pendingSlipstream } = turn.bonus;

  // Bonus chips for the dice overlay, built from the breakdown the roll request
  // returned rather than from the room snapshot, which is still describing the
  // previous player at the moment the dice is thrown.
  const rollBonuses: RollBonus[] = rollMove
    ? [
        ...(rollMove.heat > 0
          ? [{ label: 'HOT STREAK', icon: '🔥', steps: rollMove.heat, color: '#FB923C' }]
          : []),
        ...(rollMove.slipstream > 0
          ? [{ label: 'SLIPSTREAM', icon: '💨', steps: rollMove.slipstream, color: '#34D399' }]
          : []),
      ]
    : [];

  return (
    <div className={immersive
      ? 'relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-slate-950 lg:block lg:h-auto lg:max-w-5xl lg:mx-auto lg:space-y-4 lg:px-4 lg:py-3 lg:pb-28 lg:overflow-visible lg:bg-transparent'
      : 'max-w-5xl mx-auto px-2 sm:px-4 py-3 space-y-4 relative pb-28'}>
      {/* Background Ambient Glow */}
      <div className="absolute top-10 left-1/4 w-72 h-72 bg-cyan-500/15 blur-3xl rounded-full pointer-events-none" />
      <div className="absolute bottom-10 right-1/4 w-80 h-80 bg-partyYellow/15 blur-3xl rounded-full pointer-events-none" />

      {/* Board Background Music */}
      <BackgroundMusic screen="board" />

      {/* Whose turn it is, and how long they have left. Without the clock the
          room has no idea whether to wait or whether the game has stalled. */}
      <div
        className={immersive
          ? 'flex shrink-0 items-center justify-between gap-3 px-3 pb-2 pt-2 relative z-20 lg:px-0 lg:pt-0'
          : 'flex items-center justify-between gap-3 z-20 relative'}
        style={immersive ? { paddingTop: 'max(env(safe-area-inset-top), 0.5rem)' } : undefined}
      >
        <p className="text-xs font-black text-white/80 truncate">
          {canRoll ? 'YOUR ROLL' : `${activePlayer.name.toUpperCase()} IS ROLLING`}
        </p>
        {immersive && (
          <span className="rounded-full border border-white/15 bg-slate-950/75 px-2.5 py-1 font-mono text-[10px] font-black text-partyYellow backdrop-blur lg:hidden">
            {boardProgress(activePlayer.boardPosition)} / {BOARD_LENGTH}
          </span>
        )}
        {secondsLeft !== null && !hasRolled && (
          <span
            className={`font-mono text-xs font-black px-2.5 py-1 rounded-full border ${
              secondsLeft <= 10
                ? 'bg-red-500/20 border-red-500/60 text-red-300 animate-pulse'
                : 'bg-white/5 border-white/15 text-gray-300'
            }`}
          >
            {secondsLeft}s
          </span>
        )}
      </div>

      {/* Last thing the board did, kept on screen after the overlay clears. */}
      {boardEvent && (
        <div className="p-3 rounded-2xl bg-gradient-to-r from-partyYellow via-terracotta to-partyPink text-partyDark font-black text-center text-xs sm:text-sm tracking-wide shadow-xl border border-partyYellow z-20 relative">
          {boardEvent.banner}
        </div>
      )}

      {/* The arithmetic behind the last move, for everyone rather than just the
          player who threw the dice. Spectators never see the dice overlay, so
          without this a token that travels fifteen spaces on a board where the
          faces stop at twelve looks like a glitch. */}
      {roomMove && (roomMove.heat > 0 || roomMove.slipstream > 0) && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-black z-20 relative">
          <span className="text-gray-400">{roomMove.playerName.toUpperCase()} MOVED</span>
          <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/20 text-white">
            {roomMove.base} EARNED
          </span>
          {roomMove.heat > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-400/50 text-orange-300">
              🔥 +{roomMove.heat} STREAK
            </span>
          )}
          {roomMove.slipstream > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300">
              💨 +{roomMove.slipstream} SLIPSTREAM
            </span>
          )}
          <span className="px-2 py-0.5 rounded-full bg-partyYellow text-partyDark">= {roomMove.total}</span>
        </div>
      )}

      {tileMessage && (
        <div className="p-3 rounded-2xl bg-cyan-950/80 border border-partyCyan/40 text-center text-xs sm:text-sm font-bold text-partyCyan animate-fadeIn z-20 relative backdrop-blur-md">
          {tileMessage}
        </div>
      )}

      {turn.error && (
        <div className="p-3 rounded-2xl bg-red-500/20 border border-red-500/50 text-center text-xs font-bold text-red-300 z-20 relative">
          {turn.error}
        </div>
      )}

      {/* Main Clean 3D Map Renderer */}
      <MapRenderer
        theme={currentTheme}
        players={room.players.map(p =>
          (p.id === activePlayer.id && isRolling && preRollPosition !== null)
            ? { ...p, boardPosition: preRollPosition }
            : p
        )}
        activePlayerId={activePlayer.id}
        totalTiles={TOTAL_TILES}
        immersive={immersive}
        // Arriving on the board shows the whole map first; the camera pill
        // switches to following a player from there.
        defaultFollow="map"
      />

      {immersive && (
        <button
          type="button"
          onClick={onOpenActions}
          aria-label="Open board actions"
          title="Board actions"
          className="fixed top-[calc(env(safe-area-inset-top)+0.5rem)] right-3 z-[60] flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-slate-950/85 text-white shadow-xl backdrop-blur active:scale-95 lg:hidden"
          style={{ right: 'max(env(safe-area-inset-right), 0.75rem)' }}
        >
          <MoreVertical className="h-5 w-5 text-partyCyan" />
        </button>
      )}

      {/* Level with the camera pill on the left, so the two corners balance and
          neither covers the road. */}
      {immersive && cornerControls && (
        <div
          className="fixed top-[calc(env(safe-area-inset-top)+3.25rem)] z-[60] lg:hidden"
          style={{ right: 'max(env(safe-area-inset-right), 0.75rem)' }}
        >
          {cornerControls}
        </div>
      )}

      {/* Keep the primary action clear of the camera controls and the system
          navigation gesture area during immersive mobile play. */}
      <div className={`fixed ${immersive ? 'bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] lg:bottom-6' : 'bottom-6'} left-1/2 -translate-x-1/2 z-50 w-full max-w-xs px-4 flex flex-col items-center gap-2`}>
        {notice}

        {/* What the roll is already worth, before it is thrown.
            The dice reveals earned steps rather than a random number, so this
            is knowable in advance — and telling a trailing player the catch-up
            is coming is the difference between rolling and giving up. */}
        {canRoll && !hasRolled && !isRolling && (pendingHeat > 0 || pendingSlipstream > 0) && (
          <div className="flex items-center gap-1.5 text-[10px] font-black">
            {pendingHeat > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-orange-500/25 border border-orange-400/60 text-orange-200">
                🔥 +{pendingHeat} STREAK
              </span>
            )}
            {pendingSlipstream > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/60 text-emerald-200">
                💨 +{pendingSlipstream} SLIPSTREAM
              </span>
            )}
          </div>
        )}

        {!hasRolled ? (
          <button
            onClick={rollDice}
            disabled={isRolling || !canRoll}
            className={`w-full py-4 px-6 rounded-full font-black text-base flex items-center justify-center gap-3 shadow-2xl transition-all transform active:scale-95 border ${
              !canRoll
                ? 'bg-gray-800 text-gray-400 border-gray-700 opacity-60 cursor-not-allowed'
                : isRolling
                ? 'bg-partyYellow text-partyDark border-partyYellow animate-pulse'
                : 'bg-gradient-to-r from-partyYellow via-terracotta to-partyPink text-partyDark border-partyYellow hover:scale-105 glow-yellow'
            }`}
          >
            <Dices className={`w-6 h-6 ${isRolling ? 'animate-spin' : ''}`} />
            <span>{isRolling ? 'ROLLING DICE...' : !canRoll ? 'WAITING FOR TURN...' : 'ROLL DICE'}</span>
          </button>
        ) : (
          canRoll && !holding && (
            <button
              onClick={onNextTurn}
              className="w-full py-4 px-6 rounded-full bg-emerald-500 hover:bg-emerald-400 text-partyDark font-black text-base flex items-center justify-center gap-3 shadow-2xl transition-all transform hover:scale-105 active:scale-95 border border-emerald-300 glow-emerald"
            >
              <span>NEXT TURN</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          )
        )}

        {/* DICE ROLLER OVERLAY */}
        {diceValue !== null && (
          <DiceRoller
            isRolling={isRolling}
            rollId={rollSequence}
            value={diceValue}
            bonuses={rollBonuses}
            onRollComplete={() => {}}
          />
        )}
      </div>

      {room.phase === 'branch_choice' && !walking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md">
          <div className="w-full max-w-md space-y-5 rounded-3xl border border-partyYellow bg-slate-900 p-5 text-center shadow-2xl">
            <h2 className="text-2xl font-black text-white">{canPlay ? 'WHICH WAY?' : 'FORK IN THE ROAD!'}</h2>
            {canPlay ? (
              <ForkCards at={activePlayer.boardPosition} onChoose={chooseWay} busy={picked === fork} />
            ) : (
              <p className="text-gray-300">{activePlayer.name} is choosing which way to go...</p>
            )}
          </div>
        </div>
      )}

      {/* Driven by room.boardEvent, so every player watches the wormhole — not
          just whoever rolled into it. */}
      <TileEventOverlay event={liveEvent} onComplete={() => setSeenEventId(liveEvent?.id ?? null)} />
    </div>
  );
}
