'use client';

import dynamic from 'next/dynamic';
import React, { useEffect, useRef, useState } from 'react';
import { Box, Shuffle } from 'lucide-react';
import type { Player, RoomState } from '@/lib/types';
import { roomStore } from '@/lib/roomStore';
import { useHand } from '@/lib/table/openHand';
import { fetchWords } from '@/lib/words/clientWords';
import { hasWords } from '@/lib/words/dictionary';
import { EMPTY_BOARD, MIDDLE, POINTS, Placed, RACK, TILES, WordsState, judge } from '@/lib/words/wordsRules';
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
import WordsFlat from './WordsFlat';
import type { WordsScene, WordsView } from './WordsScene';

const WordsTable3D = dynamic(() => import('./WordsTable3D'), {
  ssr: false,
  loading: () => (
    <>
      <div className={c.window} />
      <p className={c.wait}>Filling the bag</p>
    </>
  ),
});

interface Cursor {
  square: number;
  across: boolean;
}
/** What we are trying out. The server knows nothing about it until Play. */
interface Draft {
  /** The move it belongs to. Once the table moves on it is thrown away. */
  seq: number;
  placed: Placed[];
  picked: number | null;
  cursor: Cursor | null;
  swap: number[] | null;
  passing: boolean;
  /** A blank on its way to a square, waiting for a letter. */
  blank: { tile: number; square: number; carried: boolean } | null;
  hint: string | null;
}
const EMPTY = { placed: [], picked: null, cursor: null, swap: null, passing: false, blank: null, hint: null };

const showTime = ({ last }: WordsState) => (last.kind === 'deal' ? 1500 : 500 + (last.squares.length + last.drew) * 90);
const many = (n: number, word: string) => `${n} ${word}${Math.abs(n) === 1 ? '' : 's'}`;
const isBlank = (tile: number) => TILES[tile] === '?';
const LETTERS = Object.keys(POINTS).filter((l) => l !== '?');

export default function WordsGame({ room, myPlayer }: { room: RoomState; myPlayer: Player }) {
  // The room's own spelling of its code. The one in the address may be in small letters, and the hands are locked with this one.
  const { roomId } = room;
  const table = useHand(room.wordsState, roomId, myPlayer.id, roomStore.getMyToken(roomId));
  const g = table?.state;
  const [boardStyle, setBoardStyle] = useBoardStyle();
  const [no3D, setNo3D] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ seq: -1, ...EMPTY });
  const [order, setOrder] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  /** The dictionary is here, or will never be. Without it the server still knows. */
  const [checked, setChecked] = useState(hasWords());
  const scene = useRef<WordsScene | null>(null);

  const isHost = !!myPlayer.isHost;
  const settleMs = g ? showTime(g) : 0;
  const { slow, playForThem } = useTableTurns(room, g, !!g?.over, isHost, settleMs);
  const seen = useAfter(g?.over ? g.seq : null, settleMs + 1400);

  useEffect(() => {
    if (checked) return;
    let gone = false;
    fetchWords().then(
      () => gone || setChecked(true),
      (error) => console.warn('No dictionary on this phone, so words are only checked when they are played:', error)
    );
    return () => {
      gone = true;
    };
  }, [checked]);

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const press = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
  useEffect(() => {
    if (g && !g.over) setClosed(false);
  }, [g]);

  if (!g) return <SettingUp game="words" />;

  const me = g.seats.findIndex((s) => s.playerId === myPlayer.id);
  const held = me >= 0 ? table.hand : null;
  const hand = held && [...order.filter((id) => held.includes(id)), ...held.filter((id) => !order.includes(id))];
  const myTurn = me >= 0 && g.turn === me && !g.over;
  const d: Draft = draft.seq === g.seq ? draft : { seq: g.seq, ...EMPTY };
  const set = (change: Partial<Draft>) => setDraft({ ...d, hint: null, ...change, seq: g.seq });
  const rack = hand && hand.filter((id) => !d.placed.some((p) => p.tile === id));
  const free = myTurn && !busy;

  const nameOf = (seat: number) => (seat === me ? 'You' : g.seats[seat].name);
  const upName = nameOf(g.turn);
  const verdict = d.placed.length ? judge(g.board, d.placed) : null;
  /** Everything but the spelling is in order, and this phone cannot check the spelling. */
  const unsure = !!verdict?.error && !checked && verdict.words.length > 0;

  const taken = (square: number, placed = d.placed) => g.board[square] !== '.' || placed.some((p) => p.square === square);
  const after = (square: number, across: boolean, placed: Placed[]): number | null => {
    for (let s = square; ; ) {
      if (across ? s % 15 === 14 : s > 209) return null;
      s += across ? 1 : 15;
      if (!taken(s, placed)) return s;
    }
  };
  const put = (tile: number, square: number, letter?: string, carried = false) => {
    if (taken(square, d.placed.filter((p) => p.tile !== tile))) return set({ picked: null });
    if (isBlank(tile) && !letter) return set({ blank: { tile, square, carried } });
    const placed = [...d.placed.filter((p) => p.tile !== tile), letter ? { square, tile, letter } : { square, tile }];
    // The next tile follows in the same line. Two tiles show which way that is.
    const across = placed.length > 1 ? placed.every((p) => Math.floor(p.square / 15) === Math.floor(square / 15)) : d.cursor?.across ?? true;
    const next = d.cursor || carried ? after(square, across, placed) : null;
    set({ placed, picked: null, blank: null, passing: false, cursor: next === null ? null : { square: next, across } });
  };
  const takeBack = (square: number) => set({ placed: d.placed.filter((p) => p.square !== square), cursor: d.cursor && { ...d.cursor, square } });

  const onTile = (id: number) => {
    if (!free || !rack?.includes(id)) return;
    if (d.swap) return set({ swap: d.swap.includes(id) ? d.swap.filter((x) => x !== id) : [...d.swap, id] });
    if (d.cursor) return put(id, d.cursor.square);
    set({ picked: d.picked === id ? null : id, passing: false });
  };
  const onSquare = (square: number) => {
    if (!free || d.swap) return;
    if (d.placed.some((p) => p.square === square)) return takeBack(square);
    if (g.board[square] !== '.') return set({ hint: 'That square is taken.' });
    if (d.picked !== null) return put(d.picked, square);
    set({ passing: false, cursor: d.cursor?.square === square ? { square, across: !d.cursor.across } : { square, across: d.cursor?.across ?? true } });
  };
  const onCarried = (id: number, square: number | null) => {
    if (!free || d.swap) return;
    if (square !== null) return put(id, square, undefined, true);
    if (d.placed.some((p) => p.tile === id)) set({ placed: d.placed.filter((p) => p.tile !== id) });
  };

  const send = async (work: Promise<{ error?: string }>) => {
    setBusy(true);
    const { error } = await work;
    setBusy(false);
    if (error) setDraft((now) => ({ ...now, hint: error }));
  };
  const play = () => {
    if (!free || !verdict) return;
    if (verdict.error && !unsure) {
      scene.current?.refuse(d.placed.map((p) => p.tile));
      return set({ hint: verdict.error });
    }
    void send(roomStore.playWord(roomId, g.seq, d.placed));
  };
  const mix = () => {
    if (!hand) return;
    const next = [...hand];
    for (let i = next.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setOrder(next);
  };

  // On a computer the letters can be typed.
  keys.current = (e) => {
    if (!free || !rack || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).matches?.('input, textarea, select')) return;
    const { key } = e;
    const letter = /^[a-z]$/i.test(key) ? key.toLowerCase() : null;
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[key];
    const { cursor } = d;
    if (d.blank) {
      if (letter) put(d.blank.tile, d.blank.square, letter, d.blank.carried);
      else return;
    } else if (key === 'Backspace' && d.placed.length) takeBack(d.placed[d.placed.length - 1].square);
    else if (key === 'Escape') set(EMPTY);
    else if (key === 'Enter' && d.placed.length && !(e.target as HTMLElement).closest?.('button')) play();
    else if (step) {
      const from = cursor?.square ?? MIDDLE;
      const [r, col] = [Math.floor(from / 15) + step[0], (from % 15) + step[1]];
      if (cursor && (r < 0 || r > 14 || col < 0 || col > 14)) return;
      set({ swap: null, cursor: { square: cursor ? r * 15 + col : from, across: cursor?.across ?? true } });
    } else if (key === ' ' && cursor && !(e.target as HTMLElement).closest?.('button')) set({ cursor: { ...cursor, across: !cursor.across } });
    else if (letter && cursor && !d.swap) {
      const tile = rack.find((id) => TILES[id] === letter);
      const blank = rack.find(isBlank);
      if (tile !== undefined) put(tile, cursor.square);
      else if (blank !== undefined) put(blank, cursor.square, letter);
      else set({ hint: `You do not have the letter ${letter.toUpperCase()}.` });
    } else return;
    e.preventDefault();
  };

  const others = g.seats.map((_, k) => (Math.max(0, me) + k) % g.seats.length).filter((seat) => seat !== me);
  const best = Math.max(...others.map((seat) => g.scores[seat]));
  const view: WordsView = {
    board: g.board,
    trying: d.placed,
    rack,
    rivals: others.map((seat) => ({ seat, count: g.counts[seat], tiles: g.over?.hands[seat] ?? null })),
    mine: free,
    picked: d.picked,
    swapping: d.swap ?? [],
    cursor: free ? d.cursor : null,
    last: g.last.squares,
    from: g.last.seat,
    fresh: g.last.kind === 'deal',
    won: g.over ? (g.over.winner === me ? 'us' : 'them') : null,
    ahead: me >= 0 ? Math.tanh((g.scores[me] - best) / 60) : 0,
    people: [
      ...others.map((seat): Person => ({ id: g.seats[seat].playerId, name: g.seats[seat].name, plays: true })),
      ...room.players.filter((p) => p.id !== myPlayer.id && !g.seats.some((s) => s.playerId === p.id)).map((p): Person => ({ id: p.id, name: p.name })),
    ],
  };
  const chair = (seat: number): Chair => ({ seat: g.seats[seat], name: nameOf(seat), up: !g.over && g.turn === seat, count: g.scores[seat], means: 'points', sub: many(g.counts[seat], 'tile') });

  const winner = g.over?.winner ?? 0;
  const winLine = `${nameOf(winner)} ${winner === me ? 'win' : 'wins'}`;
  const todo = g.over
    ? `${winLine}.`
    : d.hint
      ? d.hint
      : !myTurn
        ? me < 0
          ? `${upName} to play.`
          : `${upName} is thinking.`
        : d.swap
          ? 'Tap the tiles you want to swap.'
          : d.passing
            ? 'Pass without playing?'
            : d.picked !== null
              ? 'Now tap a square.'
              : verdict
                ? verdict.error && !unsure
                  ? verdict.error
                  : `${verdict.words.map((w) => w.text.toUpperCase()).join(', ')} for ${many(verdict.score, 'point')}.`
                : d.cursor
                  ? `Tap your letters, going ${d.cursor.across ? 'across' : 'down'}.`
                  : g.board === EMPTY_BOARD
                    ? 'You start. Cover the star.'
                    : 'Your turn. Drag a tile, or tap a square.';
  const in3D = boardStyle === '3d' && !no3D;
  const go = `${ui.go} ${title.className}`;

  return (
    <Stage game="words" table>
      <BackgroundMusic screen="words" />
      <div className={`${c.hall} select-none`}>
        <div className={c.top}>
          <div className={c.heading} data-wide="true">
            <h2 className={title.className}>{g.over ? winLine : myTurn ? 'Your turn' : `${upName} is up`}</h2>
            <small>{me < 0 ? 'You are watching' : `${many(g.bag, 'tile')} left in the bag`}</small>
          </div>
          <Chairs room={room} chairs={others.map(chair)} />
        </div>

        {boardStyle === null ? (
          <div className={c.window} />
        ) : in3D ? (
          <WordsTable3D
            view={view}
            label={`Words board. ${todo}`}
            onTile={onTile}
            onSquare={onSquare}
            onCarried={onCarried}
            onScene={(s) => (scene.current = s)}
            onGiveUp={(reason) => setNo3D(reason === 'slow' ? '3D was running slowly here, so this is the flat board.' : 'This phone could not show the 3D board, so this is the flat one.')}
          />
        ) : (
          <div className={c.window} data-flat="true">
            <WordsFlat view={view} onTile={onTile} onSquare={onSquare} />
          </div>
        )}

        <div className={c.foot}>
          {boardStyle === '3d' && no3D && <p className={`${ui.small} text-center`}>{no3D}</p>}
          <div className={t.mine}>
            {me >= 0 && <OneChair room={room} chair={chair(me)} size={40} />}
            <div className={t.told} aria-live="polite">
              <span>
                {g.line} {!g.over && `${g.bag} left in the bag.`}
              </span>
              <b>{todo}</b>
            </div>
          </div>
          <div className={t.moves}>
            {slow && !myTurn ? (
              <button type="button" onClick={playForThem} className={ui.soft}>
                {upName} is taking long. Play for them
              </button>
            ) : d.swap ? (
              <button type="button" data-main="true" disabled={!d.swap.length || busy} onClick={() => void send(roomStore.swapTiles(roomId, g.seq, d.swap!))} className={go}>
                {d.swap.length ? `Swap ${many(d.swap.length, 'tile')}` : 'Swap'}
              </button>
            ) : d.passing ? (
              <button type="button" data-main="true" disabled={busy} onClick={() => void send(roomStore.passWords(roomId, g.seq))} className={go}>
                Yes, pass
              </button>
            ) : d.placed.length ? (
              <button type="button" data-main="true" disabled={busy || (!!verdict?.error && !unsure)} onClick={play} className={go}>
                Play
              </button>
            ) : (
              me >= 0 && (
                <>
                  <button type="button" onClick={mix} disabled={!!g.over} className={ui.soft}>
                    <Shuffle className="h-5 w-5" aria-hidden="true" /> Shuffle
                  </button>
                  <button type="button" onClick={() => set({ ...EMPTY, swap: [] })} disabled={!free || g.bag < RACK} className={ui.soft}>
                    Swap
                  </button>
                  <button type="button" onClick={() => set({ ...EMPTY, passing: true })} disabled={!free} className={ui.soft}>
                    Pass
                  </button>
                </>
              )
            )}
            {free && (d.swap || d.passing || d.placed.length > 0) && (
              <button type="button" onClick={() => set(EMPTY)} className={ui.soft}>
                {d.placed.length ? 'Take back' : 'Cancel'}
              </button>
            )}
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

      {d.blank && (
        <Sheet title="Which letter?" sub="A blank can be any letter, and counts nothing." look={{ room: '#0d2430', glow: '#ffd166', also: '#1c8f98' }} onClose={() => set({ blank: null })}>
          <div className={t.letters}>
            {LETTERS.map((l) => (
              <button key={l} type="button" onClick={() => put(d.blank!.tile, d.blank!.square, l, d.blank!.carried)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {g.over && seen && !closed && (
        <Sheet
          title={winLine}
          sub={g.over.why === 'out' ? 'The bag is empty and one rack is finished.' : 'Nobody could make another word.'}
          lead={<Seated room={room} seats={[g.seats[winner]]} size={64} />}
          look={{ room: '#0d2430', glow: '#ffd166', also: '#1c8f98' }}
          onClose={() => setClosed(true)}
        >
          <ul className={t.tally}>
            {g.seats
              .map((s, seat) => ({ s, seat }))
              .sort((a, b) => Number(b.seat === winner) - Number(a.seat === winner) || g.scores[b.seat] - g.scores[a.seat])
              .map(({ s, seat }) => (
                <li key={s.playerId} data-first={seat === winner}>
                  <Seated room={room} seats={[s]} size={42} />
                  <b>
                    {nameOf(seat)}
                    <small>
                      Best word {g.best[seat]}
                      {g.over!.rest[seat] ? `, ${g.over!.rest[seat]} off for tiles left` : ''}
                    </small>
                  </b>
                  <span aria-label={many(g.scores[seat], 'point')}>{g.scores[seat]}</span>
                </li>
              ))}
          </ul>
          <div className="grid gap-2">
            {isHost ? (
              <>
                <button type="button" onClick={() => void send(roomStore.startWords(roomId, { bots: g.seats.filter((s) => s.isAi).length, level: g.level }))} disabled={busy} className={`${go} ${ui.wide}`}>
                  Play again
                </button>
                <button type="button" onClick={() => void roomStore.endMatch(roomId)} className={`${ui.soft} ${ui.wide}`}>
                  Back to the lobby
                </button>
              </>
            ) : (
              <p className={ui.label}>The host can start another game or take everybody back to the lobby.</p>
            )}
            <button type="button" onClick={() => setClosed(true)} className={ui.link}>
              Look at the board
            </button>
          </div>
        </Sheet>
      )}
    </Stage>
  );
}
