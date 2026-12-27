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
import PromotionPicker from './PromotionPicker';
import ChessResult from './ChessResult';
import { replay } from '@/lib/chess/chessRules';
import { PromotionPiece, spokenPromotion } from '@/lib/chess/promotion';
import BackgroundMusic from '../BackgroundMusic';
import { audioSFX } from '@/lib/audioFeedback';
import { Box, Flag, Handshake } from 'lucide-react';
import SettingUp from '../stage/SettingUp';
import Stage from '../stage/Stage';
import t from '../stage/tables.module.css';
import c from '../court/court.module.css';
import type { Person } from '../court/people';
import Seated from '../stage/Seated';
import ui from '../ui/ui.module.css';
import { title } from '../worlds/fonts';

// Only people who open a chess match on a 3D board download the 3D code.
const ChessBoard3D = dynamic(() => import('./ChessBoard3D'), {
  ssr: false,
  loading: () => (
    <>
      <div className={c.window} />
      <p className={c.wait}>Setting up the board</p>
    </>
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

  // Names for clocks. The computer's level is already in the line at the top.
  const called = (p: { name: string; isAi?: boolean }) => (p.isAi ? p.name.replace(/ \(.*\)$/, '') : p.name);
  const whiteName = cs?.whitePlayers.map(called).join(' and ') || 'White';
  const blackName = cs?.blackPlayers.map(called).join(' and ') || 'Black';

  if (!cs) return <SettingUp game="chess" />;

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

  const in3D = boardStyle === '3d' && !no3D;
  /** Whoever sits opposite stands across the board. Everybody else in the room watches from the seats behind. */
  const across = flipBoard ? cs.whitePlayers : cs.blackPlayers;
  const seated = new Set([...cs.whitePlayers, ...cs.blackPlayers].map((p) => p.playerId));
  const people: Person[] = [
    ...across.map((p) => ({ id: p.playerId, name: called(p), plays: true })),
    ...room.players.filter((p) => !seated.has(p.id) && p.id !== myPlayer.id).map((p) => ({ id: p.id, name: p.name })),
  ];
  const kind = cs.mode === 'vs_ai' ? `Against the computer, ${cs.botDifficulty}` : cs.mode === '2v2' ? 'Two against two' : 'One on one';
  const moves = Array.from({ length: Math.ceil(cs.history.length / 2) }, (_, i) => cs.history.slice(i * 2, i * 2 + 2));

  const viewButton = boardStyle && (
    <button
      type="button"
      onClick={() => {
        setNo3D(null);
        setBoardStyle(in3D ? 'flat' : '3d');
      }}
      aria-label={in3D ? 'Switch to the flat board' : 'Switch to the 3D board'}
      className={ui.soft}
    >
      <Box className="h-5 w-5" aria-hidden="true" /> {in3D ? '2D' : '3D'}
    </button>
  );

  return (
    <Stage game="chess" table>
      {/* Chess had no music at all. Deliberately the sparsest track in the set —
          this screen is thinking time, and a busy loop turns irritating fast. */}
      <BackgroundMusic screen="chess" />
      {/* Only the host reports a flag fall — every client watches the
          same countdown, so letting all of them report it would fire the same
          action once per person in the room. */}
      <ChessClocks
        clocks={cs.clocks}
        activeColor={cs.turn}
        whiteName={cs.whitePlayers.map(called).join(', ') || whiteName}
        blackName={cs.blackPlayers.map(called).join(', ') || blackName}
        faces={{ w: <Seated room={room} seats={cs.whitePlayers} />, b: <Seated room={room} seats={cs.blackPlayers} /> }}
        near={flipBoard ? 'b' : 'w'}
        note={isMyTurn ? 'Your move' : isAiThinking ? 'Thinking' : undefined}
        onFlagFall={handleFlagFall}
      >
        {({ far, near }) => (
          <div className={`${c.hall} select-none`}>
            <div className={c.top}>
              <div className={c.heading} data-wide="true">
                <h2 className={title.className}>{cs.winner ? 'Game over' : isMyTurn ? 'Your move' : `${names[cs.turn]} to move`}</h2>
                <small>
                  {kind}
                  {isSpectator && '. You are watching'}
                </small>
              </div>
              <div className={c.row} data-lifted="true">
                {far}
                {viewButton}
              </div>

              {/* 2v2: a partner's idea, waiting for the other one */}
              {is2v2Mode && myTeamProposal && (
                <div className={t.ask}>
                  <p>
                    {myTeamProposal.proposerId === myPlayer.id ? 'You' : myTeamProposal.proposerName} suggested <b>{myTeamProposal.san || `${myTeamProposal.from} to ${myTeamProposal.to}`}</b>
                  </p>
                  <span>
                    {myTeamProposal.proposerId !== myPlayer.id && (
                      <button type="button" onClick={handleConfirmProposal} data-tone="yes">
                        Play it
                      </button>
                    )}
                    <button type="button" onClick={handleClearProposal} title="Withdraw this suggestion">
                      {myTeamProposal.proposerId === myPlayer.id ? 'Take it back' : 'No'}
                    </button>
                  </span>
                </div>
              )}
            </div>

            {boardStyle === null ? (
              <div className={c.window} />
            ) : in3D ? (
              <ChessBoard3D
                {...boardProps}
                people={people}
                fallen={!lookingBack && cs.winner && cs.winner !== 'draw' && /checkmate|resign/i.test(cs.winReason ?? '') ? (cs.winner === 'w' ? 'b' : 'w') : null}
                fast={cs.timeControl === 'bullet_1m' || cs.timeControl === 'blitz_3m'}
                onGiveUp={(reason) =>
                  setNo3D(reason === 'slow' ? '3D was running slowly here, so this is the flat board.' : 'This phone could not show the 3D board, so this is the flat one.')
                }
              />
            ) : (
              <div className={c.window} data-flat="true">
                <ChessBoard {...boardProps} />
              </div>
            )}

            {/* Everything you press sits under your thumb: the mic of Voice Chess, then your own clock, then the rest. */}
            <div ref={playArea} className={c.foot}>
              {boardStyle === '3d' && no3D && <p className={`${ui.small} text-center`}>{no3D}</p>}
              {offeredToMe && (
                <div role="alert" className={t.ask}>
                  <p>
                    {names[offer!]} {(offer === 'w' ? cs.whitePlayers : cs.blackPlayers).length > 1 ? 'offer' : 'offers'} a draw
                  </p>
                  <span>
                    <button type="button" onClick={() => void offerDraw()} data-tone="yes">
                      Accept
                    </button>
                    <button type="button" onClick={() => void roomStore.declineChessDraw(roomId)}>
                      No
                    </button>
                  </span>
                </div>
              )}
              {voice && !cs.winner && !isSpectator && (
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
              )}
              {!result && voice?.lastLine && <p className={t.said}>{voice.lastLine}</p>}
              {is2v2Mode && !cs.winner && !isSpectator && isMyTurn && !myTeamProposal && <p className={t.said}>Tap a piece to suggest a move to your partner.</p>}
              {near}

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

              {moves.length > 0 && (
                <div className={t.moves} aria-label="Moves so far">
                  {moves.map((pair, i) => (
                    <span key={i}>
                      <small>{i + 1}</small> {pair.join(' ')}
                    </span>
                  ))}
                </div>
              )}
              {drawNote && !cs.winner && <p className={t.said}>{drawNote}</p>}

              {!cs.winner &&
                !isSpectator &&
                (confirmResign ? (
                  <div className={t.ask}>
                    <p>Give up this game?</p>
                    <span>
                      <button type="button" onClick={() => void roomStore.resignChess(roomId, myPlayer.id)} data-tone="stop">
                        Yes, resign
                      </button>
                      <button type="button" onClick={() => setConfirmResign(false)}>
                        No
                      </button>
                    </span>
                  </div>
                ) : (
                  <div className={t.acts}>
                    <button type="button" onClick={() => setConfirmResign(true)} className={ui.soft}>
                      <Flag className="h-5 w-5" aria-hidden="true" /> Resign
                    </button>
                    {!isVsAi && !offeredToMe && (
                      <button type="button" onClick={() => void (offer ? roomStore.declineChessDraw(roomId) : offerDraw())} className={ui.soft}>
                        <Handshake className="h-5 w-5" aria-hidden="true" /> {offer ? 'Take back the draw' : 'Offer a draw'}
                      </button>
                    )}
                  </div>
                ))}
            </div>

            {voice && !cs.winner && !isSpectator && naming && canName && (
              <NameRoyals
                roomId={roomId}
                king={voice.names[myColor][myColor === 'w' ? 'e1' : 'e8']}
                queen={voice.names[myColor][myColor === 'w' ? 'd1' : 'd8']}
                onClose={() => setNaming(false)}
              />
            )}
            {promoting && !cs.winner && (
              <PromotionPicker color={myColor} canSay={micOn} onPick={(piece) => void promote(piece)} onCancel={() => setPromoting(null)} />
            )}
          </div>
        )}
      </ChessClocks>
    </Stage>
  );
}
