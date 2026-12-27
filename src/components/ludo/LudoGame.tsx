'use client';

import dynamic from 'next/dynamic';
import React, { useEffect, useState } from 'react';
import { Box, Dices } from 'lucide-react';
import { RoomState, Player } from '@/lib/types';
import { roomStore } from '@/lib/roomStore';
import { audioSFX } from '@/lib/audioFeedback';
import { COLOR_NAMES, LUDO_COLOR_ORDER, canMoveLudoToken, chooseBestLudoMove, getLudoNextPosition, ludoName, nextBotAction } from '@/lib/ludo/ludoRules';
import { showTime, stepOf } from '@/lib/ludo/ludoSteps';
import type { LudoColor } from '@/lib/ludo/ludoTypes';
import { useBoardStyle } from '@/lib/chess/boardPreference';
import BackgroundMusic from '../BackgroundMusic';
import SettingUp from '../stage/SettingUp';
import Seated from '../stage/Seated';
import { plain } from '../room/plain';
import Stage from '../stage/Stage';
import t from '../stage/tables.module.css';
import c from '../court/court.module.css';
import type { Person } from '../court/people';
import Sheet from '../ui/Sheet';
import ui from '../ui/ui.module.css';
import { title } from '../worlds/fonts';
import LudoBoard from './LudoBoard';
import LudoDice from './LudoDice';
import { PAINT, TURNS } from './table';

// Only people who open Ludo on a 3D table download the 3D code.
const LudoBoard3D = dynamic(() => import('./LudoBoard3D'), {
  ssr: false,
  loading: () => (
    <>
      <div className={c.window} />
      <p className={c.wait}>Setting up the board</p>
    </>
  ),
});

interface LudoGameProps {
  room: RoomState;
  myPlayer: Player;
  roomId: string;
}

export default function LudoGame({ room, myPlayer, roomId }: LudoGameProps) {
  const ls = room.ludoState;
  const [boardStyle, setBoardStyle] = useBoardStyle();
  /** Set when this device could not show the 3D table. Not saved: next time may go better. */
  const [no3D, setNo3D] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  /** Bumped to try a bot step again after the server refused it. */
  const [botRetry, setBotRetry] = useState(0);
  /** The last turn whose horses have finished running, so the words never run ahead of the board. */
  const [shown, setShown] = useState({ seq: ls?.seq, text: ls?.lastActionText });
  /** The winner has been read, so the board can be looked at again. */
  const [seenWin, setSeenWin] = useState(false);

  const myColor = ls?.players.find((p) => p.playerId === myPlayer.id)?.color;
  const isMyTurn = !!ls && myColor === ls.activeColor && !ls.winner;
  const settled = shown.seq === ls?.seq;

  useEffect(() => {
    if (!ls || settled) return;
    const timer = window.setTimeout(() => setShown({ seq: ls.seq, text: ls.lastActionText }), showTime(ls));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ls?.seq, settled]);

  // Bots are played by the host's browser and nobody else's. The server only
  // accepts a bot's move from the host, so when every browser tried, everyone
  // but the host was refused and retried in a loop.
  const isHost = !!myPlayer.isHost;
  const botAction = nextBotAction(ls);

  // Keyed on `seq`, which moves on every roll, move and skipped turn — a bot
  // that rolls a six goes again from a state that otherwise looks identical.
  //
  // Nothing in here may be a dependency that the effect itself changes. The
  // first version listed its own busy flag: setting it re-ran the effect, whose
  // cleanup cancelled the timer it had just started, and the flag never cleared.
  // Every bot seat sat there for good.
  useEffect(() => {
    if (!isHost || !botAction || !ls) return;
    let cancelled = false;
    // It waits for the table to finish showing the turn before.
    const timer = setTimeout(async () => {
      const best = botAction === 'move' ? chooseBestLudoMove(ls.tokens[ls.activeColor], ls.diceValue!, ls.tokens) : null;
      if (botAction === 'move' && !best) return;
      const result: { error?: string } | undefined = best ? await roomStore.moveLudoToken(roomId, best.id) : await roomStore.rollLudoDice(roomId);
      // Refused or lost in transit: try the same step again rather than stall.
      if (!cancelled && result?.error) window.setTimeout(() => setBotRetry((n) => n + 1), 2000);
    }, showTime(ls) + 480);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, botAction, ls?.seq, ls?.activeColor, roomId, botRetry]);

  if (!ls) return <SettingUp game="ludo" />;

  const canRoll = isMyTurn && !ls.hasRolled && settled;
  const roll = async () => {
    if (!canRoll || shaking) return;
    setShaking(true);
    await roomStore.rollLudoDice(roomId);
    setShaking(false);
  };
  const mine = myColor ? ls.tokens[myColor] : [];
  const picking = isMyTurn && ls.hasRolled && !!ls.diceValue && settled;
  // Horses on the same square are the same choice, so only one of them is offered.
  const choices = picking
    ? mine
        .filter((token, i) => canMoveLudoToken(token, ls.diceValue!) && mine.findIndex((o) => o.position === token.position) === i)
        .map((token) => ({ id: token.id, to: stepOf(token.color, getLudoNextPosition(token, ls.diceValue!)) }))
    : [];
  const move = (id: number) => {
    if (picking) void roomStore.moveLudoToken(roomId, id);
  };

  const seat = myColor ?? 'red';
  const positions = Object.fromEntries(LUDO_COLOR_ORDER.map((color) => [color, ls.tokens[color].map((token) => token.position)])) as Record<LudoColor, number[]>;
  const face = ls.lastRoll ?? 6;
  const in3D = boardStyle === '3d' && !no3D;
  const over = !!ls.winner && settled;
  const winner = ls.winner ? ls.players.find((p) => p.color === ls.winner) : null;
  const winnerLine = ls.winner && (ls.winner === myColor ? 'You win' : `${ludoName(ls, ls.winner)} wins`);
  const upName = ludoName(ls, ls.activeColor);

  /** The others stand across the table, and everybody else in the room watches from the seats behind. */
  const playing = new Set(ls.players.map((p) => p.playerId));
  const people: Person[] = [
    ...ls.players.filter((p) => p.color !== seat).map((p) => ({ id: p.playerId, name: ludoName(ls, p.color), plays: true })),
    ...room.players.filter((p) => !playing.has(p.id) && p.id !== myPlayer.id).map((p) => ({ id: p.id, name: p.name })),
  ];

  /** Everybody sits at the corner of the screen where their yard is: 0 is ours, and it goes round clockwise. */
  const rider = (place: number) => {
    const p = ls.players.find((s) => (TURNS[s.color] - TURNS[seat] + 4) % 4 === place)!;
    const home = ls.tokens[p.color].filter((token) => token.position === 999).length;
    const { solid, on } = PAINT[p.color];
    return (
      <div className={t.rider} data-up={p.color === ls.activeColor && !ls.winner} style={{ '--ink': solid, '--on-ink': on } as React.CSSProperties}>
        <Seated room={room} seats={[p]} size={40} ink={solid} />
        <div>
          <b>{p.playerId === myPlayer.id ? 'You' : ludoName(ls, p.color)}</b>
          <span role="img" aria-label={`${COLOR_NAMES[p.color]}, ${home} of 4 home`}>
            {ls.tokens[p.color].map((token, i) => (
              <i key={token.id} data-on={i < home} />
            ))}
          </span>
        </div>
      </div>
    );
  };

  const line = over
    ? 'All four horses are home.'
    : canRoll
      ? mine.every((token) => token.position === -1)
        ? 'A six brings a horse out.'
        : (shown.text && plain(shown.text)) || 'Tap the die.'
      : picking
        ? `You rolled ${ls.diceValue}. Tap a horse that glows.`
        : (shown.text && plain(shown.text)) || 'Red rolls first.';

  return (
    <Stage game="ludo" table>
      {/* Track assignment lives in lib/soundtrack.ts. Ludo was sharing the
          lobby's ambient bed, so launching a match changed nothing you
          could hear and the game never felt like it had started. */}
      <BackgroundMusic screen="ludo" />

      <div className={`${c.hall} select-none`}>
        <div className={c.top}>
          <div className={c.heading} data-wide="true">
            <h2 className={title.className}>{over ? winnerLine : isMyTurn ? 'Your turn' : `${upName} is up`}</h2>
            <small>{myColor ? `You ride ${COLOR_NAMES[myColor].toLowerCase()}` : 'You are watching'}</small>
          </div>
          <div className={t.riders}>
            {rider(1)}
            {rider(2)}
          </div>
        </div>

        {boardStyle === null ? (
          <div className={c.window} />
        ) : in3D ? (
          <LudoBoard3D
            view={{ positions, seat, turn: ls.activeColor, canRoll, shaking, choices, face, roller: ls.roller ?? ls.activeColor, roll: ls.rollSeq ?? 0, winner: ls.winner, people }}
            label={`Ludo board. ${over ? winnerLine : `${upName} to play`}`}
            onDie={() => void roll()}
            onPiece={move}
            onGiveUp={(reason) => setNo3D(reason === 'slow' ? '3D was running slowly here, so this is the flat board.' : 'This phone could not show the 3D board, so this is the flat one.')}
          />
        ) : (
          <div className={c.window} data-flat="true">
            <LudoBoard positions={positions} seat={seat} turn={ls.activeColor} choices={choices} afterRoll={ls.rollSeq === ls.seq} onPiece={move} />
          </div>
        )}

        <div className={c.foot}>
          {boardStyle === '3d' && no3D && <p className={`${ui.small} text-center`}>{no3D}</p>}
          <div className={t.riders}>
            {rider(0)}
            {rider(3)}
          </div>
          <p className={t.said} data-line="true" aria-live="polite">
            {line}
          </p>
          <div className={c.row}>
            <button
              type="button"
              onClick={() => {
                if (!in3D) audioSFX.playDiceRoll();
                void roll();
              }}
              disabled={!canRoll || shaking}
              className={`${ui.go} ${title.className}`}
            >
              {canRoll && <Dices className="h-6 w-6" aria-hidden="true" />}
              {over ? winnerLine : canRoll ? (shaking ? 'Rolling' : 'Roll') : picking ? 'Pick a horse' : isMyTurn ? 'Your turn' : myColor ? `${upName} is up` : 'Watching'}
            </button>
            {!in3D && <LudoDice value={face} isRolling={shaking} disabled={!canRoll} ready={canRoll && !shaking} onRoll={() => void roll()} size={52} />}
            {boardStyle && (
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
            )}
          </div>
        </div>
      </div>

      {over && !seenWin && (
        <Sheet
          title={winnerLine}
          sub={`${COLOR_NAMES[ls.winner!]} brought all four horses home.`}
          lead={winner && <Seated room={room} seats={[winner]} size={64} ink={PAINT[winner.color].solid} />}
          look={{ room: PAINT[ls.winner!].deep, glow: '#ffd166', also: PAINT[ls.winner!].solid }}
          onClose={() => setSeenWin(true)}
        >
          <div className="grid gap-2">
            {isHost ? (
              <>
                <button type="button" onClick={() => void roomStore.startLudoMatch(roomId, ls.players.filter((p) => !p.isAi).length)} className={`${ui.go} ${ui.wide} ${title.className}`}>
                  Play again
                </button>
                <button type="button" onClick={() => void roomStore.endMatch(roomId)} className={`${ui.soft} ${ui.wide}`}>
                  Back to the lobby
                </button>
              </>
            ) : (
              <p className={ui.label}>The host can start another game or take everybody back to the lobby.</p>
            )}
            <button type="button" onClick={() => setSeenWin(true)} className={ui.link}>
              Look at the board
            </button>
          </div>
        </Sheet>
      )}
    </Stage>
  );
}
