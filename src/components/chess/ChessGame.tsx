'use client';

import dynamic from 'next/dynamic';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { RoomState, Player } from '@/lib/types';
import { Chess, Square } from 'chess.js';
import { roomStore } from '@/lib/roomStore';
import { getBotMove } from '@/lib/chess/chessEngine';
import { ChessPieceColor, ChessMoveProposal } from '@/lib/chess/chessTypes';
import { interpretUtterance, orderTargets, renamePiece } from '@/lib/chess/voiceChess';
import { speechEngine } from '@/lib/speechService';
import { useUtteranceListener } from '@/hooks/useUtteranceListener';
import { useBoardStyle } from '@/lib/chess/boardPreference';
import ChessBoard, { ChessBoardProps } from './ChessBoard';
import ChessClocks from './ChessClocks';
import NameRoyals, { readSavedRoyals } from './NameRoyals';
import VoiceChessPanel from './VoiceChessPanel';
import PromotionPicker, { PromotionPiece, spokenPromotion } from './PromotionPicker';
import ChessResult from './ChessResult';
import { replay } from '@/lib/chess/chessRules';
import BackgroundMusic from '../BackgroundMusic';
import { audioSFX } from '@/lib/audioFeedback';
import { Box, Flag, RotateCcw, MessageSquare, Check, X, ShieldAlert, Sparkles, Bot, Users, Swords, Trophy, Lightbulb, Handshake } from 'lucide-react';

// Only people who open a chess match on a 3D board download the 3D code.
const ChessBoard3D = dynamic(() => import('./ChessBoard3D'), {
  ssr: false,
  loading: () => (
    <div className="flex w-full max-w-[480px] aspect-[10/9] mx-auto items-center justify-center text-sm font-bold text-cyan-300 animate-pulse">
      Setting up the board...
    </div>
  ),
});

/** How long a spoken move waits before it is played, so "no" can stop it. */
const SPOKEN_MOVE_MS = 2000;
/** A half-heard name must be this close before the piece rises early. */
const EARLY_RISE_SCORE = 0.85;

interface ChessGameProps {
  room: RoomState;
  myPlayer: Player;
  roomId: string;
}

export default function ChessGame({ room, myPlayer, roomId }: ChessGameProps) {
  const cs = room.chessState;

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [boardStyle, setBoardStyle] = useBoardStyle();
  /** A pawn move waiting to be told what the pawn becomes. */
  const [promoting, setPromoting] = useState<{ from: Square; to: Square; fen: string } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [drawNote, setDrawNote] = useState<string | null>(null);
  /** Looking back through a finished game. Null shows how it ended. */
  const [shownPly, setShownPly] = useState<number | null>(null);
  /** Set when this device could not show the 3D board. Not saved: next time may go better. */
  const [no3D, setNo3D] = useState<string | null>(null);

  const chess = useMemo(() => new Chess(cs?.fen || undefined), [cs?.fen]);

  // Determine user's player slot & color
  const myWhiteSlot = cs?.whitePlayers.find((p) => p.playerId === myPlayer.id);
  const myBlackSlot = cs?.blackPlayers.find((p) => p.playerId === myPlayer.id);
  const isSpectator = !myWhiteSlot && !myBlackSlot;
  const myColor: ChessPieceColor = myWhiteSlot ? 'w' : myBlackSlot ? 'b' : 'w';

  const isMyTurn = !isSpectator && cs?.turn === myColor;
  const is2v2Mode = cs?.mode === '2v2';
  const isVsAi = cs?.mode === 'vs_ai';

  // Proposal for my team (if 2v2)
  const myTeamProposal = myColor === 'w' ? cs?.proposals.w : cs?.proposals.b;
  const opponentProposal = myColor === 'w' ? cs?.proposals.b : cs?.proposals.w;

  // Compute legal destination squares for the selected piece
  const validDestinations = useMemo<Square[]>(() => {
    if (!selectedSquare || !isMyTurn) return [];
    const moves = chess.moves({ square: selectedSquare, verbose: true });
    // A promotion is four moves to the same square.
    return [...new Set(moves.map((m) => m.to as Square))];
  }, [chess, selectedSquare, isMyTurn]);

  // ── Voice Chess ───────────────────────────────────────────────────────────
  const voice = cs?.voice ?? null;
  const flipBoard = myColor === 'b' && !isSpectator;
  const [micOn, setMicOn] = useState(false);
  const [naming, setNaming] = useState(false);
  const [heard, setHeard] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  /** When a spoken "no" last stopped a move. */
  const stoppedAt = useRef(0);
  const [pending, setPending] = useState<{ from: Square; to: Square; label: string; fen: string } | null>(null);

  const canName =
    !!voice && !isSpectator && !cs?.winner && (cs?.history.length ?? 0) <= (myColor === 'w' ? 0 : 1);

  /** Names worth warning the recogniser about: mine, and any I could capture. */
  const keyterms = useMemo(() => {
    if (!voice || !isMyTurn) return [];
    const enemy = voice.names[myColor === 'w' ? 'b' : 'w'];
    const takeable = chess.moves({ verbose: true }).map((m) => enemy[m.to]?.name);
    return [...new Set([...Object.values(voice.names[myColor]).map((p) => p.name), ...takeable])].filter(
      (n): n is string => !!n
    );
  }, [voice, isMyTurn, myColor, chess]);

  const isPromotion = (from: string, to: string) =>
    chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to && m.promotion);

  const handleUtterance = (text: string, settled: boolean) => {
    if (!voice || !cs || !isMyTurn) return;
    setHeard(text);

    if (promoting) {
      const piece = settled ? spokenPromotion(text) : null;
      if (piece) void promote(piece);
      return;
    }

    const command = interpretUtterance(text, {
      own: voice.names[myColor],
      enemy: voice.names[myColor === 'w' ? 'b' : 'w'],
      moves: chess.moves({ verbose: true }).map((m) => ({ from: m.from, to: m.to })),
      selected: selectedSquare,
      flipped: flipBoard,
    });

    // While a move is counting down only "no" matters, and it works at once:
    // waiting for the end of the sentence could lose the race.
    if (pending) {
      if (command.kind === 'cancel') {
        stoppedAt.current = Date.now();
        setPending(null);
        setHint('Stopped. Say another number, or call someone else.');
      }
      return;
    }

    if (!settled) {
      if (command.kind === 'select' && command.score >= EARLY_RISE_SCORE) setSelectedSquare(command.square as Square);
      return;
    }

    switch (command.kind) {
      case 'select':
        setHint(null);
        setSelectedSquare(command.square as Square);
        audioSFX.playTap();
        break;
      case 'move': {
        const victim = chess.get(command.to as Square) ? voice.names[myColor === 'w' ? 'b' : 'w'][command.to]?.name : null;
        const mover = voice.names[myColor][command.from]?.name ?? 'Piece';
        setHint(null);
        setSelectedSquare(command.from as Square);
        if (isPromotion(command.from, command.to)) {
          setPromoting({ from: command.from as Square, to: command.to as Square, fen: cs.fen });
          break;
        }
        setPending({
          from: command.from as Square,
          to: command.to as Square,
          label: victim ? `${mover} takes ${victim} on ${command.to.toUpperCase()}` : `${mover} to ${command.to.toUpperCase()}`,
          fen: cs.fen,
        });
        break;
      }
      case 'cancel':
        // The finished version of the "no" already acted on, not a second one.
        if (Date.now() - stoppedAt.current < 2500) break;
        setHint(null);
        setSelectedSquare(null);
        break;
      case 'stuck':
        setHint(`${command.name} cannot move right now.`);
        break;
      case 'unsure':
        setHint(`Did you mean ${command.names.join(' or ')}?`);
        break;
      case 'bad_square':
        setHint(`${command.name} cannot go to ${command.said.toUpperCase()}.`);
        break;
      case 'none':
        setHint(selectedSquare ? 'Say one of the numbers on the board.' : 'No piece by that name. Try again.');
        break;
    }
  };

  const { connected } = useUtteranceListener({
    roomId,
    active: micOn && !!voice && isMyTurn && !cs?.winner && !naming,
    keyterms,
    onUtterance: handleUtterance,
    onStopped: (error) => {
      setMicOn(false);
      setHint(error ? error.message : 'The mic stopped. Tap it to carry on.');
    },
  });

  // Plays the spoken move once the moment to say "no" has passed.
  useEffect(() => {
    if (!pending) return;
    if (pending.fen !== cs?.fen || cs?.winner) {
      setPending(null);
      return;
    }
    const timer = setTimeout(async () => {
      setPending(null);
      setSelectedSquare(null);
      setHeard('');
      const res = await roomStore.makeChessMove(roomId, myPlayer.id, pending.from, pending.to);
      if (res?.error) setHint(res.error);
      else audioSFX.playChoiSuccess();
    }, SPOKEN_MOVE_MS);
    return () => clearTimeout(timer);
  }, [pending, cs?.fen, cs?.winner, roomId, myPlayer.id]);

  // What was said about the last position means nothing in this one.
  useEffect(() => {
    setHeard('');
    setHint(null);
    setPromoting(null);
    setConfirmResign(false);
    setDrawNote(null);
    setShownPly(null);
  }, [cs?.fen, cs?.winner]);

  // Bring back the king and queen this player named last time.
  const royalsRestored = useRef(false);
  useEffect(() => {
    if (!canName || !voice || royalsRestored.current) return;
    royalsRestored.current = true;
    // There the king and queen are people in the room, which is the joke.
    if (voice.nameSet === 'friends') return;
    const rank = myColor === 'w' ? 1 : 8;
    void (async () => {
      const saved = readSavedRoyals();
      for (const piece of ['k', 'q'] as const) {
        const draft = saved[piece];
        if (!draft) continue;
        // Checked here first: a clash with this set of names is nobody's
        // mistake, so it should not surface as a room error.
        const square = `${piece === 'k' ? 'e' : 'd'}${rank}`;
        if (renamePiece(voice, myColor, square, draft.name, draft.heard).status === 'ok') await roomStore.nameChessPiece(roomId, piece, draft.name, draft.heard);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canName, roomId]);

  const playArea = useRef<HTMLDivElement>(null);

  const toggleMic = async () => {
    if (micOn) {
      setMicOn(false);
      return;
    }
    setHint(null);
    speechEngine.setMuted(false);
    const blocked = await speechEngine.probeMicPermission();
    if (blocked) {
      setHint(blocked.message);
      return;
    }
    setMicOn(true);
    // On a short phone, brings the mic and the whole board into view together.
    playArea.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  /**
   * Drives the computer opponent.
   *
   * Only the host runs this. Every client in the room was previously computing
   * a bot move and posting it the moment it became Black's turn, so a room with
   * two people watching submitted the bot's move two or three times — and the
   * server accepted all of them, because vs_ai mode skipped the turn check.
   */
  const drivesBot = room.hostId === myPlayer.id;

  useEffect(() => {
    if (!isVsAi || !drivesBot || !cs || cs.turn !== 'b' || cs.winner) return;

    let cancelled = false;
    setIsAiThinking(true);

    const timer = setTimeout(async () => {
      try {
        const botMove = getBotMove(cs.fen, cs.botDifficulty || 'navigator');
        if (botMove && !cancelled) {
          await roomStore.makeChessMove(roomId, myPlayer.id, botMove.from, botMove.to, botMove.promotion);
          audioSFX.playPop();
        }
      } catch (e) {
        console.error('Bot move failed:', e);
      } finally {
        if (!cancelled) setIsAiThinking(false);
      }
    }, 800 + Math.random() * 600);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isVsAi, drivesBot, cs?.fen, cs?.turn, cs?.winner, roomId, cs?.botDifficulty, myPlayer.id]);

  /** Plays a move, or in 2v2 puts it to your teammate. */
  const playMove = async (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (is2v2Mode) {
      const attempt = chess.moves({ square: from, verbose: true }).find((m) => m.to === to && m.promotion === promotion);
      await roomStore.proposeChessMove(roomId, myPlayer.id, from, to, attempt?.san, promotion);
      audioSFX.playTap();
    } else {
      await roomStore.makeChessMove(roomId, myPlayer.id, from, to, promotion);
      audioSFX.playChoiSuccess();
    }
  };

  const promote = async (piece: PromotionPiece) => {
    if (!promoting || !cs || promoting.fen !== cs.fen) return;
    setPromoting(null);
    setSelectedSquare(null);
    await playMove(promoting.from, promoting.to, piece);
  };

  // Handle Square Selection and Moves
  const handleSquareClick = useCallback(
    async (sq: Square) => {
      if (!cs || cs.winner || !isMyTurn) return;
      // A tap always overrules a spoken move that is still counting down.
      setPending(null);

      const piece = chess.get(sq);

      // If clicking own piece, select it
      if (piece && piece.color === myColor) {
        setSelectedSquare(sq);
        return;
      }

      // If we already had a square selected and clicked a legal destination:
      if (selectedSquare && validDestinations.includes(sq)) {
        const from = selectedSquare;
        const to = sq;
        if (isPromotion(from, to)) {
          setPromoting({ from, to, fen: cs.fen });
          return;
        }
        setSelectedSquare(null);
        await playMove(from, to);
      } else {
        setSelectedSquare(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cs?.winner, cs?.fen, isMyTurn, chess, myColor, selectedSquare, validDestinations, is2v2Mode, roomId, myPlayer.id]
  );

  // Confirm teammate's proposal in 2v2
  const handleConfirmProposal = async () => {
    if (!myTeamProposal) return;
    await roomStore.makeChessMove(roomId, myPlayer.id, myTeamProposal.from, myTeamProposal.to, myTeamProposal.promotion);
    audioSFX.playChoiSuccess();
  };

  /** Either partner can withdraw a suggestion — otherwise a pair who disagree
   *  are stuck staring at a move neither of them wants to play. */
  const handleClearProposal = async () => {
    await roomStore.clearChessProposal(roomId, myPlayer.id);
    audioSFX.playTap();
  };

  const flagReported = useRef(false);
  const handleFlagFall = useCallback(() => {
    // Either player may report it as well as the host, who might have left. The
    // server checks the clock itself, and the first report ends the game.
    if (flagReported.current || (!drivesBot && isSpectator)) return;
    flagReported.current = true;
    // A moment's grace, since this phone's clock can run ahead of the server's.
    setTimeout(async () => {
      const res = await roomStore.chessTimeout(roomId);
      if (res?.error) flagReported.current = false;
    }, drivesBot ? 400 : 1200);
  }, [drivesBot, isSpectator, roomId]);

  // A new position means a new clock, so the guard resets.
  useEffect(() => {
    flagReported.current = false;
  }, [cs?.fen]);

  // Names for clocks
  const whiteName = cs?.whitePlayers.map((p) => p.name).join(' & ') || 'White';
  const blackName = cs?.blackPlayers.map((p) => p.name).join(' & ') || 'Black';

  if (!cs) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center glass-card rounded-2xl">
        <p className="text-cyan-400 font-bold">Connecting to Chess Arena...</p>
      </div>
    );
  }

  const plies = cs.history.length;
  const ply = cs.winner ? shownPly ?? plies : plies;
  const lookingBack = ply < plies;
  const past = lookingBack ? replay(cs.history, ply) : null;
  const pastMove = past?.history({ verbose: true }).pop();

  const offer = cs.winner ? null : cs.drawOffer ?? null;
  const offeredToMe = !!offer && !isSpectator && offer !== myColor;
  const names = { w: whiteName, b: blackName };
  const result = cs.winner && {
    title: cs.winner === 'draw' ? "It's a draw" : `${names[cs.winner]} ${(cs.winner === 'w' ? cs.whitePlayers : cs.blackPlayers).length > 1 ? 'win' : 'wins'}!`,
    reason: cs.winReason === 'Timeout' ? 'The other side ran out of time' : cs.winReason === 'Resignation' ? 'The other side resigned' : cs.winReason ?? '',
  };

  const offerDraw = async () => {
    const res = await roomStore.offerChessDraw(roomId);
    setDrawNote(res?.error ?? null);
  };

  const boardProps: ChessBoardProps = past
    ? {
        fen: past.fen(),
        myColor,
        isMyTurn: false,
        selectedSquare: null,
        validDestinations: [],
        lastMove: pastMove ? { from: pastMove.from, to: pastMove.to } : null,
        onSquareClick: () => {},
        flipBoard,
      }
    : {
    fen: cs.fen,
    myColor,
    isMyTurn,
    selectedSquare,
    validDestinations,
    proposal: myTeamProposal,
    lastMove: cs.lastMove,
    onSquareClick: handleSquareClick,
    flipBoard,
    voice: voice && {
      names: voice.names,
      side: isSpectator ? cs.turn : myColor,
      numbered: orderTargets(validDestinations, flipBoard),
      called: pending?.to ?? null,
    },
      };

  return (
    <div className={`flex flex-col items-center w-full max-w-lg mx-auto px-2 select-none ${
      voice ? 'space-y-2 lg:space-y-4 lg:py-4' : 'space-y-3 lg:space-y-4 lg:py-4'
    }`}>
      {/* Chess had no music at all. Deliberately the sparsest track in the set —
          this screen is thinking time, and a busy loop turns irritating fast. */}
      <BackgroundMusic screen="chess" />
      {/* Game Mode Badge & Status Header */}
      <div className="flex items-center justify-between gap-2 w-full px-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 uppercase tracking-widest">
            {cs.mode === 'vs_ai' ? (
              <><Bot className="w-3.5 h-3.5" /> VS AI ({cs.botDifficulty})</>
            ) : cs.mode === '2v2' ? (
              <><Users className="w-3.5 h-3.5" /> 2v2 Consultation</>
            ) : (
              <><Swords className="w-3.5 h-3.5" /> 1v1 Duel</>
            )}
          </span>
          {isSpectator && (
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
              Spectator
            </span>
          )}
        </div>

        {/* Turn Indicator */}
        <div className="flex items-center gap-2">
          {boardStyle && (
            <button
              onClick={() => {
                setNo3D(null);
                setBoardStyle(boardStyle === '3d' && !no3D ? 'flat' : '3d');
              }}
              aria-label={boardStyle === '3d' && !no3D ? 'Switch to the flat board' : 'Switch to the 3D board'}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-slate-900 px-2.5 text-[11px] font-black text-slate-200 active:scale-95"
            >
              <Box className="h-3.5 w-3.5" /> {boardStyle === '3d' && !no3D ? '2D' : '3D'}
            </button>
          )}
          {cs.winner ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 bg-amber-500/20 px-3 py-1 rounded-lg border border-amber-500/30 animate-pulse">
              <Trophy className="w-3.5 h-3.5" /> GAME OVER
            </span>
          ) : (
            <span className="text-xs font-bold text-slate-300">
              {isMyTurn ? (
                <span className="font-black text-emerald-300">YOUR TURN</span>
              ) : (
                <>Turn: <span className="font-black text-cyan-400">{cs.turn === 'w' ? 'WHITE' : 'BLACK'}</span></>
              )}
            </span>
          )}
        </div>
      </div>

      {/* Clocks. Only the host reports a flag fall — every client watches the
          same countdown, so letting all of them report it would fire the same
          action once per person in the room. */}
      <ChessClocks
        clocks={cs.clocks}
        activeColor={cs.turn}
        whiteName={whiteName}
        blackName={blackName}
        onFlagFall={handleFlagFall}
      />

      {/* 2v2 Teammate Consultation Prompt (if any) */}
      {is2v2Mode && myTeamProposal && (
        <div className="w-full bg-gradient-to-r from-purple-900/50 to-indigo-900/50 border border-purple-400/40 rounded-xl p-3 flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-300 animate-spin" />
            <div className="text-xs text-purple-200">
              <span className="font-bold text-white">{myTeamProposal.proposerName}</span> proposes move{' '}
              <span className="font-mono font-black text-amber-300 text-sm px-1.5 py-0.5 bg-black/40 rounded">
                {myTeamProposal.san || `${myTeamProposal.from}→${myTeamProposal.to}`}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {myTeamProposal.proposerId !== myPlayer.id && (
              <button
                onClick={handleConfirmProposal}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-lg transition active:scale-95 shadow-md shadow-emerald-500/20"
              >
                <Check className="w-3.5 h-3.5" /> PLAY IT
              </button>
            )}
            <button
              onClick={handleClearProposal}
              title="Withdraw this suggestion"
              className="flex items-center gap-1 px-2.5 py-1.5 border border-white/15 hover:border-white/35 text-slate-300 font-bold text-xs rounded-lg transition active:scale-95"
            >
              <X className="w-3.5 h-3.5" />
              {myTeamProposal.proposerId === myPlayer.id ? 'CANCEL' : 'NO'}
            </button>
          </div>
        </div>
      )}

      {/* The mic sits above the board: below it, it could be off
          the bottom of a phone, which is no place for the main control of a voice game. */}
      <div ref={playArea} className="w-full space-y-2 scroll-my-3">
        {voice && !cs.winner && !isSpectator && (
          naming && canName ? (
            <NameRoyals
              roomId={roomId}
              king={voice.names[myColor][myColor === 'w' ? 'e1' : 'e8']}
              queen={voice.names[myColor][myColor === 'w' ? 'd1' : 'd8']}
              onClose={() => setNaming(false)}
            />
          ) : (
            <VoiceChessPanel
              micOn={micOn}
              connected={connected}
              isMyTurn={isMyTurn}
              selectedName={selectedSquare ? voice.names[myColor][selectedSquare]?.name ?? null : null}
              heard={heard}
              firstSquare={orderTargets(validDestinations, flipBoard)[0] ?? null}
              hint={hint}
              pending={pending && { key: `${pending.from}${pending.to}`, label: pending.label }}
              pendingMs={SPOKEN_MOVE_MS}
              canName={canName}
              onToggleMic={() => void toggleMic()}
              onCancelPending={() => setPending(null)}
              onOpenNaming={() => setNaming(true)}
            />
          )
        )}

        {/* Chess Board */}
        <div className="relative w-full">
        {boardStyle === null ? (
          <div className="w-full max-w-[480px] aspect-[10/9] mx-auto" />
        ) : boardStyle === '3d' && !no3D ? (
          <ChessBoard3D
            {...boardProps}
            fallen={!lookingBack && cs.winner && cs.winner !== 'draw' && /checkmate|resign/i.test(cs.winReason ?? '') ? (cs.winner === 'w' ? 'b' : 'w') : null}
            fast={cs.timeControl === 'bullet_1m' || cs.timeControl === 'blitz_3m'}
            onGiveUp={(reason) =>
              setNo3D(reason === 'slow' ? '3D was running slowly here, so this is the flat board.' : 'This phone could not show the 3D board, so this is the flat one.')
            }
          />
        ) : (
          <ChessBoard {...boardProps} />
        )}
        {promoting && !cs.winner && (
          <PromotionPicker color={myColor} canSay={micOn} onPick={(piece) => void promote(piece)} onCancel={() => setPromoting(null)} />
        )}
        </div>
        {boardStyle === '3d' && no3D && <p className="text-center text-xs text-slate-400">{no3D}</p>}
      </div>

      {offeredToMe && (
        <div role="alert" className="flex w-full items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-slate-900 p-3">
          <p className="text-sm font-bold text-white">{names[offer!]} {(offer === 'w' ? cs.whitePlayers : cs.blackPlayers).length > 1 ? 'offer' : 'offers'} a draw</p>
          <div className="flex shrink-0 gap-2">
            <button onClick={() => void offerDraw()} className="rounded-lg bg-emerald-400 px-3 py-2 text-xs font-black text-slate-950 active:scale-95">ACCEPT</button>
            <button onClick={() => void roomStore.declineChessDraw(roomId)} className="rounded-lg border border-white/25 px-3 py-2 text-xs font-black text-white active:scale-95">NO</button>
          </div>
        </div>
      )}

      {result && (
        <ChessResult
          title={result.title}
          reason={result.reason}
          plies={plies}
          ply={ply}
          tournamentId={room.tournament?.id}
          onPly={(next) => setShownPly(next >= plies ? null : next)}
          onRematch={
            drivesBot
              ? () => void roomStore.startChessMatch(roomId, cs.mode, cs.timeControl, cs.botDifficulty, voice?.nameSet ?? null)
              : null
          }
        />
      )}

      {!result && voice?.lastLine && (
        <p className="text-sm text-center font-bold text-cyan-200">{voice.lastLine}</p>
      )}

      {/* Move History / SAN ticker */}
      <div className="w-full flex items-center gap-2 overflow-x-auto py-1 px-2 rounded-lg bg-slate-950/60 border border-white/5 text-xs text-slate-400 no-scrollbar">
        <span className="font-bold text-slate-500 flex-shrink-0">MOVES:</span>
        {cs.history.length === 0 && <span className="italic text-slate-600">No moves yet</span>}
        {cs.history.map((san, idx) => (
          <span key={idx} className="font-mono text-slate-300 flex-shrink-0">
            {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.` : ''} <span className="font-bold text-cyan-300">{san}</span>
          </span>
        ))}
      </div>

      {drawNote && !cs.winner && <p className="text-center text-xs font-bold text-amber-200">{drawNote}</p>}

      {/* Action Footer */}
      {!cs.winner && !isSpectator && (
        <div className="flex items-center justify-between w-full px-2 pt-2">
          {confirmResign ? (
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              Give up this game?
              <button onClick={() => void roomStore.resignChess(roomId, myPlayer.id)} className="rounded-lg bg-red-500 px-3 py-2 text-xs font-black text-white active:scale-95">YES, RESIGN</button>
              <button onClick={() => setConfirmResign(false)} className="rounded-lg border border-white/25 px-3 py-2 text-xs font-black text-white active:scale-95">NO</button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setConfirmResign(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-bold transition active:scale-95"
              >
                <Flag className="w-3.5 h-3.5" /> Resign
              </button>
              {!isVsAi && !offeredToMe && (
                <button
                  onClick={() => void (offer ? roomStore.declineChessDraw(roomId) : offerDraw())}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 bg-slate-800 text-slate-100 text-xs font-bold transition active:scale-95"
                >
                  <Handshake className="w-3.5 h-3.5" /> {offer ? 'Draw offered. Cancel' : 'Offer draw'}
                </button>
              )}
            </div>
          )}
          {is2v2Mode && (
            <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 italic">
              <Lightbulb className="w-3.5 h-3.5 shrink-0" /> Tip: Click pieces to propose moves to your teammate!
            </p>
          )}
        </div>
      )}
    </div>
  );
}
