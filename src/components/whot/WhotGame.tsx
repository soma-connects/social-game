'use client';

import dynamic from 'next/dynamic';
import React, { useRef, useState } from 'react';
import { Box, Layers } from 'lucide-react';
import type { Player, RoomState } from '@/lib/types';
import { roomStore } from '@/lib/roomStore';
import { useHand } from '@/lib/table/openHand';
import { CARDS, PILE_SHOWN, SHAPES, WILD, WhotState, fits } from '@/lib/whot/whotRules';
import { useBoardStyle } from '@/lib/chess/boardPreference';
import BackgroundMusic from '../BackgroundMusic';
import Seated from '../stage/Seated';
import SettingUp from '../stage/SettingUp';
import Stage from '../stage/Stage';
import c from '../court/court.module.css';
import type { Person } from '../court/people';
import Chairs, { Chair, OneChair } from '../table/Chairs';
import t from '../table/table.module.css';
import { useAfter, useTableTurns } from '../table/useTableTurns';
import Sheet from '../ui/Sheet';
import ui from '../ui/ui.module.css';
import { title } from '../worlds/fonts';
import WhotFlat, { Shape } from './WhotFlat';
import type { WhotScene, WhotView } from './WhotScene';

const WhotTable3D = dynamic(() => import('./WhotTable3D'), {
  ssr: false,
  loading: () => (
    <>
      <div className={c.window} />
      <p className={c.wait}>Shuffling the cards</p>
    </>
  ),
});

/** How long the table takes to show the last move. */
const showTime = ({ last, seats, over }: WhotState) =>
  last.kind === 'deal' ? seats.length * 5 * 70 + 560 : 560 + Math.min(6, last.drew.reduce((n, d) => n + d.n, 0)) * 140 + (over ? 900 : 0);
const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function WhotGame({ room, myPlayer }: { room: RoomState; myPlayer: Player }) {
  // The room's own spelling of its code. The one in the address may be in small letters, and the hands are locked with this one.
  const { roomId } = room;
  const table = useHand(room.whotState, roomId, myPlayer.id, roomStore.getMyToken(roomId));
  const g = table?.state;
  const [boardStyle, setBoardStyle] = useBoardStyle();
  const [no3D, setNo3D] = useState<string | null>(null);
  const scene = useRef<WhotScene | null>(null);
  /** A card we have laid that the server has not answered yet, on the table it was laid on. */
  const [laid, setLaid] = useState<{ seq: number; id: number } | null>(null);
  /** A Whot card that still needs a shape. */
  const [asking, setAsking] = useState<{ seq: number; id: number } | null>(null);
  /** Why the last tap did nothing. */
  const [hint, setHint] = useState<{ seq: number; text: string } | null>(null);
  const [closed, setClosed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const isHost = !!myPlayer.isHost;
  const settleMs = g ? showTime(g) : 0;
  const { slow, playForThem } = useTableTurns(room, g, !!g?.over, isHost, settleMs);
  const seen = useAfter(g?.over ? g.seq : null, settleMs + 1500);

  if (!g) return <SettingUp game="whot" />;

  const me = g.seats.findIndex((s) => s.playerId === myPlayer.id);
  const pending = laid?.seq === g.seq ? laid.id : null;
  const wild = asking?.seq === g.seq ? asking.id : null;
  const held = me >= 0 ? table.hand : null;
  // Sorted, so the same shapes sit together and a new card is easy to find.
  const hand = held && [...held].filter((id) => id !== pending).sort((a, b) => CARDS[a].shape - CARDS[b].shape || CARDS[a].n - CARDS[b].n);
  const myTurn = me >= 0 && g.turn === me && !g.over && pending === null;
  const can = myTurn && hand ? hand.filter((id) => fits(id, g)) : [];
  const nameOf = (seat: number) => (seat === me ? 'You' : g.seats[seat].name);
  const upName = nameOf(g.turn);

  const send = async (work: Promise<{ error?: string }>) => {
    setBusy(true);
    const { error } = await work;
    setBusy(false);
    if (!error) return;
    setLaid(null);
    setHint({ seq: g.seq, text: error });
  };
  const lay = (id: number, call: number | null) => {
    setAsking(null);
    setLaid({ seq: g.seq, id });
    void send(roomStore.playWhotCard(roomId, g.seq, id, call));
  };
  const onCard = (id: number) => {
    if (!myTurn || busy || !hand?.includes(id)) return;
    if (!fits(id, g)) {
      scene.current?.refuse(id);
      const top = CARDS[g.pile[g.pile.length - 1]];
      return setHint({ seq: g.seq, text: g.pick ? 'Only a two can answer a two.' : g.call !== null ? `You need a ${SHAPES[g.call]} or a Whot card.` : top.shape === WILD ? 'That card does not match.' : `You need a ${SHAPES[top.shape]}, a ${top.n} or a Whot card.` });
    }
    if (CARDS[id].shape === WILD && hand.length > 1) return setAsking({ seq: g.seq, id });
    lay(id, null);
  };
  const onMarket = () => {
    if (!myTurn || busy) return;
    setAsking(null);
    void send(roomStore.goToWhotMarket(roomId, g.seq));
  };

  /** Everybody else, from the left hand of whoever is looking. */
  const others = g.seats.map((_, k) => (Math.max(0, me) + k) % g.seats.length).filter((seat) => seat !== me);
  const view: WhotView = {
    rivals: others.map((seat) => ({ seat, count: g.counts[seat], cards: g.over?.hands[seat] ?? null })),
    hand,
    can,
    canMarket: myTurn && !busy,
    mustMarket: myTurn && !can.length,
    pile: pending === null ? g.pile : [...g.pile, pending].slice(-PILE_SHOWN),
    market: g.market,
    call: g.over || pending !== null ? null : g.call,
    from: g.last.seat,
    deal: g.hand,
    fresh: g.last.kind === 'deal',
    won: g.over ? (g.over.winner === me ? 'us' : 'them') : null,
    people: [
      ...others.map((seat): Person => ({ id: g.seats[seat].playerId, name: g.seats[seat].name, plays: true })),
      ...room.players.filter((p) => p.id !== myPlayer.id && !g.seats.some((s) => s.playerId === p.id)).map((p): Person => ({ id: p.id, name: p.name })),
    ],
  };
  const chair = (seat: number): Chair => ({
    seat: g.seats[seat],
    name: nameOf(seat),
    up: !g.over && g.turn === seat,
    count: seat === me && hand ? hand.length : g.counts[seat],
    means: g.counts[seat] === 1 ? 'card' : 'cards',
    note: !g.over && g.counts[seat] === 1 ? 'Last card' : undefined,
    wins: g.target > 1 ? [g.wins[seat], g.target] : undefined,
  });

  const todo = g.over
    ? g.winner === null
      ? `${nameOf(g.over.winner)} ${g.over.winner === me ? 'win' : 'wins'} this hand.`
      : `${nameOf(g.over.winner)} ${g.over.winner === me ? 'win' : 'wins'}.`
    : wild !== null
      ? 'Which shape do you ask for?'
      : hint?.seq === g.seq
        ? hint.text
        : !myTurn
          ? pending !== null
            ? 'You played.'
            : me < 0
              ? `${upName} to play.`
              : `${upName} ${g.turn === me ? 'are' : 'is'} up.`
          : !g.market
            ? `The market is empty. ${can.length ? 'Play a card, or count the hands.' : 'Count the hands.'}`
            : g.pick
              ? can.length
                ? `Answer with a two, or take ${g.pick}.`
                : `You have to take ${many(g.pick, 'card')}.`
              : g.call !== null
                ? `Play a ${SHAPES[g.call]}${can.length ? '.' : ', or go to the market.'}`
                : can.length
                  ? 'Your turn. Play a raised card.'
                  : 'Nothing fits. Go to the market.';
  const in3D = boardStyle === '3d' && !no3D;
  const showEnd = !!g.over && seen && closed !== g.seq;
  const winner = g.over?.winner ?? 0;

  return (
    <Stage game="whot" table>
      <BackgroundMusic screen="whot" />
      <div className={`${c.hall} select-none`}>
        <div className={c.top}>
          <div className={c.heading} data-wide="true">
            <h2 className={title.className}>{g.over ? `${nameOf(winner)} ${winner === me ? 'win' : 'wins'}` : myTurn ? 'Your turn' : `${upName} is up`}</h2>
            <small>{me < 0 ? 'You are watching' : g.target > 1 ? `First to win ${g.target} hands` : 'First out of cards wins'}</small>
          </div>
          <Chairs room={room} chairs={others.map(chair)} />
        </div>

        {boardStyle === null ? (
          <div className={c.window} />
        ) : in3D ? (
          <WhotTable3D
            view={view}
            label={`Whot table. ${todo}`}
            onCard={onCard}
            onMarket={onMarket}
            onScene={(s) => (scene.current = s)}
            onGiveUp={(reason) => setNo3D(reason === 'slow' ? '3D was running slowly here, so this is the flat table.' : 'This phone could not show the 3D table, so this is the flat one.')}
          />
        ) : (
          <div className={c.window} data-flat="true">
            <WhotFlat view={view} onCard={onCard} onMarket={onMarket} />
          </div>
        )}

        <div className={c.foot}>
          {boardStyle === '3d' && no3D && <p className={`${ui.small} text-center`}>{no3D}</p>}
          <div className={t.mine}>
            {me >= 0 && <OneChair room={room} chair={chair(me)} size={40} />}
            <div className={t.told} aria-live="polite">
              {wild === null && <span>{g.line}</span>}
              <b>{todo}</b>
            </div>
          </div>
          {wild !== null ? (
            <>
              <div className={t.shapes}>
                {SHAPES.map((name, i) => (
                  <button key={name} type="button" onClick={() => lay(wild, i)}>
                    <Shape shape={i} />
                    {name[0].toUpperCase() + name.slice(1)}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setAsking(null)} className={`${ui.link} ${t.keep}`}>
                Keep the card
              </button>
            </>
          ) : (
            <div className={c.row}>
              {slow && !myTurn ? (
                <button type="button" onClick={playForThem} className={ui.soft}>
                  {upName} is taking long. Play for them
                </button>
              ) : (
                <button type="button" onClick={onMarket} disabled={!myTurn || busy} className={myTurn && can.length ? ui.soft : `${ui.go} ${title.className}`}>
                  {myTurn && <Layers className="h-5 w-5" aria-hidden="true" />}
                  {!myTurn ? (me < 0 ? 'Watching' : g.over ? 'Hand over' : `${upName} is up`) : !g.market ? 'Count the hands' : g.pick ? `Take ${many(g.pick, 'card')}` : 'Go to the market'}
                </button>
              )}
              {boardStyle && (
                <button
                  type="button"
                  onClick={() => {
                    setNo3D(null);
                    setBoardStyle(in3D ? 'flat' : '3d');
                  }}
                  aria-label={in3D ? 'Switch to the flat table' : 'Switch to the 3D table'}
                  className={ui.soft}
                >
                  <Box className="h-5 w-5" aria-hidden="true" /> {in3D ? '2D' : '3D'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {showEnd && g.over && (
        <Sheet
          title={g.winner !== null ? (winner === me ? 'You win' : `${nameOf(winner)} wins`) : winner === me ? 'You win this hand' : `${nameOf(winner)} wins this hand`}
          sub={g.over.why === 'checkup' ? 'Check up! No cards left.' : 'The market ran out, so the lowest count wins. Stars count double.'}
          lead={<Seated room={room} seats={[g.seats[winner]]} size={64} />}
          look={{ room: '#2c0d1e', glow: '#ffd166', also: '#a81f45' }}
          onClose={() => setClosed(g.seq)}
        >
          <ul className={t.tally}>
            {g.seats
              .map((s, seat) => ({ s, seat, sum: g.over!.totals[seat] }))
              .sort((a, b) => Number(b.seat === winner) - Number(a.seat === winner) || a.sum - b.sum)
              .map(({ s, seat, sum }) => (
                <li key={s.playerId} data-first={seat === winner}>
                  <Seated room={room} seats={[s]} size={42} />
                  <b>
                    {nameOf(seat)}
                    {g.target > 1 && <small>{many(g.wins[seat], 'hand')} won</small>}
                  </b>
                  <span aria-label={`counted ${sum}`}>{sum}</span>
                </li>
              ))}
          </ul>
          <div className="grid gap-2">
            {g.winner === null ? (
              me >= 0 || isHost ? (
                <button type="button" onClick={() => void send(roomStore.nextWhotHand(roomId, g.seq))} disabled={busy} className={`${ui.go} ${ui.wide} ${title.className}`}>
                  Deal the next hand
                </button>
              ) : (
                <p className={ui.label}>The players deal the next hand.</p>
              )
            ) : isHost ? (
              <>
                <button type="button" onClick={() => void send(roomStore.startWhot(roomId, { bots: g.seats.filter((s) => s.isAi).length, target: g.target, level: g.level }))} disabled={busy} className={`${ui.go} ${ui.wide} ${title.className}`}>
                  Play again
                </button>
                <button type="button" onClick={() => void roomStore.endMatch(roomId)} className={`${ui.soft} ${ui.wide}`}>
                  Back to the lobby
                </button>
              </>
            ) : (
              <p className={ui.label}>The host can start another game or take everybody back to the lobby.</p>
            )}
            <button type="button" onClick={() => setClosed(g.seq)} className={ui.link}>
              Look at the table
            </button>
          </div>
        </Sheet>
      )}
    </Stage>
  );
}
